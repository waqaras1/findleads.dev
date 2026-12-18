import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import {
  generateRuleSafeReply,
  type ReplyLeadContext,
} from "@/lib/radar/reply-generator";
import { defaultIncludeLinkForPlatform } from "@/lib/radar/reply-safety";
import { loadCompletedScan } from "@/lib/radar/store";
import { hydrateThreadContext } from "@/lib/radar/thread-context";
import {
  type BuyerStage,
  type IntentType,
  isPlatform,
  type ReplyDraftResponse,
  type ReplyProfileSummary,
  type ReplyTone,
} from "@/lib/radar/types";

export const dynamic = "force-dynamic";

const FREE_REPLY_COOKIE = "fl_free_reply_count";
const MAX_FREE_REPLIES = 1;
const MAX_TRACKED_IPS = 2_000;

const globalForReplyQuota = globalThis as typeof globalThis & {
  __findLeadsReplyQuota?: Map<string, number>;
};

function getIpQuotaMap(): Map<string, number> {
  if (!globalForReplyQuota.__findLeadsReplyQuota) {
    globalForReplyQuota.__findLeadsReplyQuota = new Map();
  }
  return globalForReplyQuota.__findLeadsReplyQuota;
}

function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp || "local";
}

function parseFreeReplyCookie(cookieHeader: string | null): number {
  if (!cookieHeader) return 0;
  for (const part of cookieHeader.split(";")) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName === FREE_REPLY_COOKIE) {
      const parsed = Number.parseInt(rest.join("=").trim(), 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }
  }
  return 0;
}

function getIpUsedCount(ip: string): number {
  return getIpQuotaMap().get(ip) ?? 0;
}

function incrementIpUsedCount(ip: string, nextCount: number) {
  const map = getIpQuotaMap();
  if (map.size >= MAX_TRACKED_IPS && !map.has(ip)) {
    const oldest = map.keys().next().value;
    if (oldest) map.delete(oldest);
  }
  map.set(ip, nextCount);
}

function isValidPlatform(value: unknown) {
  return isPlatform(value);
}

function isValidIntentType(value: unknown): value is IntentType {
  return (
    value === "Tool Request" ||
    value === "Competitor Switch" ||
    value === "Pain Point"
  );
}

function isValidTone(value: unknown): value is ReplyTone {
  return (
    value === "helpful_peer" ||
    value === "founder_story" ||
    value === "soft_mention" ||
    value === "ai_citation"
  );
}

function normalizeBuyerStage(value: unknown): BuyerStage | undefined {
  if (
    value === "Evaluating Now" ||
    value === "Comparing Options" ||
    value === "Exploring"
  ) {
    return value;
  }
  return undefined;
}

function parseFallbackLead(
  rawLead: unknown,
  leadId: string
): { ok: true; lead: ReplyLeadContext } | { ok: false; locked: boolean } {
  if (!rawLead || typeof rawLead !== "object") {
    return { ok: false, locked: false };
  }

  const candidate = rawLead as Record<string, unknown>;
  if (candidate.locked === true || candidate.url === null) {
    return { ok: false, locked: true };
  }

  if (
    !isValidPlatform(candidate.platform) ||
    !isValidIntentType(candidate.intentType) ||
    typeof candidate.community !== "string" ||
    typeof candidate.title !== "string" ||
    typeof candidate.snippet !== "string" ||
    typeof candidate.url !== "string" ||
    typeof candidate.matchReason !== "string" ||
    !candidate.title.trim() ||
    !candidate.url.trim()
  ) {
    return { ok: false, locked: false };
  }

  return {
    ok: true,
    lead: {
      id: leadId,
      platform: candidate.platform,
      community: candidate.community.trim(),
      title: candidate.title.trim(),
      snippet: candidate.snippet.trim(),
      url: candidate.url.trim(),
      intentType: candidate.intentType,
      buyerStage: normalizeBuyerStage(candidate.buyerStage),
      matchReason: candidate.matchReason.trim(),
      replyAngle:
        typeof candidate.replyAngle === "string" && candidate.replyAngle.trim()
          ? candidate.replyAngle.trim().slice(0, 140)
          : null,
    },
  };
}

