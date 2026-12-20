import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { normalizeResearchModelChoice } from "@/lib/radar/llm-models";
import {
  buildDossierCacheKey,
  runConversationalChatTurn,
  runLeadFollowUpTurn,
  runLeadResearchWaterfall,
} from "@/lib/research/agent";
import { routeAgentTurn } from "@/lib/research/router";
import {
  countDossiersInLast30Days,
  findFreshDossierByCacheKey,
  getDossierById,
  upsertDossierForUser,
} from "@/lib/research/store";
import {
  discoverCandidatePeopleForBareName,
  parseEntityHints,
} from "@/lib/research/tools";
import type {
  PrefetchedSerpHit,
  ResearchAgentStreamEvent,
  ResearchCandidateOption,
  ResearchChatMessage,
  ResearchLeadContext,
  SelectedCandidateContext,
} from "@/lib/research/types";
import {
  categorizeResearchError,
  hasVerifiedSubstance,
  isMarketplaceOrPlatformName,
  isNewPersonInExistingThread,
  shouldRetryWithNameOnlySearch,
} from "@/lib/research/utils";

export const dynamic = "force-dynamic";

const BURST_WINDOW_MS = 15 * 60 * 1000;
const MAX_BURST_REQUESTS = 18;

const globalForRate = globalThis as typeof globalThis & {
  __findLeadsResearchBurst?: Map<string, number[]>;
};

