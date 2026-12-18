import { decodeHtmlEntities } from "./scrape.ts";
import type {
  Platform,
  ProductProfile,
  RawCandidatePost,
} from "./types.ts";

const FETCH_TIMEOUT_MS = 6_500;
const MAX_CANDIDATES = 18;
const SIX_MONTHS_SECONDS = 180 * 24 * 60 * 60;

interface SerperOrganicResult {
  title?: string;
  link?: string;
  snippet?: string;
  date?: string;
}

interface SerperResponse {
  organic?: SerperOrganicResult[];
}

interface HnHit {
  objectID?: string;
  title?: string | null;
  story_title?: string | null;
  story_text?: string | null;
  comment_text?: string | null;
  author?: string | null;
  created_at_i?: number | null;
  num_comments?: number | null;
  _tags?: string[];
}

interface HnAlgoliaResponse {
  hits?: HnHit[];
}

const LOGIN_WALL_PATTERNS = [
  /log in or sign up/i,
  /sign in to x/i,
  /don't miss what's happening/i,
  /javascript is not available/i,
  /enable javascript/i,
  /this page isn't available/i,
  /join linkedin/i,
];

function stripHtmlText(raw: string): string {
  return decodeHtmlEntities(
    raw
      .replace(/<p>/gi, " ")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();
}

function formatRelativeTime(timestampSeconds: number | null): string {
  if (!timestampSeconds || !Number.isFinite(timestampSeconds)) return "Recent";
  const nowSeconds = Math.floor(Date.now() / 1000);
  const diff = Math.max(60, nowSeconds - timestampSeconds);

  if (diff < 3600) {
    return `${Math.floor(diff / 60)}m ago`;
  }
  if (diff < 86_400) {
    return `${Math.floor(diff / 3600)}h ago`;
  }
  if (diff < 30 * 86_400) {
    return `${Math.floor(diff / 86_400)}d ago`;
  }
  return `${Math.floor(diff / (30 * 86_400))}mo ago`;
}

function normalizeSerperDate(rawDate?: string): {
  postedAt: string;
  postedTimestamp: number | null;
} {
  if (!rawDate || !rawDate.trim()) {
    return { postedAt: "Recent", postedTimestamp: null };
  }

  const trimmed = rawDate.trim();
  const relMatch = trimmed.match(
    /^(\d+)\s+(minute|min|hour|hr|day|week|month|year)s?\s+ago$/i
  );

  if (relMatch) {
    const amount = Number(relMatch[1]);
    const unit = relMatch[2].toLowerCase();
    const now = Math.floor(Date.now() / 1000);
    const unitShort: Record<string, { label: string; seconds: number }> = {
      minute: { label: "m", seconds: 60 },
      min: { label: "m", seconds: 60 },
      hour: { label: "h", seconds: 3_600 },
      hr: { label: "h", seconds: 3_600 },
      day: { label: "d", seconds: 86_400 },
      week: { label: "w", seconds: 7 * 86_400 },
      month: { label: "mo", seconds: 30 * 86_400 },
      year: { label: "y", seconds: 365 * 86_400 },
    };
    const info = unitShort[unit];
    if (info && Number.isFinite(amount)) {
      return {
        postedAt: `${amount}${info.label} ago`,
        postedTimestamp: now - amount * info.seconds,
      };
    }
  }

  const parsedMs = Date.parse(trimmed);
  if (!Number.isNaN(parsedMs)) {
    const ts = Math.floor(parsedMs / 1000);
    return {
      postedAt: formatRelativeTime(ts),
      postedTimestamp: ts,
    };
  }

  return { postedAt: trimmed.slice(0, 24), postedTimestamp: null };
}

function canonicalizeUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    parsed.hash = "";
    const dropKeys: string[] = [];
    parsed.searchParams.forEach((_, key) => {
      if (
        /^utm_/i.test(key) ||
        ["ref", "fbclid", "gclid", "mc_cid", "mc_eid", "s"].includes(
          key.toLowerCase()
        )
      ) {
        dropKeys.push(key);
      }
    });
    for (const key of dropKeys) {
      parsed.searchParams.delete(key);
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, "") || "/";
    const search = parsed.searchParams.toString();
    return `${parsed.protocol}//${parsed.hostname.toLowerCase()}${cleanPath}${search ? `?${search}` : ""}`;
  } catch {
    return null;
  }
}

