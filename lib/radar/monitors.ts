import crypto from "node:crypto";
import type { UserContext } from "@/lib/auth/plan";
import { getDismissedUrlsForUser } from "@/lib/radar/dismissed";
import { buildDigestEmailHtml, sendDigestEmail } from "@/lib/radar/email";
import { fetchAllPlatforms } from "@/lib/radar/fetchers";
import { sanitizeExcludeKeywords } from "@/lib/radar/filters";
import {
  buildCompetitorProfile,
  extractProductProfile,
} from "@/lib/radar/profiler";
import { scoreCandidates } from "@/lib/radar/scorer";
import { scrapeProductPage, validateTargetUrl } from "@/lib/radar/scrape";
import { normalizeLeadUrlForDiff, saveCompletedScan } from "@/lib/radar/store";
import {
  ALL_PLATFORMS,
  isPlatform,
  type MonitorHitRecord,
  type MonitorRecord,
  type MonitorRunSummary,
  type Platform,
  type ProductProfile,
  type TimeWindow,
} from "@/lib/radar/types";
import { sendBuyerAlertWebhook } from "@/lib/radar/webhook";
import { createServiceRoleClient } from "@/lib/supabase/server";

const MAX_ACTIVE_MONITORS = 5;
const MAX_SEEN_URLS = 200;
const MAX_HITS_RETURNED = 60;

export class MonitorLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MonitorLimitError";
  }
}

export class MonitorValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MonitorValidationError";
  }
}

const globalForMonitors = globalThis as typeof globalThis & {
  __findLeadsMonitors?: Map<string, MonitorRecord[]>;
  __findLeadsMonitorHits?: Map<string, MonitorHitRecord[]>;
};

function getMemoryMonitorsMap(): Map<string, MonitorRecord[]> {
  if (!globalForMonitors.__findLeadsMonitors) {
    globalForMonitors.__findLeadsMonitors = new Map();
  }
  return globalForMonitors.__findLeadsMonitors;
}

function getMemoryHitsMap(): Map<string, MonitorHitRecord[]> {
  if (!globalForMonitors.__findLeadsMonitorHits) {
    globalForMonitors.__findLeadsMonitorHits = new Map();
  }
  return globalForMonitors.__findLeadsMonitorHits;
}

interface MonitorRow {
  id: string;
  user_id: string;
  mode: "url" | "competitor";
  target: string;
  host: string;
  product_name: string;
  platforms: unknown;
  custom_competitors: unknown;
  exclude_keywords: unknown;
  time_window: TimeWindow;
  min_score: number | string;
  active: boolean;
  last_run_at: string | null;
  last_scan_id: string | null;
  seen_urls: unknown;
  created_at: string;
  updated_at: string;
}

interface MonitorHitRow {
  id: string;
  monitor_id: string;
  user_id: string;
  scan_id: string | null;
  platform: Platform;
  community: string;
  title: string;
  snippet: string;
  url: string;
  normalized_url: string;
  score: number | string;
  intent_type: MonitorHitRecord["intentType"];
  buyer_stage: MonitorHitRecord["buyerStage"];
  ranks_on_google: boolean;
  geo_candidate: boolean;
  supporting_quote: string | null;
  reply_angle: string | null;
  is_read: boolean;
  discovered_at: string;
}

function sanitizePlatformsList(raw: unknown): Platform[] {
  if (!Array.isArray(raw)) return [...ALL_PLATFORMS];
  const valid = Array.from(new Set(raw.filter(isPlatform)));
  return valid.length > 0 ? valid : [...ALL_PLATFORMS];
}

function sanitizeStringArray(raw: unknown, maxLen: number): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, maxLen);
}

function normalizeTimeWindow(raw: unknown): TimeWindow {
  if (raw === "7d" || raw === "30d" || raw === "evergreen") return raw;
  return "7d";
}

function normalizeMinScore(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 7.5;
  return Math.round(Math.min(9.5, Math.max(5.0, num)) * 10) / 10;
}

