import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  type CachedScanRecord,
  getCachedScanByHost,
  setCachedScan,
} from "@/lib/radar/cache";
import { fetchAllPlatforms } from "@/lib/radar/fetchers";
import { extractProductProfile } from "@/lib/radar/profiler";
import { applyServerPaywall } from "@/lib/radar/redact";
import { scoreCandidates } from "@/lib/radar/scorer";
import { scrapeProductPage, validateTargetUrl } from "@/lib/radar/scrape";
import type { Platform, ScanResponse } from "@/lib/radar/types";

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

async function resolveUserPlan(_request: Request): Promise<boolean> {
  void _request;
  return false;
}

function buildScanResponse(
  record: CachedScanRecord,
  isPro: boolean
): ScanResponse {
  const publicLeads = applyServerPaywall(record.scoredLeads, isPro, 3);
  const byPlatform: Record<Platform, number> = {
    reddit: 0,
    x: 0,
    linkedin: 0,
    hn: 0,
  };

  let unlockedCount = 0;
  let lockedCount = 0;

  for (const lead of publicLeads) {
    byPlatform[lead.platform] += 1;
    if (lead.locked) {
      lockedCount += 1;
    } else {
      unlockedCount += 1;
    }
  }

  return {
    scanId: record.scanId,
    scannedAt: record.scannedAt,
    durationMs: record.durationMs,
    isPro,
    profile: record.profile,
    sourcesUsed: record.sourcesUsed,
    stats: {
      totalFound: publicLeads.length,
      unlockedCount,
      lockedCount,
      byPlatform,
    },
    leads: publicLeads,
  };
}

export async function POST(request: Request) {
  let body: { url?: unknown; bypassCache?: unknown };
  try {
    body = (await request.json()) as { url?: unknown; bypassCache?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON containing a product URL." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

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
    const isPro = await resolveUserPlan(request);

    if (!bypassCache) {
      const cached = getCachedScanByHost(validated.host);
      if (cached) {
        return NextResponse.json(buildScanResponse(cached, isPro), {
          status: 200,
          headers: { "Cache-Control": "no-store" },
        });
      }
    }

    const startedAt = Date.now();
    const scraped = await scrapeProductPage(validated.url);
    const { profile, llm: profilerLlm } = await extractProductProfile(scraped);
    const { candidates, sourcesUsed: fetchSources } =
      await fetchAllPlatforms(profile);
    const { leads: scoredLeads, llmUsed: scorerLlm } = await scoreCandidates(
      candidates,
      profile
    );

    const record = setCachedScan({
      scanId: crypto.randomUUID(),
      scannedAt: new Date().toISOString(),
      durationMs: Math.max(1, Date.now() - startedAt),
      profile: {
        url: profile.url,
        host: profile.host,
        productName: profile.productName,
        oneLiner: profile.oneLiner,
        category: profile.category,
        competitors: profile.competitors,
        painKeywords: profile.painKeywords,
      },
      sourcesUsed: {
        serper: fetchSources.serper,
        hnAlgolia: fetchSources.hnAlgolia,
        llm: scorerLlm ?? profilerLlm,
      },
      scoredLeads,
    });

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
