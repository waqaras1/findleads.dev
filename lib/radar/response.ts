import type { CachedScanRecord } from "@/lib/radar/cache";
import { applyServerPaywall } from "@/lib/radar/redact";
import { ALL_PLATFORMS, type Platform, type ScanResponse } from "@/lib/radar/types";

export function buildScanResponse(
  record: CachedScanRecord,
  isPro: boolean
): ScanResponse {
  const publicLeads = applyServerPaywall(record.scoredLeads, isPro, 3);
  const byPlatform = Object.fromEntries(
    ALL_PLATFORMS.map((platform) => [platform, 0])
  ) as Record<Platform, number>;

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