function mapMonitorRow(row: MonitorRow): MonitorRecord {
  return {
    id: row.id,
    userId: row.user_id,
    mode: row.mode === "competitor" ? "competitor" : "url",
    target: row.target,
    host: row.host,
    productName: row.product_name,
    platforms: sanitizePlatformsList(row.platforms),
    customCompetitors: sanitizeStringArray(row.custom_competitors, 5),
    excludeKeywords: sanitizeExcludeKeywords(row.exclude_keywords),
    timeWindow: normalizeTimeWindow(row.time_window),
    minScore: normalizeMinScore(row.min_score),
    active: row.active !== false,
    lastRunAt: row.last_run_at ?? null,
    lastScanId: row.last_scan_id ?? null,
    seenUrls: sanitizeStringArray(row.seen_urls, MAX_SEEN_URLS),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMonitorHitRow(row: MonitorHitRow): MonitorHitRecord {
  return {
    id: row.id,
    monitorId: row.monitor_id,
    userId: row.user_id,
    scanId: row.scan_id ?? null,
    platform: isPlatform(row.platform) ? row.platform : "reddit",
    community: row.community,
    title: row.title,
    snippet: row.snippet,
    url: row.url,
    normalizedUrl: row.normalized_url,
    score: Number(row.score),
    intentType: row.intent_type,
    buyerStage: row.buyer_stage ?? null,
    ranksOnGoogle: Boolean(row.ranks_on_google),
    geoCandidate: Boolean(row.geo_candidate),
    supportingQuote: row.supporting_quote ?? null,
    replyAngle: row.reply_angle ?? null,
    isRead: Boolean(row.is_read),
    discoveredAt: row.discovered_at,
  };
}

export async function listMonitorsForUser(
  userId: string
): Promise<MonitorRecord[]> {
  if (!userId) return [];

  try {
    const admin = createServiceRoleClient();
    if (admin) {
      const { data, error } = await admin
        .from("monitors")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });

      if (!error && Array.isArray(data)) {
        const mapped = (data as unknown as MonitorRow[]).map(mapMonitorRow);
        getMemoryMonitorsMap().set(userId, mapped);
        return mapped;
      }
    }
  } catch {
    // Fall back to in-memory store
  }

  return [...(getMemoryMonitorsMap().get(userId) ?? [])];
}

export async function getMonitorByIdForUser(
  userId: string,
  monitorId: string
): Promise<MonitorRecord | null> {
  const list = await listMonitorsForUser(userId);
  return list.find((item) => item.id === monitorId) ?? null;
}

export async function listMonitorHitsForUser(
  userId: string,
  limit = 40
): Promise<MonitorHitRecord[]> {
  if (!userId) return [];
  const boundedLimit = Math.min(Math.max(1, limit), MAX_HITS_RETURNED);

  try {
    const admin = createServiceRoleClient();
    if (admin) {
      const { data, error } = await admin
        .from("monitor_hits")
        .select("*")
        .eq("user_id", userId)
        .order("discovered_at", { ascending: false })
        .limit(boundedLimit);

      if (!error && Array.isArray(data)) {
        const mapped = (data as unknown as MonitorHitRow[]).map(mapMonitorHitRow);
        getMemoryHitsMap().set(userId, mapped);
        return mapped;
      }
    }
  } catch {
    // Fall back to in-memory hits
  }

  return (getMemoryHitsMap().get(userId) ?? []).slice(0, boundedLimit);
}

export interface CreateMonitorInput {
  mode: "url" | "competitor";
  target: string;
  productName?: string;
  platforms?: Platform[];
  customCompetitors?: string[];
  excludeKeywords?: string[];
  timeWindow?: TimeWindow;
  minScore?: number;
}

