import {
  type CachedScanRecord,
  claimCachedScanUser,
  getCachedScanById,
  listCachedScansForUser,
  setCachedScan,
} from "@/lib/radar/cache";
import {
  ALL_PLATFORMS,
  isPlatform,
  type MarketBrief,
  type Platform,
  type ProductProfile,
  type ScanSourcesUsed,
  type ScoredLead,
  type TimeWindow,
} from "@/lib/radar/types";
import { createServiceRoleClient } from "@/lib/supabase/server";

export interface RecentScanSummary {
  scanId: string;
  host: string;
  productName: string;
  totalFound: number;
  byPlatform: Record<Platform, number>;
  createdAt: string;
}

interface PersistedSourcesMeta extends Partial<ScanSourcesUsed> {
  timeWindow?: TimeWindow;
  excludeKeywords?: string[];
  marketBrief?: MarketBrief | null;
}

interface PersistedScanRow {
  id: string;
  user_id?: string | null;
  host: string;
  product_url: string;
  profile_json: Omit<ProductProfile, "queries">;
  leads_json: ScoredLead[];
  sources_json: PersistedSourcesMeta;
  duration_ms: number;
  created_at: string;
}

function summarizePlatformCounts(leads: Array<{ platform?: string }>): {
  totalFound: number;
  byPlatform: Record<Platform, number>;
} {
  const byPlatform = Object.fromEntries(
    ALL_PLATFORMS.map((platform) => [platform, 0])
  ) as Record<Platform, number>;

  let totalFound = 0;
  for (const lead of leads) {
    if (isPlatform(lead.platform)) {
      byPlatform[lead.platform] += 1;
      totalFound += 1;
    }
  }

  return { totalFound, byPlatform };
}

export async function saveCompletedScan(
  record: Omit<CachedScanRecord, "expiresAt" | "userId">,
  userId?: string | null
): Promise<CachedScanRecord> {
  const cached = setCachedScan({
    ...record,
    userId: userId ?? null,
  });

  try {
    const admin = createServiceRoleClient();
    if (admin) {
      const sourcesWithMeta: PersistedSourcesMeta = {
        ...record.sourcesUsed,
        timeWindow: record.timeWindow ?? "30d",
        excludeKeywords: record.excludeKeywords ?? [],
        marketBrief: record.marketBrief ?? null,
      };
      await admin.from("scans").upsert(
        {
          id: record.scanId,
          user_id: userId ?? null,
          host: record.profile.host,
          product_url: record.profile.url,
          profile_json: record.profile,
          leads_json: record.scoredLeads,
          sources_json: sourcesWithMeta,
          duration_ms: record.durationMs,
          created_at: record.scannedAt,
        },
        { onConflict: "id" }
      );
    }
  } catch {
    // Non-blocking fail-safe: in-memory cache still serves the active scan
  }

  return cached;
}

export async function claimScanForUser(
  scanId: string,
  userId: string
): Promise<void> {
  if (!scanId || !userId) return;

  claimCachedScanUser(scanId, userId);

  try {
    const admin = createServiceRoleClient();
    if (!admin) return;

    await admin
      .from("scans")
      .update({ user_id: userId })
      .eq("id", scanId)
      .is("user_id", null);
  } catch {
    // Non-blocking fail-safe
  }
}

