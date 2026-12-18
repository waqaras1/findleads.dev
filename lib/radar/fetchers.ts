import { isNoiseOrSelfPromo } from "./filters.ts";
import { decodeHtmlEntities } from "./scrape.ts";
import {
  ALL_PLATFORMS,
  type Platform,
  type ProductProfile,
  type RawCandidatePost,
} from "./types.ts";

const FETCH_TIMEOUT_MS = 3_400;
const SO_TIMEOUT_MS = 3_000;
const MAX_CANDIDATES = 24;
const SIX_MONTHS_SECONDS = 180 * 24 * 60 * 60;

type SerperPlatform =
  | "reddit"
  | "x"
  | "linkedin"
  | "bluesky"
  | "github"
  | "indiehackers";

interface SerperOrganicResult {
  title?: string;
  link?: string;
  snippet?: string;
  date?: string;
  position?: number;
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

interface StackOverflowQuestion {
  question_id?: number;
  title?: string;
  body?: string;
  link?: string;
  tags?: string[];
  creation_date?: number;
  owner?: {
    display_name?: string;
  };
}

interface StackOverflowResponse {
  items?: StackOverflowQuestion[];
  backoff?: number;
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
  platform: SerperPlatform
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

  switch (platform) {
    case "reddit":
      return (
        (host === "reddit.com" || host.endsWith(".reddit.com")) &&
        path.includes("/comments/")
      );
    case "x":
      return (
        (host === "x.com" ||
          host.endsWith(".x.com") ||
          host === "twitter.com" ||
          host.endsWith(".twitter.com")) &&
        path.includes("/status/")
      );
    case "linkedin":
      return (
        (host === "linkedin.com" || host.endsWith(".linkedin.com")) &&
        (path.includes("/posts/") || path.includes("/feed/update/"))
      );
    case "bluesky":
      return (
        host === "bsky.app" &&
        /^\/profile\/[^/]+\/post\/[^/]+/.test(parsed.pathname)
      );
    case "github":
      return (
        host === "github.com" &&
        (path.includes("/discussions/") || path.includes("/issues/"))
      );
    case "indiehackers":
      return host === "indiehackers.com" && path.includes("/post/");
  }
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
  if (!scannedHost.includes(".")) return false;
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
  const match = url.match(
    /(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})\/status\//i
  );
  const handle = match?.[1];
  if (handle && handle.toLowerCase() !== "i") {
    return { community: `@${handle}`, author: `@${handle}` };
  }
  return { community: "X.com", author: null };
}

function parseBlueskyMeta(url: string): {
  community: string;
  author: string | null;
} {
  const match = url.match(/bsky\.app\/profile\/([^/]+)\/post\//i);
  const handle = match?.[1];
  if (handle) {
    return { community: `@${handle}`, author: `@${handle}` };
  }
  return { community: "Bluesky", author: null };
}

function parseGitHubCommunity(url: string): string {
  const match = url.match(
    /github\.com\/([^/]+\/[^/]+)\/(?:discussions|issues)\//i
  );
  return match?.[1] ?? "GitHub";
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
  platform: SerperPlatform
): RawCandidatePost[] {
  const out: RawCandidatePost[] = [];

  results.forEach((item, index) => {
    const rawLink = item.link?.trim();
    if (!rawLink) return;

    const link = unwrapSearchResultUrl(rawLink);
    if (!link || !matchesExpectedPlatform(link, platform)) {
      return;
    }

    const title = (item.title ?? "").replace(/\s+/g, " ").trim();
    const snippet = (item.snippet ?? "").replace(/\s+/g, " ").trim();
    if (!title && !snippet) return;

    const { postedAt, postedTimestamp } = normalizeSerperDate(item.date);
    const position =
      typeof item.position === "number" && Number.isFinite(item.position)
        ? item.position
        : index + 1;

    let community = "LinkedIn Post";
    let author: string | null = null;

    if (platform === "reddit") {
      community = parseRedditCommunity(link);
    } else if (platform === "x") {
      const parsed = parseXMeta(link);
      community = parsed.community;
      author = parsed.author;
    } else if (platform === "bluesky") {
      const parsed = parseBlueskyMeta(link);
      community = parsed.community;
      author = parsed.author;
    } else if (platform === "github") {
      community = parseGitHubCommunity(link);
    } else if (platform === "indiehackers") {
      community = "Indie Hackers";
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
      serperPosition: position,
      ranksOnGoogle: position <= 3,
    });
  });

  return out;
}

