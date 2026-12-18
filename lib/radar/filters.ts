import type { RawCandidatePost } from "./types.ts";

const MIN_SNIPPET_CHARS = 24;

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
 * Drops self-links, ultra-short snippets, hiring/job posts, and launch/self-promo
 * announcements that lack an explicit buyer question or alternative-ask signal.
 */
export function isNoiseOrSelfPromo(
  candidate: Pick<RawCandidatePost, "url" | "title" | "snippet">,
  ownHost: string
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
