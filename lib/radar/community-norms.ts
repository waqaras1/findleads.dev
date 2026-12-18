import type { Platform } from "./types.ts";

export interface CommunityNormCue {
  summary: string;
  strictLinks: boolean;
}

const COMMUNITY_OVERRIDES: Record<string, CommunityNormCue> = {
  "r/saas": {
    summary:
      "r/SaaS: Moderators remove generic self-promo — lead with practical trade-offs and mention your product casually.",
    strictLinks: true,
  },
  "r/startups": {
    summary:
      "r/startups: Strict no-promotion rules — share concrete operational experience and keep links off.",
    strictLinks: true,
  },
  "r/entrepreneur": {
    summary:
      "r/Entrepreneur: Anti-spam enforcement is strict — answer the workflow problem thoroughly before naming tools.",
    strictLinks: true,
  },
  "r/sideproject": {
    summary:
      "r/SideProject: Direct builder feedback lands best — be transparent about scope and keep pitches minimal.",
    strictLinks: true,
  },
  "r/selfhosted": {
    summary:
      "r/selfhosted: Community expects deployment clarity, license honesty, and zero marketing links.",
    strictLinks: true,
  },
  "r/webdev": {
    summary:
      "r/webdev: Engineers flag marketing fluff quickly — focus on architecture details and real constraints.",
    strictLinks: true,
  },
  "r/programming": {
    summary:
      "r/programming: Keep replies strictly technical and objective with zero promotional links.",
    strictLinks: true,
  },
  "r/marketing": {
    summary:
      "r/marketing: Share measurable process advice first; unsolicited links are frequently removed.",
    strictLinks: true,
  },
  "ask hn": {
    summary:
      "Ask HN: Readers value candid trade-offs and honest limitations over polished sales copy.",
    strictLinks: true,
  },
  "show hn": {
    summary:
      "Show HN: Keep commentary technical, concise, and transparent about where your tool falls short.",
    strictLinks: true,
  },
  "hn discussion": {
    summary:
      "Hacker News: Stay concise, factual, and disclose affiliation upfront if mentioning your own product.",
    strictLinks: true,
  },
};

const PLATFORM_DEFAULTS: Record<Platform, CommunityNormCue> = {
  reddit: {
    summary:
      "Reddit: Subreddit rules restrict upfront self-promo — solve their question first and keep links off.",
    strictLinks: true,
  },
  hn: {
    summary:
      "Hacker News: Technical and skeptical audience — share direct trade-offs without marketing language.",
    strictLinks: true,
  },
  stackoverflow: {
    summary:
      "Stack Overflow: Lead with a concrete working solution and disclose affiliation neutrally if relevant.",
    strictLinks: true,
  },
  github: {
    summary:
      "GitHub: Maintainers expect reproducible context and zero promotional pitches.",
    strictLinks: true,
  },
  indiehackers: {
    summary:
      "Indie Hackers: Founder-to-founder tone works best — share lessons learned alongside honest fit.",
    strictLinks: false,
  },
  bluesky: {
    summary:
      "Bluesky: Keep replies conversational under 300 characters with zero hashtags or sales hype.",
    strictLinks: false,
  },
  x: {
    summary:
      "X: Short, direct peer replies under 260 characters get higher engagement than link-heavy pitches.",
    strictLinks: false,
  },
  linkedin: {
    summary:
      "LinkedIn: Share one clear operator insight in plain prose — avoid buzzwords and hashtag blocks.",
    strictLinks: false,
  },
};

export function getCommunityNormCue(
  platform: Platform,
  community: string
): CommunityNormCue {
  const normalized = community.trim().toLowerCase();
  if (normalized && COMMUNITY_OVERRIDES[normalized]) {
    return COMMUNITY_OVERRIDES[normalized];
  }

  for (const [key, cue] of Object.entries(COMMUNITY_OVERRIDES)) {
    if (normalized.includes(key)) {
      return cue;
    }
  }

  return PLATFORM_DEFAULTS[platform];
}
