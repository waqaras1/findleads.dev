import { isPlausiblePersonName } from "./person-name.ts";

export const GENERIC_LEAD_AUTHORS = new Set([
  "linkedin post",
  "linkedin",
  "linkedin user",
  "reddit",
  "reddit user",
  "reddit post",
  "x",
  "x user",
  "x post",
  "twitter",
  "twitter user",
  "github",
  "github user",
  "github issue",
  "hacker news",
  "hn",
  "stack overflow",
  "bluesky",
  "indie hackers",
  "anonymous",
  "unknown",
  "deleted",
  "[deleted]",
  "post author",
  "author",
  "user",
]);

export interface LeadHandoffInput {
  platform?: string | null;
  author?: string | null;
  authorHeadline?: string | null;
  title?: string | null;
  url?: string | null;
  community?: string | null;
  extractedFullName?: string | null;
  derivedProfileUrl?: string | null;
}

export interface ExtractedLeadAuthor {
  fullName: string | null;
  handle: string | null;
  derivedProfileUrl: string | null;
  displayPrompt: string;
  cleanTopic: string | null;
}

const PLATFORM_DISPLAY_LABELS: Record<string, string> = {
  linkedin: "LinkedIn",
  reddit: "Reddit",
  x: "X",
  twitter: "X",
  github: "GitHub",
  hn: "Hacker News",
  stackoverflow: "Stack Overflow",
  bluesky: "Bluesky",
  indiehackers: "Indie Hackers",
};

const LINKEDIN_TITLE_PATTERNS: RegExp[] = [
  /^([A-Z][\w'.-]+(?:\s+[A-Z][\w'.-]+){1,3})\s+posted on the topic\b[:\s-]*(.*)$/i,
  /^([A-Z][\w'.-]+(?:\s+[A-Z][\w'.-]+){1,3})\s+posted on LinkedIn\b[:\s-]*(.*)$/i,
  /^([A-Z][\w'.-]+(?:\s+[A-Z][\w'.-]+){1,3})\s+on LinkedIn\b[:\s-]*(.*)$/i,
  /^([A-Z][\w'.-]+(?:\s+[A-Z][\w'.-]+){1,3})['’]s\s+Post\b[:\s-]*(.*)$/i,
];

function cleanInlineText(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\s+/g, " ").trim();
}

export function isGenericLeadAuthor(author: string | null | undefined): boolean {
  const clean = cleanInlineText(author).toLowerCase();
  if (!clean) return true;
  if (GENERIC_LEAD_AUTHORS.has(clean)) return true;
  if (/^(?:r\/|u\/)/.test(clean)) return false;
  return /\b(?:post|user|author)\s*$/.test(clean) &&
    /(?:linkedin|reddit|twitter|github|hacker news|bluesky|stack overflow|indie hackers)/i.test(clean);
}

function getPlatformLabel(lead: LeadHandoffInput): string {
  const key = (lead.platform ?? "").toLowerCase().trim();
  if (key && PLATFORM_DISPLAY_LABELS[key]) {
    return PLATFORM_DISPLAY_LABELS[key];
  }
  const comm = cleanInlineText(lead.community);
  if (/linkedin/i.test(comm)) return "LinkedIn";
  if (/reddit/i.test(comm) || comm.startsWith("r/")) return "Reddit";
  if (/^x\b|twitter/i.test(comm)) return "X";
  if (/github/i.test(comm)) return "GitHub";
  if (/hacker news|\bhn\b/i.test(comm)) return "Hacker News";
  if (/bluesky/i.test(comm)) return "Bluesky";
  if (/stack overflow/i.test(comm)) return "Stack Overflow";
  if (/indie hackers/i.test(comm)) return "Indie Hackers";
  return comm || "web";
}

function humanizeSlugName(slug: string): string | null {
  const stripped = slug
    .replace(/-[0-9a-f]{6,}$/i, "")
    .replace(/-\d+$/, "")
    .replace(/[-_]+/g, " ")
    .trim();
  if (!stripped || stripped.split(" ").length < 2) return null;
  const titled = stripped
    .split(" ")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
  return isPlausiblePersonName(titled) ? titled : null;
}

