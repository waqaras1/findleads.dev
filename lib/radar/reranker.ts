import type { Platform, ProductProfile, RawCandidatePost } from "./types.ts";

const VOYAGE_TIMEOUT_MS = 4_500;
const DEFAULT_VOYAGE_RERANK_MODEL = "rerank-3-lite";
const MAX_RERANK_BATCH = 64;
const MAX_DOC_CHARS = 700;
const MIN_RELEVANCE_SCORE = 0.22;
const MIN_KEPT_AFTER_THRESHOLD = 8;

interface VoyageRerankItem {
  index?: number;
  relevance_score?: number;
}

interface VoyageRerankPayload {
  data?: VoyageRerankItem[];
  results?: VoyageRerankItem[];
}

export function resolveVoyageRerankEndpoint(
  apiKey: string,
  overrideBaseUrl?: string
): string {
  const override = overrideBaseUrl?.trim();
  if (override) {
    const clean = override.replace(/\/+$/, "");
    return clean.endsWith("/rerank") ? clean : `${clean}/rerank`;
  }

  if (apiKey.trim().startsWith("al-")) {
    return "https://ai.mongodb.com/v1/rerank";
  }

  return "https://api.voyageai.com/v1/rerank";
}

export function buildRerankIntentQuery(profile: ProductProfile): string {
  const competitors = profile.competitors
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 3);
  const compPhrase =
    competitors.length > 0
      ? `switching away from ${competitors.join(", ")}, asking for ${competitors[0]} alternatives`
      : `asking for ${profile.category} software recommendations`;

  return [
    `People actively looking to buy or evaluate a ${profile.category} tool like ${profile.productName}`,
    `(${compPhrase}, complaining about pricing, missing features, or workflow pain).`,
    `Product context: ${profile.oneLiner}`,
  ]
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function formatCandidateDocument(candidate: RawCandidatePost): string {
  const body = (candidate.fullBodyPreview || candidate.snippet || "").trim();
  const text = `[${candidate.platform}] ${candidate.community} | ${candidate.title} — ${body}`;
  return text.replace(/\s+/g, " ").trim().slice(0, MAX_DOC_CHARS);
}

const MIN_DIVERSITY_FLOOR = 0.14;
const RESERVED_SLOTS_PER_NON_REDDIT = 2;

export function applyDiversityCap(
  ranked: Array<{ candidate: RawCandidatePost; score: number }>,
  topK: number
): RawCandidatePost[] {
  const qualified = ranked.filter(
    (entry) => entry.score >= MIN_RELEVANCE_SCORE
  );
  const pool =
    qualified.length >= MIN_KEPT_AFTER_THRESHOLD
      ? qualified
      : ranked.slice(0, Math.min(MIN_KEPT_AFTER_THRESHOLD, ranked.length));

  const targetCount = Math.min(topK, ranked.length);
  if (targetCount === 0) return [];

  const allUniquePlatforms = new Set(
    ranked.map((entry) => entry.candidate.platform)
  );
  if (allUniquePlatforms.size <= 1) {
    return pool.slice(0, targetCount).map((entry) => entry.candidate);
  }

  // Strictly cap any single platform (especially Reddit!) at <= 50% when other platforms exist
  const maxPerPlatform = Math.max(2, Math.floor(targetCount * 0.5));
  const counts: Partial<Record<Platform, number>> = {};
  const selectedIds = new Set<string>();
  const selected: RawCandidatePost[] = [];

  const trySelect = (candidate: RawCandidatePost): boolean => {
    if (selectedIds.has(candidate.id) || selected.length >= targetCount) {
      return false;
    }
    const platform = candidate.platform;
    const count = counts[platform] ?? 0;
    if (count >= maxPerPlatform) return false;
    selected.push(candidate);
    selectedIds.add(candidate.id);
    counts[platform] = count + 1;
    return true;
  };

  // Phase 1: Reserve 2 slots for every non-Reddit platform with candidates above MIN_DIVERSITY_FLOOR
  const nonRedditBuckets = new Map<Platform, RawCandidatePost[]>();
  for (const entry of ranked) {
    const plat = entry.candidate.platform;
    if (plat === "reddit" || entry.score < MIN_DIVERSITY_FLOOR) continue;
    const list = nonRedditBuckets.get(plat) ?? [];
    if (list.length < RESERVED_SLOTS_PER_NON_REDDIT) {
      list.push(entry.candidate);
      nonRedditBuckets.set(plat, list);
    }
  }
  for (const list of nonRedditBuckets.values()) {
    for (const candidate of list) {
      trySelect(candidate);
    }
  }

  // Phase 2: Fill remaining budget by highest relevance score respecting the <= 50% cap
  const deferred: RawCandidatePost[] = [];
  for (const entry of pool) {
    if (selectedIds.has(entry.candidate.id)) continue;
    if (!trySelect(entry.candidate)) {
      deferred.push(entry.candidate);
    }
    if (selected.length >= targetCount) break;
  }

  // Phase 3: Only backfill with deferred single-platform items if total pool is below MIN_KEPT_AFTER_THRESHOLD
  if (selected.length < targetCount) {
    for (const entry of ranked) {
      if (selected.length >= targetCount) break;
      trySelect(entry.candidate);
    }
  }
  if (selected.length < Math.min(MIN_KEPT_AFTER_THRESHOLD, targetCount)) {
    for (const candidate of deferred) {
      if (selected.length >= Math.min(MIN_KEPT_AFTER_THRESHOLD, targetCount)) {
        break;
      }
      if (!selectedIds.has(candidate.id)) {
        selected.push(candidate);
        selectedIds.add(candidate.id);
      }
    }
  }

  return selected;
}

