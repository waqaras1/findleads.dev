import crypto from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { getCachedScanByHost } from "@/lib/radar/cache";
import { getDismissedUrlsForUser } from "@/lib/radar/dismissed";
import { fetchAllPlatforms } from "@/lib/radar/fetchers";
import { sanitizeExcludeKeywords } from "@/lib/radar/filters";
import {
  buildBroaderCategoryProfile,
  buildCompetitorProfile,
  extractProductProfile,
  getDisplayCompetitors,
} from "@/lib/radar/profiler";
import { isStealthSelfPromo } from "@/lib/radar/scorer";
import { buildScanResponse } from "@/lib/radar/response";
import { scoreCandidates } from "@/lib/radar/scorer";
import { scrapeProductPage, validateTargetUrl } from "@/lib/radar/scrape";
import {
  claimScanForUser,
  getLatestLeadUrlsForHost,
  normalizeLeadUrlForDiff,
  saveCompletedScan,
} from "@/lib/radar/store";
import type {
  ProductProfile,
  ScanResponse,
  ScanStreamEvent,
  TimeWindow,
} from "@/lib/radar/types";
import { sendBuyerAlertWebhook } from "@/lib/radar/webhook";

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

function toPublicProfile(
  profile: ProductProfile
): Omit<ProductProfile, "queries"> {
  return {
    url: profile.url,
    host: profile.host,
    productName: profile.productName,
    oneLiner: profile.oneLiner,
    category: profile.category,
    isTechnical: profile.isTechnical,
    scanMode: profile.scanMode,
    targetIcp: profile.targetIcp ?? null,
    pricingSignal: profile.pricingSignal ?? null,
    differentiators: profile.differentiators ?? [],
    pagesAnalyzed: profile.pagesAnalyzed ?? [],
    competitors: profile.competitors,
    painKeywords: profile.painKeywords,
  };
}