function isBoilerplateSeedTitle(raw: string): boolean {
  const clean = cleanInlineText(raw).toLowerCase();
  if (!clean) return true;
  if (/^.+?\s+posted on the topic[.\s…]*$/i.test(clean)) return true;
  if (/^.+?\s+posted on linkedin[.\s…]*$/i.test(clean)) return true;
  if (/^.+?['’]s post[.\s…]*$/i.test(clean)) return true;
  if (/^.+?\s+on linkedin[.\s…]*$/i.test(clean)) return true;
  return false;
}

export function extractCleanTopicFromTitle(title: string | null | undefined): string | null {
  const clean = cleanInlineText(title);
  if (!clean || isBoilerplateSeedTitle(clean)) return null;

  for (const pattern of LINKEDIN_TITLE_PATTERNS) {
    const match = clean.match(pattern);
    if (match) {
      const rest = cleanInlineText(match[2]).replace(/^[|:–—-]+\s*/, "").trim();
      if (!rest || rest.length < 12) return null;
      return rest.slice(0, 140);
    }
  }

  return clean
    .replace(/\s*\|\s*LinkedIn\s*$/i, "")
    .replace(/\s*posted on the topic\s*/gi, " ")
    .replace(/\s*on LinkedIn\b\s*:?\s*/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140) || null;
}

export function extractAuthorFromLeadContext(
  lead: LeadHandoffInput
): ExtractedLeadAuthor {
  let fullName: string | null = null;
  let handle: string | null = null;
  let derivedProfileUrl: string | null = lead.derivedProfileUrl?.trim() || null;
  const platformLabel = getPlatformLabel(lead);

  // Preserve pre-extracted verified name if passed
  if (lead.extractedFullName && isPlausiblePersonName(lead.extractedFullName)) {
    fullName = cleanInlineText(lead.extractedFullName);
  }

  // Step A: Author name extraction
  const rawAuthor = cleanInlineText(lead.author);
  if (rawAuthor && !isGenericLeadAuthor(rawAuthor)) {
    if (rawAuthor.startsWith("@")) {
      const h = rawAuthor.slice(1).trim();
      if (/^[a-zA-Z0-9_.-]{2,32}$/.test(h)) handle = `@${h}`;
    } else if (/^u\//i.test(rawAuthor)) {
      handle = `u/${rawAuthor.slice(2).trim()}`;
    } else if (!fullName && isPlausiblePersonName(rawAuthor)) {
      fullName = rawAuthor;
    } else if (!rawAuthor.includes(" ") && /^[a-zA-Z0-9_.-]{2,32}$/.test(rawAuthor)) {
      handle = rawAuthor;
    }
  }

  const rawTitle = cleanInlineText(lead.title);
  if (!fullName && rawTitle) {
    for (const pattern of LINKEDIN_TITLE_PATTERNS) {
      const match = rawTitle.match(pattern);
      const candidate = cleanInlineText(match?.[1]);
      if (candidate && isPlausiblePersonName(candidate)) {
        fullName = candidate;
        break;
      }
    }
  }

  const cleanTopic = extractCleanTopicFromTitle(rawTitle);

  // Step B: Profile URL & handle derivation from lead.url
  const rawUrl = cleanInlineText(lead.url);
  if (rawUrl) {
    // 1. LinkedIn /in/<slug>
    const liInMatch = rawUrl.match(/linkedin\.com\/in\/([a-zA-Z0-9\-_%]+)/i);
    if (liInMatch?.[1]) {
      const slug = liInMatch[1].replace(/\/+$/, "");
      derivedProfileUrl = derivedProfileUrl || `https://www.linkedin.com/in/${slug}`;
      if (!fullName) {
        fullName = humanizeSlugName(slug);
      }
    } else {
      // 2. LinkedIn /posts/<slug>_...
      const liPostMatch = rawUrl.match(/linkedin\.com\/posts\/([a-zA-Z0-9\-_%]+)/i);
      if (liPostMatch?.[1]) {
        const rawSlug = liPostMatch[1].split("_")[0] ?? "";
        const isNumericOrCompanyFeed =
          !rawSlug ||
          /^\d+$/.test(rawSlug) ||
          /^(?:activity|ugcpost|share|posts|feed)$/i.test(rawSlug);
        if (!isNumericOrCompanyFeed) {
          // Guard against company post slugs like "acme-corp" matching only if it looks like a person slug or matches fullName
          const humanized = humanizeSlugName(rawSlug);
          if (fullName || humanized) {
            derivedProfileUrl =
              derivedProfileUrl || `https://www.linkedin.com/in/${rawSlug}`;
            if (!fullName && humanized) {
              fullName = humanized;
            }
          }
        }
      }
    }

    // 3. X / Twitter status or profile URL
    const xMatch = rawUrl.match(
      /(?:x|twitter)\.com\/([a-zA-Z0-9_]{2,30})(?:\/status\/|\/|$|\?)/i
    );
    if (
      xMatch?.[1] &&
      !/^(i|intent|share|search|home|explore|hashtag)$/i.test(xMatch[1])
    ) {
      handle = handle || `@${xMatch[1]}`;
      derivedProfileUrl = derivedProfileUrl || `https://x.com/${xMatch[1]}`;
    }

    // 4. GitHub URL
    const ghMatch = rawUrl.match(
      /github\.com\/([a-zA-Z0-9-]{1,39})(?:\/|$|\?)/i
    );
    if (
      ghMatch?.[1] &&
      !/^(features|pricing|issues|pulls|orgs|topics|explore|sponsors)$/i.test(
        ghMatch[1]
      )
    ) {
      if (!handle && lead.author && !isGenericLeadAuthor(lead.author) && !lead.author.includes(" ")) {
        handle = lead.author.trim();
        derivedProfileUrl = derivedProfileUrl || `https://github.com/${handle}`;
      }
    }

    // 5. Reddit u/<user>
    const redditMatch = rawUrl.match(/reddit\.com\/(?:u|user)\/([a-zA-Z0-9_-]{2,32})/i);
    if (redditMatch?.[1]) {
      handle = handle || `u/${redditMatch[1]}`;
      derivedProfileUrl =
        derivedProfileUrl || `https://www.reddit.com/user/${redditMatch[1]}`;
    }

    // 6. Bluesky profile URL
    const bskyMatch = rawUrl.match(/bsky\.app\/profile\/([a-zA-Z0-9.-]+)/i);
    if (bskyMatch?.[1]) {
      handle = handle || bskyMatch[1];
      derivedProfileUrl =
        derivedProfileUrl || `https://bsky.app/profile/${bskyMatch[1]}`;
    }
  }

  // Fallback derived Reddit URL when handle is u/<name>
  if (handle && /^u\//i.test(handle) && !derivedProfileUrl) {
    derivedProfileUrl = `https://www.reddit.com/user/${handle.slice(2)}`;
  }

  // Step C: Clean human handoff prompt (NEVER "Research LinkedIn Post author on...")
  const cleanHeadline = cleanInlineText(lead.authorHeadline);
  const safeHeadline =
    cleanHeadline &&
    cleanHeadline.length >= 4 &&
    !isGenericLeadAuthor(cleanHeadline) &&
    !/^https?:\/\//i.test(cleanHeadline)
      ? cleanHeadline.slice(0, 80)
      : null;

  let displayPrompt: string;
  if (fullName) {
    displayPrompt = safeHeadline
      ? `Research ${fullName} — ${safeHeadline}`
      : `Research ${fullName} (from ${platformLabel})`;
  } else if (handle) {
    displayPrompt = `Research ${handle} (${platformLabel})`;
  } else if (rawUrl) {
    displayPrompt = `Research author of ${rawUrl}`;
  } else {
    displayPrompt = `Research author of ${cleanTopic || rawTitle || "this post"}`;
  }

  return {
    fullName,
    handle,
    derivedProfileUrl,
    displayPrompt,
    cleanTopic,
  };
}