export async function rerankCandidatesWithVoyage(
  candidates: RawCandidatePost[],
  profile: ProductProfile,
  topK = 22
): Promise<{ candidates: RawCandidatePost[]; usedVoyage: boolean }> {
  const apiKey = process.env.VOYAGE_API_KEY?.trim();
  if (!apiKey || candidates.length <= 8) {
    return { candidates, usedVoyage: false };
  }

  const pool = candidates.slice(0, MAX_RERANK_BATCH);
  const documents = pool.map(formatCandidateDocument);
  const query = buildRerankIntentQuery(profile);
  const endpoint = resolveVoyageRerankEndpoint(
    apiKey,
    process.env.VOYAGE_API_BASE_URL
  );
  const model =
    process.env.VOYAGE_RERANK_MODEL?.trim() || DEFAULT_VOYAGE_RERANK_MODEL;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      signal: AbortSignal.timeout(VOYAGE_TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        model,
        query,
        documents,
        top_k: Math.min(Math.max(topK, MIN_KEPT_AFTER_THRESHOLD), documents.length),
        truncation: true,
      }),
    });

    if (!response.ok) {
      console.warn(
        `[FindLeads] Voyage rerank skipped (HTTP ${response.status})`
      );
      return { candidates, usedVoyage: false };
    }

    const payload = (await response.json()) as VoyageRerankPayload;
    const rawItems = Array.isArray(payload.data)
      ? payload.data
      : Array.isArray(payload.results)
        ? payload.results
        : [];

    const seenIndexes = new Set<number>();
    const ranked: Array<{ candidate: RawCandidatePost; score: number }> = [];

    for (const item of rawItems) {
      if (
        typeof item.index !== "number" ||
        !Number.isInteger(item.index) ||
        item.index < 0 ||
        item.index >= pool.length ||
        seenIndexes.has(item.index)
      ) {
        continue;
      }
      seenIndexes.add(item.index);
      const score =
        typeof item.relevance_score === "number" &&
        Number.isFinite(item.relevance_score)
          ? item.relevance_score
          : 0.5;
      ranked.push({
        candidate: pool[item.index],
        score,
      });
    }

    if (ranked.length === 0) {
      return { candidates, usedVoyage: false };
    }

    ranked.sort((a, b) => b.score - a.score);
    const reranked = applyDiversityCap(ranked, topK);

    return {
      candidates: reranked.length > 0 ? reranked : candidates,
      usedVoyage: reranked.length > 0,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "timeout";
    console.warn(`[FindLeads] Voyage rerank fallback (${message})`);
    return { candidates, usedVoyage: false };
  }
}
