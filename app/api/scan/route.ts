import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { getCachedScanByHost } from "@/lib/radar/cache";
import { fetchAllPlatforms } from "@/lib/radar/fetchers";
import { extractProductProfile } from "@/lib/radar/profiler";
import { buildScanResponse } from "@/lib/radar/response";
import { scoreCandidates } from "@/lib/radar/scorer";
import { scrapeProductPage, validateTargetUrl } from "@/lib/radar/scrape";
import { claimScanForUser, saveCompletedScan } from "@/lib/radar/store";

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
    const userCtx = await getCurrentUserContext();
    const isPro = userCtx.isPro;

    if (!bypassCache) {
      const cached = getCachedScanByHost(validated.host);
      if (cached && (!userCtx.user || !cached.userId || cached.userId === userCtx.user.id)) {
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
    // One scan is one AI trace; its id doubles as the session id that later
    // reply drafts for this scan join.
    const scanId = crypto.randomUUID();
    const aiTrace = {
      traceId: scanId,
      sessionId: scanId,
      distinctId: userCtx.user?.id,
    };
    const scraped = await scrapeProductPage(validated.url);
    const { profile, llm: profilerLlm } = await extractProductProfile(
      scraped,
      aiTrace
    );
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
          competitors: profile.competitors,
          painKeywords: profile.painKeywords,
        },
        sourcesUsed: {
          serper: fetchSources.serper,
          hnAlgolia: fetchSources.hnAlgolia,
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