export async function loadCompletedScan(
  scanId: string
): Promise<CachedScanRecord | null> {
  const memoryHit = getCachedScanById(scanId);
  if (memoryHit) return memoryHit;

  try {
    const admin = createServiceRoleClient();
    if (!admin) return null;

    const { data, error } = await admin
      .from("scans")
      .select(
        "id, user_id, host, product_url, profile_json, leads_json, sources_json, duration_ms, created_at"
      )
      .eq("id", scanId)
      .maybeSingle();

    if (error || !data) return null;
    const row = data as unknown as PersistedScanRow;

    if (!Array.isArray(row.leads_json) || !row.profile_json) {
      return null;
    }

    const rawProfile = row.profile_json as Partial<Omit<ProductProfile, "queries">>;
    const normalizedProfile: Omit<ProductProfile, "queries"> = {
      url: rawProfile.url ?? row.product_url,
      host: rawProfile.host ?? row.host,
      productName: rawProfile.productName ?? row.host,
      oneLiner: rawProfile.oneLiner ?? "",
      category: rawProfile.category ?? "",
      competitors: Array.isArray(rawProfile.competitors)
        ? rawProfile.competitors
        : [],
      painKeywords: Array.isArray(rawProfile.painKeywords)
        ? rawProfile.painKeywords
        : [],
      isTechnical: Boolean(rawProfile.isTechnical),
      scanMode: rawProfile.scanMode === "competitor" ? "competitor" : "url",
      targetIcp: rawProfile.targetIcp ?? null,
      pricingSignal: rawProfile.pricingSignal ?? null,
      differentiators: Array.isArray(rawProfile.differentiators)
        ? rawProfile.differentiators
        : undefined,
      pagesAnalyzed: Array.isArray(rawProfile.pagesAnalyzed)
        ? rawProfile.pagesAnalyzed
        : undefined,
    };

    const normalizedSources: ScanSourcesUsed = {
      serper: Boolean(row.sources_json?.serper),
      hnAlgolia: row.sources_json?.hnAlgolia ?? true,
      stackExchange: Boolean(row.sources_json?.stackExchange),
      jinaFallback: Boolean(row.sources_json?.jinaFallback),
      exaNeural: Boolean(row.sources_json?.exaNeural),
      nativeReddit: Boolean(row.sources_json?.nativeReddit),
      nativeX: Boolean(row.sources_json?.nativeX),
      nativeLinkedIn: Boolean(row.sources_json?.nativeLinkedIn),
      voyageRerank: Boolean(row.sources_json?.voyageRerank),
      llm: row.sources_json?.llm ?? "heuristic",
    };

    const rawWindow = row.sources_json?.timeWindow;
    const normalizedWindow: TimeWindow =
      rawWindow === "7d" || rawWindow === "evergreen" ? rawWindow : "30d";
    const normalizedExclude = Array.isArray(row.sources_json?.excludeKeywords)
      ? row.sources_json.excludeKeywords.filter(
          (item): item is string => typeof item === "string"
        )
      : [];
    const normalizedBrief = row.sources_json?.marketBrief ?? null;

    const normalizedLeads: ScoredLead[] = row.leads_json.map((lead) => ({
      ...lead,
      ranksOnGoogle: Boolean(lead.ranksOnGoogle),
      geoCandidate: Boolean(lead.geoCandidate),
      geoReason: lead.geoReason ?? null,
      fitScore: typeof lead.fitScore === "number" ? lead.fitScore : lead.score,
      urgencyScore:
        typeof lead.urgencyScore === "number" ? lead.urgencyScore : lead.score,
      buyerStage: lead.buyerStage ?? "Comparing Options",
      replyAngle: lead.replyAngle ?? null,
      supportingQuote: lead.supportingQuote ?? null,
      authorHeadline: lead.authorHeadline ?? null,
      authorFollowers:
        typeof lead.authorFollowers === "number" ? lead.authorFollowers : null,
      engagementCount:
        typeof lead.engagementCount === "number" ? lead.engagementCount : null,
      isNew: lead.isNew,
    }));

    return setCachedScan({
      scanId: row.id,
      userId: row.user_id ?? null,
      scannedAt: row.created_at,
      durationMs: row.duration_ms ?? 0,
      timeWindow: normalizedWindow,
      excludeKeywords: normalizedExclude,
      marketBrief: normalizedBrief,
      profile: normalizedProfile,
      sourcesUsed: normalizedSources,
      scoredLeads: normalizedLeads,
    });
  } catch {
    return null;
  }
}

export function normalizeLeadUrlForDiff(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const pathname = parsed.pathname.replace(/\/+$/, "");
    return `${host}${pathname}${parsed.search}`.toLowerCase();
  } catch {
    return trimmed.toLowerCase();
  }
}

export async function getLatestLeadUrlsForHost(
  userId: string,
  host: string
): Promise<Set<string>> {
  const urls = new Set<string>();
  const normalizedHost = host.trim().toLowerCase();
  if (!userId || !normalizedHost) return urls;

  try {
    const admin = createServiceRoleClient();
    if (admin) {
      const { data, error } = await admin
        .from("scans")
        .select("leads_json")
        .eq("user_id", userId)
        .eq("host", normalizedHost)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!error && data && Array.isArray((data as { leads_json?: unknown }).leads_json)) {
        for (const lead of (data as { leads_json: Array<{ url?: string }> }).leads_json) {
          if (typeof lead?.url === "string" && lead.url.trim()) {
            urls.add(normalizeLeadUrlForDiff(lead.url));
          }
        }
        return urls;
      }
    }
  } catch {
    // Fall back to in-memory cache
  }

  for (const cached of listCachedScansForUser(userId)) {
    if (cached.profile.host.toLowerCase() === normalizedHost) {
      for (const lead of cached.scoredLeads) {
        if (lead.url) {
          urls.add(normalizeLeadUrlForDiff(lead.url));
        }
      }
      break;
    }
  }

  return urls;
}

export async function listRecentScansForUser(
  userId: string,
  limit = 15
): Promise<RecentScanSummary[]> {
  if (!userId) return [];

  const summaryById = new Map<string, RecentScanSummary>();

  try {
    const admin = createServiceRoleClient();
    if (admin) {
      const { data, error } = await admin
        .from("scans")
        .select("id, host, profile_json, leads_json, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (!error && Array.isArray(data)) {
        for (const item of data as unknown as PersistedScanRow[]) {
          const leads = Array.isArray(item.leads_json) ? item.leads_json : [];
          const { totalFound, byPlatform } = summarizePlatformCounts(leads);
          summaryById.set(item.id, {
            scanId: item.id,
            host: item.host,
            productName: item.profile_json?.productName || item.host,
            totalFound,
            byPlatform,
            createdAt: item.created_at,
          });
        }
      }
    }
  } catch {
    // Fall back to in-memory cache entries when Postgres is unavailable
  }

  for (const cached of listCachedScansForUser(userId)) {
    if (!summaryById.has(cached.scanId)) {
      const { totalFound, byPlatform } = summarizePlatformCounts(
        cached.scoredLeads
      );
      summaryById.set(cached.scanId, {
        scanId: cached.scanId,
        host: cached.profile.host,
        productName: cached.profile.productName || cached.profile.host,
        totalFound,
        byPlatform,
        createdAt: cached.scannedAt,
      });
    }
  }

  return Array.from(summaryById.values())
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
    .slice(0, limit);
}
