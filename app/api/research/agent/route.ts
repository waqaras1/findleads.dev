import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import {
  buildDossierCacheKey,
  runLeadFollowUpTurn,
  runLeadResearchWaterfall,
} from "@/lib/research/agent";
import {
  countDossiersInLast30Days,
  findFreshDossierByCacheKey,
  getDossierById,
  upsertDossierForUser,
} from "@/lib/research/store";
import { parseEntityHints } from "@/lib/research/tools";
import { hasVerifiedSubstance } from "@/lib/research/utils";
import type {
  ResearchAgentStreamEvent,
  ResearchChatMessage,
  ResearchLeadContext,
} from "@/lib/research/types";

export const dynamic = "force-dynamic";

const BURST_WINDOW_MS = 15 * 60 * 1000;
const MAX_BURST_REQUESTS = 10;

const globalForRate = globalThis as typeof globalThis & {
  __findLeadsResearchBurst?: Map<string, number[]>;
};

function checkResearchBurstLimit(userId: string): boolean {
  if (!globalForRate.__findLeadsResearchBurst) {
    globalForRate.__findLeadsResearchBurst = new Map();
  }
  const now = Date.now();
  const timestamps = (globalForRate.__findLeadsResearchBurst.get(userId) ?? []).filter(
    (ts) => now - ts < BURST_WINDOW_MS
  );
  if (timestamps.length >= MAX_BURST_REQUESTS) {
    globalForRate.__findLeadsResearchBurst.set(userId, timestamps);
    return false;
  }
  timestamps.push(now);
  globalForRate.__findLeadsResearchBurst.set(userId, timestamps);
  return true;
}