function parseFallbackProfile(rawProfile: unknown): ReplyProfileSummary | null {
  if (!rawProfile || typeof rawProfile !== "object") return null;
  const candidate = rawProfile as Record<string, unknown>;

  if (
    typeof candidate.productName !== "string" ||
    typeof candidate.host !== "string" ||
    typeof candidate.oneLiner !== "string" ||
    typeof candidate.category !== "string" ||
    !candidate.productName.trim() ||
    !candidate.host.trim()
  ) {
    return null;
  }

  const competitors = Array.isArray(candidate.competitors)
    ? candidate.competitors
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 5)
    : [];

  const differentiators = Array.isArray(candidate.differentiators)
    ? candidate.differentiators
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 3)
    : undefined;

  return {
    productName: candidate.productName.trim(),
    host: candidate.host.trim(),
    oneLiner: candidate.oneLiner.trim(),
    category: candidate.category.trim(),
    competitors,
    pricingSignal:
      typeof candidate.pricingSignal === "string" && candidate.pricingSignal.trim()
        ? candidate.pricingSignal.trim().slice(0, 60)
        : null,
    targetIcp:
      typeof candidate.targetIcp === "string" && candidate.targetIcp.trim()
        ? candidate.targetIcp.trim().slice(0, 100)
        : null,
    differentiators,
  };
}

