import crypto from "node:crypto";
import { createServiceRoleClient } from "../supabase/server.ts";
import type {
  BestEmailSummaryStatus,
  DossierHistoryRecord,
  LeadDossier,
  ResearchChatMessage,
} from "./types.ts";

import {
  cleanAndDeduplicateDossiers,
  isDossierIdentityCompatible,
  isDossierRecordIdentityConsistent,
  isSupportedDossierSchemaVersion,
  sanitizeDossierAttributionRecord,
  sanitizeDossierEmailAttribution,
  validateDossierCacheCandidate,
} from "./utils.ts";
export { cleanAndDeduplicateDossiers };

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const DOSSIER_SCHEMA_VERSION = 9;
const SUPPORTED_SCHEMA_VERSIONS = new Set([9]);
const MAX_MEMORY_DOSSIERS = 150;

const globalForDossiers = globalThis as typeof globalThis & {
  __findLeadsDossierStore?: Map<string, { userId: string; record: DossierHistoryRecord }>;
};

function getMemoryStore(): Map<
  string,
  { userId: string; record: DossierHistoryRecord }
> {
  if (!globalForDossiers.__findLeadsDossierStore) {
    globalForDossiers.__findLeadsDossierStore = new Map();
  }
  return globalForDossiers.__findLeadsDossierStore;
}

function summarizeEmailStatus(dossier: LeadDossier): BestEmailSummaryStatus {
  const best = dossier.bestEmail;
  if (!best || best.status === "invalid") return "not_found";
  return best.status;
}

interface LeadDossierRow {
  id: string;
  user_id: string;
  cache_key: string;
  input_query: string;
  full_name: string | null;
  headline: string | null;
  company_name: string | null;
  company_domain: string | null;
  location: string | null;
  summary: string | null;
  best_email: string | null;
  best_email_status: BestEmailSummaryStatus;
  dossier_json: {
    schemaVersion?: number;
    dossier?: LeadDossier;
    messages?: ResearchChatMessage[];
  };
  created_at: string;
  updated_at: string;
}

