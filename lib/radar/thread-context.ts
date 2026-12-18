import { decodeHtmlEntities } from "./scrape.ts";
import type { Platform } from "./types.ts";

const HYDRATE_TIMEOUT_MS = 3_200;
const NATIVE_HYDRATE_TIMEOUT_MS = 6_500;
const MAX_CONTEXT_CHARS = 1_400;
const MAX_GITHUB_CONTEXT_CHARS = 1_500;
const THREAD_CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_THREAD_CACHE_ENTRIES = 250;

export interface HydratedThreadContext {
  text: string;
  replyCount: number;
  source?: "full_thread";
}

interface ThreadCacheEntry {
  value: HydratedThreadContext;
  expiresAt: number;
}

const globalForThreadCache = globalThis as typeof globalThis & {
  __findLeadsThreadCache?: Map<string, ThreadCacheEntry>;
};

function getThreadCache(): Map<string, ThreadCacheEntry> {
  if (!globalForThreadCache.__findLeadsThreadCache) {
    globalForThreadCache.__findLeadsThreadCache = new Map();
  }
  return globalForThreadCache.__findLeadsThreadCache;
}

function normalizeThreadCacheUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const pathname = parsed.pathname.replace(/\/+$/, "");
    return `${host}${pathname}`.toLowerCase();
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

export interface ParsedGitHubIssue {
  owner: string;
  repo: string;
  issueNumber: string;
}

function cleanHtml(raw: string): string {
  return decodeHtmlEntities(
    raw
      .replace(/<p>/gi, " ")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();
}

function cleanPlainText(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#>*_~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function clampContext(
  parts: string[],
  maxChars = MAX_CONTEXT_CHARS
): string | null {
  const joined = parts.filter(Boolean).join("\n\n").trim();
  if (!joined) return null;
  if (joined.length <= maxChars) return joined;
  return `${joined.slice(0, maxChars - 3).trim()}...`;
}

export function parseGitHubIssueUrl(url: string): ParsedGitHubIssue | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (host !== "github.com" && host !== "www.github.com") {
      return null;
    }

    const match = parsed.pathname.match(
      /^\/([^/]+)\/([^/]+)\/issues\/(\d+)(?:\/|$)/
    );
    if (!match) {
      return null;
    }

    return {
      owner: match[1],
      repo: match[2],
      issueNumber: match[3],
    };
  } catch {
    return null;
  }
}

async function hydrateHackerNews(
  url: string
): Promise<HydratedThreadContext | null> {
  const match = url.match(/[?&]id=(\d+)/);
  const itemId = match?.[1];
  if (!itemId) return null;

  const response = await fetch(
    `https://hn.algolia.com/api/v1/items/${encodeURIComponent(itemId)}`,
    {
      method: "GET",
      signal: AbortSignal.timeout(HYDRATE_TIMEOUT_MS),
      headers: { Accept: "application/json" },
    }
  );
  if (!response.ok) return null;

  const data = (await response.json()) as {
    text?: string | null;
    title?: string | null;
    children?: Array<{ text?: string | null; author?: string | null }>;
  };

  const parts: string[] = [];
  const mainBody = data.text ? cleanHtml(data.text) : "";
  if (mainBody) {
    parts.push(`Post:\n${mainBody.slice(0, 550)}`);
  }

  const replies = (data.children ?? [])
    .map((child) => (child.text ? cleanHtml(child.text) : ""))
    .filter((text) => text.length > 20)
    .slice(0, 3)
    .map((text) => `- ${text.slice(0, 260)}`);

  if (replies.length > 0) {
    parts.push(`Existing replies:\n${replies.join("\n")}`);
  }

  const text = clampContext(parts);
  if (!text) return null;
  return { text, replyCount: replies.length };
}