export async function POST(request: Request) {
  let body: {
    scanId?: unknown;
    leadId?: unknown;
    tone?: unknown;
    includeLink?: unknown;
    valueOnly?: unknown;
    customAngle?: unknown;
    lead?: unknown;
    profile?: unknown;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (typeof body?.leadId !== "string" || !body.leadId.trim()) {
    return NextResponse.json(
      { error: "Missing required 'leadId' string field." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const leadId = body.leadId.trim();
  const tone: ReplyTone =
    body.tone === undefined
      ? "helpful_peer"
      : isValidTone(body.tone)
        ? body.tone
        : "helpful_peer";

  if (body.tone !== undefined && !isValidTone(body.tone)) {
    return NextResponse.json(
      { error: "Invalid reply tone." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const { isPro, user, brandVoice } = await getCurrentUserContext();
    const ip = getClientIp(request);
    const cookieCount = parseFreeReplyCookie(request.headers.get("cookie"));
    const usedCount = isPro ? 0 : Math.max(cookieCount, getIpUsedCount(ip));
    const remaining = Math.max(0, MAX_FREE_REPLIES - usedCount);

    let resolvedLead: ReplyLeadContext | null = null;
    let resolvedProfile: ReplyProfileSummary | null = null;

    if (typeof body.scanId === "string" && body.scanId.trim()) {
      const cached = await loadCompletedScan(body.scanId.trim());
      if (cached) {
        const index = cached.scoredLeads.findIndex((item) => item.id === leadId);
        if (index === -1) {
          return NextResponse.json(
            { error: "Lead not found in the requested scan." },
            { status: 404, headers: { "Cache-Control": "no-store" } }
          );
        }

        if (!isPro && index >= 3) {
          return NextResponse.json(
            {
              error:
                "Upgrade to Pro ($29/mo) to draft replies for locked leads.",
              code: "LEAD_LOCKED",
              freeRepliesRemaining: remaining,
            },
            { status: 402, headers: { "Cache-Control": "no-store" } }
          );
        }

        const matched = cached.scoredLeads[index];
        resolvedLead = {
          id: matched.id,
          platform: matched.platform,
          community: matched.community,
          title: matched.title,
          snippet: matched.snippet,
          url: matched.url,
          intentType: matched.intentType,
          buyerStage: matched.buyerStage,
          matchReason: matched.matchReason,
          replyAngle: matched.replyAngle ?? null,
        };
        resolvedProfile = {
          productName: cached.profile.productName,
          host: cached.profile.host,
          oneLiner: cached.profile.oneLiner,
          category: cached.profile.category,
          competitors: cached.profile.competitors,
          pricingSignal: cached.profile.pricingSignal ?? null,
          differentiators: cached.profile.differentiators,
          targetIcp: cached.profile.targetIcp ?? null,
        };
      }
    }

    if (!resolvedLead || !resolvedProfile) {
      const parsedLead = parseFallbackLead(body.lead, leadId);
      if (!parsedLead.ok) {
        if (parsedLead.locked && !isPro) {
          return NextResponse.json(
            {
              error:
                "Upgrade to Pro ($29/mo) to draft replies for locked leads.",
              code: "LEAD_LOCKED",
              freeRepliesRemaining: remaining,
            },
            { status: 402, headers: { "Cache-Control": "no-store" } }
          );
        }
        return NextResponse.json(
          { error: "Missing or invalid lead context for reply drafting." },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      const parsedProfile = parseFallbackProfile(body.profile);
      if (!parsedProfile) {
        return NextResponse.json(
          { error: "Missing or invalid product profile context." },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      resolvedLead = parsedLead.lead;
      resolvedProfile = parsedProfile;
    }

    if (!isPro && tone !== "helpful_peer") {
      return NextResponse.json(
        {
          error:
            "Upgrade to Pro ($29/mo) to unlock Founder Story, Soft Mention, and AI Citation tones.",
          code: "PRO_TONE_REQUIRED",
          freeRepliesRemaining: remaining,
        },
        { status: 402, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!isPro && usedCount >= MAX_FREE_REPLIES) {
      return NextResponse.json(
        {
          error:
            "You have used your 1 free Reply Studio draft. Upgrade to Pro ($29/mo) for unlimited drafts across all leads.",
          code: "FREE_LIMIT_REACHED",
          freeRepliesRemaining: 0,
        },
        { status: 402, headers: { "Cache-Control": "no-store" } }
      );
    }

    const valueOnly = body.valueOnly === true;
    const includeLink = valueOnly
      ? false
      : typeof body.includeLink === "boolean"
        ? body.includeLink
        : defaultIncludeLinkForPlatform(resolvedLead.platform);
    const customAngle =
      typeof body.customAngle === "string" && body.customAngle.trim()
        ? body.customAngle.trim().slice(0, 160)
        : null;

    const hydrated = await hydrateThreadContext(
      resolvedLead.platform,
      resolvedLead.url
    );

    const generated = await generateRuleSafeReply({
      profile: resolvedProfile,
      lead: resolvedLead,
      tone,
      threadContext: hydrated?.text ?? null,
      includeLink,
      valueOnly,
      customAngle,
      brandVoice: isPro ? brandVoice : null,
      trace: {
        traceId: crypto.randomUUID(),
        sessionId:
          typeof body.scanId === "string" &&
          /^[A-Za-z0-9\-_~.@()!':|]{1,128}$/.test(body.scanId.trim())
            ? body.scanId.trim()
            : null,
        distinctId: user?.id,
      },
    });

    const nextUsed = isPro ? 0 : usedCount + 1;
    const nextRemaining = isPro
      ? null
      : Math.max(0, MAX_FREE_REPLIES - nextUsed);

    if (!isPro) {
      incrementIpUsedCount(ip, nextUsed);
    }

    const payload: ReplyDraftResponse = {
      draftId: crypto.randomUUID(),
      leadId: resolvedLead.id,
      tone,
      platform: resolvedLead.platform,
      replyText: generated.replyText,
      wordCount: generated.wordCount,
      charCount: generated.charCount,
      safetyChecks: generated.safetyChecks,
      safetyPassed: generated.safetyPassed,
      provider: generated.provider,
      threadContextUsed: generated.threadContextUsed,
      threadReplyCount: hydrated ? hydrated.replyCount : null,
      includeLink: generated.includeLink,
      valueOnly: generated.valueOnly,
      customAngleApplied: generated.customAngleApplied,
      freeRepliesRemaining: nextRemaining,
      isPro,
    };

    const response = NextResponse.json(payload, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });

    if (!isPro) {
      const isHttps =
        request.headers.get("x-forwarded-proto") === "https" ||
        request.url.startsWith("https://");
      response.cookies.set(FREE_REPLY_COOKIE, String(nextUsed), {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 604_800,
        secure: isHttps,
      });
    }

    return response;
  } catch {
    return NextResponse.json(
      {
        error: "Unable to generate a rule-safe reply right now. Please try again.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