export async function createMonitorForUser(
  userId: string,
  input: CreateMonitorInput
): Promise<{ monitor: MonitorRecord; created: boolean }> {
  const mode = input.mode === "competitor" ? "competitor" : "url";
  let target = input.target.trim();
  let host = "";
  let defaultProductName = "";

  if (mode === "url") {
    const validated = await validateTargetUrl(target);
    if (!validated.ok) {
      throw new MonitorValidationError(validated.message);
    }
    target = validated.url;
    host = validated.host;
    const baseName = host.split(".")[0] ?? host;
    defaultProductName =
      baseName.charAt(0).toUpperCase() + baseName.slice(1);
  } else {
    target = target.replace(/\s+/g, " ").trim().slice(0, 80);
    if (target.length < 2) {
      throw new MonitorValidationError(
        "Enter a competitor or tool name (at least 2 characters)."
      );
    }
    host =
      target
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "competitor";
    defaultProductName = target;
  }

  const productName =
    input.productName?.trim().slice(0, 60) || defaultProductName;
  const platforms = sanitizePlatformsList(input.platforms);
  const customCompetitors = sanitizeStringArray(input.customCompetitors, 5);
  const excludeKeywords = sanitizeExcludeKeywords(input.excludeKeywords);
  const timeWindow = normalizeTimeWindow(input.timeWindow ?? "7d");
  const minScore = normalizeMinScore(input.minScore ?? 7.5);

  const existing = await listMonitorsForUser(userId);
  const matching = existing.find(
    (item) => item.mode === mode && item.host === host
  );
  if (matching) {
    const updated = await updateMonitorForUser(userId, matching.id, {
      active: true,
      platforms,
      customCompetitors,
      excludeKeywords,
      timeWindow,
      minScore,
    });
    return { monitor: updated ?? matching, created: false };
  }

  const activeCount = existing.filter((item) => item.active).length;
  if (activeCount >= MAX_ACTIVE_MONITORS) {
    throw new MonitorLimitError(
      `Maximum of ${MAX_ACTIVE_MONITORS} active background monitors reached. Pause or remove one first.`
    );
  }

  const nowIso = new Date().toISOString();
  const createdMonitor: MonitorRecord = {
    id: crypto.randomUUID(),
    userId,
    mode,
    target,
    host,
    productName,
    platforms,
    customCompetitors,
    excludeKeywords,
    timeWindow,
    minScore,
    active: true,
    lastRunAt: null,
    lastScanId: null,
    seenUrls: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  try {
    const admin = createServiceRoleClient();
    if (admin) {
      const { data, error } = await admin
        .from("monitors")
        .insert({
          id: createdMonitor.id,
          user_id: userId,
          mode,
          target,
          host,
          product_name: productName,
          platforms,
          custom_competitors: customCompetitors,
          exclude_keywords: excludeKeywords,
          time_window: timeWindow,
          min_score: minScore,
          active: true,
          seen_urls: [],
          created_at: nowIso,
          updated_at: nowIso,
        })
        .select("*")
        .single();

      if (!error && data) {
        const persisted = mapMonitorRow(data as unknown as MonitorRow);
        getMemoryMonitorsMap().set(userId, [persisted, ...existing]);
        return { monitor: persisted, created: true };
      }
    }
  } catch {
    // Graceful memory fallback
  }

  getMemoryMonitorsMap().set(userId, [createdMonitor, ...existing]);
  return { monitor: createdMonitor, created: true };
}

export async function updateMonitorForUser(
  userId: string,
  monitorId: string,
  patch: {
    active?: boolean;
    minScore?: number;
    timeWindow?: TimeWindow;
    platforms?: Platform[];
    excludeKeywords?: string[];
    customCompetitors?: string[];
  }
): Promise<MonitorRecord | null> {
  const currentList = await listMonitorsForUser(userId);
  const current = currentList.find((item) => item.id === monitorId);
  if (!current) return null;

  if (patch.active === true && !current.active) {
    const activeOthers = currentList.filter(
      (item) => item.active && item.id !== monitorId
    ).length;
    if (activeOthers >= MAX_ACTIVE_MONITORS) {
      throw new MonitorLimitError(
        `Maximum of ${MAX_ACTIVE_MONITORS} active background monitors reached. Pause another monitor first.`
      );
    }
  }

  const nowIso = new Date().toISOString();
  const next: MonitorRecord = {
    ...current,
    active: patch.active !== undefined ? Boolean(patch.active) : current.active,
    minScore:
      patch.minScore !== undefined
        ? normalizeMinScore(patch.minScore)
        : current.minScore,
    timeWindow:
      patch.timeWindow !== undefined
        ? normalizeTimeWindow(patch.timeWindow)
        : current.timeWindow,
    platforms:
      patch.platforms !== undefined
        ? sanitizePlatformsList(patch.platforms)
        : current.platforms,
    excludeKeywords:
      patch.excludeKeywords !== undefined
        ? sanitizeExcludeKeywords(patch.excludeKeywords)
        : current.excludeKeywords,
    customCompetitors:
      patch.customCompetitors !== undefined
        ? sanitizeStringArray(patch.customCompetitors, 5)
        : current.customCompetitors,
    updatedAt: nowIso,
  };

  try {
    const admin = createServiceRoleClient();
    if (admin) {
      const { data, error } = await admin
        .from("monitors")
        .update({
          active: next.active,
          min_score: next.minScore,
          time_window: next.timeWindow,
          platforms: next.platforms,
          exclude_keywords: next.excludeKeywords,
          custom_competitors: next.customCompetitors,
          updated_at: nowIso,
        })
        .eq("id", monitorId)
        .eq("user_id", userId)
        .select("*")
        .maybeSingle();

      if (!error && data) {
        const mapped = mapMonitorRow(data as unknown as MonitorRow);
        getMemoryMonitorsMap().set(
          userId,
          currentList.map((item) => (item.id === monitorId ? mapped : item))
        );
        return mapped;
      }
    }
  } catch {
    // Graceful memory fallback
  }

  getMemoryMonitorsMap().set(
    userId,
    currentList.map((item) => (item.id === monitorId ? next : item))
  );
  return next;
}

export async function deleteMonitorForUser(
  userId: string,
  monitorId: string
): Promise<boolean> {
  const currentList = await listMonitorsForUser(userId);
  const exists = currentList.some((item) => item.id === monitorId);

  try {
    const admin = createServiceRoleClient();
    if (admin) {
      await admin
        .from("monitors")
        .delete()
        .eq("id", monitorId)
        .eq("user_id", userId);
    }
  } catch {
    // Graceful fallback
  }

  getMemoryMonitorsMap().set(
    userId,
    currentList.filter((item) => item.id !== monitorId)
  );
  getMemoryHitsMap().set(
    userId,
    (getMemoryHitsMap().get(userId) ?? []).filter(
      (hit) => hit.monitorId !== monitorId
    )
  );
  return exists;
}

export async function markMonitorHitsRead(
  userId: string,
  hitIds?: string[]
): Promise<void> {
  const filterSet =
    Array.isArray(hitIds) && hitIds.length > 0 ? new Set(hitIds) : null;

  try {
    const admin = createServiceRoleClient();
    if (admin) {
      let query = admin
        .from("monitor_hits")
        .update({ is_read: true })
        .eq("user_id", userId)
        .eq("is_read", false);
      if (filterSet) {
        query = query.in("id", Array.from(filterSet));
      }
      await query;
    }
  } catch {
    // Graceful fallback
  }

  const memHits = getMemoryHitsMap().get(userId) ?? [];
  if (memHits.length > 0) {
    getMemoryHitsMap().set(
      userId,
      memHits.map((hit) =>
        !filterSet || filterSet.has(hit.id) ? { ...hit, isRead: true } : hit
      )
    );
  }
}

export interface MonitorUserDeliveryTarget {
  userId: string;
  email: string;
  alertWebhookUrl: string | null;
  emailDigestEnabled: boolean;
}

export async function executeMonitorRun(
  monitor: MonitorRecord,
  userTarget: MonitorUserDeliveryTarget | UserContext
): Promise<MonitorRunSummary> {
  const userId =
    "userId" in userTarget
      ? userTarget.userId
      : (userTarget.user?.id ?? monitor.userId);
  const email =
    "email" in userTarget ? userTarget.email : (userTarget.user?.email ?? "");
  const alertWebhookUrl = userTarget.alertWebhookUrl;
  const emailDigestEnabled = userTarget.emailDigestEnabled;

  const startedAt = Date.now();
  const scanId = crypto.randomUUID();
  const aiTrace = {
    traceId: scanId,
    sessionId: scanId,
    distinctId: userId,
  };

  let profile: ProductProfile;
  let profilerLlm: "gemini" | "openai" | "heuristic" = "heuristic";
  let usedJinaFallback = false;

  if (monitor.mode === "competitor") {
    profile = buildCompetitorProfile(
      monitor.target,
      monitor.productName,
      monitor.customCompetitors.length > 0
        ? monitor.customCompetitors
        : undefined
    );
  } else {
    const scraped = await scrapeProductPage(monitor.target);
    usedJinaFallback = scraped.usedJinaFallback;
    const extracted = await extractProductProfile(
      scraped,
      aiTrace,
      monitor.customCompetitors.length > 0
        ? monitor.customCompetitors
        : undefined
    );
    profile = extracted.profile;
    profilerLlm = extracted.llm;
  }

  const dismissedUrls = await getDismissedUrlsForUser(userId);
  const { candidates, sourcesUsed: fetchSources } = await fetchAllPlatforms(
    profile,
    {
      timeWindow: monitor.timeWindow,
      excludeKeywords: monitor.excludeKeywords,
      dismissedUrls,
    }
  );

  const {
    leads: scoredLeads,
    marketBrief,
    llmUsed: scorerLlm,
  } = await scoreCandidates(candidates, profile, aiTrace);

  const seenSet = new Set(monitor.seenUrls.map(normalizeLeadUrlForDiff));
  const allowedPlatforms = new Set(monitor.platforms);

  const enrichedLeads = scoredLeads.map((lead) => ({
    ...lead,
    isNew: !seenSet.has(normalizeLeadUrlForDiff(lead.url)),
  }));

  await saveCompletedScan(
    {
      scanId,
      scannedAt: new Date().toISOString(),
      durationMs: Math.max(1, Date.now() - startedAt),
      timeWindow: monitor.timeWindow,
      excludeKeywords: monitor.excludeKeywords,
      marketBrief,
      profile: {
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
      },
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
        llm: scorerLlm ?? profilerLlm,
      },
      scoredLeads: enrichedLeads,
    },
    userId
  );

  const nowIso = new Date().toISOString();
  const newQualifiedLeads = enrichedLeads.filter((lead) => {
    if (!allowedPlatforms.has(lead.platform)) return false;
    if (lead.score < monitor.minScore) return false;
    const norm = normalizeLeadUrlForDiff(lead.url);
    return norm && !seenSet.has(norm);
  });

  const newHitsToInsert: MonitorHitRecord[] = newQualifiedLeads.map((lead) => ({
    id: crypto.randomUUID(),
    monitorId: monitor.id,
    userId,
    scanId,
    platform: lead.platform,
    community: lead.community,
    title: lead.title,
    snippet: lead.snippet,
    url: lead.url,
    normalizedUrl: normalizeLeadUrlForDiff(lead.url),
    score: lead.score,
    intentType: lead.intentType,
    buyerStage: lead.buyerStage ?? null,
    ranksOnGoogle: Boolean(lead.ranksOnGoogle),
    geoCandidate: Boolean(lead.geoCandidate),
    supportingQuote: lead.supportingQuote ?? null,
    replyAngle: lead.replyAngle ?? null,
    isRead: false,
    discoveredAt: nowIso,
  }));

  const mergedSeenUrls = Array.from(
    new Set([
      ...newHitsToInsert.map((hit) => hit.normalizedUrl),
      ...monitor.seenUrls,
    ])
  ).slice(0, MAX_SEEN_URLS);

  try {
    const admin = createServiceRoleClient();
    if (admin) {
      if (newHitsToInsert.length > 0) {
        await admin.from("monitor_hits").upsert(
          newHitsToInsert.map((hit) => ({
            id: hit.id,
            monitor_id: hit.monitorId,
            user_id: hit.userId,
            scan_id: hit.scanId,
            platform: hit.platform,
            community: hit.community,
            title: hit.title,
            snippet: hit.snippet,
            url: hit.url,
            normalized_url: hit.normalizedUrl,
            score: hit.score,
            intent_type: hit.intentType,
            buyer_stage: hit.buyerStage ?? null,
            ranks_on_google: hit.ranksOnGoogle,
            geo_candidate: hit.geoCandidate,
            supporting_quote: hit.supportingQuote ?? null,
            reply_angle: hit.replyAngle ?? null,
            is_read: false,
            discovered_at: hit.discoveredAt,
          })),
          { onConflict: "monitor_id,normalized_url", ignoreDuplicates: true }
        );
      }

      await admin
        .from("monitors")
        .update({
          last_run_at: nowIso,
          last_scan_id: scanId,
          seen_urls: mergedSeenUrls,
          updated_at: nowIso,
        })
        .eq("id", monitor.id)
        .eq("user_id", userId);
    }
  } catch {
    // Graceful memory fallback
  }

  const memMonitors = getMemoryMonitorsMap().get(userId) ?? [];
  getMemoryMonitorsMap().set(
    userId,
    memMonitors.map((item) =>
      item.id === monitor.id
        ? {
            ...item,
            lastRunAt: nowIso,
            lastScanId: scanId,
            seenUrls: mergedSeenUrls,
            updatedAt: nowIso,
          }
        : item
    )
  );

  if (newHitsToInsert.length > 0) {
    const existingHits = getMemoryHitsMap().get(userId) ?? [];
    const existingHitKeys = new Set(
      existingHits.map((h) => `${h.monitorId}:${h.normalizedUrl}`)
    );
    const freshMemHits = newHitsToInsert.filter(
      (h) => !existingHitKeys.has(`${h.monitorId}:${h.normalizedUrl}`)
    );
    getMemoryHitsMap().set(
      userId,
      [...freshMemHits, ...existingHits].slice(0, MAX_HITS_RETURNED)
    );
  }

  let webhookDelivered = false;
  let emailDelivered = false;

  if (newHitsToInsert.length > 0) {
    if (alertWebhookUrl) {
      const topLeads = newQualifiedLeads.slice(0, 3);
      const results = await Promise.allSettled(
        topLeads.map((lead) =>
          sendBuyerAlertWebhook(
            alertWebhookUrl,
            [
              {
                productName: monitor.productName,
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
      webhookDelivered = results.some(
        (res) => res.status === "fulfilled" && res.value.ok
      );
    }

    if (emailDigestEnabled && email && process.env.RESEND_API_KEY?.trim()) {
      const appUrl =
        process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://findleads.dev";
      const dateBucket = nowIso.slice(0, 10);
      const digest = buildDigestEmailHtml({
        productName: monitor.productName,
        appUrl,
        scanId,
        leads: newQualifiedLeads.map((lead) => ({
          platform: lead.platform,
          community: lead.community,
          score: lead.score,
          intentType: lead.intentType,
          title: lead.title,
          snippet: lead.snippet,
          url: lead.url,
          ranksOnGoogle: lead.ranksOnGoogle,
          geoCandidate: lead.geoCandidate,
        })),
      });
      const sent = await sendDigestEmail({
        to: email,
        subject: digest.subject,
        html: digest.html,
        text: digest.text,
        idempotencyKey: `monitor-${monitor.id}-${dateBucket}-${newHitsToInsert.length}`,
      });
      emailDelivered = sent.ok;
    }
  }

  return {
    monitorId: monitor.id,
    scannedTotal: scoredLeads.length,
    newHitsCount: newHitsToInsert.length,
    webhookDelivered,
    emailDelivered,
    scanId,
  };
}

export async function listDueProMonitorsForCron(limit = 8): Promise<
  Array<{
    monitor: MonitorRecord;
    delivery: MonitorUserDeliveryTarget;
  }>
> {
  const admin = createServiceRoleClient();
  if (!admin) return [];

  const cutoffIso = new Date(Date.now() - 12 * 60 * 60 * 1_000).toISOString();

  const { data: monitorRows, error } = await admin
    .from("monitors")
    .select("*")
    .eq("active", true)
    .or(`last_run_at.is.null,last_run_at.lt.${cutoffIso}`)
    .order("last_run_at", { ascending: true, nullsFirst: true })
    .limit(Math.min(Math.max(1, limit * 2), 20));

  if (error || !Array.isArray(monitorRows) || monitorRows.length === 0) {
    return [];
  }

  const parsedMonitors = (monitorRows as unknown as MonitorRow[]).map(
    mapMonitorRow
  );
  const userIds = Array.from(
    new Set(parsedMonitors.map((item) => item.userId))
  );

  const { data: profileRows, error: profileError } = await admin
    .from("profiles")
    .select(
      "id, email, plan, alert_webhook_url, email_digest_enabled"
    )
    .in("id", userIds);

  if (profileError || !Array.isArray(profileRows)) {
    return [];
  }

  const profileMap = new Map<
    string,
    {
      email: string;
      isPro: boolean;
      alertWebhookUrl: string | null;
      emailDigestEnabled: boolean;
    }
  >();

  for (const row of profileRows as Array<{
    id: string;
    email?: string | null;
    plan?: string | null;
    alert_webhook_url?: string | null;
    email_digest_enabled?: boolean | null;
  }>) {
    profileMap.set(row.id, {
      email: row.email?.trim() ?? "",
      isPro: row.plan === "pro",
      alertWebhookUrl:
        typeof row.alert_webhook_url === "string" &&
        row.alert_webhook_url.trim()
          ? row.alert_webhook_url.trim()
          : null,
      emailDigestEnabled: row.email_digest_enabled !== false,
    });
  }

  const due: Array<{
    monitor: MonitorRecord;
    delivery: MonitorUserDeliveryTarget;
  }> = [];

  for (const monitor of parsedMonitors) {
    const profile = profileMap.get(monitor.userId);
    if (!profile || !profile.isPro) continue;

    due.push({
      monitor,
      delivery: {
        userId: monitor.userId,
        email: profile.email,
        alertWebhookUrl: profile.alertWebhookUrl,
        emailDigestEnabled: profile.emailDigestEnabled,
      },
    });

    if (due.length >= limit) break;
  }

  return due;
}
