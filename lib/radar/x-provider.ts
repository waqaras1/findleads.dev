import crypto from "node:crypto";
import { matchesExcludedKeyword } from "./filters.ts";
import type {
  ProductProfile,
  RawCandidatePost,
  TimeWindow,
} from "./types.ts";

const X_API_TIMEOUT_MS = 6_500;
const X_BASE = "https://api.scrapecreators.com/v1/twitter";

export interface HydratedXTweet {
  url: string;
  id: string;
  text: string;
  authorHandle: string | null;
  authorName: string | null;
  authorBio: string | null;
  authorFollowers: number | null;
  likeCount: number;
  replyCount: number;
  retweetCount: number;
  createdAt: string | null;
}

function cleanText(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function clampString(raw: string, maxLen: number): string {
  const cleaned = cleanText(raw);
  if (cleaned.length <= maxLen) return cleaned;
  const sliced = cleaned.slice(0, maxLen - 3);
  const spaceIdx = sliced.lastIndexOf(" ");
  return `${(spaceIdx > Math.floor(maxLen * 0.5) ? sliced.slice(0, spaceIdx) : sliced).trim()}...`;
}

function formatRelativeSeconds(timestampSeconds: number | null): string {
  if (!timestampSeconds || !Number.isFinite(timestampSeconds)) return "Recent";
  const now = Math.floor(Date.now() / 1000);
  const diff = Math.max(0, now - Math.floor(timestampSeconds));
  if (diff < 3_600) return `${Math.max(1, Math.floor(diff / 60))}m ago`;
  if (diff < 86_400) return `${Math.floor(diff / 3_600)}h ago`;
  if (diff < 30 * 86_400) return `${Math.floor(diff / 86_400)}d ago`;
  if (diff < 365 * 86_400) return `${Math.floor(diff / (30 * 86_400))}mo ago`;
  return `${Math.floor(diff / (365 * 86_400))}y ago`;
}

function parseTimestampSeconds(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value > 1e12 ? Math.floor(value / 1000) : Math.floor(value);
  }
  if (typeof value === "string" && value.trim()) {
    const num = Number(value.trim());
    if (Number.isFinite(num) && num > 1_000_000_000) {
      return num > 1e12 ? Math.floor(num / 1000) : Math.floor(num);
    }
    const parsedMs = Date.parse(value.trim());
    if (!Number.isNaN(parsedMs) && parsedMs > 0) {
      return Math.floor(parsedMs / 1000);
    }
  }
  return null;
}

function buildStableId(prefix: string, key: string): string {
  return `${prefix}-${crypto.createHash("sha1").update(key).digest("hex").slice(0, 16)}`;
}

export function isNativeXConfigured(): boolean {
  return Boolean(process.env.SCRAPECREATORS_API_KEY?.trim());
}

export function sanitizeXQueryForScrapeCreators(query: string): string {
  return (query ?? "")
    .replace(/(?:^|\s)-?filter:\S+/gi, " ")
    .replace(/(?:^|\s)-?since_time:\S+/gi, " ")
    .replace(/(?:^|\s)-?since:\S+/gi, " ")
    .replace(/(?:^|\s)-?until:\S+/gi, " ")
    .replace(/(?:^|\s)-?min_faves:\S+/gi, " ")
    .replace(/(?:^|\s)-?lang:\S+/gi, " ")
    .replace(/(?:^|\s)-is:retweet\b/gi, " ")
    .replace(/(?:^|\s)(-?)"([^"]*)"/g, (_match, neg: string, inner: string) => {
      return ` ${neg}${cleanText(inner)} `;
    })
    .replace(/\s+/g, " ")
    .replace(/\(\s*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 400);
}

