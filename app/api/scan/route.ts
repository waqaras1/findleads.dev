import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { getCachedScanByHost } from "@/lib/radar/cache";
import { fetchAllPlatforms } from "@/lib/radar/fetchers";
import {
  buildCompetitorProfile,
  extractProductProfile,
} from "@/lib/radar/profiler";
import { buildScanResponse } from "@/lib/radar/response";
import { scoreCandidates } from "@/lib/radar/scorer";
import { scrapeProductPage, validateTargetUrl } from "@/lib/radar/scrape";
import { claimScanForUser, saveCompletedScan } from "@/lib/radar/store";
import type { ProductProfile } from "@/lib/radar/types";

export const dynamic = "force-dynamic";

const RATE_LIMIT_MAX_SCANS = 20;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1_000;
const MAX_TRACKED_IPS = 1_000;

const globalForRateLimit = globalThis as typeof globalThis & {
  __findLeadsRateLimit?: Map<string, number[]>;
};

function getRateLimitMap(): Map<string, number[]> {
  if (!globalForRateLimit.__findLeadsRateLimit) {
    globalForRateLimit.__findLeadsRateLimit = new Map();
  }
  return globalForRateLimit.__findLeadsRateLimit;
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

function checkAndRecordRateLimit(ip: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const store = getRateLimitMap();
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;

  if (store.size > MAX_TRACKED_IPS) {
    for (const [key, stamps] of store.entries()) {
      const fresh = stamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) {
        store.delete(key);
      } else {
        store.set(key, fresh);
      }
    }
  }

  const recent = (store.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_LIMIT_MAX_SCANS) {
    const oldest = recent[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + RATE_LIMIT_WINDOW_MS - now) / 1000)
    );
    store.set(ip, recent);
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(now);
  store.set(ip, recent);
  return { allowed: true, retryAfterSeconds: 0 };
}

export async function POST(request: Request) {
  let body: {
    mode?: unknown;
    url?: unknown;
    query?: unknown;
    productName?: unknown;
    bypassCache?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const scanMode: "url" | "competitor" =
    body.mode === "competitor" ? "competitor" : "url";

  if (body.mode !== undefined && body.mode !== "url" && body.mode !== "competitor") {
    return NextResponse.json(
      { error: "Unsupported scan mode." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  let validatedUrl: { url: string; host: string } | null = null;
  let competitorQuery: string | null = null;
  let cacheKeyHost = "";

  if (scanMode === "competitor") {
    if (typeof body.query !== "string" || body.query.trim().length < 2) {
      return NextResponse.json(
        { error: "Enter a competitor or keyword (at least 2 characters)." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    competitorQuery = body.query.trim().slice(0, 80);
    const slug = competitorQuery
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    cacheKeyHost = slug || "competitor";
  } else {
    if (typeof body?.url !== "string") {
      return NextResponse.json(
        { error: "Missing required 'url' string field." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const validated = validateTargetUrl(body.url);
    if (!validated.ok) {
      return NextResponse.json(
        { error: validated.message },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    validatedUrl = { url: validated.url, host: validated.host };
    cacheKeyHost = validated.host;
  }

  const ip = getClientIp(request);
  const rateLimit = checkAndRecordRateLimit(ip);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error:
          "Scan limit reached (20 scans per 15 minutes). Please wait before scanning again.",
      },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      }
    );
  }

  const bypassCache = body.bypassCache === true;

  try {
    const userCtx = await getCurrentUserContext();
    const isPro = userCtx.isPro;

    if (!bypassCache) {
      const cached = getCachedScanByHost(cacheKeyHost);
      if (
        cached &&
        cached.profile.scanMode === scanMode &&
        (!userCtx.user || !cached.userId || cached.userId === userCtx.user.id)
      ) {
        if (userCtx.user && !cached.userId) {
          await claimScanForUser(cached.scanId, userCtx.user.id);
        }
        return NextResponse.json(buildScanResponse(cached, isPro), {
          status: 200,
          headers: { "Cache-Control": "no-store" },
        });
      }
    }

    const startedAt = Date.now();
    const scanId = crypto.randomUUID();
    const aiTrace = {
      traceId: scanId,
      sessionId: scanId,
      distinctId: userCtx.user?.id,
    };

    let profile: ProductProfile;
    let profilerLlm: "gemini" | "openai" | "heuristic" = "heuristic";
    let usedJinaFallback = false;

    if (scanMode === "competitor" && competitorQuery) {
      profile = buildCompetitorProfile(
        competitorQuery,
        typeof body.productName === "string" ? body.productName : undefined
      );
    } else if (validatedUrl) {
      const scraped = await scrapeProductPage(validatedUrl.url);
      usedJinaFallback = scraped.usedJinaFallback;
      const extracted = await extractProductProfile(scraped, aiTrace);
      profile = extracted.profile;
      profilerLlm = extracted.llm;
    } else {
      return NextResponse.json(
        { error: "Invalid scan input." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { candidates, sourcesUsed: fetchSources } =
      await fetchAllPlatforms(profile);
    const { leads: scoredLeads, llmUsed: scorerLlm } = await scoreCandidates(
      candidates,
      profile,
      aiTrace
    );

    const record = await saveCompletedScan(
      {
        scanId,
        scannedAt: new Date().toISOString(),
        durationMs: Math.max(1, Date.now() - startedAt),
        profile: {
          url: profile.url,
          host: profile.host,
          productName: profile.productName,
          oneLiner: profile.oneLiner,
          category: profile.category,
          isTechnical: profile.isTechnical,
          scanMode: profile.scanMode,
          competitors: profile.competitors,
          painKeywords: profile.painKeywords,
        },
        sourcesUsed: {
          serper: fetchSources.serper,
          hnAlgolia: fetchSources.hnAlgolia,
          stackExchange: fetchSources.stackExchange,
          jinaFallback: usedJinaFallback,
          llm: scorerLlm ?? profilerLlm,
        },
        scoredLeads,
      },
      userCtx.user?.id
    );

    return NextResponse.json(buildScanResponse(record, isPro), {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      {
        error:
          "Unable to complete the live intent scan right now. Please try again.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
