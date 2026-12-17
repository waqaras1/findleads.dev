import {
  type CachedScanRecord,
  getCachedScanById,
  setCachedScan,
} from "@/lib/radar/cache";
import type { ProductProfile, ScoredLead } from "@/lib/radar/types";
import { createServiceRoleClient } from "@/lib/supabase/server";

interface PersistedScanRow {
  id: string;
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

export async function saveCompletedScan(
  record: Omit<CachedScanRecord, "expiresAt">,
  userId?: string | null
): Promise<CachedScanRecord> {
  const cached = setCachedScan(record);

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
        "id, host, product_url, profile_json, leads_json, sources_json, duration_ms, created_at"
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
