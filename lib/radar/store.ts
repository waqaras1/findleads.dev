import {
  type CachedScanRecord,
  claimCachedScanUser,
  getCachedScanById,
  listCachedScansForUser,
  setCachedScan,
} from "@/lib/radar/cache";
import type { Platform, ProductProfile, ScoredLead } from "@/lib/radar/types";
import { createServiceRoleClient } from "@/lib/supabase/server";

export interface RecentScanSummary {
  scanId: string;
  host: string;
  productName: string;
  totalFound: number;
  byPlatform: Record<Platform, number>;
  createdAt: string;
}

interface PersistedScanRow {
  id: string;
  user_id?: string | null;
  host: string;
  product_url: string;
  profile_json: Omit<ProductProfile, "queries">;
  leads_json: ScoredLead[];
  sources_json: {
    serper: boolean;
    hnAlgolia: boolean;
    llm: "gemini" | "openai" | "heuristic";
  };
  duration_ms: number;
  created_at: string;
}

function summarizePlatformCounts(leads: Array<{ platform?: string }>): {
  totalFound: number;
  byPlatform: Record<Platform, number>;
} {
  const byPlatform: Record<Platform, number> = {
    reddit: 0,
    x: 0,
    linkedin: 0,
    hn: 0,
  };

  let totalFound = 0;
  for (const lead of leads) {
    if (
      lead.platform === "reddit" ||
      lead.platform === "x" ||
      lead.platform === "linkedin" ||
      lead.platform === "hn"
    ) {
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
      await admin.from("scans").upsert(
        {
          id: record.scanId,
          user_id: userId ?? null,
          host: record.profile.host,
          product_url: record.profile.url,
          profile_json: record.profile,
          leads_json: record.scoredLeads,
          sources_json: record.sourcesUsed,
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

    return setCachedScan({
      scanId: row.id,
      userId: row.user_id ?? null,
      scannedAt: row.created_at,
      durationMs: row.duration_ms ?? 0,
      profile: row.profile_json,
      sourcesUsed: row.sources_json ?? {
        serper: false,
        hnAlgolia: true,
        llm: "heuristic",
      },
      scoredLeads: row.leads_json,
    });
  } catch {
    return null;
  }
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