async function executeScanPipeline(params: {
  scanMode: "url" | "competitor";
  validatedUrl: { url: string; host: string } | null;
  competitorQuery: string | null;
  cacheKeyHost: string;
  productName?: string;
  customCompetitors?: string[];
  timeWindow: TimeWindow;
  excludeKeywords: string[];
  diffAgainstPrevious: boolean;
  userId?: string;
  isPro: boolean;
  alertWebhookUrl?: string | null;
  onEvent?: (event: ScanStreamEvent) => void;
}): Promise<ScanResponse> {
  const {
    scanMode,
    validatedUrl,
    competitorQuery,
    cacheKeyHost,
    productName,
    customCompetitors,
    timeWindow,
    excludeKeywords,
    diffAgainstPrevious,
    userId,
    isPro,
    alertWebhookUrl,
    onEvent,
  } = params;

  const startedAt = Date.now();
  const scanId = crypto.randomUUID();
  const aiTrace = {
    traceId: scanId,
    sessionId: scanId,
    distinctId: userId,
  };

  onEvent?.({
    type: "stage",
    stage: scanMode === "competitor" ? "profiling" : "reading",
    message:
      scanMode === "competitor"
        ? "Profiling competitor..."
        : "Reading product pages...",
  });

  const previousUrlsPromise =
    userId && diffAgainstPrevious
      ? getLatestLeadUrlsForHost(userId, cacheKeyHost)
      : Promise.resolve(new Set<string>());

  const dismissedUrlsPromise = userId
    ? getDismissedUrlsForUser(userId)
    : Promise.resolve(undefined);

  let profile: ProductProfile;
  let profilerLlm: "gemini" | "openai" | "heuristic" = "heuristic";
  let usedJinaFallback = false;

  if (scanMode === "competitor" && competitorQuery) {
    profile = buildCompetitorProfile(
      competitorQuery,
      productName,
      customCompetitors
    );
  } else if (validatedUrl) {
    const scraped = await scrapeProductPage(validatedUrl.url);
    usedJinaFallback = scraped.usedJinaFallback;
    const extracted = await extractProductProfile(
      scraped,
      aiTrace,
      customCompetitors
    );
    profile = extracted.profile;
    profilerLlm = extracted.llm;
  } else {
    throw new Error("Invalid scan input.");
  }

  const publicProfile = toPublicProfile(profile);
  onEvent?.({
    type: "product_understood",
    profile: publicProfile,
    jinaFallback: usedJinaFallback,
  });
  onEvent?.({
    type: "stage",
    stage: "searching",
    message: "Searching 8 communities...",
  });

  const dismissedUrls = await dismissedUrlsPromise;
  const { candidates, sourcesUsed: fetchSources } = await fetchAllPlatforms(
    profile,
    {
      timeWindow,
      excludeKeywords,
      dismissedUrls,
      onPlatformComplete: (platform, count) => {
        onEvent?.({ type: "platform_done", platform, count });
      },
    }
  );

  onEvent?.({
    type: "stage",
    stage: "scoring",
    message: "Scoring buying intent...",
  });

  const [
    { leads: scoredLeads, marketBrief, llmUsed: scorerLlm },
    previousUrls,
  ] = await Promise.all([
    scoreCandidates(candidates, profile, aiTrace),
    previousUrlsPromise,
  ]);

  let finalScoredLeadsRaw = scoredLeads;
  let finalMarketBrief = marketBrief;
  let finalScorerLlm = scorerLlm;
  let finalCandidatesCount = candidates.length;

  // Zero-survival cliff guard: if discovery found threads but strict scoring
  // dropped every one, run a safe broader category pass with a slightly lower
  // threshold while keeping anti-shill/spam blocks strict.
  if (candidates.length > 0 && scoredLeads.length === 0) {
    const broaderProfile = buildBroaderCategoryProfile(profile);
    const broaderFetch = await fetchAllPlatforms(broaderProfile, {
      timeWindow,
      excludeKeywords,
      dismissedUrls,
    });
    const broaderScored = await scoreCandidates(
      broaderFetch.candidates,
      broaderProfile,
      aiTrace,
      { minScore: 4.0, relaxedPass: true }
    );
    finalCandidatesCount += broaderFetch.candidates.length;
    if (broaderScored.leads.length > 0) {
      finalScoredLeadsRaw = broaderScored.leads;
      finalMarketBrief = broaderScored.marketBrief;
      finalScorerLlm = broaderScored.llmUsed ?? finalScorerLlm;
    }
  }

  // Diagnostic breakdown for server logs (never exposed to the client).
  const nowSeconds = Math.floor(Date.now() / 1000);
  const cutoffSeconds =
    timeWindow === "7d"
      ? nowSeconds - 7 * 86_400
      : timeWindow === "30d"
        ? nowSeconds - 30 * 86_400
        : null;
  const droppedByDate =
    cutoffSeconds === null
      ? 0
      : candidates.filter(
          (c) => c.postedTimestamp !== null && c.postedTimestamp < cutoffSeconds
        ).length;
  const droppedByAntiShill = candidates.filter((c) =>
    isStealthSelfPromo(`${c.title} ${c.fullBodyPreview || c.snippet}`)
  ).length;
  const finalCount = finalScoredLeadsRaw.length;
  console.info("[scan] pipeline breakdown", {
    host: cacheKeyHost,
    mode: scanMode,
    timeWindow,
    discovered: finalCandidatesCount,
    droppedByDate,
    droppedByRelevance: Math.max(0, finalCandidatesCount - finalCount),
    droppedByAntiShill,
    finalCount,
    extractedCategory: profile.category,
    extractedCompetitors: getDisplayCompetitors(profile),
  });

  const finalScoredLeads =
    previousUrls.size > 0
      ? finalScoredLeadsRaw.map((lead) => ({
          ...lead,
          isNew: !previousUrls.has(normalizeLeadUrlForDiff(lead.url)),
        }))
      : finalScoredLeadsRaw;

  const record = await saveCompletedScan(
    {
      scanId,
      scannedAt: new Date().toISOString(),
      durationMs: Math.max(1, Date.now() - startedAt),
      timeWindow,
      excludeKeywords,
      marketBrief: finalMarketBrief,
      profile: publicProfile,
      sourcesUsed: {
        serper: fetchSources.serper,
        hnAlgolia: fetchSources.hnAlgolia,
        stackExchange: fetchSources.stackExchange,
        jinaFallback: usedJinaFallback,
        exaNeural: fetchSources.exaNeural,
        nativeReddit: fetchSources.nativeReddit,
        nativeX: fetchSources.nativeX,
        nativeLinkedIn: fetchSources.nativeLinkedIn,
        voyageRerank: fetchSources.voyageRerank,
        llm: finalScorerLlm ?? profilerLlm,
      },
      scoredLeads: finalScoredLeads,
    },
    userId
  );

  if (isPro && alertWebhookUrl && previousUrls.size > 0) {
    const freshHighIntent = finalScoredLeads
      .filter((lead) => lead.isNew && lead.score >= 8.0)
      .slice(0, 3);
    if (freshHighIntent.length > 0) {
      void Promise.allSettled(
        freshHighIntent.map((lead) =>
          sendBuyerAlertWebhook(
            alertWebhookUrl,
            [
              {
                productName: profile.productName,
                platform: lead.platform,
                community: lead.community,
                score: lead.score,
                intentType: lead.intentType,
                title: lead.title,
                snippet: lead.snippet,
                url: lead.url,
              },
            ],
            false
          )
        )
      );
    }
  }

  return buildScanResponse(record, isPro);
}

