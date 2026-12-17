import type { ProductProfile, ScoredLead } from "@/lib/radar/types";

const MAX_CACHE_ENTRIES = 100;
const CACHE_TTL_MS = 15 * 60 * 1_000;

export interface CachedScanRecord {
  scanId: string;
  scannedAt: string;
  durationMs: number;
  profile: Omit<ProductProfile, "queries">;
  sourcesUsed: {
    serper: boolean;
    hnAlgolia: boolean;
    llm: "gemini" | "openai" | "heuristic";
  };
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

function pruneExpired(store: GlobalRadarCache, now: number) {
  for (const [id, entry] of store.byId.entries()) {
    if (entry.expiresAt <= now) {
      store.byId.delete(id);
      if (store.hostToId.get(entry.profile.host) === id) {
        store.hostToId.delete(entry.profile.host);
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

export function getCachedScanByHost(host: string): CachedScanRecord | null {
  const store = getCacheStore();
  const scanId = store.hostToId.get(host.toLowerCase());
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
    if (removed && store.hostToId.get(removed.profile.host) === oldestKey) {
      store.hostToId.delete(removed.profile.host);
    }
  }

  const fullRecord: CachedScanRecord = {
    ...record,
    expiresAt: now + CACHE_TTL_MS,
  };

  store.byId.set(fullRecord.scanId, fullRecord);
  store.hostToId.set(fullRecord.profile.host.toLowerCase(), fullRecord.scanId);
  return fullRecord;
}