async function hydrateBluesky(
  url: string
): Promise<HydratedThreadContext | null> {
  const match = url.match(/bsky\.app\/profile\/([^/]+)\/post\/([^/?#]+)/i);
  const handle = match?.[1];
  const rkey = match?.[2];
  if (!handle || !rkey) return null;

  const atUri = `at://${handle}/app.bsky.feed.post/${rkey}`;
  const response = await fetch(
    `https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?uri=${encodeURIComponent(atUri)}&depth=2`,
    {
      method: "GET",
      signal: AbortSignal.timeout(HYDRATE_TIMEOUT_MS),
      headers: { Accept: "application/json" },
    }
  );
  if (!response.ok) return null;

  const data = (await response.json()) as {
    thread?: {
      post?: { record?: { text?: string } };
      replies?: Array<{ post?: { record?: { text?: string } } }>;
    };
  };

  const parts: string[] = [];
  const postText = data.thread?.post?.record?.text?.trim();
  if (postText) {
    parts.push(`Post:\n${postText.slice(0, 450)}`);
  }

  const replies = (data.thread?.replies ?? [])
    .map((item) => item.post?.record?.text?.trim() ?? "")
    .filter((text) => text.length > 10)
    .slice(0, 3)
    .map((text) => `- ${text.slice(0, 240)}`);

  if (replies.length > 0) {
    parts.push(`Existing replies:\n${replies.join("\n")}`);
  }

  const text = clampContext(parts);
  if (!text) return null;
  return { text, replyCount: replies.length };
}

async function hydrateStackOverflow(
  url: string
): Promise<HydratedThreadContext | null> {
  const match = url.match(/stackoverflow\.com\/questions\/(\d+)/i);
  const questionId = match?.[1];
  if (!questionId) return null;

  const params = new URLSearchParams({
    order: "desc",
    sort: "votes",
    site: "stackoverflow",
    filter: "withbody",
    pagesize: "2",
  });
  const seKey = process.env.STACKEXCHANGE_API_KEY?.trim();
  if (seKey) params.set("key", seKey);

  const response = await fetch(
    `https://api.stackexchange.com/2.3/questions/${encodeURIComponent(questionId)}/answers?${params.toString()}`,
    {
      method: "GET",
      signal: AbortSignal.timeout(HYDRATE_TIMEOUT_MS),
      headers: { Accept: "application/json" },
    }
  );
  if (!response.ok) return null;

  const data = (await response.json()) as {
    items?: Array<{ body?: string; score?: number }>;
  };

  const answers = (data.items ?? [])
    .map((ans) => (ans.body ? cleanHtml(ans.body) : ""))
    .filter((text) => text.length > 20)
    .slice(0, 2)
    .map((text) => `- ${text.slice(0, 620)}`);

  if (answers.length === 0) return null;
  const text = clampContext([`Existing answers:\n${answers.join("\n")}`]);
  if (!text) return null;
  return { text, replyCount: answers.length };
}

async function hydrateGitHubIssue(
  url: string
): Promise<HydratedThreadContext | null> {
  const parsed = parseGitHubIssueUrl(url);
  if (!parsed) return null;

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "FindLeadsBot/1.0",
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const baseApi = `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/issues/${encodeURIComponent(parsed.issueNumber)}`;

  const [issueRes, commentsRes] = await Promise.allSettled([
    fetch(baseApi, {
      method: "GET",
      signal: AbortSignal.timeout(HYDRATE_TIMEOUT_MS),
      headers,
    }),
    fetch(`${baseApi}/comments?per_page=4`, {
      method: "GET",
      signal: AbortSignal.timeout(HYDRATE_TIMEOUT_MS),
      headers,
    }),
  ]);

  const parts: string[] = [];

  if (issueRes.status === "fulfilled" && issueRes.value.ok) {
    const issueData = (await issueRes.value.json()) as { body?: string | null };
    const cleanIssue = issueData.body ? cleanPlainText(issueData.body) : "";
    if (cleanIssue) {
      parts.push(`Issue:\n${cleanIssue.slice(0, 550)}`);
    }
  }

  let replyCount = 0;
  if (commentsRes.status === "fulfilled" && commentsRes.value.ok) {
    const rawComments = (await commentsRes.value.json()) as Array<{
      body?: string | null;
      user?: { type?: string | null } | null;
    }>;

    if (Array.isArray(rawComments)) {
      const replies = rawComments
        .filter((comment) => comment.user?.type !== "Bot")
        .map((comment) => (comment.body ? cleanPlainText(comment.body) : ""))
        .filter((body) => body.length > 15)
        .slice(0, 4)
        .map((body) => `- ${body.slice(0, 220)}`);

      if (replies.length > 0) {
        replyCount = replies.length;
        parts.push(`Existing replies:\n${replies.join("\n")}`);
      }
    }
  }

  const text = clampContext(parts, MAX_GITHUB_CONTEXT_CHARS);
  if (!text) return null;
  return { text, replyCount };
}

async function hydrateReddit(
  url: string
): Promise<HydratedThreadContext | null> {
  const apiKey = process.env.SCRAPECREATORS_API_KEY?.trim();
  if (!apiKey) return null;
  if (!/reddit\.com/i.test(url) || !url.includes("/comments/")) return null;

  const params = new URLSearchParams({
    url,
    trim: "true",
  });

  const response = await fetch(
    `https://api.scrapecreators.com/v1/reddit/post/comments?${params.toString()}`,
    {
      method: "GET",
      headers: {
        "x-api-key": apiKey,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(NATIVE_HYDRATE_TIMEOUT_MS),
    }
  );
  if (!response.ok) return null;

  const payload = (await response.json()) as Record<string, unknown>;
  const root =
    payload.data && typeof payload.data === "object"
      ? (payload.data as Record<string, unknown>)
      : payload;
  const postObj =
    root.post && typeof root.post === "object"
      ? (root.post as Record<string, unknown>)
      : root;

  const parts: string[] = [];
  const rawBody =
    typeof postObj.selftext === "string"
      ? postObj.selftext
      : typeof postObj.body === "string"
        ? postObj.body
        : typeof postObj.title === "string"
          ? postObj.title
          : "";
  const cleanedBody = rawBody ? cleanPlainText(rawBody) : "";
  if (cleanedBody && !/^\[(deleted|removed)\]$/i.test(cleanedBody)) {
    parts.push(`Post:\n${cleanedBody.slice(0, 620)}`);
  }

  const rawComments = Array.isArray(root.comments)
    ? root.comments
    : Array.isArray(payload.comments)
      ? payload.comments
      : [];

  const replies: string[] = [];
  for (const item of rawComments) {
    if (!item || typeof item !== "object") continue;
    const comment = item as Record<string, unknown>;
    const author =
      typeof comment.author === "string" ? comment.author.trim() : "";
    if (/^automoderator$/i.test(author)) continue;

    const textRaw =
      typeof comment.body === "string"
        ? comment.body
        : typeof comment.text === "string"
          ? comment.text
          : "";
    const cleaned = textRaw ? cleanPlainText(textRaw) : "";
    if (
      !cleaned ||
      cleaned.length <= 15 ||
      /^\[(deleted|removed)\]$/i.test(cleaned)
    ) {
      continue;
    }
    replies.push(`- ${cleaned.slice(0, 220)}`);
    if (replies.length >= 5) break;
  }

  if (replies.length > 0) {
    parts.push(`Existing replies:\n${replies.join("\n")}`);
  }

  const text = clampContext(parts, MAX_GITHUB_CONTEXT_CHARS);
  if (!text) return null;
  return {
    text,
    replyCount: replies.length,
    source: "full_thread",
  };
}

async function hydrateX(url: string): Promise<HydratedThreadContext | null> {
  const apiKey = process.env.TWITTERAPI_IO_KEY?.trim();
  if (!apiKey) return null;

  const idMatch = url.match(/\/status(?:es)?\/(\d+)/i);
  const tweetId = idMatch?.[1];
  if (!tweetId) return null;

  const params = new URLSearchParams({ tweetId });
  const response = await fetch(
    `https://api.twitterapi.io/twitter/tweet/replies?${params.toString()}`,
    {
      method: "GET",
      headers: {
        "X-API-Key": apiKey,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(NATIVE_HYDRATE_TIMEOUT_MS),
    }
  );
  if (!response.ok) return null;

  const payload = (await response.json()) as Record<string, unknown>;
  const rootObj =
    payload.data && typeof payload.data === "object"
      ? (payload.data as Record<string, unknown>)
      : payload;

  const parts: string[] = [];
  const parentTweet =
    rootObj.parentTweet && typeof rootObj.parentTweet === "object"
      ? (rootObj.parentTweet as Record<string, unknown>)
      : rootObj.tweet && typeof rootObj.tweet === "object"
        ? (rootObj.tweet as Record<string, unknown>)
        : null;

  if (parentTweet && typeof parentTweet.text === "string") {
    const cleaned = cleanPlainText(parentTweet.text);
    if (cleaned) {
      parts.push(`Post:\n${cleaned.slice(0, 500)}`);
    }
  }

  const rawReplies = Array.isArray(rootObj.replies)
    ? rootObj.replies
    : Array.isArray(rootObj.tweets)
      ? rootObj.tweets
      : Array.isArray(payload.tweets)
        ? payload.tweets
        : [];

  const replies: string[] = [];
  for (const item of rawReplies) {
    if (!item || typeof item !== "object") continue;
    const tweet = item as Record<string, unknown>;
    if (String(tweet.id ?? "") === tweetId && parts.length === 0) {
      if (typeof tweet.text === "string") {
        const cleanedRoot = cleanPlainText(tweet.text);
        if (cleanedRoot) {
          parts.push(`Post:\n${cleanedRoot.slice(0, 500)}`);
        }
      }
      continue;
    }

    const rawText = typeof tweet.text === "string" ? cleanPlainText(tweet.text) : "";
    if (!rawText || rawText.length <= 12) continue;

    const authorObj =
      tweet.author && typeof tweet.author === "object"
        ? (tweet.author as Record<string, unknown>)
        : null;
    const handle =
      typeof authorObj?.userName === "string" && authorObj.userName.trim()
        ? `@${authorObj.userName.trim().replace(/^@/, "")}`
        : "";
    replies.push(`- ${handle ? `${handle}: ` : ""}${rawText.slice(0, 210)}`);
    if (replies.length >= 5) break;
  }

  if (replies.length > 0) {
    parts.push(`Existing replies:\n${replies.join("\n")}`);
  }

  const text = clampContext(parts);
  if (!text) return null;
  return {
    text,
    replyCount: replies.length,
    source: "full_thread",
  };
}

async function hydrateLinkedIn(
  url: string
): Promise<HydratedThreadContext | null> {
  const apiKey = process.env.SCRAPECREATORS_API_KEY?.trim();
  if (!apiKey) return null;
  if (!/linkedin\.com/i.test(url)) return null;

  const params = new URLSearchParams({ url });
  const response = await fetch(
    `https://api.scrapecreators.com/v1/linkedin/post?${params.toString()}`,
    {
      method: "GET",
      headers: {
        "x-api-key": apiKey,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(NATIVE_HYDRATE_TIMEOUT_MS + 400),
    }
  );
  if (!response.ok) return null;

  const payload = (await response.json()) as Record<string, unknown>;
  const root =
    payload.data && typeof payload.data === "object"
      ? (payload.data as Record<string, unknown>)
      : payload;

  const parts: string[] = [];
  const rawBody =
    typeof root.text === "string"
      ? root.text
      : typeof root.content === "string"
        ? root.content
        : typeof root.description === "string"
          ? root.description
          : "";
  const cleanedBody = rawBody ? cleanPlainText(rawBody) : "";
  if (cleanedBody) {
    parts.push(`Post:\n${cleanedBody.slice(0, 620)}`);
  }

  const authorObj =
    root.author && typeof root.author === "object"
      ? (root.author as Record<string, unknown>)
      : null;
  const headline =
    typeof root.authorHeadline === "string"
      ? root.authorHeadline
      : typeof authorObj?.headline === "string"
        ? authorObj.headline
        : "";
  if (headline.trim()) {
    parts.push(`Author role: ${cleanPlainText(headline).slice(0, 110)}`);
  }

  const rawComments = Array.isArray(root.comments)
    ? root.comments
    : Array.isArray(payload.comments)
      ? payload.comments
      : [];
  const replies: string[] = [];
  for (const item of rawComments) {
    if (!item || typeof item !== "object") continue;
    const comment = item as Record<string, unknown>;
    const commentText =
      typeof comment.text === "string"
        ? comment.text
        : typeof comment.comment === "string"
          ? comment.comment
          : "";
    const cleaned = commentText ? cleanPlainText(commentText) : "";
    if (!cleaned || cleaned.length <= 15) continue;
    replies.push(`- ${cleaned.slice(0, 210)}`);
    if (replies.length >= 5) break;
  }

  if (replies.length > 0) {
    parts.push(`Existing comments:\n${replies.join("\n")}`);
  }

  const text = clampContext(parts);
  if (!text) return null;
  return {
    text,
    replyCount: replies.length,
    source: "full_thread",
  };
}

export async function hydrateThreadContext(
  platform: Platform,
  url: string
): Promise<HydratedThreadContext | null> {
  if (!url) return null;

  const cache = getThreadCache();
  const cacheKey = `${platform}:${normalizeThreadCacheUrl(url)}`;
  const cached = cache.get(cacheKey);
  const now = Date.now();
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  try {
    let result: HydratedThreadContext | null = null;
    switch (platform) {
      case "hn":
        result = await hydrateHackerNews(url);
        break;
      case "bluesky":
        result = await hydrateBluesky(url);
        break;
      case "stackoverflow":
        result = await hydrateStackOverflow(url);
        break;
      case "github":
        result = await hydrateGitHubIssue(url);
        break;
      case "reddit":
        result = await hydrateReddit(url);
        break;
      case "x":
        result = await hydrateX(url);
        break;
      case "linkedin":
        result = await hydrateLinkedIn(url);
        break;
      default:
        result = null;
    }

    if (result) {
      if (cache.size >= MAX_THREAD_CACHE_ENTRIES) {
        const oldestKey = cache.keys().next().value;
        if (oldestKey) cache.delete(oldestKey);
      }
      cache.set(cacheKey, {
        value: result,
        expiresAt: now + THREAD_CACHE_TTL_MS,
      });
    }

    return result;
  } catch {
    return null;
  }
}