function readIdString(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function normalizeTweetEntry(entry: unknown): Record<string, unknown> | null {
  if (!entry || typeof entry !== "object") return null;
  const root = entry as Record<string, unknown>;
  const legacy =
    root.legacy && typeof root.legacy === "object"
      ? (root.legacy as Record<string, unknown>)
      : null;
  const core =
    root.core && typeof root.core === "object"
      ? (root.core as Record<string, unknown>)
      : null;
  const userResults =
    (core?.user_results as Record<string, unknown> | undefined)?.result &&
    typeof (core?.user_results as Record<string, unknown>).result === "object"
      ? ((core?.user_results as Record<string, unknown>).result as Record<string, unknown>)
      : null;
  const legacyUser =
    userResults?.legacy && typeof userResults.legacy === "object"
      ? (userResults.legacy as Record<string, unknown>)
      : null;
  const authorObj =
    root.author && typeof root.author === "object"
      ? (root.author as Record<string, unknown>)
      : root.user && typeof root.user === "object"
        ? (root.user as Record<string, unknown>)
        : legacyUser ?? null;

  const rawText =
    typeof root.text === "string"
      ? root.text
      : typeof legacy?.full_text === "string"
        ? legacy.full_text
        : typeof root.full_text === "string"
          ? root.full_text
          : "";

  const userNameRaw =
    typeof authorObj?.userName === "string"
      ? authorObj.userName
      : typeof authorObj?.username === "string"
        ? authorObj.username
        : typeof authorObj?.screen_name === "string"
          ? authorObj.screen_name
          : "";
  const userName = userNameRaw.trim().replace(/^@/, "");

  const authorName =
    typeof authorObj?.name === "string"
      ? cleanText(authorObj.name)
      : typeof authorObj?.displayName === "string"
        ? cleanText(authorObj.displayName)
        : null;

  const description =
    typeof authorObj?.description === "string"
      ? authorObj.description
      : typeof authorObj?.bio === "string"
        ? authorObj.bio
        : null;

  const followersRaw =
    authorObj?.followers ??
    authorObj?.followers_count ??
    authorObj?.followerCount ??
    legacyUser?.followers_count;

  const normalized: Record<string, unknown> = {
    ...root,
    text: rawText,
    id: readIdString(root.id_str ?? root.rest_id ?? root.id ?? legacy?.id_str),
    userName,
    authorName,
    authorBio: description,
    authorFollowers: followersRaw,
    likeCount:
      typeof root.likeCount === "number"
        ? root.likeCount
        : typeof root.favorite_count === "number"
          ? root.favorite_count
          : typeof legacy?.favorite_count === "number"
            ? legacy.favorite_count
            : 0,
    replyCount:
      typeof root.replyCount === "number"
        ? root.replyCount
        : typeof root.reply_count === "number"
          ? root.reply_count
          : typeof legacy?.reply_count === "number"
            ? legacy.reply_count
            : 0,
    retweetCount:
      typeof root.retweetCount === "number"
        ? root.retweetCount
        : typeof root.retweet_count === "number"
          ? root.retweet_count
          : typeof legacy?.retweet_count === "number"
            ? legacy.retweet_count
            : 0,
    createdAt:
      root.createdAt ??
      root.created_at ??
      legacy?.created_at ??
      null,
    url: typeof root.url === "string" ? root.url : null,
    isRetweet:
      Boolean(root.isRetweet) ||
      Boolean(root.retweeted_tweet) ||
      Boolean(legacy?.retweeted_status_result),
  };
  return normalized;
}

export function parseScrapeCreatorsXTweets(
  payload: unknown,
  ownHost: string,
  excludeKeywords: readonly string[] = []
): RawCandidatePost[] {
  if (!payload || typeof payload !== "object") return [];
  const root = payload as Record<string, unknown>;
  const rawList = Array.isArray(root.tweets)
    ? root.tweets
    : Array.isArray(root.posts)
      ? root.posts
      : Array.isArray(root.data)
        ? root.data
        : Array.isArray(payload)
          ? payload
          : [];

  const cleanOwnHost = ownHost.trim().toLowerCase().replace(/^www\./, "");
  const ownBrandSlug = (cleanOwnHost.split(".")[0] ?? "").toLowerCase();
  const results: RawCandidatePost[] = [];

  for (const entry of rawList) {
    const tweet = normalizeTweetEntry(entry);
    if (!tweet) continue;
    if (tweet.isRetweet) continue;
    const rawText = typeof tweet.text === "string" ? cleanText(tweet.text) : "";
    if (!rawText || rawText.length < 24 || rawText.startsWith("RT @")) continue;
    if (/\b(airdrop|giveaway|whitelist spot|follow & retweet)\b/i.test(rawText)) {
      continue;
    }
    if (matchesExcludedKeyword(rawText, excludeKeywords)) continue;

    const userName = typeof tweet.userName === "string" ? tweet.userName : "";
    if (
      ownBrandSlug &&
      userName &&
      userName.toLowerCase() === ownBrandSlug
    ) {
      continue;
    }

    const tweetId = typeof tweet.id === "string" ? tweet.id : "";
    const rawUrl = typeof tweet.url === "string" ? tweet.url.trim() : "";
    const canonicalTweetUrl = rawUrl
      ? rawUrl.replace(/^https?:\/\/(?:www\.)?twitter\.com/i, "https://x.com")
      : userName && tweetId
        ? `https://x.com/${userName}/status/${tweetId}`
        : "";

    if (!canonicalTweetUrl || !canonicalTweetUrl.includes("/status/")) continue;
    if (cleanOwnHost && rawText.toLowerCase().includes(`https://${cleanOwnHost}`)) {
      continue;
    }

    const bio =
      typeof tweet.authorBio === "string"
        ? clampString(tweet.authorBio, 90)
        : null;
    const followersRaw = tweet.authorFollowers;
    const followers =
      typeof followersRaw === "number" && Number.isFinite(followersRaw)
        ? Math.max(0, Math.round(followersRaw))
        : typeof followersRaw === "string" && Number.isFinite(Number(followersRaw))
          ? Math.max(0, Math.round(Number(followersRaw)))
          : null;

    const likes = typeof tweet.likeCount === "number" ? tweet.likeCount : 0;
    const replies = typeof tweet.replyCount === "number" ? tweet.replyCount : 0;
    const retweets =
      typeof tweet.retweetCount === "number" ? tweet.retweetCount : 0;
    const ts = parseTimestampSeconds(tweet.createdAt);

    results.push({
      id: buildStableId("x", canonicalTweetUrl),
      platform: "x",
      community: userName ? `@${userName}` : "X.com",
      author: userName ? `@${userName}` : null,
      authorHeadline: bio || null,
      authorFollowers: followers,
      title: clampString(rawText, 135),
      snippet: clampString(rawText, 260),
      url: canonicalTweetUrl,
      postedAt: formatRelativeSeconds(ts),
      postedTimestamp: ts,
      ranksOnGoogle: false,
      engagementCount: Math.max(0, Math.round(likes + replies + retweets)),
      fullBodyPreview: rawText.slice(0, 500),
    });

    if (results.length >= 10) break;
  }

  return results;
}

export async function searchXPosts(
  query: string,
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number }
): Promise<{ candidates: RawCandidatePost[]; ok: boolean }> {
  const apiKey = process.env.SCRAPECREATORS_API_KEY?.trim();
  if (!apiKey) return { candidates: [], ok: false };
  const sanitized = sanitizeXQueryForScrapeCreators(query);
  if (!sanitized) return { candidates: [], ok: false };
  const fetchImpl = options?.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(
      `${X_BASE}/search/posts?query=${encodeURIComponent(sanitized)}`,
      {
        method: "GET",
        headers: {
          "x-api-key": apiKey,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(options?.timeoutMs ?? X_API_TIMEOUT_MS),
      }
    );
    if (!response.ok) return { candidates: [], ok: false };
    const data = (await response.json()) as unknown;
    return {
      candidates: parseScrapeCreatorsXTweets(data, ""),
      ok: true,
    };
  } catch {
    return { candidates: [], ok: false };
  }
}