const SERPER_PREFIX_BY_PLATFORM: Record<SerperPlatform, string> = {
  reddit: "site:reddit.com/r/",
  x: '(site:x.com OR site:twitter.com) "/status/"',
  linkedin: "site:linkedin.com/posts",
  bluesky: "site:bsky.app/profile/ inurl:post",
  github: "site:github.com (inurl:discussions OR inurl:issues)",
  indiehackers: "site:indiehackers.com/post/",
};

async function fetchSerperPlatform(
  apiKey: string,
  platform: SerperPlatform,
  queries: string[]
): Promise<RawCandidatePost[]> {
  const prefix = SERPER_PREFIX_BY_PLATFORM[platform];
  const trimmedQueries = queries.map((q) => q.trim()).filter(Boolean);
  if (trimmedQueries.length === 0) return [];

  const tasks = trimmedQueries.map(async (rawQuery, idx) => {
    const fullQuery = `${prefix} (${rawQuery})`;
    const tbs: "qdr:m" | "qdr:y" =
      trimmedQueries.length > 1 && idx === 0 ? "qdr:m" : "qdr:y";
    const organic = await querySerper(apiKey, fullQuery, tbs);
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
      serperPosition: null,
      ranksOnGoogle: false,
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

async function fetchStackOverflow(
  profile: ProductProfile
): Promise<{ candidates: RawCandidatePost[]; ok: boolean }> {
  if (!profile.isTechnical) {
    return { candidates: [], ok: false };
  }

  const query = profile.queries.stackoverflow[0]?.trim();
  if (!query) {
    return { candidates: [], ok: false };
  }

  const params = new URLSearchParams({
    order: "desc",
    sort: "creation",
    q: query,
    site: "stackoverflow",
    filter: "withbody",
    pagesize: "6",
  });

  const seKey = process.env.STACKEXCHANGE_API_KEY?.trim();
  if (seKey) {
    params.set("key", seKey);
  }

  try {
    const response = await fetch(
      `https://api.stackexchange.com/2.3/search/advanced?${params.toString()}`,
      {
        method: "GET",
        signal: AbortSignal.timeout(SO_TIMEOUT_MS),
        headers: {
          Accept: "application/json",
        },
      }
    );

    if (!response.ok) {
      return { candidates: [], ok: false };
    }

    const data = (await response.json()) as StackOverflowResponse;
    if (typeof data.backoff === "number" && data.backoff > 0) {
      return {
        candidates: mapStackOverflowItems(data.items ?? []),
        ok: true,
      };
    }

    return {
      candidates: mapStackOverflowItems(data.items ?? []),
      ok: true,
    };
  } catch {
    return { candidates: [], ok: false };
  }
}

function mapStackOverflowItems(
  items: StackOverflowQuestion[]
): RawCandidatePost[] {
  const out: RawCandidatePost[] = [];

  for (const item of items) {
    if (!item.question_id || !item.link || !item.title) continue;

    const cleanTitle = decodeHtmlEntities(item.title).trim();
    const cleanBody = stripHtmlText(item.body ?? "");
    if (!cleanTitle && !cleanBody) continue;

    const primaryTag = item.tags?.[0]?.trim();
    const community = primaryTag
      ? `stackoverflow / ${primaryTag}`
      : "stackoverflow";
    const createdAt =
      typeof item.creation_date === "number" ? item.creation_date : null;

    out.push({
      id: `stackoverflow-${item.question_id}`,
      platform: "stackoverflow",
      community,
      author: item.owner?.display_name?.trim() || null,
      title: cleanTitle.slice(0, 180),
      snippet: (cleanBody || cleanTitle).slice(0, 420),
      url: item.link,
      postedAt: formatRelativeTime(createdAt),
      postedTimestamp: createdAt,
      serperPosition: null,
      ranksOnGoogle: false,
    });
  }

  return out;
}

function deduplicateAndBalance(
  rawList: RawCandidatePost[],
  scannedHost: string
): RawCandidatePost[] {
  const seenUrls = new Set<string>();
  const buckets = Object.fromEntries(
    ALL_PLATFORMS.map((platform) => [platform, [] as RawCandidatePost[]])
  ) as Record<Platform, RawCandidatePost[]>;

  for (const item of rawList) {
    const canonical = canonicalizeUrl(item.url);
    if (!canonical) continue;
    if (belongsToScannedHost(canonical, scannedHost)) continue;
    if (isLowQualitySnippet(item.title, item.snippet)) continue;
    if (isNoiseOrSelfPromo({ ...item, url: canonical }, scannedHost)) continue;

    const dedupeKey = getDedupeKey(canonical);
    if (seenUrls.has(dedupeKey)) continue;
    seenUrls.add(dedupeKey);

    buckets[item.platform].push({
      ...item,
      url: canonical,
    });
  }

  const balanced: RawCandidatePost[] = [];
  const pointers = Object.fromEntries(
    ALL_PLATFORMS.map((platform) => [platform, 0])
  ) as Record<Platform, number>;

  while (balanced.length < MAX_CANDIDATES) {
    let addedInRound = false;
    for (const platform of ALL_PLATFORMS) {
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

export interface FetchAllPlatformsOptions {
  onPlatformComplete?: (platform: Platform, count: number) => void;
}

export async function fetchAllPlatforms(
  profile: ProductProfile,
  options?: FetchAllPlatformsOptions
): Promise<{
  candidates: RawCandidatePost[];
  sourcesUsed: {
    serper: boolean;
    hnAlgolia: boolean;
    stackExchange: boolean;
  };
}> {
  const serperKey = process.env.SERPER_API_KEY?.trim();
  const useSerper = Boolean(serperKey);
  const emit = options?.onPlatformComplete;

  const filterPlatformHits = (items: RawCandidatePost[]): RawCandidatePost[] =>
    items.filter((item) => !isNoiseOrSelfPromo(item, profile.host));

  const runSerperTask = async (
    platform: SerperPlatform,
    queries: string[]
  ): Promise<RawCandidatePost[]> => {
    try {
      const items =
        useSerper && serperKey
          ? filterPlatformHits(
              await fetchSerperPlatform(serperKey, platform, queries)
            )
          : [];
      emit?.(platform, items.length);
      return items;
    } catch {
      emit?.(platform, 0);
      return [];
    }
  };

  const runHnTask = async () => {
    try {
      const res = await fetchHackerNews(profile.queries.hn);
      const filtered = filterPlatformHits(res.candidates);
      emit?.("hn", filtered.length);
      return { ok: res.ok, candidates: filtered };
    } catch {
      emit?.("hn", 0);
      return { ok: false, candidates: [] as RawCandidatePost[] };
    }
  };

  const runSoTask = async () => {
    try {
      const res = await fetchStackOverflow(profile);
      const filtered = filterPlatformHits(res.candidates);
      emit?.("stackoverflow", filtered.length);
      return { ok: res.ok, candidates: filtered };
    } catch {
      emit?.("stackoverflow", 0);
      return { ok: false, candidates: [] as RawCandidatePost[] };
    }
  };

  const [
    redditRes,
    xRes,
    linkedinRes,
    blueskyRes,
    githubRes,
    ihRes,
    hnRes,
    soRes,
  ] = await Promise.allSettled([
    runSerperTask("reddit", profile.queries.reddit),
    runSerperTask("x", profile.queries.x),
    runSerperTask("linkedin", profile.queries.linkedin),
    runSerperTask("bluesky", profile.queries.bluesky),
    runSerperTask("github", profile.queries.github),
    runSerperTask("indiehackers", profile.queries.indiehackers),
    runHnTask(),
    runSoTask(),
  ]);

  const combined: RawCandidatePost[] = [];
  for (const res of [
    redditRes,
    xRes,
    linkedinRes,
    blueskyRes,
    githubRes,
    ihRes,
  ]) {
    if (res.status === "fulfilled") combined.push(...res.value);
  }

  let hnOk = false;
  if (hnRes.status === "fulfilled") {
    hnOk = hnRes.value.ok;
    combined.push(...hnRes.value.candidates);
  }

  let soOk = false;
  if (soRes.status === "fulfilled") {
    soOk = soRes.value.ok;
    combined.push(...soRes.value.candidates);
  }

  return {
    candidates: deduplicateAndBalance(combined, profile.host),
    sourcesUsed: {
      serper: useSerper,
      hnAlgolia: hnOk,
      stackExchange: soOk,
    },
  };
}