export async function POST(request: Request) {
  const ctx = await getCurrentUserContext();
  if (!ctx.user) {
    return NextResponse.json(
      { error: "Sign in required to run Lead Research.", code: "UNAUTHORIZED" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt || prompt.length > 500) {
    return NextResponse.json(
      { error: "Enter a person name + company, handle, or LinkedIn URL." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const dossierId =
    typeof body.dossierId === "string" && body.dossierId.trim()
      ? body.dossierId.trim()
      : undefined;
  const forceRefresh = body.forceRefresh === true;
  const leadContext =
    body.leadContext && typeof body.leadContext === "object"
      ? (body.leadContext as ResearchLeadContext)
      : undefined;

  if (!checkResearchBurstLimit(ctx.user.id)) {
    return NextResponse.json(
      {
        error: "Rate limit reached. Please wait a few minutes before running another lookup.",
        code: "RATE_LIMITED",
      },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  const userId = ctx.user.id;
  const isPro = ctx.isPro;
  const brandVoice = ctx.brandVoice;
  const traceId = crypto.randomUUID();

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: ResearchAgentStreamEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        } catch {
          closed = true;
        }
      };

      try {
        const userMessage: ResearchChatMessage = {
          id: crypto.randomUUID(),
          role: "user",
          content: prompt,
          createdAt: new Date().toISOString(),
        };

        // Case A: Follow-up turn on an existing saved dossier
        if (dossierId && !forceRefresh) {
          const existing = await getDossierById(userId, dossierId);
          if (existing) {
            const followUpStartedAt = Date.now();
            const followUp = await runLeadFollowUpTurn({
              prompt,
              dossier: existing.dossier,
              brandVoice,
              history: existing.messages.map((m) => ({
                role: m.role,
                content: m.content,
              })),
              trace: {
                name: "lead_research_followup",
                traceId,
                sessionId: existing.id,
                distinctId: userId,
              },
            });

            if (!followUp.switchToNewResearch) {
              for (const step of followUp.steps) {
                send({ type: "step", step });
              }
              const assistantMsg: ResearchChatMessage = {
                id: crypto.randomUUID(),
                role: "assistant",
                content: followUp.reply,
                kind: followUp.draft ? "draft" : "followup",
                trace:
                  followUp.steps.length > 0
                    ? {
                        steps: followUp.steps,
                        durationMs: Math.max(200, Date.now() - followUpStartedAt),
                        sourceCount: followUp.steps.length,
                        found: true,
                      }
                    : null,
                steps: followUp.steps,
                ...(followUp.draft ? { draft: followUp.draft } : {}),
                createdAt: new Date().toISOString(),
              };
              const saved = await upsertDossierForUser(
                userId,
                existing.inputQuery,
                existing.dossier,
                [...existing.messages, userMessage, assistantMsg]
              );
              send({ type: "dossier", dossier: saved.dossier });
              send({ type: "message", message: assistantMsg });
              send({ type: "done", dossierId: saved.id, cached: false });
              return;
            }
          }
        }

        // Case B: Fresh research (with 30-day cache check unless forceRefresh)
        const hints = parseEntityHints(prompt, leadContext);
        if (hints.ambiguousPrompt) {
          const assistantMsg: ResearchChatMessage = {
            id: crypto.randomUUID(),
            role: "assistant",
            kind: "clarification",
            trace: null,
            content:
              hints.clarifyingQuestion ??
              "Share a full name + company, a LinkedIn /in/ URL, an @handle, or a domain.",
            createdAt: new Date().toISOString(),
          };
          send({ type: "message", message: assistantMsg });
          send({ type: "done", dossierId: null, cached: false });
          return;
        }

        const cacheKey = buildDossierCacheKey(hints, leadContext?.author);
        if (!forceRefresh) {
          const cachedRecord = await findFreshDossierByCacheKey(userId, cacheKey);
          if (cachedRecord) {
            const cacheNotice = `Loaded recent dossier for ${
              cachedRecord.dossier.fullName ||
              cachedRecord.dossier.companyDomain ||
              "this contact"
            }. ${cachedRecord.dossier.bioSummary}`;
            const cacheSteps = [
              {
                id: "cache",
                label: "Loaded saved 30-day dossier",
                status: "done" as const,
                detail: "No new lookup needed",
              },
            ];
            const assistantMsg: ResearchChatMessage = {
              id: crypto.randomUUID(),
              role: "assistant",
              kind: "brief",
              content: cacheNotice,
              trace: {
                steps: cacheSteps,
                durationMs: 120,
                sourceCount: cachedRecord.dossier.sources.length,
                found: true,
              },
              steps: cacheSteps,
              createdAt: new Date().toISOString(),
            };
            const updated = await upsertDossierForUser(
              userId,
              cachedRecord.inputQuery,
              cachedRecord.dossier,
              [...cachedRecord.messages, userMessage, assistantMsg]
            );
            send({ type: "dossier", dossier: updated.dossier });
            send({ type: "message", message: assistantMsg });
            send({ type: "done", dossierId: updated.id, cached: true });
            return;
          }
        }

        // Plan quota check before running live waterfall (Free gets 1 lifetime trial; Pro gets 100 / 30d)
        const counts = await countDossiersInLast30Days(userId);
        if (!isPro && counts.totalLifetime >= 1 && !forceRefresh) {
          send({
            type: "error",
            code: "PRO_REQUIRED",
            error:
              "You used your 1 free Lead Research dossier. Upgrade to Pro ($29/mo) for 100 verified lookups/month.",
          });
          return;
        }
        if (isPro && counts.last30Days >= 100 && !forceRefresh) {
          send({
            type: "error",
            code: "MONTHLY_QUOTA_REACHED",
            error:
              "Monthly research limit (100 dossiers / 30 days) reached. Cached dossiers remain accessible.",
          });
          return;
        }

        const waterfallStartedAt = Date.now();
        const result = await runLeadResearchWaterfall({
          input: { prompt, leadContext, forceRefresh },
          onStep: (step) => send({ type: "step", step }),
          trace: {
            name: "lead_research_waterfall",
            traceId,
            sessionId: cacheKey,
            distinctId: userId,
          },
        });
        const waterfallDurationMs = Math.max(
          400,
          Date.now() - waterfallStartedAt
        );

        if (result.ambiguous || !result.dossier) {
          const assistantMsg: ResearchChatMessage = {
            id: crypto.randomUUID(),
            role: "assistant",
            kind: "clarification",
            trace: null,
            content: result.assistantMessage,
            createdAt: new Date().toISOString(),
          };
          send({ type: "message", message: assistantMsg });
          send({ type: "done", dossierId: null, cached: false });
          return;
        }

        // Strict zero-pollution guard: NEVER save empty 0-source dossiers or charge quota!
        if (!hasVerifiedSubstance(result.dossier)) {
          const notFoundLabel =
            hints.nameHint && hints.companyHint
              ? `${hints.nameHint} at ${hints.companyHint}`
              : hints.displayLabel;
          const assistantMsg: ResearchChatMessage = {
            id: crypto.randomUUID(),
            role: "assistant",
            kind: "not_found",
            trace: {
              steps: result.steps,
              durationMs: waterfallDurationMs,
              sourceCount: 0,
              found: false,
            },
            steps: result.steps,
            content: `I couldn't find verified public records for **${notFoundLabel}** yet. Try pasting their exact LinkedIn \`/in/\` URL, X \`@handle\`, or website domain directly so I can lock onto the right profile.`,
            createdAt: new Date().toISOString(),
          };
          send({ type: "message", message: assistantMsg });
          send({ type: "done", dossierId: null, cached: false });
          return;
        }

        const assistantMsg: ResearchChatMessage = {
          id: crypto.randomUUID(),
          role: "assistant",
          kind: "brief",
          content: result.assistantMessage,
          trace: {
            steps: result.steps,
            durationMs: waterfallDurationMs,
            sourceCount: result.dossier.sources.length,
            found: true,
          },
          steps: result.steps,
          createdAt: new Date().toISOString(),
        };

        const saved = await upsertDossierForUser(
          userId,
          prompt,
          result.dossier,
          [userMessage, assistantMsg]
        );

        send({ type: "dossier", dossier: saved.dossier });
        send({ type: "message", message: assistantMsg });
        send({ type: "done", dossierId: saved.id, cached: false });
      } catch {
        send({
          type: "error",
          error: "Unable to complete contact research right now. Please try again.",
        });
      } finally {
        if (!closed) {
          closed = true;
          controller.close();
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