function mapDossierRow(row: LeadDossierRow): DossierHistoryRecord {
  const storedDossier = row.dossier_json?.dossier;
  const fallbackDossier: LeadDossier = {
    id: row.id,
    cacheKey: row.cache_key,
    fullName: row.full_name,
    headline: row.headline,
    companyName: row.company_name,
    companyDomain: row.company_domain,
    location: row.location,
    bioSummary: row.summary ?? "",
    emails: [],
    bestEmail: null,
    socials: {},
    recentSignals: [],
    outreachHooks: [],
    sources: [],
    updatedAt: row.updated_at,
  };

  return {
    id: row.id,
    cacheKey: row.cache_key,
    inputQuery: row.input_query,
    fullName: row.full_name,
    headline: row.headline,
    companyName: row.company_name,
    companyDomain: row.company_domain,
    location: row.location,
    summary: row.summary,
    bestEmail: row.best_email,
    bestEmailStatus: row.best_email_status,
    dossier: storedDossier ? { ...storedDossier, id: row.id } : fallbackDossier,
    messages: Array.isArray(row.dossier_json?.messages)
      ? row.dossier_json.messages
      : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function putInMemoryStore(userId: string, record: DossierHistoryRecord): void {
  const store = getMemoryStore();
  if (store.size >= MAX_MEMORY_DOSSIERS) {
    const oldest = store.keys().next().value;
    if (oldest) store.delete(oldest);
  }
  store.set(`${userId}:${record.id}`, { userId, record });
}

export async function listDossiersForUser(
  userId: string,
  limit = 25
): Promise<DossierHistoryRecord[]> {
  if (!userId) return [];

  const admin = createServiceRoleClient();
  if (admin) {
    try {
      const { data, error } = await admin
        .from("lead_dossiers")
        .select("*")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .limit(Math.max(limit * 2, 40));

      if (!error && Array.isArray(data)) {
        const mapped = cleanAndDeduplicateDossiers(
          (data as unknown as LeadDossierRow[])
            .map(mapDossierRow)
            .filter(isDossierRecordIdentityConsistent)
        )
          .map(sanitizeDossierAttributionRecord)
          .slice(0, limit);
        for (const rec of mapped) {
          putInMemoryStore(userId, rec);
        }
        return mapped;
      }
    } catch {
      // Fallback safely to in-memory cache
    }
  }

  return cleanAndDeduplicateDossiers(
    [...getMemoryStore().values()]
      .filter((entry) => entry.userId === userId)
      .map((entry) => entry.record)
      .filter(isDossierRecordIdentityConsistent)
  )
    .map(sanitizeDossierAttributionRecord)
    .slice(0, limit);
}

export async function getDossierById(
  userId: string,
  id: string
): Promise<DossierHistoryRecord | null> {
  if (!userId || !id) return null;

  const memHit = getMemoryStore().get(`${userId}:${id}`);
  if (memHit) {
    if (!isDossierRecordIdentityConsistent(memHit.record)) return null;
    const safeRecord = sanitizeDossierAttributionRecord(memHit.record);
    if (safeRecord !== memHit.record) {
      putInMemoryStore(userId, safeRecord);
    }
    return safeRecord;
  }

  const admin = createServiceRoleClient();
  if (admin) {
    try {
      const { data, error } = await admin
        .from("lead_dossiers")
        .select("*")
        .eq("user_id", userId)
        .eq("id", id)
        .maybeSingle();

      if (!error && data) {
        const row = data as unknown as LeadDossierRow;
        const storedSchema = row.dossier_json?.schemaVersion;
        if (
          storedSchema !== undefined &&
          !isSupportedDossierSchemaVersion(
            storedSchema,
            SUPPORTED_SCHEMA_VERSIONS
          )
        ) {
          return null;
        }
        const mapped = mapDossierRow(row);
        if (!isDossierRecordIdentityConsistent(mapped)) return null;
        const safeRecord = sanitizeDossierAttributionRecord(mapped);
        putInMemoryStore(userId, safeRecord);
        return safeRecord;
      }
    } catch {
      return null;
    }
  }

  return null;
}

export async function findFreshDossierByCacheKey(
  userId: string,
  cacheKey: string,
  options?: { subjectName?: string | null; subjectQuery?: string | null }
): Promise<DossierHistoryRecord | null> {
  if (!userId || !cacheKey) return null;
  const minIso = new Date(Date.now() - THIRTY_DAYS_MS).toISOString();

  const admin = createServiceRoleClient();
  if (admin) {
    try {
      const { data, error } = await admin
        .from("lead_dossiers")
        .select("*")
        .eq("user_id", userId)
        .eq("cache_key", cacheKey)
        .gte("updated_at", minIso)
        .maybeSingle();

      if (!error && data) {
        const row = data as unknown as LeadDossierRow;
        const mapped = mapDossierRow(row);
        const validation = validateDossierCacheCandidate({
          record: mapped,
          schemaVersion: row.dossier_json?.schemaVersion,
          supportedSchemaVersions: SUPPORTED_SCHEMA_VERSIONS,
          cacheKey,
          subjectName: options?.subjectName ?? null,
          subjectQuery: options?.subjectQuery ?? null,
        });
        if (!validation.accepted) {
          return null;
        }
        const safeRecord = sanitizeDossierAttributionRecord(mapped);
        putInMemoryStore(userId, safeRecord);
        return safeRecord;
      }
    } catch {
      // Fallback cleanly to in-memory store
    }
  }

  const cutoffMs = Date.now() - THIRTY_DAYS_MS;
  for (const entry of getMemoryStore().values()) {
    if (
      entry.userId === userId &&
      entry.record.cacheKey === cacheKey &&
      Date.parse(entry.record.updatedAt) >= cutoffMs
    ) {
      if (!isDossierRecordIdentityConsistent(entry.record)) return null;
      if (
        !isDossierIdentityCompatible({
          record: entry.record,
          targetName: options?.subjectName ?? null,
          targetQuery: options?.subjectQuery ?? null,
        })
      ) {
        return null;
      }
      const safeRecord = sanitizeDossierAttributionRecord(entry.record);
      if (safeRecord !== entry.record) {
        putInMemoryStore(userId, safeRecord);
      }
      return safeRecord;
    }
  }

  return null;
}

export async function countDossiersInLast30Days(userId: string): Promise<{
  totalLifetime: number;
  last30Days: number;
}> {
  if (!userId) return { totalLifetime: 0, last30Days: 0 };
  const minIso = new Date(Date.now() - THIRTY_DAYS_MS).toISOString();

  const admin = createServiceRoleClient();
  if (admin) {
    try {
      const [totalRes, recentRes] = await Promise.all([
        admin
          .from("lead_dossiers")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId),
        admin
          .from("lead_dossiers")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .gte("created_at", minIso),
      ]);

      if (!totalRes.error && !recentRes.error) {
        return {
          totalLifetime: totalRes.count ?? 0,
          last30Days: recentRes.count ?? 0,
        };
      }
    } catch {
      // Fall back to in-memory count
    }
  }

  const cutoffMs = Date.now() - THIRTY_DAYS_MS;
  const userRecords = [...getMemoryStore().values()]
    .filter((entry) => entry.userId === userId)
    .map((entry) => entry.record);

  return {
    totalLifetime: userRecords.length,
    last30Days: userRecords.filter(
      (rec) => Date.parse(rec.createdAt) >= cutoffMs
    ).length,
  };
}

export async function upsertDossierForUser(
  userId: string,
  inputQuery: string,
  rawDossier: LeadDossier,
  messages: ResearchChatMessage[]
): Promise<DossierHistoryRecord> {
  const dossier = sanitizeDossierEmailAttribution(rawDossier);
  const nowIso = new Date().toISOString();
  const bestStatus = summarizeEmailStatus(dossier);
  const bestEmail = dossier.bestEmail?.email ?? null;
  const trimmedMessages = messages.slice(-24);

  const admin = createServiceRoleClient();
  if (admin) {
    try {
      const payload = {
        user_id: userId,
        cache_key: dossier.cacheKey,
        input_query: inputQuery.slice(0, 300),
        full_name: dossier.fullName,
        headline: dossier.headline,
        company_name: dossier.companyName,
        company_domain: dossier.companyDomain,
        location: dossier.location,
        summary: dossier.bioSummary.slice(0, 900),
        best_email: bestEmail,
        best_email_status: bestStatus,
        dossier_json: {
          schemaVersion: DOSSIER_SCHEMA_VERSION,
          dossier,
          messages: trimmedMessages,
        },
        updated_at: nowIso,
      };

      const { data, error } = await admin
        .from("lead_dossiers")
        .upsert(payload, { onConflict: "user_id,cache_key" })
        .select("*")
        .single();

      if (!error && data) {
        const mapped = mapDossierRow(data as unknown as LeadDossierRow);
        putInMemoryStore(userId, mapped);
        return mapped;
      }
    } catch {
      // Fallback cleanly to in-memory store
    }
  }

  // In-memory upsert keyed by cacheKey per user
  let existingId: string | null = null;
  let existingCreatedAt = nowIso;
  for (const entry of getMemoryStore().values()) {
    if (
      entry.userId === userId &&
      entry.record.cacheKey === dossier.cacheKey
    ) {
      existingId = entry.record.id;
      existingCreatedAt = entry.record.createdAt;
      break;
    }
  }

  const recordId = existingId || dossier.id || crypto.randomUUID();
  const record: DossierHistoryRecord = {
    id: recordId,
    cacheKey: dossier.cacheKey,
    inputQuery: inputQuery.slice(0, 300),
    fullName: dossier.fullName,
    headline: dossier.headline,
    companyName: dossier.companyName,
    companyDomain: dossier.companyDomain,
    location: dossier.location,
    summary: dossier.bioSummary.slice(0, 900),
    bestEmail,
    bestEmailStatus: bestStatus,
    dossier: { ...dossier, id: recordId },
    messages: trimmedMessages,
    createdAt: existingCreatedAt,
    updatedAt: nowIso,
  };
  putInMemoryStore(userId, record);
  return record;
}

export async function deleteDossierForUser(
  userId: string,
  id: string
): Promise<boolean> {
  if (!userId || !id) return false;
  getMemoryStore().delete(`${userId}:${id}`);

  const admin = createServiceRoleClient();
  if (admin) {
    try {
      const { error } = await admin
        .from("lead_dossiers")
        .delete()
        .eq("user_id", userId)
        .eq("id", id);
      if (!error) return true;
    } catch {
      return false;
    }
  }
  return true;
}
