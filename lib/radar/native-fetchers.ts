import crypto from "node:crypto";
import { matchesExcludedKeyword } from "./filters.ts";
import type {
  ProductProfile,
  RawCandidatePost,
  TimeWindow,
} from "./types.ts";

const NATIVE_TIMEOUT_MS = 10_500;
const REDDIT_SEARCH_TIMEOUT_MS = 8_500;
const APIFY_TIMEOUT_MS = 12_000;

export interface NativeFetchResult {
  candidates: RawCandidatePost[];
  ok: boolean;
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

function formatUtcSinceDate(daysAgo: number): string {
  const date = new Date(Date.now() - daysAgo * 86_400 * 1_000);
  return date.toISOString().slice(0, 10);
}

function buildStableId(prefix: string, url: string): string {
  const digest = crypto
    .createHash("sha256")
    .update(url)
    .digest("base64url")
    .slice(0, 16);
  return `${prefix}-${digest}`;
}

export function expandCompetitorSpelling(name: string): string[] {
  const clean = cleanText(name.replace(/["()]/g, ""));
  if (!clean) return [];
  const variants = new Set<string>([clean]);

  // CamelCase -> spaced (e.g. "OpusClip" -> "Opus Clip", "ClickUp" -> "Click Up")
  const spaced = clean
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
  if (spaced && spaced.toLowerCase() !== clean.toLowerCase()) {
    variants.add(spaced);
  }

  // Spaced two-word brand -> collapsed (e.g. "Opus Clip" -> "OpusClip")
  const words = clean.split(" ").filter(Boolean);
  if (words.length === 2 && words.every((w) => w.length >= 2 && /^[A-Za-z]+$/.test(w))) {
    const joined = words
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join("");
    if (joined.toLowerCase() !== clean.toLowerCase()) {
      variants.add(joined);
    }
  }

  return [...variants].slice(0, 3);
}

export function buildRedditSearchQuery(
  profile: ProductProfile,
  excludeKeywords: readonly string[] = []
): string {
  void excludeKeywords;
  const compA = profile.competitors[0]?.trim().replace(/["()]/g, "") ?? "";
  const categoryWords = profile.category
    .trim()
    .replace(/["()]/g, "")
    .split(/\s+/)
    .slice(0, 3)
    .join(" ");
  const raw = compA
    ? `${compA} alternative`
    : `${categoryWords || profile.productName} recommend`;

  return cleanText(raw).slice(0, 65).trim();
}

export function buildXAdvancedQuery(
  profile: ProductProfile,
  timeWindow: TimeWindow,
  excludeKeywords: readonly string[]
): string {
  const expandedTerms: string[] = [];
  const seen = new Set<string>();
  for (const comp of profile.competitors.slice(0, 2)) {
    for (const variant of expandCompetitorSpelling(comp)) {
      const lower = variant.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        expandedTerms.push(variant.includes(" ") ? `"${variant}"` : variant);
      }
    }
  }
  const targets =
    expandedTerms.length > 1
      ? `(${expandedTerms.slice(0, 4).join(" OR ")})`
      : expandedTerms.length === 1
        ? expandedTerms[0]
        : `"${profile.category}"`;

  const sinceClause =
    timeWindow === "7d"
      ? `since:${formatUtcSinceDate(7)}`
      : timeWindow === "30d"
        ? `since:${formatUtcSinceDate(30)}`
        : "";

  const exclusions = excludeKeywords
    .slice(0, 3)
    .map((word) => (word.includes(" ") ? `-"${word}"` : `-${word}`))
    .join(" ");

  const parts = [
    targets,
    "(alternative OR pricing OR expensive OR switching OR recommend OR vs)",
    "-is:retweet -filter:retweets lang:en",
    sinceClause,
    exclusions,
  ].filter(Boolean);

  return parts.join(" ").slice(0, 420).trim();
}

export function buildLinkedInSearchQuery(
  profile: ProductProfile,
  excludeKeywords: readonly string[]
): string {
  const comp = profile.competitors[0]?.trim();
  const base = comp
    ? `${comp} alternative`
    : `${profile.category.split(/\s+/).slice(0, 3).join(" ")} software`;
  const exclusions = excludeKeywords
    .slice(0, 2)
    .map((word) => `-${word}`)
    .join(" ");
  return `${base}${exclusions ? ` ${exclusions}` : ""}`.slice(0, 120).trim();
}

function extractRedditList(payload: unknown): unknown[] {
  if (!payload || typeof payload !== "object") return [];
  const root = payload as Record<string, unknown>;
  if (Array.isArray(root.posts)) return root.posts;
  if (Array.isArray(root.comments)) return root.comments;
  if (Array.isArray(root.data)) return root.data;
  if (Array.isArray(root.results)) return root.results;
  return [];
}

function unwrapRedditNode(entry: unknown): Record<string, unknown> | null {
  if (!entry || typeof entry !== "object") return null;
  const rawObj = entry as Record<string, unknown>;
  return rawObj.data && typeof rawObj.data === "object"
    ? (rawObj.data as Record<string, unknown>)
    : rawObj;
}

function resolveRedditCommentUrl(post: Record<string, unknown>): string {
  const rawPermalink =
    typeof post.permalink === "string"
      ? post.permalink.trim()
      : typeof post.link_permalink === "string"
        ? post.link_permalink.trim()
        : "";
  const rawUrl =
    typeof post.url === "string"
      ? post.url.trim()
      : typeof post.link_url === "string"
        ? post.link_url.trim()
        : "";

  if (rawPermalink.startsWith("/")) {
    return `https://www.reddit.com${rawPermalink}`;
  }
  if (rawUrl.includes("reddit.com") && rawUrl.includes("/comments/")) {
    return rawUrl;
  }
  if (rawPermalink.startsWith("http")) {
    return rawPermalink;
  }
  return "";
}

function formatRedditCommunity(post: Record<string, unknown>): string {
  const rawSub =
    typeof post.subreddit === "string"
      ? post.subreddit.trim().replace(/^r\//i, "")
      : typeof post.subreddit_name_prefixed === "string"
        ? post.subreddit_name_prefixed.trim().replace(/^r\//i, "")
        : "";
  return rawSub ? `r/${rawSub}` : "Reddit";
}

function isSkippedRedditPostOrAuthor(
  post: Record<string, unknown>,
  rawAuthor: string,
  trimmedRawBody: string
): boolean {
  if (
    /^\[deleted\]$/i.test(rawAuthor) ||
    rawAuthor.toLowerCase() === "automoderator" ||
    Boolean(post.removed_by_category)
  ) {
    return true;
  }
  return /^\[(?:removed|deleted)\]$/i.test(trimmedRawBody);
}

export function parseScrapeCreatorsRedditPosts(
  payload: unknown,
  ownHost: string,
  excludeKeywords: readonly string[] = []
): RawCandidatePost[] {
  const rawList = extractRedditList(payload);
  if (rawList.length === 0) return [];

  const cleanOwnHost = ownHost.trim().toLowerCase().replace(/^www\./, "");
  const results: RawCandidatePost[] = [];

  for (const entry of rawList) {
    const post = unwrapRedditNode(entry);
    if (!post) continue;

    const rawTitle = typeof post.title === "string" ? cleanText(post.title) : "";
    if (!rawTitle || rawTitle.length < 10) continue;

    const rawAuthor =
      typeof post.author === "string" ? post.author.trim() : "";
    const rawBody =
      typeof post.selftext === "string"
        ? post.selftext
        : typeof post.body === "string"
          ? post.body
          : typeof post.text === "string"
            ? post.text
            : "";
    const trimmedRawBody = cleanText(rawBody);
    if (isSkippedRedditPostOrAuthor(post, rawAuthor, trimmedRawBody)) {
      continue;
    }

    const candidateUrl = resolveRedditCommentUrl(post);
    if (!candidateUrl || !candidateUrl.includes("/comments/")) continue;
    if (cleanOwnHost && candidateUrl.toLowerCase().includes(cleanOwnHost)) {
      continue;
    }

    const combinedText = `${rawTitle} ${trimmedRawBody}`;
    if (matchesExcludedKeyword(combinedText, excludeKeywords)) continue;

    const snippet = clampString(trimmedRawBody || rawTitle, 260);
    if (snippet.length < 18) continue;

    const validAuthor = rawAuthor
      ? rawAuthor.startsWith("u/")
        ? rawAuthor
        : `u/${rawAuthor}`
      : null;

    const ts = parseTimestampSeconds(post.created_utc ?? post.createdAt);
    const ups =
      typeof post.ups === "number"
        ? post.ups
        : typeof post.score === "number"
          ? post.score
          : 0;
    const numComments =
      typeof post.num_comments === "number" ? post.num_comments : 0;

    results.push({
      id: buildStableId("reddit", candidateUrl),
      platform: "reddit",
      community: formatRedditCommunity(post),
      author: validAuthor,
      title: clampString(rawTitle, 145),
      snippet,
      url: candidateUrl,
      postedAt: formatRelativeSeconds(ts),
      postedTimestamp: ts,
      ranksOnGoogle: false,
      engagementCount: Math.max(0, Math.round(ups + numComments)),
      fullBodyPreview: trimmedRawBody ? trimmedRawBody.slice(0, 600) : null,
    });

    if (results.length >= 12) break;
  }

  return results;
}

export function parseNativeRedditComments(
  payload: unknown,
  ownHost: string,
  excludeKeywords: readonly string[] = []
): RawCandidatePost[] {
  const rawList = extractRedditList(payload);
  if (rawList.length === 0) return [];

  const cleanOwnHost = ownHost.trim().toLowerCase().replace(/^www\./, "");
  const results: RawCandidatePost[] = [];

  for (const entry of rawList) {
    const comment = unwrapRedditNode(entry);
    if (!comment) continue;

    const rawAuthor =
      typeof comment.author === "string" ? comment.author.trim() : "";
    const rawBody =
      typeof comment.body === "string"
        ? comment.body
        : typeof comment.selftext === "string"
          ? comment.selftext
          : typeof comment.text === "string"
            ? comment.text
            : "";
    const trimmedBody = cleanText(rawBody);
    if (
      !trimmedBody ||
      trimmedBody.length < 24 ||
      isSkippedRedditPostOrAuthor(comment, rawAuthor, trimmedBody)
    ) {
      continue;
    }

    const candidateUrl = resolveRedditCommentUrl(comment);
    if (!candidateUrl || !candidateUrl.includes("/comments/")) continue;
    if (cleanOwnHost && candidateUrl.toLowerCase().includes(cleanOwnHost)) {
      continue;
    }

    const parentTitle =
      typeof comment.link_title === "string"
        ? cleanText(comment.link_title)
        : typeof comment.title === "string"
          ? cleanText(comment.title)
          : "";
    const combinedText = `${parentTitle} ${trimmedBody}`;
    if (matchesExcludedKeyword(combinedText, excludeKeywords)) continue;

    const title = clampString(parentTitle || trimmedBody, 145);
    const snippet = clampString(trimmedBody, 260);
    if (snippet.length < 20) continue;

    const validAuthor = rawAuthor
      ? rawAuthor.startsWith("u/")
        ? rawAuthor
        : `u/${rawAuthor}`
      : null;

    const ts = parseTimestampSeconds(comment.created_utc ?? comment.createdAt);
    const score =
      typeof comment.score === "number"
        ? comment.score
        : typeof comment.ups === "number"
          ? comment.ups
          : 0;

    results.push({
      id: buildStableId("reddit-comment", candidateUrl),
      platform: "reddit",
      community: formatRedditCommunity(comment),
      author: validAuthor,
      title,
      snippet,
      url: candidateUrl,
      postedAt: formatRelativeSeconds(ts),
      postedTimestamp: ts,
      ranksOnGoogle: false,
      engagementCount: Math.max(0, Math.round(score)),
      fullBodyPreview: trimmedBody.slice(0, 600),
    });

    if (results.length >= 10) break;
  }

  return results;
}

export function parseTwitterApiIoTweets(
  payload: unknown,
  ownHost: string,
  excludeKeywords: readonly string[] = []
): RawCandidatePost[] {
  if (!payload || typeof payload !== "object") return [];
  const root = payload as Record<string, unknown>;
  const rawList = Array.isArray(root.tweets)
    ? root.tweets
    : Array.isArray(root.data)
      ? root.data
      : [];

  const cleanOwnHost = ownHost.trim().toLowerCase().replace(/^www\./, "");
  const ownBrandSlug = (cleanOwnHost.split(".")[0] ?? "").toLowerCase();
  const results: RawCandidatePost[] = [];

  for (const entry of rawList) {
    if (!entry || typeof entry !== "object") continue;
    const tweet = entry as Record<string, unknown>;

    if (tweet.retweeted_tweet) continue;
    const rawText = typeof tweet.text === "string" ? cleanText(tweet.text) : "";
    if (!rawText || rawText.length < 24 || rawText.startsWith("RT @")) continue;
    if (/\b(airdrop|giveaway|whitelist spot|follow & retweet)\b/i.test(rawText)) {
      continue;
    }
    if (matchesExcludedKeyword(rawText, excludeKeywords)) continue;

    const authorObj =
      tweet.author && typeof tweet.author === "object"
        ? (tweet.author as Record<string, unknown>)
        : null;
    const userName =
      typeof authorObj?.userName === "string"
        ? authorObj.userName.trim().replace(/^@/, "")
        : typeof authorObj?.username === "string"
          ? authorObj.username.trim().replace(/^@/, "")
          : "";

    if (
      ownBrandSlug &&
      userName &&
      userName.toLowerCase() === ownBrandSlug
    ) {
      continue;
    }

    const tweetId =
      typeof tweet.id === "string"
        ? tweet.id.trim()
        : typeof tweet.id === "number"
          ? String(tweet.id)
          : "";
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
      typeof authorObj?.description === "string"
        ? clampString(authorObj.description, 90)
        : null;
    const followers =
      typeof authorObj?.followers === "number" && Number.isFinite(authorObj.followers)
        ? Math.max(0, Math.round(authorObj.followers))
        : null;

    const likes = typeof tweet.likeCount === "number" ? tweet.likeCount : 0;
    const replies = typeof tweet.replyCount === "number" ? tweet.replyCount : 0;
    const retweets =
      typeof tweet.retweetCount === "number" ? tweet.retweetCount : 0;
    const ts = parseTimestampSeconds(tweet.createdAt ?? tweet.created_at);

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

export function parseApifyLinkedInPosts(
  items: unknown,
  excludeKeywords: readonly string[] = []
): RawCandidatePost[] {
  if (!Array.isArray(items)) return [];
  const results: RawCandidatePost[] = [];

  for (const entry of items) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;

    const url =
      typeof item.linkedinUrl === "string"
        ? item.linkedinUrl.trim()
        : typeof item.url === "string"
          ? item.url.trim()
          : "";
    if (!url || !url.includes("linkedin.com")) continue;

    const rawText =
      typeof item.content === "string"
        ? cleanText(item.content)
        : typeof item.text === "string"
          ? cleanText(item.text)
          : "";
    if (!rawText || rawText.length < 24) continue;
    if (matchesExcludedKeyword(rawText, excludeKeywords)) continue;

    const authorObj =
      item.author && typeof item.author === "object"
        ? (item.author as Record<string, unknown>)
        : null;
    const authorName =
      typeof authorObj?.name === "string" ? cleanText(authorObj.name) : null;
    const authorHeadlineRaw =
      typeof authorObj?.info === "string"
        ? authorObj.info
        : typeof authorObj?.headline === "string"
          ? authorObj.headline
          : typeof authorObj?.position === "string"
            ? authorObj.position
            : "";
    const authorHeadline = authorHeadlineRaw
      ? clampString(authorHeadlineRaw, 90)
      : null;

    const postedAtObj =
      item.postedAt && typeof item.postedAt === "object"
        ? (item.postedAt as Record<string, unknown>)
        : null;
    const ts = parseTimestampSeconds(
      postedAtObj?.timestamp ?? postedAtObj?.date ?? item.postedAt
    );

    const engObj =
      item.engagement && typeof item.engagement === "object"
        ? (item.engagement as Record<string, unknown>)
        : null;
    const likes = typeof engObj?.likes === "number" ? engObj.likes : 0;
    const comments = typeof engObj?.comments === "number" ? engObj.comments : 0;

    results.push({
      id: buildStableId("linkedin", url),
      platform: "linkedin",
      community: authorName || "LinkedIn Post",
      author: authorName || null,
      authorHeadline,
      title: clampString(rawText, 135),
      snippet: clampString(rawText, 260),
      url,
      postedAt: formatRelativeSeconds(ts),
      postedTimestamp: ts,
      ranksOnGoogle: false,
      engagementCount: Math.max(0, Math.round(likes + comments)),
      fullBodyPreview: rawText.slice(0, 600),
    });

    if (results.length >= 8) break;
  }

  return results;
}

export function parseScrapeCreatorsLinkedInPosts(
  payload: unknown,
  excludeKeywords: readonly string[] = []
): RawCandidatePost[] {
  if (!payload || typeof payload !== "object") return [];
  const root = payload as Record<string, unknown>;
  const rawList = Array.isArray(root.posts)
    ? root.posts
    : Array.isArray(root.data)
      ? root.data
      : [];

  const results: RawCandidatePost[] = [];

  for (const entry of rawList) {
    if (!entry || typeof entry !== "object") continue;
    const post = entry as Record<string, unknown>;

    const url =
      typeof post.url === "string"
        ? post.url.trim()
        : typeof post.linkedinUrl === "string"
          ? post.linkedinUrl.trim()
          : "";
    if (!url || !url.includes("linkedin.com")) continue;

    const rawText =
      typeof post.description === "string"
        ? cleanText(post.description)
        : typeof post.text === "string"
          ? cleanText(post.text)
          : typeof post.content === "string"
            ? cleanText(post.content)
            : typeof post.commentary === "string"
              ? cleanText(post.commentary)
              : "";
    if (!rawText || rawText.length < 24) continue;
    if (matchesExcludedKeyword(rawText, excludeKeywords)) continue;

    const authorObj =
      post.author && typeof post.author === "object"
        ? (post.author as Record<string, unknown>)
        : null;
    const authorName =
      typeof post.authorName === "string"
        ? cleanText(post.authorName)
        : typeof post.author === "string"
          ? cleanText(post.author)
          : typeof authorObj?.name === "string"
            ? cleanText(authorObj.name)
            : null;
    const authorHeadlineRaw =
      typeof post.authorHeadline === "string"
        ? post.authorHeadline
        : typeof authorObj?.headline === "string"
          ? authorObj.headline
          : typeof authorObj?.title === "string"
            ? authorObj.title
            : "";
    const authorHeadline = authorHeadlineRaw
      ? clampString(authorHeadlineRaw, 90)
      : null;
    const authorFollowers =
      typeof authorObj?.followers === "number" &&
      Number.isFinite(authorObj.followers)
        ? Math.round(authorObj.followers)
        : null;

    const ts = parseTimestampSeconds(post.datePublished ?? post.timestamp);
    const postedAgo =
      typeof post.publishedTimeAgo === "string" && post.publishedTimeAgo.trim()
        ? post.publishedTimeAgo.trim().slice(0, 24)
        : formatRelativeSeconds(ts);
    const commentsCount =
      typeof post.commentCount === "number"
        ? post.commentCount
        : Array.isArray(post.comments)
          ? post.comments.length
          : typeof post.numComments === "number"
            ? post.numComments
            : 0;
    const likesCount =
      typeof post.likeCount === "number"
        ? post.likeCount
        : typeof post.numLikes === "number"
          ? post.numLikes
          : 0;

    results.push({
      id: buildStableId("linkedin", url),
      platform: "linkedin",
      community: authorName || "LinkedIn Post",
      author: authorName || null,
      authorHeadline,
      authorFollowers,
      title: clampString(rawText, 135),
      snippet: clampString(rawText, 260),
      url,
      postedAt: postedAgo,
      postedTimestamp: ts,
      ranksOnGoogle: false,
      engagementCount: Math.max(0, Math.round(likesCount + commentsCount)),
      fullBodyPreview: rawText.slice(0, 600),
    });

    if (results.length >= 8) break;
  }

  return results;
}

export async function fetchNativeReddit(
  profile: ProductProfile,
  timeWindow: TimeWindow,
  excludeKeywords: readonly string[]
): Promise<NativeFetchResult> {
  const apiKey = process.env.SCRAPECREATORS_API_KEY?.trim();
  if (!apiKey) return { candidates: [], ok: false };

  const query = buildRedditSearchQuery(profile, excludeKeywords);
  const sort = timeWindow === "7d" ? "new" : "relevance";
  const timeframe =
    timeWindow === "7d" ? "week" : timeWindow === "30d" ? "month" : "year";

  const runSearch = async (
    filter: "posts" | "comments"
  ): Promise<{ ok: boolean; items: RawCandidatePost[] }> => {
    const params = new URLSearchParams({
      query,
      filter,
      sort,
      timeframe,
      trim: "true",
    });
    try {
      const response = await fetch(
        `https://api.scrapecreators.com/v1/reddit/search?${params.toString()}`,
        {
          method: "GET",
          headers: {
            "x-api-key": apiKey,
            Accept: "application/json",
          },
          signal: AbortSignal.timeout(REDDIT_SEARCH_TIMEOUT_MS),
        }
      );
      if (!response.ok) return { ok: false, items: [] };
      const data = (await response.json()) as unknown;
      return {
        ok: true,
        items:
          filter === "comments"
            ? parseNativeRedditComments(data, profile.host, excludeKeywords)
            : parseScrapeCreatorsRedditPosts(data, profile.host, excludeKeywords),
      };
    } catch {
      return { ok: false, items: [] };
    }
  };

  const [postsOutcome, commentsOutcome] = await Promise.all([
    runSearch("posts"),
    runSearch("comments"),
  ]);

  const seenUrls = new Set<string>();
  const combined: RawCandidatePost[] = [];
  for (const item of [...postsOutcome.items, ...commentsOutcome.items]) {
    const key = item.url.split("?")[0].replace(/\/+$/, "").toLowerCase();
    if (seenUrls.has(key)) continue;
    seenUrls.add(key);
    combined.push(item);
  }

  return {
    candidates: combined,
    ok: postsOutcome.ok || commentsOutcome.ok,
  };
}

export async function fetchNativeX(
  profile: ProductProfile,
  timeWindow: TimeWindow,
  excludeKeywords: readonly string[]
): Promise<NativeFetchResult> {
  const apiKey = process.env.TWITTERAPI_IO_KEY?.trim();
  if (!apiKey) return { candidates: [], ok: false };

  const runXSearch = async (
    windowArg: TimeWindow,
    queryType: "Latest" | "Top"
  ): Promise<NativeFetchResult> => {
    const params = new URLSearchParams({
      query: buildXAdvancedQuery(profile, windowArg, excludeKeywords),
      queryType,
    });
    const response = await fetch(
      `https://api.twitterapi.io/twitter/tweet/advanced_search?${params.toString()}`,
      {
        method: "GET",
        headers: {
          "X-API-Key": apiKey,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(NATIVE_TIMEOUT_MS),
      }
    );
    if (!response.ok) return { candidates: [], ok: false };

    const data = (await response.json()) as unknown;
    return {
      candidates: parseTwitterApiIoTweets(
        data,
        profile.host,
        excludeKeywords
      ),
      ok: true,
    };
  };

  try {
    const initial = await runXSearch(
      timeWindow,
      timeWindow === "7d" ? "Latest" : "Top"
    );
    if (
      timeWindow === "7d" &&
      initial.ok &&
      initial.candidates.length < 3
    ) {
      const broadened = await runXSearch("30d", "Top");
      if (broadened.ok && broadened.candidates.length > initial.candidates.length) {
        return broadened;
      }
    }
    return initial;
  } catch {
    return { candidates: [], ok: false };
  }
}

export async function fetchNativeBluesky(
  profile: ProductProfile,
  excludeKeywords: readonly string[] = []
): Promise<NativeFetchResult> {
  const comp = profile.competitors[0]?.trim();
  const variants = comp ? expandCompetitorSpelling(comp) : [];
  const rawQuery =
    variants.length > 0
      ? `${variants[0]} alternative`
      : profile.category.split(/\s+/).slice(0, 3).join(" ");
  if (!rawQuery) return { candidates: [], ok: false };

  try {
    const url = `https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${encodeURIComponent(
      rawQuery
    )}&sort=latest&limit=12`;
    const response = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "FindLeadsRadar/1.0 (+https://findleads.dev)",
      },
      signal: AbortSignal.timeout(4_500),
    });
    if (!response.ok) return { candidates: [], ok: false };

    const payload = (await response.json()) as {
      posts?: Array<{
        uri?: string;
        indexedAt?: string;
        author?: { handle?: string; displayName?: string };
        record?: { text?: string; createdAt?: string };
        likeCount?: number;
        replyCount?: number;
        repostCount?: number;
      }>;
    };

    const candidates: RawCandidatePost[] = [];
    for (const post of payload.posts ?? []) {
      const handle = post.author?.handle?.trim();
      const text = cleanText(post.record?.text ?? "");
      if (!handle || text.length < 20) continue;
      if (matchesExcludedKeyword(text, excludeKeywords)) continue;
      const rkey = post.uri?.split("/").pop()?.trim();
      if (!rkey) continue;
      const postUrl = `https://bsky.app/profile/${handle}/post/${rkey}`;
      const ts = parseTimestampSeconds(post.record?.createdAt ?? post.indexedAt);
      const engagement =
        (post.likeCount ?? 0) + (post.replyCount ?? 0) + (post.repostCount ?? 0);

      candidates.push({
        id: buildStableId("bsky", postUrl),
        platform: "bluesky",
        community: `@${handle}`,
        author: `@${handle}`,
        authorHeadline: post.author?.displayName?.trim() || null,
        title: clampString(text, 135),
        snippet: clampString(text, 260),
        url: postUrl,
        postedAt: formatRelativeSeconds(ts),
        postedTimestamp: ts,
        ranksOnGoogle: false,
        engagementCount: Math.max(0, Math.round(engagement)),
        fullBodyPreview: text.slice(0, 600),
      });
    }

    return { candidates, ok: true };
  } catch {
    return { candidates: [], ok: false };
  }
}

export async function fetchNativeLinkedIn(
  profile: ProductProfile,
  timeWindow: TimeWindow,
  excludeKeywords: readonly string[]
): Promise<NativeFetchResult> {
  const apifyToken = process.env.APIFY_API_TOKEN?.trim();
  const query = buildLinkedInSearchQuery(profile, excludeKeywords);

  if (apifyToken) {
    try {
      const response = await fetch(
        `https://api.apify.com/v2/actors/harvestapi~linkedin-post-search/run-sync-get-dataset-items?token=${encodeURIComponent(apifyToken)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            searchQueries: [query],
            postedLimit:
              timeWindow === "7d"
                ? "week"
                : timeWindow === "30d"
                  ? "month"
                  : "year",
            sortBy: timeWindow === "7d" ? "date" : "relevance",
            maxPosts: 8,
            scrapeComments: false,
            scrapeReactions: false,
          }),
          signal: AbortSignal.timeout(APIFY_TIMEOUT_MS),
        }
      );

      if (response.ok) {
        const items = (await response.json()) as unknown;
        return {
          candidates: parseApifyLinkedInPosts(items, excludeKeywords),
          ok: true,
        };
      }
    } catch {
      // Fall through cleanly to Path B if ScrapeCreators is available
    }
  }

  const scKey = process.env.SCRAPECREATORS_API_KEY?.trim();
  if (!scKey) return { candidates: [], ok: false };

  const params = new URLSearchParams({
    query,
    date_posted:
      timeWindow === "7d"
        ? "last-week"
        : timeWindow === "30d"
          ? "last-month"
          : "last-year",
  });

  try {
    const response = await fetch(
      `https://api.scrapecreators.com/v1/linkedin/search/posts?${params.toString()}`,
      {
        method: "GET",
        headers: {
          "x-api-key": scKey,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(11_500),
      }
    );
    if (!response.ok) return { candidates: [], ok: false };

    const data = (await response.json()) as unknown;
    return {
      candidates: parseScrapeCreatorsLinkedInPosts(data, excludeKeywords),
      ok: true,
    };
  } catch {
    return { candidates: [], ok: false };
  }
}
