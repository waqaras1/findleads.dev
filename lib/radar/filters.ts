import type { RawCandidatePost } from "./types.ts";

const MIN_SNIPPET_CHARS = 24;
const MAX_EXCLUDE_KEYWORDS = 8;
const MAX_EXCLUDE_LEN = 32;

const HIRING_PATTERNS = [
  /\bwho is hiring\b/i,
  /\[hiring\]/i,
  /\bwe(?:'re| are) hiring\b/i,
  /\bopen role\b/i,
  /\bfreelancer wanted\b/i,
  /\bjob opening\b/i,
];

const SELF_PROMO_PATTERNS = [
  /^show hn:/i,
  /\b(?:i built|we built|we just launched|launching today|check out my|introducing our)\b/i,
];

const BUYER_ASK_SIGNAL =
  /\b(?:alternative|alternatives|looking for|recommend|recommendation|recommendations|anyone using|anyone recommend|switching from|migrating off|what (?:tool|software|app) do you)\b/i;

export function sanitizeExcludeKeywords(raw?: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const item of raw) {
    if (typeof item !== "string") continue;
    const token = item
      .trim()
      .replace(/^-+/, "")
      .replace(/\s+/g, " ")
      .slice(0, MAX_EXCLUDE_LEN)
      .toLowerCase();
    if (token.length < 2 || seen.has(token)) continue;
    seen.add(token);
    cleaned.push(token);
    if (cleaned.length >= MAX_EXCLUDE_KEYWORDS) break;
  }

  return cleaned;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function matchesExcludedKeyword(
  text: string,
  excludeKeywords: readonly string[]
): boolean {
  if (excludeKeywords.length === 0) return false;
  const lower = text.toLowerCase();

  return excludeKeywords.some((keyword) => {
    const token = keyword.trim().toLowerCase();
    if (token.length < 2) return false;
    if (/^[a-z0-9]+$/i.test(token)) {
      return new RegExp(`\\b${escapeRegex(token)}\\b`, "i").test(lower);
    }
    return lower.includes(token);
  });
}

function matchesOwnHost(candidateUrl: string, ownHost: string): boolean {
  const normalizedOwn = ownHost.trim().toLowerCase().replace(/^www\./, "");
  if (!normalizedOwn) return false;

  try {
    const parsedHost = new URL(candidateUrl).hostname
      .toLowerCase()
      .replace(/^www\./, "");
    return (
      parsedHost === normalizedOwn || parsedHost.endsWith(`.${normalizedOwn}`)
    );
  } catch {
    return false;
  }
}

/**
 * Drops self-links, excluded negative keywords, ultra-short snippets, hiring/job
 * posts, and launch/self-promo announcements lacking a buyer question signal.
 */
export function isNoiseOrSelfPromo(
  candidate: Pick<RawCandidatePost, "url" | "title" | "snippet">,
  ownHost: string,
  excludeKeywords: readonly string[] = []
): boolean {
  if (matchesOwnHost(candidate.url, ownHost)) {
    return true;
  }

  const snippet = candidate.snippet.trim();
  if (snippet.length < MIN_SNIPPET_CHARS) {
    return true;
  }

  const title = candidate.title.trim();
  const combined = `${title} ${snippet}`;

  if (matchesExcludedKeyword(combined, excludeKeywords)) {
    return true;
  }

  if (HIRING_PATTERNS.some((pattern) => pattern.test(combined))) {
    return true;
  }

  const looksSelfPromo =
    SELF_PROMO_PATTERNS[0].test(title) ||
    SELF_PROMO_PATTERNS[1].test(combined);

  if (looksSelfPromo && !BUYER_ASK_SIGNAL.test(combined)) {
    return true;
  }

  return false;
}
