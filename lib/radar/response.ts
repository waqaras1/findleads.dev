import type { CachedScanRecord } from "@/lib/radar/cache";
import { applyServerPaywall } from "@/lib/radar/redact";
import type { Platform, ScanResponse } from "@/lib/radar/types";

export function buildScanResponse(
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
