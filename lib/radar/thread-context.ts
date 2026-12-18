import { decodeHtmlEntities } from "./scrape.ts";
import type { Platform } from "./types.ts";

const HYDRATE_TIMEOUT_MS = 3_200;
const MAX_CONTEXT_CHARS = 1_400;
const MAX_GITHUB_CONTEXT_CHARS = 1_500;

export interface HydratedThreadContext {
  text: string;
  replyCount: number;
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

export async function hydrateThreadContext(
  platform: Platform,
  url: string
): Promise<HydratedThreadContext | null> {
  if (!url) return null;

  try {
    switch (platform) {
      case "hn":
        return await hydrateHackerNews(url);
      case "bluesky":
        return await hydrateBluesky(url);
      case "stackoverflow":
        return await hydrateStackOverflow(url);
      case "github":
        return await hydrateGitHubIssue(url);
      default:
        return null;
    }
  } catch {
    return null;
  }
}
