import {
  PLATFORM_DISPLAY_NAMES,
  type PublicLead,
  type ScoredLead,
} from "./types.ts";

export function applyServerPaywall(
  leads: ScoredLead[],
  isPro: boolean,
  freeLimit = 3
): PublicLead[] {
  return leads.map((lead, index) => {
    const ranksOnGoogle = Boolean(lead.ranksOnGoogle);

    if (isPro || index < freeLimit) {
      return {
        id: lead.id,
        platform: lead.platform,
        community: lead.community,
        postedAt: lead.postedAt,
        postedTimestamp: lead.postedTimestamp ?? null,
        score: lead.score,
        fitScore: lead.fitScore,
        urgencyScore: lead.urgencyScore,
        ranksOnGoogle,
        intentType: lead.intentType,
        buyerStage: lead.buyerStage ?? "Comparing Options",
        ...(lead.isNew !== undefined ? { isNew: Boolean(lead.isNew) } : {}),
        locked: false,
        author: lead.author,
        title: lead.title,
        snippet: lead.snippet,
        url: lead.url,
        matchReason: lead.matchReason,
        replyAngle: lead.replyAngle ?? null,
        supportingQuote: lead.supportingQuote ?? null,
      };
    }

    return {
      id: lead.id,
      platform: lead.platform,
      community: lead.community,
      postedAt: lead.postedAt,
      postedTimestamp: lead.postedTimestamp ?? null,
      score: lead.score,
      ranksOnGoogle,
      intentType: lead.intentType,
      buyerStage: lead.buyerStage ?? "Comparing Options",
      ...(lead.isNew !== undefined ? { isNew: Boolean(lead.isNew) } : {}),
      locked: true,
      author: null,
      title: null,
      snippet: null,
      url: null,
      matchReason: null,
      replyAngle: null,
      supportingQuote: null,
      redactedTitleHint: `High-intent ${lead.intentType} thread on ${PLATFORM_DISPLAY_NAMES[lead.platform]} — hidden on Free plan`,
    };
  });
}
