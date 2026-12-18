import { decodeHtmlEntities } from "./scrape.ts";
import type { Platform } from "./types.ts";

const HYDRATE_TIMEOUT_MS = 3_200;
const MAX_CONTEXT_CHARS = 1_400;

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

function clampContext(parts: string[]): string | null {
  const joined = parts.filter(Boolean).join("\n\n").trim();
  if (!joined) return null;
  if (joined.length <= MAX_CONTEXT_CHARS) return joined;
  return `${joined.slice(0, MAX_CONTEXT_CHARS - 3).trim()}...`;
}

async function hydrateHackerNews(url: string): Promise<string | null> {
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

  return clampContext(parts);
}

async function hydrateBluesky(url: string): Promise<string | null> {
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

  return clampContext(parts);
}

async function hydrateStackOverflow(url: string): Promise<string | null> {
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
  return clampContext([`Existing answers:\n${answers.join("\n")}`]);
}

export async function hydrateThreadContext(
  platform: Platform,
  url: string
): Promise<string | null> {
  if (!url) return null;

  try {
    switch (platform) {
      case "hn":
        return await hydrateHackerNews(url);
      case "bluesky":
        return await hydrateBluesky(url);
      case "stackoverflow":
        return await hydrateStackOverflow(url);
      default:
        return null;
    }
  } catch {
    return null;
  }
}