export async function fetchNativeXPosts(
  profile: ProductProfile,
  timeWindow: TimeWindow,
  excludeKeywords: readonly string[],
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number }
): Promise<{ candidates: RawCandidatePost[]; ok: boolean }> {
  const apiKey = process.env.SCRAPECREATORS_API_KEY?.trim();
  if (!apiKey) return { candidates: [], ok: false };

  const queries = (profile.queries.x ?? [])
    .map((q) => sanitizeXQueryForScrapeCreators(q))
    .filter(Boolean)
    .slice(0, 2);
  if (queries.length === 0) {
    queries.push(
      sanitizeXQueryForScrapeCreators(
        profile.competitors[0]
          ? `${profile.competitors[0]} alternative`
          : profile.category
      )
    );
  }

  const fetchImpl = options?.fetchImpl ?? fetch;
  const runQuery = async (query: string) => {
    try {
      const response = await fetchImpl(
        `${X_BASE}/search/posts?query=${encodeURIComponent(query)}`,
        {
          method: "GET",
          headers: {
            "x-api-key": apiKey,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(options?.timeoutMs ?? X_API_TIMEOUT_MS),
        }
      );
      if (!response.ok) return { candidates: [], ok: false };
      const data = (await response.json()) as unknown;
      return {
        candidates: parseScrapeCreatorsXTweets(
          data,
          profile.host,
          excludeKeywords
        ),
        ok: true,
      };
    } catch {
      return { candidates: [], ok: false };
    }
  };

  const results = await Promise.all(queries.map((q) => runQuery(q)));
  const seen = new Set<string>();
  const combined: RawCandidatePost[] = [];
  for (const result of results) {
    for (const candidate of result.candidates) {
      const key = candidate.url.split("?")[0].replace(/\/+$/, "").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(candidate);
    }
  }
  return {
    candidates: combined,
    ok: results.some((r) => r.ok),
  };
}

export async function hydrateXTweet(
  tweetUrl: string,
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number }
): Promise<HydratedXTweet | null> {
  const apiKey = process.env.SCRAPECREATORS_API_KEY?.trim();
  if (!apiKey) return null;
  const cleanUrl = (tweetUrl ?? "").trim();
  if (!/\/status(?:es)?\/\d+/i.test(cleanUrl)) return null;
  const fetchImpl = options?.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(
      `${X_BASE}/tweet?url=${encodeURIComponent(cleanUrl)}&cache_max_age=7d`,
      {
        method: "GET",
        headers: {
          "x-api-key": apiKey,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(options?.timeoutMs ?? X_API_TIMEOUT_MS),
      }
    );
    if (!response.ok) return null;
    const payload = (await response.json()) as Record<string, unknown>;
    const root =
      payload.tweet && typeof payload.tweet === "object"
        ? (payload.tweet as Record<string, unknown>)
        : payload.data && typeof payload.data === "object"
          ? (payload.data as Record<string, unknown>)
          : payload;
    const normalized = normalizeTweetEntry(root);
    if (!normalized) return null;
    const text = typeof normalized.text === "string" ? cleanText(normalized.text) : "";
    if (!text) return null;
    const userName = typeof normalized.userName === "string" ? normalized.userName : "";
    const id = typeof normalized.id === "string" ? normalized.id : "";
    const canonicalUrl =
      typeof normalized.url === "string" && normalized.url.includes("/status/")
        ? normalized.url.replace(/^https?:\/\/(?:www\.)?twitter\.com/i, "https://x.com")
        : userName && id
          ? `https://x.com/${userName}/status/${id}`
          : cleanUrl;
    const followersRaw = normalized.authorFollowers;
    return {
      url: canonicalUrl,
      id,
      text,
      authorHandle: userName ? `@${userName}` : null,
      authorName:
        typeof normalized.authorName === "string" ? normalized.authorName : null,
      authorBio:
        typeof normalized.authorBio === "string"
          ? cleanText(normalized.authorBio)
          : null,
      authorFollowers:
        typeof followersRaw === "number" && Number.isFinite(followersRaw)
          ? followersRaw
          : null,
      likeCount:
        typeof normalized.likeCount === "number" ? normalized.likeCount : 0,
      replyCount:
        typeof normalized.replyCount === "number" ? normalized.replyCount : 0,
      retweetCount:
        typeof normalized.retweetCount === "number" ? normalized.retweetCount : 0,
      createdAt:
        typeof normalized.createdAt === "string" ? normalized.createdAt : null,
    };
  } catch {
    return null;
  }
}