export function unwrapSearchResultUrl(rawUrl: string): string | null {
  let current = rawUrl.trim();
  if (!current) return null;

  for (let hop = 0; hop < 2; hop += 1) {
    let parsed: URL;
    try {
      parsed = new URL(current);
    } catch {
      return null;
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }

    const host = parsed.hostname.toLowerCase();
    const isGoogleWrapper =
      (host === "google.com" || host.endsWith(".google.com")) &&
      (parsed.pathname === "/goto" || parsed.pathname === "/url");

    if (!isGoogleWrapper) {
      return canonicalizeUrl(parsed.toString());
    }

    const candidateParam =
      parsed.searchParams.get("url") ??
      parsed.searchParams.get("q") ??
      parsed.searchParams.get("uddg");

    if (!candidateParam) break;

    let decoded = candidateParam.trim();
    if (!/^https?:\/\//i.test(decoded)) {
      try {
        decoded = decodeURIComponent(decoded).trim();
      } catch {
        break;
      }
    }

    if (!/^https?:\/\//i.test(decoded)) {
      break;
    }
    current = decoded;
  }

  return canonicalizeUrl(current);
}

export function matchesExpectedPlatform(
  url: string,
  platform: Exclude<Platform, "hn">
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return false;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const path = parsed.pathname.toLowerCase();

  if (platform === "reddit") {
    const isRedditHost =
      host === "reddit.com" || host.endsWith(".reddit.com");
    return isRedditHost && path.includes("/comments/");
  }

  if (platform === "x") {
    const isXHost =
      host === "x.com" ||
      host.endsWith(".x.com") ||
      host === "twitter.com" ||
      host.endsWith(".twitter.com");
    return isXHost && path.includes("/status/");
  }

  const isLinkedInHost =
    host === "linkedin.com" || host.endsWith(".linkedin.com");
  return (
    isLinkedInHost &&
    (path.includes("/posts/") || path.includes("/feed/update/"))
  );
}

function getDedupeKey(canonicalUrl: string): string {
  try {
    const parsed = new URL(canonicalUrl);
    const host = parsed.hostname
      .replace(/^www\./, "")
      .replace(/^twitter\.com$/, "x.com");
    return `${host}${parsed.pathname}${parsed.search}`;
  } catch {
    return canonicalUrl;
  }
}

function belongsToScannedHost(url: string, scannedHost: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const target = scannedHost.toLowerCase().replace(/^www\./, "");
    return host === target || host.endsWith(`.${target}`);
  } catch {
    return false;
  }
}

function isLowQualitySnippet(title: string, snippet: string): boolean {
  const combined = `${title} ${snippet}`.trim();
  if (combined.length < 18) return true;
  return LOGIN_WALL_PATTERNS.some((pattern) => pattern.test(combined));
}

function parseRedditCommunity(url: string): string {
  const match = url.match(/reddit\.com\/r\/([A-Za-z0-9_]+)/i);
  return match?.[1] ? `r/${match[1]}` : "Reddit";
}

function parseXMeta(url: string): { community: string; author: string | null } {
  const match = url.match(/(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})\/status\//i);
  const handle = match?.[1];
  if (handle && handle.toLowerCase() !== "i") {
    return { community: `@${handle}`, author: `@${handle}` };
  }
  return { community: "X.com", author: null };
}

async function querySerper(
  apiKey: string,
  q: string,
  tbs: "qdr:m" | "qdr:y"
): Promise<SerperOrganicResult[]> {
  const response = await fetch("https://google.serper.dev/search", {
    method: "POST",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: {
      "Content-Type": "application/json",
      "X-API-KEY": apiKey,
    },
    body: JSON.stringify({ q, num: 8, tbs }),
  });

  if (!response.ok) return [];
  const data = (await response.json()) as SerperResponse;
  return Array.isArray(data.organic) ? data.organic : [];
}

