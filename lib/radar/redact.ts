import type { Platform, PublicLead, ScoredLead } from "@/lib/radar/types";

const PLATFORM_LABELS: Record<Platform, string> = {
  reddit: "Reddit",
  x: "X",
  linkedin: "LinkedIn",
  hn: "Hacker News",
};

export function applyServerPaywall(
  leads: ScoredLead[],
  isPro: boolean,
  freeLimit = 3
): PublicLead[] {
  return leads.map((lead, index) => {
    if (isPro || index < freeLimit) {
      return {
        id: lead.id,
        platform: lead.platform,
        community: lead.community,
        postedAt: lead.postedAt,
        score: lead.score,
        intentType: lead.intentType,
        locked: false,
        author: lead.author,
        title: lead.title,
        snippet: lead.snippet,
        url: lead.url,
        matchReason: lead.matchReason,
      };
    }

    return {
      id: lead.id,
      platform: lead.platform,
      community: lead.community,
      postedAt: lead.postedAt,
      score: lead.score,
      intentType: lead.intentType,
      locked: true,
      author: null,
      title: null,
      snippet: null,
      url: null,
      matchReason: null,
      redactedTitleHint: `High-intent ${lead.intentType} thread on ${PLATFORM_LABELS[lead.platform]} — hidden on Free plan`,
    };
  });
}
