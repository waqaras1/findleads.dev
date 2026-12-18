import {
  PLATFORM_DISPLAY_NAMES,
  type MarketBrief,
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
    const geoCandidate = Boolean(lead.geoCandidate);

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
        geoCandidate,
        geoReason: lead.geoReason ?? null,
        intentType: lead.intentType,
        buyerStage: lead.buyerStage ?? "Comparing Options",
        ...(lead.isNew !== undefined ? { isNew: Boolean(lead.isNew) } : {}),
        locked: false,
        author: lead.author,
        authorHeadline: lead.authorHeadline ?? null,
        authorFollowers:
          typeof lead.authorFollowers === "number" ? lead.authorFollowers : null,
        engagementCount:
          typeof lead.engagementCount === "number" ? lead.engagementCount : null,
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
      geoCandidate,
      geoReason: null,
      intentType: lead.intentType,
      buyerStage: lead.buyerStage ?? "Comparing Options",
      ...(lead.isNew !== undefined ? { isNew: Boolean(lead.isNew) } : {}),
      locked: true,
      author: null,
      authorHeadline: null,
      authorFollowers: null,
      engagementCount: null,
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

export function sanitizeMarketBriefForPaywall(
  brief: MarketBrief | null | undefined,
  publicLeads: readonly PublicLead[]
): MarketBrief | null {
  if (!brief) return null;

  const validLeadIds = new Set(publicLeads.map((lead) => lead.id));
  const sanitizedPains = brief.topPains
    .map((cluster) => {
      const leadIds = cluster.leadIds.filter((id) => validLeadIds.has(id));
      const count = Math.max(cluster.count, leadIds.length);
      return {
        id: cluster.id,
        label: cluster.label.trim().slice(0, 44),
        count,
        leadIds,
      };
    })
    .filter((cluster) => Boolean(cluster.label) && cluster.count > 0);

  return {
    topPains: sanitizedPains.slice(0, 4),
    switchingCatalyst: brief.switchingCatalyst.trim().slice(0, 140),
    topCommunity: brief.topCommunity.trim() || "Multiple communities",
  };
}