function serperResultsToCandidates(
  results: SerperOrganicResult[],
  platform: Exclude<Platform, "hn">
): RawCandidatePost[] {
  const out: RawCandidatePost[] = [];

  for (const item of results) {
    const rawLink = item.link?.trim();
    if (!rawLink) continue;

    const link = unwrapSearchResultUrl(rawLink);
    if (!link || !matchesExpectedPlatform(link, platform)) {
      continue;
    }

    const title = (item.title ?? "").replace(/\s+/g, " ").trim();
    const snippet = (item.snippet ?? "").replace(/\s+/g, " ").trim();
    if (!title && !snippet) continue;

    const { postedAt, postedTimestamp } = normalizeSerperDate(item.date);

    let community = "LinkedIn Post";
    let author: string | null = null;

    if (platform === "reddit") {
      community = parseRedditCommunity(link);
    } else if (platform === "x") {
      const parsed = parseXMeta(link);
      community = parsed.community;
      author = parsed.author;
    }

    out.push({
      id: `${platform}-${Buffer.from(link).toString("base64url").slice(0, 14)}`,
      platform,
      community,
      author,
      title: title || snippet.slice(0, 100),
      snippet: snippet || title,
      url: link,
      postedAt,
      postedTimestamp,
    });
  }

  return out;
}

async function fetchSerperPlatform(
  apiKey: string,
  platform: Exclude<Platform, "hn">,
  queries: string[]
): Promise<RawCandidatePost[]> {
  const prefix =
    platform === "reddit"
      ? "site:reddit.com/r/"
      : platform === "x"
        ? '(site:x.com OR site:twitter.com) "/status/"'
        : "site:linkedin.com/posts";

  const trimmedQueries = queries.map((q) => q.trim()).filter(Boolean);
  if (trimmedQueries.length === 0) return [];

  const tasks = trimmedQueries.map(async (rawQuery, idx) => {
    const fullQuery = `${prefix} (${rawQuery})`;
    let organic = await querySerper(apiKey, fullQuery, "qdr:m");
    if (organic.length < 2 && (idx === trimmedQueries.length - 1 || platform === "linkedin")) {
      organic = await querySerper(apiKey, fullQuery, "qdr:y");
    }
    return serperResultsToCandidates(organic, platform);
  });

  const settled = await Promise.allSettled(tasks);
  return settled.flatMap((res) => (res.status === "fulfilled" ? res.value : []));
}

async function queryHnAlgolia(
  endpoint: "search_by_date" | "search",
  query: string,
  minTimestamp?: number
): Promise<HnHit[]> {
  const params = new URLSearchParams({
    query,
    tags: "(ask_hn,story,comment)",
    hitsPerPage: "8",
  });
  if (minTimestamp) {
    params.set("numericFilters", `created_at_i>${minTimestamp}`);
  }

  const response = await fetch(
    `https://hn.algolia.com/api/v1/${endpoint}?${params.toString()}`,
    {
      method: "GET",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        Accept: "application/json",
      },
    }
  );

  if (!response.ok) return [];
  const data = (await response.json()) as HnAlgoliaResponse;
  return Array.isArray(data.hits) ? data.hits : [];
}

function hnHitsToCandidates(hits: HnHit[]): RawCandidatePost[] {
  const out: RawCandidatePost[] = [];

  for (const hit of hits) {
    const objectID = hit.objectID?.trim();
    if (!objectID) continue;

    const rawTitle = (hit.title ?? hit.story_title ?? "").trim();
    const rawBody = stripHtmlText(hit.comment_text ?? hit.story_text ?? "");

    const title = rawTitle || rawBody.slice(0, 100);
    const snippet =
      rawBody ||
      (hit.num_comments
        ? `${rawTitle} (${hit.num_comments} comments on Hacker News)`
        : rawTitle);

    if (!title && !snippet) continue;
    if (/^who is hiring|^ask hn:\s*who is hiring/i.test(title)) continue;

    const isAskHn =
      hit._tags?.includes("ask_hn") || /^ask hn:/i.test(title);
    const createdAt =
      typeof hit.created_at_i === "number" ? hit.created_at_i : null;

    out.push({
      id: `hn-${objectID}`,
      platform: "hn",
      community: isAskHn ? "Ask HN" : "HN Discussion",
      author: hit.author?.trim() ? hit.author.trim() : null,
      title: title.slice(0, 180),
      snippet: snippet.slice(0, 420),
      url: `https://news.ycombinator.com/item?id=${encodeURIComponent(objectID)}`,
      postedAt: formatRelativeTime(createdAt),
      postedTimestamp: createdAt,
    });
  }

  return out;
}

