import type {
  MarketBrief,
  ProductProfile,
  ScanSourcesUsed,
  ScoredLead,
  TimeWindow,
} from "./types.ts";

const MAX_CACHE_ENTRIES = 100;
const CACHE_TTL_MS = 15 * 60 * 1_000;

export interface CachedScanRecord {
  scanId: string;
  userId?: string | null;
  scannedAt: string;
  durationMs: number;
  timeWindow?: TimeWindow;
  excludeKeywords?: string[];
  marketBrief?: MarketBrief | null;
  profile: Omit<ProductProfile, "queries">;
  sourcesUsed: ScanSourcesUsed;
  scoredLeads: ScoredLead[];
  expiresAt: number;
}

interface GlobalRadarCache {
  byId: Map<string, CachedScanRecord>;
  hostToId: Map<string, string>;
}

const globalForRadar = globalThis as typeof globalThis & {
  __findLeadsScanCache?: GlobalRadarCache;
};

function getCacheStore(): GlobalRadarCache {
  if (!globalForRadar.__findLeadsScanCache) {
    globalForRadar.__findLeadsScanCache = {
      byId: new Map(),
      hostToId: new Map(),
    };
  }
  return globalForRadar.__findLeadsScanCache;
}

export function buildHostCacheKey(
  host: string,
  timeWindow: TimeWindow = "30d",
  excludeKeywords: readonly string[] = [],
  customCompetitors: readonly string[] = []
): string {
  const cleanHost = host.trim().toLowerCase();
  const cleanExclude = [...excludeKeywords]
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join(",");
  const cleanCompetitors = [...customCompetitors]
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .sort()
    .join(",");

  return `${cleanHost}::${timeWindow}::${cleanExclude}::${cleanCompetitors}`;
}

function getRecordHostKey(record: {
  profile: { host: string };
  timeWindow?: TimeWindow;
  excludeKeywords?: string[];
}): string {
  return buildHostCacheKey(
    record.profile.host,
    record.timeWindow ?? "30d",
    record.excludeKeywords ?? []
  );
}

function pruneExpired(store: GlobalRadarCache, now: number) {
  for (const [id, entry] of store.byId.entries()) {
    if (entry.expiresAt <= now) {
      store.byId.delete(id);
      const hostKey = getRecordHostKey(entry);
      if (store.hostToId.get(hostKey) === id) {
        store.hostToId.delete(hostKey);
      }
    }
  }
}

export function getCachedScanById(scanId: string): CachedScanRecord | null {
  const store = getCacheStore();
  const now = Date.now();
  const entry = store.byId.get(scanId);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    pruneExpired(store, now);
    return null;
  }
  return entry;
}

export function getCachedScanByHost(
  host: string,
  timeWindow: TimeWindow = "30d",
  excludeKeywords: readonly string[] = [],
  customCompetitors: readonly string[] = []
): CachedScanRecord | null {
  const store = getCacheStore();
  const key = buildHostCacheKey(
    host,
    timeWindow,
    excludeKeywords,
    customCompetitors
  );
  const scanId = store.hostToId.get(key);
  if (!scanId) return null;
  return getCachedScanById(scanId);
}

export function setCachedScan(
  record: Omit<CachedScanRecord, "expiresAt">
): CachedScanRecord {
  const store = getCacheStore();
  const now = Date.now();
  pruneExpired(store, now);

  while (store.byId.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = store.byId.keys().next().value;
    if (!oldestKey) break;
    const removed = store.byId.get(oldestKey);
    store.byId.delete(oldestKey);
    if (removed) {
      const removedHostKey = getRecordHostKey(removed);
      if (store.hostToId.get(removedHostKey) === oldestKey) {
        store.hostToId.delete(removedHostKey);
      }
    }
  }

  const fullRecord: CachedScanRecord = {
    ...record,
    expiresAt: now + CACHE_TTL_MS,
  };

  store.byId.set(fullRecord.scanId, fullRecord);
  store.hostToId.set(getRecordHostKey(fullRecord), fullRecord.scanId);
  return fullRecord;
}

export function claimCachedScanUser(scanId: string, userId: string): boolean {
  const store = getCacheStore();
  const entry = getCachedScanById(scanId);
  if (!entry) return false;
  if (!entry.userId) {
    entry.userId = userId;
    store.byId.set(scanId, entry);
  }
  return entry.userId === userId;
}

export function listCachedScansForUser(userId: string): CachedScanRecord[] {
  const store = getCacheStore();
  const now = Date.now();
  pruneExpired(store, now);

  const owned: CachedScanRecord[] = [];
  for (const entry of store.byId.values()) {
    if (entry.userId === userId) {
      owned.push(entry);
    }
  }

  return owned.sort(
    (a, b) => Date.parse(b.scannedAt) - Date.parse(a.scannedAt)
  );
}