function checkResearchBurstLimit(userId: string): boolean {
  if (!globalForRate.__findLeadsResearchBurst) {
    globalForRate.__findLeadsResearchBurst = new Map();
  }
  const now = Date.now();
  const timestamps = (
    globalForRate.__findLeadsResearchBurst.get(userId) ?? []
  ).filter((ts) => now - ts < BURST_WINDOW_MS);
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
      { error: "Enter a message, name + company, handle, or LinkedIn URL." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const dossierId =
    typeof body.dossierId === "string" && body.dossierId.trim()
      ? body.dossierId.trim()
      : undefined;
  const forceRefresh = body.forceRefresh === true;
  const modelChoice = normalizeResearchModelChoice(body.modelChoice);
  const leadContext =
    body.leadContext && typeof body.leadContext === "object"
      ? (body.leadContext as ResearchLeadContext)
      : undefined;
  const rawSel =
    body.selectedCandidate && typeof body.selectedCandidate === "object"
      ? (body.selectedCandidate as Record<string, unknown>)
      : null;
  const selectedCandidate: SelectedCandidateContext | undefined =
    rawSel && typeof rawSel.fullName === "string" && rawSel.fullName.trim()
      ? {
          fullName: rawSel.fullName.trim().slice(0, 120),
          companyName:
            typeof rawSel.companyName === "string" && rawSel.companyName.trim()
              ? rawSel.companyName.trim().slice(0, 80)
              : null,
          companyDomain:
            typeof rawSel.companyDomain === "string" &&
            rawSel.companyDomain.trim()
              ? rawSel.companyDomain.trim().slice(0, 80)
              : null,
          headline:
            typeof rawSel.headline === "string" && rawSel.headline.trim()
              ? rawSel.headline.trim().slice(0, 160)
              : null,
          profileUrl:
            typeof rawSel.profileUrl === "string" && rawSel.profileUrl.trim()
              ? rawSel.profileUrl.trim().slice(0, 260)
              : null,
        }
      : undefined;
  const clientHistory = Array.isArray(body.history)
    ? body.history
        .filter(
          (item): item is { role: "user" | "assistant"; content: string } =>
            Boolean(item) &&
            typeof item === "object" &&
            (item.role === "user" || item.role === "assistant") &&
            typeof item.content === "string"
        )
        .slice(-8)
    : [];

  if (!checkResearchBurstLimit(ctx.user.id)) {
    return NextResponse.json(
      {
        error:
          "Rate limit reached. Please wait a few minutes before sending another request.",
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

        const existing = dossierId
          ? await getDossierById(userId, dossierId)
          : null;
        const earlyIncomingHints = parseEntityHints(prompt, leadContext);
        const isNewPersonTurnEarly = Boolean(
          existing &&
            isNewPersonInExistingThread(
              existing.dossier.fullName ?? existing.dossier.companyName,
              earlyIncomingHints.nameHint
            )
        );
        const effectiveRequestLeadContext = isNewPersonTurnEarly
          ? undefined
          : leadContext;
        const effectiveRequestSelectedCandidate = isNewPersonTurnEarly
          ? undefined
          : selectedCandidate;
        const historyForRouter =
          clientHistory.length > 0
            ? clientHistory
            : (existing?.messages ?? []).map((m) => ({
                role: m.role,
                content: m.content,
              }));

        // Explicit forceRefresh or Candidate Picker click skips router and locks straight onto target
        const decision = effectiveRequestSelectedCandidate
          ? {
              action: "research_lead" as const,
              targetQuery:
                effectiveRequestSelectedCandidate.profileUrl &&
                /linkedin\.com\/in\//i.test(effectiveRequestSelectedCandidate.profileUrl)
                  ? effectiveRequestSelectedCandidate.profileUrl
                  : effectiveRequestSelectedCandidate.companyName
                    ? `${effectiveRequestSelectedCandidate.fullName}, ${effectiveRequestSelectedCandidate.companyName}`
                    : prompt,
              fullName: effectiveRequestSelectedCandidate.fullName,
              companyName: effectiveRequestSelectedCandidate.companyName ?? null,
              displayLabel: effectiveRequestSelectedCandidate.companyName
                ? `${effectiveRequestSelectedCandidate.fullName} · ${effectiveRequestSelectedCandidate.companyName}`
                : effectiveRequestSelectedCandidate.fullName,
            }
          : forceRefresh
            ? {
                action: "research_lead" as const,
                targetQuery: prompt,
                displayLabel: parseEntityHints(prompt, effectiveRequestLeadContext).displayLabel,
              }
            : await routeAgentTurn({
              prompt,
              history: historyForRouter,
              activeDossier: isNewPersonTurnEarly ? null : existing?.dossier ?? null,
              leadContext: effectiveRequestLeadContext,
              trace: {
                name: "route_agent_turn",
                traceId,
                sessionId: existing?.id ?? traceId,
                distinctId: userId,
              },
            });

        // ── 1. Natural Conversational Chat (NO steps, NO dossier panel, NO quota) ──
        if (decision.action === "chat") {
          send({ type: "mode", mode: "chat" });
          const chatTurn = await runConversationalChatTurn({
            prompt,
            history: historyForRouter,
            activeDossier: existing?.dossier ?? null,
            brandVoice,
            modelChoice,
            trace: {
              name: "conversational_chat_turn",
              traceId,
              sessionId: existing?.id ?? traceId,
              distinctId: userId,
            },
          });
          const assistantMsg: ResearchChatMessage = {
            id: crypto.randomUUID(),
            role: "assistant",
            kind: "chat",
            trace: null,
            content: chatTurn.reply,
            modelUsedLabel: chatTurn.modelUsedLabel,
            createdAt: new Date().toISOString(),
          };
          send({ type: "message", message: assistantMsg });
          send({
            type: "done",
            dossierId: existing?.id ?? null,
            cached: false,
          });
          return;
        }

        // ── 2. Draft Outreach or Inspect Active Website (stays in chat thread!) ──
        if (
          (decision.action === "draft_outreach" ||
            decision.action === "inspect_website") &&
          existing &&
          !isNewPersonTurnEarly
        ) {
          send({ type: "mode", mode: "chat" });
          const followUpStartedAt = Date.now();
          const followUp = await runLeadFollowUpTurn({
            prompt:
              decision.action === "draft_outreach"
                ? `${decision.channel.replace("_", " ")}: ${decision.instructions}`
                : decision.question,
            dossier: existing.dossier,
            brandVoice,
            history: historyForRouter,
            modelChoice,
            trace: {
              name: "lead_research_followup",
              traceId,
              sessionId: existing.id,
              distinctId: userId,
            },
          });

          const assistantMsg: ResearchChatMessage = {
            id: crypto.randomUUID(),
            role: "assistant",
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
            content: followUp.reply,
            modelUsedLabel: followUp.modelUsedLabel ?? null,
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

        // ── 3. Research Lead (opens Artifact Panel + inline progress card!) ──
        let targetQuery =
          decision.action === "research_lead" ? decision.targetQuery : prompt;

        // Multi-turn new-person transitions: when a different person's name is
        // typed in an existing thread, drop prior lead context completely so the
        // new lookup runs through full Turn-1 discovery.
        const incomingNameHints = parseEntityHints(targetQuery);
        const isNewPersonInThread = Boolean(
          existing &&
            isNewPersonInExistingThread(
              existing.dossier.fullName ?? existing.dossier.companyName,
              incomingNameHints.nameHint
            )
        );
        const effectiveLeadContext = isNewPersonInThread
          ? undefined
          : effectiveRequestLeadContext;
        const effectiveSelectedCandidate = isNewPersonInThread
          ? undefined
          : effectiveRequestSelectedCandidate;
        if (isNewPersonInThread) {
          targetQuery = prompt;
        }
        if (!effectiveSelectedCandidate && decision.action === "research_lead") {
          const targetHints = parseEntityHints(targetQuery, effectiveLeadContext);
          if (
            decision.fullName &&
            decision.companyName &&
            (!targetHints.nameHint || !targetHints.companyHint)
          ) {
            targetQuery = `${decision.fullName}, ${decision.companyName}`;
          } else {
            const promptHints = parseEntityHints(prompt, effectiveLeadContext);
            if (
              promptHints.nameHint &&
              promptHints.companyHint &&
              !targetHints.companyHint
            ) {
              targetQuery = prompt;
            }
          }
        }
        let hints = parseEntityHints(targetQuery, effectiveLeadContext);
        let targetLabel =
          decision.action === "research_lead"
            ? decision.displayLabel
            : hints.displayLabel;

        // ── 2B. Bare-Name Unquoted Discovery + Candidate Disambiguation ──
        // Never burns a monthly lookup credit on candidate disambiguation!
        let autoMatchedCandidate: ResearchCandidateOption | null = null;
        let prefetchedSerpHits: PrefetchedSerpHit[] = [];
        const isBarePersonName = Boolean(
          !forceRefresh &&
            !leadContext &&
            !selectedCandidate &&
            hints.nameHint &&
            !hints.companyHint &&
            !hints.linkedinUrl &&
            !hints.xHandle &&
            !hints.githubUsername &&
            !hints.explicitEmail &&
            !hints.domain &&
            !hints.ambiguousPrompt &&
            hints.nameHint.split(/\s+/).filter(Boolean).length >= 2
        );

        if (isBarePersonName && hints.nameHint) {
          send({ type: "mode", mode: "research", targetLabel });
          send({
            type: "step",
            step: {
              id: "profiles",
              label: "Checking public matches",
              status: "running",
              detail: "Searching web & profile records...",
            },
          });
          let discoveredCandidates: ResearchCandidateOption[] = [];
          try {
            const { candidates, rawSerpResults } =
              await discoverCandidatePeopleForBareName(hints.nameHint, {
                name: "bare_name_candidates",
                traceId,
                sessionId: traceId,
                distinctId: userId,
              });
            discoveredCandidates = candidates;
            prefetchedSerpHits = rawSerpResults;
          } catch (candErr) {
            console.error("[research/agent] bare-name discovery warning:", {
              message:
                candErr instanceof Error ? candErr.message : String(candErr),
              traceId,
            });
          }

          if (discoveredCandidates.length >= 2) {
            send({ type: "mode", mode: "chat" });
            const candidateMsg: ResearchChatMessage = {
              id: crypto.randomUUID(),
              role: "assistant",
              kind: "candidates",
              trace: null,
              content: `I found a few people matching **${hints.nameHint}** — pick who you want me to research and verify:`,
              candidates: discoveredCandidates,
              createdAt: new Date().toISOString(),
            };
            send({ type: "message", message: candidateMsg });
            send({ type: "done", dossierId: null, cached: false });
            return;
          }

          if (discoveredCandidates.length === 1) {
            autoMatchedCandidate = discoveredCandidates[0];
            targetQuery = autoMatchedCandidate.selectPrompt;
            hints = parseEntityHints(targetQuery, leadContext);
            targetLabel = autoMatchedCandidate.companyName
              ? `${autoMatchedCandidate.fullName} · ${autoMatchedCandidate.companyName}`
              : autoMatchedCandidate.fullName;
            send({ type: "mode", mode: "research", targetLabel });
          }
        } else {
          send({ type: "mode", mode: "research", targetLabel });
        }

        const cacheKey = buildDossierCacheKey(hints, effectiveLeadContext?.author);
        if (!forceRefresh) {
          const cachedRecord = await findFreshDossierByCacheKey(
            userId,
            cacheKey,
            { subjectName: hints.nameHint, subjectQuery: targetQuery }
          );
          if (cachedRecord && hasVerifiedSubstance(cachedRecord.dossier)) {
            const cacheSteps = [
              {
                id: "cache",
                label: "Loaded saved 30-day contact",
                status: "done" as const,
                detail: "No new lookup needed",
              },
            ];
            const assistantMsg: ResearchChatMessage = {
              id: crypto.randomUUID(),
              role: "assistant",
              kind: "brief",
              content: `Pulled up the saved contact for **${
                cachedRecord.dossier.fullName ||
                cachedRecord.dossier.companyDomain ||
                "this contact"
              }**. ${cachedRecord.dossier.bioSummary}`,
              trace: {
                steps: cacheSteps,
                durationMs: 120,
                sourceCount: cachedRecord.dossier.sources.length,
                found: true,
              },
              artifactDossier: cachedRecord.dossier,
              createdAt: new Date().toISOString(),
            };
            send({ type: "dossier", dossier: cachedRecord.dossier });
            send({ type: "message", message: assistantMsg });
            send({ type: "done", dossierId: cachedRecord.id, cached: true });
            return;
          }
        }

        // Plan quota check before running live waterfall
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
        let result = await runLeadResearchWaterfall({
          input: {
            prompt: targetQuery,
            leadContext: effectiveLeadContext,
            selectedCandidate: effectiveSelectedCandidate,
            ...(prefetchedSerpHits.length > 0 ? { prefetchedSerpHits } : {}),
            modelChoice,
            forceRefresh,
          },
          onStep: (step) => send({ type: "step", step }),
          trace: {
            name: "lead_research_waterfall",
            traceId,
            sessionId: cacheKey,
            distinctId: userId,
          },
        });
        let waterfallDurationMs = Math.max(
          400,
          Date.now() - waterfallStartedAt
        );

        // If an inferred (user-unspecified) company constrained the search and
        // dropped every source, retry cleanly with only the person's exact name.
        let fallbackAttempted = false;
        if (
          !result.ambiguous &&
          result.dossier &&
          !hasVerifiedSubstance(result.dossier) &&
          shouldRetryWithNameOnlySearch({
            prompt,
            inferredCompany: result.inferredCompanyName ?? null,
            verifiedSourceCount: result.dossier.sources.length,
          })
        ) {
          fallbackAttempted = true;
          const nameOnlyQuery = hints.nameHint || prompt;
          const retryResult = await runLeadResearchWaterfall({
            input: {
              prompt: nameOnlyQuery,
              leadContext: undefined,
              selectedCandidate: undefined,
              modelChoice,
              forceRefresh: true,
              companyWasInferred: false,
            },
            onStep: (step) => send({ type: "step", step }),
            trace: {
              name: "lead_research_waterfall_fallback",
              traceId,
              sessionId: cacheKey,
              distinctId: userId,
            },
          });
          waterfallDurationMs = Math.max(
            400,
            Date.now() - waterfallStartedAt
          );
          if (retryResult.dossier && hasVerifiedSubstance(retryResult.dossier)) {
            result = retryResult;
            targetQuery = nameOnlyQuery;
            targetLabel = retryResult.dossier.fullName || targetLabel;
          }
        }

        console.info("[research] pipeline breakdown", {
          query: targetQuery,
          isNewPersonInThread,
          inferredCompany: result.inferredCompanyName ?? null,
          rawSearchHits: result.diagnostics?.rawSearchHits ?? 0,
          keptSources: result.dossier?.sources.length ?? 0,
          droppedSources: result.diagnostics?.droppedSources ?? 0,
          personalSite: result.diagnostics?.personalSite ?? null,
          companyDomain: result.dossier?.companyDomain ?? null,
          emailsFound: result.dossier?.emails.length ?? 0,
          durationMs: waterfallDurationMs,
          fallbackAttempted,
        });

        if (
          result.dossier &&
          !hasVerifiedSubstance(result.dossier) &&
          hints.nameHint &&
          targetLabel.toLowerCase().includes("·")
        ) {
          targetLabel = hints.nameHint;
        }

        if (result.ambiguous || !result.dossier) {
          const assistantMsg: ResearchChatMessage = {
            id: crypto.randomUUID(),
            role: "assistant",
            kind: "chat",
            trace: null,
            content: result.assistantMessage,
            createdAt: new Date().toISOString(),
          };
          send({ type: "message", message: assistantMsg });
          send({ type: "done", dossierId: null, cached: false });
          return;
        }

        // Strict zero-pollution guard: never save empty 0-source dossiers or charge quota
        if (!hasVerifiedSubstance(result.dossier)) {
          const assistantMsg: ResearchChatMessage = {
            id: crypto.randomUUID(),
            role: "assistant",
            kind: "not_found",
            trace: {
              steps: result.steps,
              durationMs: waterfallDurationMs,
              sourceCount: result.dossier?.sources.length ?? 0,
              found: false,
            },
            content: `I couldn't find verified public records for **${targetLabel}** yet. Try pasting their LinkedIn \`/in/\` URL, X \`@handle\`, or website domain directly so I can lock onto the right profile.`,
            createdAt: new Date().toISOString(),
          };
          send({ type: "message", message: assistantMsg });
          send({ type: "done", dossierId: null, cached: false });
          return;
        }

        const matchNote =
          autoMatchedCandidate &&
          !result.assistantMessage
            .toLowerCase()
            .includes(autoMatchedCandidate.fullName.toLowerCase())
            ? `Matched **${autoMatchedCandidate.fullName}**${
                autoMatchedCandidate.headline
                  ? `, ${autoMatchedCandidate.headline}`
                  : ""
              }${
                autoMatchedCandidate.companyName &&
                !(autoMatchedCandidate.headline ?? "")
                  .toLowerCase()
                  .includes(autoMatchedCandidate.companyName.toLowerCase())
                  ? isMarketplaceOrPlatformName(autoMatchedCandidate.companyName)
                    ? ` · ${autoMatchedCandidate.companyName}`
                    : ` at ${autoMatchedCandidate.companyName}`
                  : ""
              }${
                autoMatchedCandidate.companyDomain
                  ? ` (${autoMatchedCandidate.companyDomain})`
                  : ""
              }.\n\n`
            : "";

        if (
          result.disambiguationCandidates &&
          result.disambiguationCandidates.length >= 2
        ) {
          const disambiguationMsg: ResearchChatMessage = {
            id: crypto.randomUUID(),
            role: "assistant",
            kind: "candidates",
            trace: null,
            content: `Multiple people match **${hints.nameHint || targetQuery}**${
              result.dossier.companyName ? ` at **${result.dossier.companyName}**` : ""
            }. Pick the exact person to lock onto:`,
            candidates: result.disambiguationCandidates,
            createdAt: new Date().toISOString(),
          };
          send({ type: "message", message: disambiguationMsg });
        }

        const assistantMsg: ResearchChatMessage = {
          id: crypto.randomUUID(),
          role: "assistant",
          kind: "brief",
          content: `${matchNote}${result.assistantMessage}`,
          trace: {
            steps: result.steps,
            durationMs: waterfallDurationMs,
            sourceCount: result.dossier.sources.filter(
              (s) => s.kind !== "rdap" && !/^domain registry/i.test(s.title)
            ).length,
            found: true,
          },
          artifactDossier: result.dossier,
          modelUsedLabel: result.modelUsedLabel ?? null,
          createdAt: new Date().toISOString(),
        };

        let finalDossierPayload = result.dossier;
        let savedDossierId: string | null = result.dossier.id ?? null;
        try {
          const saved = await upsertDossierForUser(
            userId,
            targetQuery,
            result.dossier,
            [userMessage, assistantMsg]
          );
          finalDossierPayload = saved.dossier;
          savedDossierId = saved.id;
        } catch (dbErr) {
          console.error("[research/agent] upsert warning:", {
            message: dbErr instanceof Error ? dbErr.message : String(dbErr),
            traceId,
          });
        }

        send({ type: "dossier", dossier: finalDossierPayload });
        send({
          type: "message",
          message: { ...assistantMsg, artifactDossier: finalDossierPayload },
        });
        send({ type: "done", dossierId: savedDossierId, cached: false });
      } catch (err) {
        console.error("[research/agent] stream error:", {
          name: err instanceof Error ? err.name : undefined,
          message: err instanceof Error ? err.message : String(err),
          stack: err instanceof Error ? err.stack?.slice(0, 600) : undefined,
          traceId,
        });
        const info = categorizeResearchError(err);
        send({
          type: "error",
          code: info.code,
          error: info.message,
          message: info.message,
          retryable: true,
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