async function fetchHackerNews(queries: string[]): Promise<{
  candidates: RawCandidatePost[];
  ok: boolean;
}> {
  const trimmedQueries = queries.map((q) => q.trim()).filter(Boolean).slice(0, 2);
  if (trimmedQueries.length === 0) {
    return { candidates: [], ok: false };
  }

  const sixMonthsAgo = Math.floor(Date.now() / 1000) - SIX_MONTHS_SECONDS;
  let anySuccess = false;

  const tasks = trimmedQueries.map(async (q) => {
    const [recentRes, relevantRes] = await Promise.allSettled([
      queryHnAlgolia("search_by_date", q),
      queryHnAlgolia("search", q, sixMonthsAgo),
    ]);

    const hits: HnHit[] = [];
    if (recentRes.status === "fulfilled") {
      anySuccess = true;
      hits.push(...recentRes.value);
    }
    if (relevantRes.status === "fulfilled") {
      anySuccess = true;
      hits.push(...relevantRes.value);
    }
    return hnHitsToCandidates(hits);
  });

  const settled = await Promise.allSettled(tasks);
  const candidates = settled.flatMap((res) =>
    res.status === "fulfilled" ? res.value : []
  );
  return { candidates, ok: anySuccess };
}

function deduplicateAndBalance(
  rawList: RawCandidatePost[],
  scannedHost: string
): RawCandidatePost[] {
  const seenUrls = new Set<string>();
  const buckets: Record<Platform, RawCandidatePost[]> = {
    reddit: [],
    hn: [],
    x: [],
    linkedin: [],
  };

  for (const item of rawList) {
    const canonical = canonicalizeUrl(item.url);
    if (!canonical) continue;
    if (belongsToScannedHost(canonical, scannedHost)) continue;
    if (isLowQualitySnippet(item.title, item.snippet)) continue;

    const dedupeKey = getDedupeKey(canonical);
    if (seenUrls.has(dedupeKey)) continue;
    seenUrls.add(dedupeKey);

    buckets[item.platform].push({
      ...item,
      url: canonical,
    });
  }

  const balanced: RawCandidatePost[] = [];
  const order: Platform[] = ["reddit", "hn", "x", "linkedin"];
  const pointers: Record<Platform, number> = {
    reddit: 0,
    hn: 0,
    x: 0,
    linkedin: 0,
  };

  while (balanced.length < MAX_CANDIDATES) {
    let addedInRound = false;
    for (const platform of order) {
      const idx = pointers[platform];
      const bucket = buckets[platform];
      if (idx < bucket.length) {
        balanced.push(bucket[idx]);
        pointers[platform] = idx + 1;
        addedInRound = true;
        if (balanced.length >= MAX_CANDIDATES) break;
      }
    }
    if (!addedInRound) break;
  }

  return balanced;
}

export async function fetchAllPlatforms(profile: ProductProfile): Promise<{
  candidates: RawCandidatePost[];
  sourcesUsed: {
    serper: boolean;
    hnAlgolia: boolean;
  };
}> {
  const serperKey = process.env.SERPER_API_KEY?.trim();
  const useSerper = Boolean(serperKey);

  const [redditRes, xRes, linkedinRes, hnRes] = await Promise.allSettled([
    useSerper && serperKey
      ? fetchSerperPlatform(serperKey, "reddit", profile.queries.reddit)
      : Promise.resolve([] as RawCandidatePost[]),
    useSerper && serperKey
      ? fetchSerperPlatform(serperKey, "x", profile.queries.x)
      : Promise.resolve([] as RawCandidatePost[]),
    useSerper && serperKey
      ? fetchSerperPlatform(serperKey, "linkedin", profile.queries.linkedin)
      : Promise.resolve([] as RawCandidatePost[]),
    fetchHackerNews(profile.queries.hn),
  ]);

  const combined: RawCandidatePost[] = [];
  if (redditRes.status === "fulfilled") combined.push(...redditRes.value);
  if (xRes.status === "fulfilled") combined.push(...xRes.value);
  if (linkedinRes.status === "fulfilled") combined.push(...linkedinRes.value);

  let hnOk = false;
  if (hnRes.status === "fulfilled") {
    hnOk = hnRes.value.ok;
    combined.push(...hnRes.value.candidates);
  }

  return {
    candidates: deduplicateAndBalance(combined, profile.host),
    sourcesUsed: {
      serper: useSerper,
      hnAlgolia: hnOk,
    },
  };
}