export async function POST(request: NextRequest) {
  let body: {
    mode?: unknown;
    url?: unknown;
    query?: unknown;
    productName?: unknown;
    customCompetitors?: unknown;
    timeWindow?: unknown;
    excludeKeywords?: unknown;
    diffAgainstPrevious?: unknown;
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

  const customCompetitors = Array.isArray(body.customCompetitors)
    ? body.customCompetitors
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 5)
    : undefined;
  const timeWindow: TimeWindow =
    body.timeWindow === "7d" || body.timeWindow === "evergreen"
      ? body.timeWindow
      : "30d";
  const excludeKeywords = sanitizeExcludeKeywords(body.excludeKeywords);
  const diffAgainstPrevious =
    body.diffAgainstPrevious === true || body.bypassCache === true;
  const bypassCache =
    body.bypassCache === true ||
    body.diffAgainstPrevious === true ||
    Boolean(customCompetitors && customCompetitors.length > 0);
  const wantsStream =
    request.nextUrl.searchParams.get("stream") === "1" ||
    (request.headers.get("accept") ?? "").includes("application/x-ndjson");
  const customProductName =
    typeof body.productName === "string" ? body.productName : undefined;

  if (wantsStream) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let closed = false;
        const sendEvent = (event: ScanStreamEvent) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
          } catch {
            closed = true;
          }
        };

        try {
          const userCtx = await getCurrentUserContext();
          const isPro = userCtx.isPro;

          if (!bypassCache) {
            const cached = getCachedScanByHost(
              cacheKeyHost,
              timeWindow,
              excludeKeywords,
              customCompetitors
            );
            if (
              cached &&
              cached.profile.scanMode === scanMode &&
              (!userCtx.user ||
                !cached.userId ||
                cached.userId === userCtx.user.id)
            ) {
              if (userCtx.user && !cached.userId) {
                await claimScanForUser(cached.scanId, userCtx.user.id);
              }
              const responsePayload = buildScanResponse(cached, isPro);
              sendEvent({
                type: "product_understood",
                profile: responsePayload.profile,
                jinaFallback: responsePayload.sourcesUsed.jinaFallback,
              });
              sendEvent({ type: "complete", data: responsePayload });
              return;
            }
          }

          const scanResponse = await executeScanPipeline({
            scanMode,
            validatedUrl,
            competitorQuery,
            cacheKeyHost,
            productName: customProductName,
            customCompetitors,
            timeWindow,
            excludeKeywords,
            diffAgainstPrevious,
            userId: userCtx.user?.id,
            isPro,
            alertWebhookUrl: userCtx.alertWebhookUrl,
            onEvent: sendEvent,
          });
          sendEvent({ type: "complete", data: scanResponse });
        } catch {
          sendEvent({
            type: "error",
            error:
              "Unable to complete the live intent scan right now. Please try again.",
          });
        } finally {
          if (!closed) {
            closed = true;
            try {
              controller.close();
            } catch {
              // Stream already closed by client abort
            }
          }
        }
      },
    });

    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  try {
    const userCtx = await getCurrentUserContext();
    const isPro = userCtx.isPro;

    if (!bypassCache) {
      const cached = getCachedScanByHost(
        cacheKeyHost,
        timeWindow,
        excludeKeywords,
        customCompetitors
      );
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

    const scanResponse = await executeScanPipeline({
      scanMode,
      validatedUrl,
      competitorQuery,
      cacheKeyHost,
      productName: customProductName,
      customCompetitors,
      timeWindow,
      excludeKeywords,
      diffAgainstPrevious,
      userId: userCtx.user?.id,
      isPro,
      alertWebhookUrl: userCtx.alertWebhookUrl,
    });

    return NextResponse.json(scanResponse, {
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