export interface XUserProfileHint {
  handle: string;
  fullName: string | null;
  bio: string | null;
  location: string | null;
  followers: number | null;
  websiteUrl: string | null;
  avatarUrl: string | null;
  profileUrl: string;
}

export async function fetchXUserFromScrapeCreators(
  rawHandle: string,
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number }
): Promise<XUserProfileHint | null> {
  const apiKey = process.env.SCRAPECREATORS_API_KEY?.trim();
  const handle = rawHandle.trim().replace(/^@/, "");
  if (!apiKey || !handle) return null;
  const fetchImpl = options?.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl(
      `${X_BASE}/user?username=${encodeURIComponent(handle)}`,
      {
        method: "GET",
        headers: { "x-api-key": apiKey, Accept: "application/json" },
        signal: AbortSignal.timeout(options?.timeoutMs ?? X_API_TIMEOUT_MS),
      }
    );
    if (!response.ok) return null;
    const payload = (await response.json()) as Record<string, unknown>;
    const root =
      payload.user && typeof payload.user === "object"
        ? (payload.user as Record<string, unknown>)
        : payload.data && typeof payload.data === "object"
          ? (payload.data as Record<string, unknown>)
          : payload;
    const legacy =
      root.legacy && typeof root.legacy === "object"
        ? (root.legacy as Record<string, unknown>)
        : null;
    const leaf = legacy ?? root;
    const userNameRaw =
      typeof leaf.userName === "string"
        ? leaf.userName
        : typeof leaf.username === "string"
          ? leaf.username
          : typeof leaf.screen_name === "string"
            ? leaf.screen_name
            : handle;
    const userName = userNameRaw.trim().replace(/^@/, "") || handle;
    const nameRaw =
      typeof leaf.name === "string"
        ? leaf.name
        : typeof leaf.displayName === "string"
          ? leaf.displayName
          : typeof leaf.display_name === "string"
            ? leaf.display_name
            : "";
    const bioRaw =
      typeof leaf.description === "string"
        ? leaf.description
        : typeof leaf.bio === "string"
          ? leaf.bio
          : "";
    const locationRaw = typeof leaf.location === "string" ? leaf.location : "";
    const followersRaw =
      leaf.followers ??
      leaf.followers_count ??
      leaf.followerCount ??
      root.followers;
    const followers =
      typeof followersRaw === "number" && Number.isFinite(followersRaw)
        ? followersRaw
        : typeof followersRaw === "string" && Number.isFinite(Number(followersRaw))
          ? Number(followersRaw)
          : null;
    const avatarRaw =
      typeof leaf.profilePicture === "string"
        ? leaf.profilePicture
        : typeof leaf.profile_image_url_https === "string"
          ? leaf.profile_image_url_https
          : typeof leaf.avatar === "string"
            ? leaf.avatar
            : null;
    const websiteRaw = (() => {
      if (typeof leaf.url === "string" && leaf.url.trim()) return leaf.url.trim();
      const entities = leaf.entities;
      if (entities && typeof entities === "object") {
        for (const key of ["url", "description"]) {
          const entry = (entities as Record<string, unknown>)[key];
          if (!entry || typeof entry !== "object") continue;
          const urls = (entry as Record<string, unknown>).urls;
          if (!Array.isArray(urls)) continue;
          const first = urls[0];
          if (!first || typeof first !== "object") continue;
          const expanded = (first as Record<string, unknown>).expanded_url;
          if (typeof expanded === "string" && expanded.trim()) return expanded.trim();
        }
      }
      return null;
    })();

    return {
      handle: userName,
      fullName: nameRaw.trim() ? cleanText(nameRaw) : null,
      bio: bioRaw.trim() ? cleanText(bioRaw) : null,
      location: locationRaw.trim() ? cleanText(locationRaw) : null,
      followers,
      websiteUrl: websiteRaw,
      avatarUrl: avatarRaw,
      profileUrl: `https://x.com/${userName}`,
    };
  } catch {
    return null;
  }
}
