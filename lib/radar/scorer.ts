import { evaluateGeoCitationFit } from "./geo.ts";
import {
  callStructuredJson,
  type LlmProvider,
  type LlmTraceContext,
} from "./llm.ts";
import type {
  BuyerStage,
  IntentType,
  MarketBrief,
  MarketPainCluster,
  ProductProfile,
  RawCandidatePost,
  ScoredLead,
} from "./types.ts";

const MIN_SCORE = 5.2;
const MAX_RETURNED_LEADS = 18;

interface LlmScoredItem {
  id?: string;
  score?: number;
  fitScore?: number;
  urgencyScore?: number;
  intentType?: string;
  buyerStage?: string;
  matchReason?: string;
  replyAngle?: string | null;
  supportingQuote?: string | null;
}

interface LlmMarketPainItem {
  label?: string;
  leadIds?: string[];
}

interface LlmScorerResponse {
  results?: LlmScoredItem[];
  marketBrief?: {
    topPains?: LlmMarketPainItem[];
    switchingCatalyst?: string;
  };
}

const BUYER_REQUEST_PATTERNS = [
  /\blooking for\b/i,
  /\brecommend(ation|ations)?\b/i,
  /\bwhat (tool|software|app|service|stack) (do you|are you|should i)\b/i,
  /\banyone (using|recommend|know)\b/i,
  /\bsuggestions\b/i,
  /\bask hn:/i,
  /\bwhich (one|tool|platform)\b/i,
];

const SWITCH_PATTERNS = [
  /\balternative(s)?\b/i,
  /\bswitch(ing)?\s+(from|to|away)\b/i,
  /\bmigrat(e|ing)\s+(from|away|off)\b/i,
  /\breplac(e|ing)\b/i,
  /\bmoving off\b/i,
  /\bvs\.?\b/i,
];

const PAIN_PATTERNS = [
  /\bfrustrat(ed|ing)\b/i,
  /\btoo expensive\b/i,
  /\boverpriced\b/i,
  /\bslow\b/i,
  /\bbroken\b/i,
  /\bhate\b/i,
  /\bpain\b/i,
  /\bstruggl(e|ing)\b/i,
  /\btired of\b/i,
];

const NOISE_PATTERNS = [
  /^show hn:/i,
  /\bwe('re| are) hiring\b/i,
  /\bjob opening\b/i,
  /\bchangelog\b/i,
  /\bpress release\b/i,
];

const SELF_PROMO_OR_AFFILIATE_PATTERNS = [
  /\bdisclosure\s*:\s*i\s+(?:run|own|built|created|am\s+the\s+founder)\b/i,
  /\bmay\s+earn\s+(?:me\s+)?a\s+commission\b/i,
  /\baffiliate\s+link(s)?\b/i,
  /\bi\s+found\s+a\s+new\s+(?:and\s+unique\s+)?alternative\b/i,
  /\bit['’]s\s+magic\b/i,
  /\bi\s+(?:built|made|created|launched)\s+.{0,40}\balternative\b/i,
  /\bcheck\s+out\s+(?:my|our)\s+(?:tool|app|saas|platform|site)\b/i,
  /\bquick\s+heads-?up\s+first\b/i,
  /\bi\s+use\s+[a-z0-9]{2,}\s+which\s+is\s+the\s+cheapest\b/i,
];

export function isStealthSelfPromo(text: string): boolean {
  return SELF_PROMO_OR_AFFILIATE_PATTERNS.some((pattern) =>
    pattern.test(text)
  );
}

function clampScore(raw: number): number {
  const clamped = Math.max(1.0, Math.min(10.0, raw));
  return Math.round(clamped * 10) / 10;
}

function normalizeIntentType(raw: unknown, fallback: IntentType): IntentType {
  if (
    raw === "Tool Request" ||
    raw === "Competitor Switch" ||
    raw === "Pain Point"
  ) {
    return raw;
  }
  return fallback;
}

function normalizeBuyerStage(raw: unknown, fallback: BuyerStage): BuyerStage {
  if (
    raw === "Evaluating Now" ||
    raw === "Comparing Options" ||
    raw === "Exploring"
  ) {
    return raw;
  }
  return fallback;
}

function extractSupportingQuote(
  title: string,
  snippet: string
): string | null {
  const sentences = snippet
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 24);

  const signalSentence = sentences.find((s) =>
    [...BUYER_REQUEST_PATTERNS, ...SWITCH_PATTERNS, ...PAIN_PATTERNS].some(
      (p) => p.test(s)
    )
  );

  const chosen = (signalSentence ?? sentences[0] ?? snippet ?? title).trim();
  if (!chosen || chosen.length < 18) return null;
  if (chosen.toLowerCase() === title.trim().toLowerCase()) return null;

  if (chosen.length <= 140) return chosen;
  const sliced = chosen.slice(0, 137);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced}...`;
}

function sanitizeSupportingQuote(
  rawQuote: unknown,
  fallbackQuote: string | null
): string | null {
  if (typeof rawQuote !== "string") return fallbackQuote;
  const cleaned = rawQuote.replace(/\s+/g, " ").trim();
  if (cleaned.length < 18) return fallbackQuote;
  if (cleaned.length <= 140) return cleaned;
  const sliced = cleaned.slice(0, 137);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${lastSpace > 80 ? sliced.slice(0, lastSpace) : sliced}...`;
}

export function scoreCandidateHeuristically(
  candidate: RawCandidatePost,
  profile: ProductProfile
): ScoredLead {
  const bodyText = candidate.fullBodyPreview || candidate.snippet;
  const text = `${candidate.title} ${bodyText}`.toLowerCase();

  let score = 4.6;

  const hasRequest = BUYER_REQUEST_PATTERNS.some((p) => p.test(text));
  const hasSwitch = SWITCH_PATTERNS.some((p) => p.test(text));
  const hasPain = PAIN_PATTERNS.some((p) => p.test(text));
  const hasNoise = NOISE_PATTERNS.some((p) => p.test(candidate.title));
  const hasSelfPromo = isStealthSelfPromo(`${candidate.title} ${bodyText}`);

  if (hasRequest) score += 2.2;
  if (hasSwitch) score += 2.1;
  if (hasPain) score += 1.2;
  if (candidate.title.includes("?")) score += 0.6;
  if (candidate.community === "Ask HN" || candidate.platform === "reddit") {
    score += 0.5;
  }

  const matchedCompetitor = profile.competitors.find((comp) => {
    const clean = comp.toLowerCase().trim();
    const compact = clean.replace(/\s+/g, "");
    return text.includes(clean) || (compact.length >= 4 && text.replace(/\s+/g, "").includes(compact));
  });
  if (matchedCompetitor) score += 1.1;

  const matchedKeyword = profile.painKeywords.find((kw) =>
    kw
      .toLowerCase()
      .split(/\s+/)
      .every((part) => part.length >= 3 && text.includes(part))
  );
  if (matchedKeyword) score += 1.0;

  const categoryTokens = profile.category
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 4);
  const hasCategoryMatch = categoryTokens.some((t) => text.includes(t));
  if (hasCategoryMatch) {
    score += 0.6;
  }

  const mentionsProduct = text.includes(profile.productName.toLowerCase());
  if (
    !matchedCompetitor &&
    !matchedKeyword &&
    !hasCategoryMatch &&
    !mentionsProduct
  ) {
    score -= 3.2;
  }

  if (hasNoise) score -= 2.4;
  if (hasSelfPromo) score = Math.min(score - 3.8, 4.4);

  let intentType: IntentType = "Tool Request";
  if (hasSwitch || matchedCompetitor) {
    intentType = "Competitor Switch";
  } else if (hasPain) {
    intentType = "Pain Point";
  }

  let matchReason = `Discusses ${profile.category.toLowerCase()} needs relevant to ${profile.productName}.`;
  if (matchedCompetitor && hasSwitch) {
    matchReason = `Evaluating alternatives to ${matchedCompetitor} — direct fit for ${profile.productName}.`;
  } else if (hasRequest) {
    matchReason = `Actively asking for ${profile.category.toLowerCase()} recommendations matching ${profile.productName}.`;
  } else if (hasPain) {
    matchReason = `Describes workflow friction that ${profile.productName} directly addresses.`;
  }

  const finalScore = clampScore(score);
  const fitScore = clampScore(
    finalScore + (matchedCompetitor || hasCategoryMatch ? 0.2 : -0.3)
  );
  const urgencyScore = clampScore(
    finalScore + (hasRequest || hasSwitch ? 0.3 : -0.4)
  );

  let buyerStage: BuyerStage = "Exploring";
  if (hasRequest || hasSwitch || urgencyScore >= 8.5) {
    buyerStage = "Evaluating Now";
  } else if (
    matchedCompetitor ||
    /\b(vs\.?|compare|pricing|alternative)\b/i.test(text) ||
    urgencyScore >= 7.2
  ) {
    buyerStage = "Comparing Options";
  }

  let replyAngle = `Share practical ${profile.category.toLowerCase()} lessons for their workflow before mentioning ${profile.productName}.`;
  if (matchedCompetitor) {
    replyAngle = `Compare ${matchedCompetitor} trade-offs neutrally on their pain point and note where ${profile.productName} differs.`;
  } else if (hasRequest) {
    replyAngle = `Answer their core requirement directly first, then offer ${profile.productName} as one concrete option.`;
  }

  const geoFit = evaluateGeoCitationFit({
    platform: candidate.platform,
    title: candidate.title,
    score: finalScore,
    intentType,
    ranksOnGoogle: Boolean(candidate.ranksOnGoogle),
  });

  return {
    ...candidate,
    score: finalScore,
    fitScore,
    urgencyScore,
    intentType,
    buyerStage,
    matchReason: matchReason.slice(0, 115),
    replyAngle: replyAngle.slice(0, 115),
    supportingQuote: extractSupportingQuote(
      candidate.title,
      candidate.snippet
    ),
    geoCandidate: geoFit.geoCandidate,
    geoReason: geoFit.geoReason,
  };
}

function resolveTopCommunity(leads: readonly ScoredLead[]): string {
  if (leads.length === 0) return "None detected";
  const counts = new Map<string, number>();
  for (const lead of leads) {
    const label = lead.community.trim();
    if (!label) continue;
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  let top = leads[0].community;
  let maxCount = 0;
  for (const [community, count] of counts.entries()) {
    if (count > maxCount) {
      top = community;
      maxCount = count;
    }
  }
  return top;
}

export function buildFallbackMarketBrief(
  leads: readonly ScoredLead[],
  profile: Omit<ProductProfile, "queries">
): MarketBrief | null {
  if (leads.length === 0) return null;

  const topCommunity = resolveTopCommunity(leads);
  const clusters: MarketPainCluster[] = [];

  const switchLeads = leads.filter(
    (lead) => lead.intentType === "Competitor Switch"
  );
  const toolLeads = leads.filter((lead) => lead.intentType === "Tool Request");
  const painLeads = leads.filter((lead) => lead.intentType === "Pain Point");
  const geoLeads = leads.filter((lead) => Boolean(lead.geoCandidate));

  if (switchLeads.length > 0) {
    const primaryComp = profile.competitors[0];
    clusters.push({
      id: "cluster-switch",
      label: primaryComp
        ? `${primaryComp} switching`
        : "Competitor switching",
      count: switchLeads.length,
      leadIds: switchLeads.map((lead) => lead.id),
    });
  }

  if (toolLeads.length > 0) {
    clusters.push({
      id: "cluster-tool",
      label: `${profile.category} recommendations`,
      count: toolLeads.length,
      leadIds: toolLeads.map((lead) => lead.id),
    });
  }

  if (painLeads.length > 0) {
    clusters.push({
      id: "cluster-pain",
      label: profile.painKeywords[0]
        ? `${profile.painKeywords[0]} friction`
        : "Workflow bottlenecks",
      count: painLeads.length,
      leadIds: painLeads.map((lead) => lead.id),
    });
  }

  if (geoLeads.length > 0 && clusters.length < 4) {
    clusters.push({
      id: "cluster-geo",
      label: "AI search threads",
      count: geoLeads.length,
      leadIds: geoLeads.map((lead) => lead.id),
    });
  }

  const switchingCatalyst =
    switchLeads.length > 0 && profile.competitors[0]
      ? `Buyers are actively comparing alternatives to ${profile.competitors[0]} in ${topCommunity}.`
      : `Buyers are asking for practical ${profile.category.toLowerCase()} recommendations across ${topCommunity}.`;

  return {
    topPains: clusters.slice(0, 4),
    switchingCatalyst: switchingCatalyst.slice(0, 140),
    topCommunity,
  };
}

function buildGroundedMarketBrief(
  leads: readonly ScoredLead[],
  profile: Omit<ProductProfile, "queries">,
  llmBrief?: LlmScorerResponse["marketBrief"]
): MarketBrief | null {
  const fallback = buildFallbackMarketBrief(leads, profile);
  if (!fallback) return null;
  if (!llmBrief) return fallback;

  const validLeadIds = new Set(leads.map((lead) => lead.id));
  const groundedPains: MarketPainCluster[] = [];

  if (Array.isArray(llmBrief.topPains)) {
    llmBrief.topPains.forEach((pain, idx) => {
      const label =
        typeof pain?.label === "string"
          ? pain.label.replace(/\s+/g, " ").trim().slice(0, 44)
          : "";
      const leadIds = Array.isArray(pain?.leadIds)
        ? Array.from(
            new Set(
              pain.leadIds.filter(
                (id): id is string =>
                  typeof id === "string" && validLeadIds.has(id)
              )
            )
          )
        : [];
      if (label && leadIds.length > 0) {
        groundedPains.push({
          id: `pain-${idx + 1}`,
          label,
          count: leadIds.length,
          leadIds,
        });
      }
    });
  }

  const cleanCatalyst =
    typeof llmBrief.switchingCatalyst === "string" &&
    llmBrief.switchingCatalyst.trim().length >= 16
      ? llmBrief.switchingCatalyst.replace(/\s+/g, " ").trim().slice(0, 140)
      : fallback.switchingCatalyst;

  return {
    topPains: groundedPains.length > 0 ? groundedPains.slice(0, 4) : fallback.topPains,
    switchingCatalyst: cleanCatalyst,
    topCommunity: fallback.topCommunity,
  };
}

export interface ScoreCandidatesOptions {
  minScore?: number;
  relaxedPass?: boolean;
}

export const DEFAULT_MIN_SCORE = MIN_SCORE;

export async function scoreCandidates(
  candidates: RawCandidatePost[],
  profile: ProductProfile,
  trace?: Omit<LlmTraceContext, "name">,
  options?: ScoreCandidatesOptions
): Promise<{
  leads: ScoredLead[];
  marketBrief: MarketBrief | null;
  llmUsed: LlmProvider | null;
}> {
  if (candidates.length === 0) {
    return { leads: [], marketBrief: null, llmUsed: null };
  }

  const heuristicMap = new Map<string, ScoredLead>();
  for (const candidate of candidates) {
    heuristicMap.set(
      candidate.id,
      scoreCandidateHeuristically(candidate, profile)
    );
  }

  const systemPrompt = [
    `Evaluate threads for buying intent for ${profile.productName} (${profile.oneLiner}).`,
    "Return JSON: { results: [{ id, score, fitScore, urgencyScore, intentType, buyerStage, matchReason, replyAngle, supportingQuote }], marketBrief: { topPains: [{ label, leadIds }], switchingCatalyst } }.",
    "- score/fitScore/urgencyScore: 1.0-10.0 (9+: active ask/switch; 7.5-8.9: strong pain; 5.2-7.4: moderate; <5.2: noise/job/news/off-topic).",
    "- STRICT ANTI-SHILL RULE: Score <= 3.5 for ANY stealth self-promotion, affiliate link/commission disclosure ('Disclosure: I run...', 'may earn a commission'), 'I built an alternative', 'check out my tool', or hype shill ('I found a new and unique alternative... It's magic'). Genuine frustrated buyers ALWAYS outscore promoters.",
    "- intentType: 'Tool Request' | 'Competitor Switch' | 'Pain Point'.",
    "- buyerStage: 'Evaluating Now' | 'Comparing Options' | 'Exploring'.",
    "- For score >= 5.2: concise matchReason (<=100 chars), non-promotional 1-line replyAngle (<=115 chars), & verbatim supportingQuote (<=120 chars, or null). For < 5.2, set null.",
    "- marketBrief.topPains: up to 4 short theme labels (<=36 chars) grouping matching candidate ids; switchingCatalyst: 1 crisp sentence (<=130 chars) summarizing why buyers are switching right now.",
  ].join("\n");

  const compactCandidates = candidates.slice(0, 22).map((c) => ({
    id: c.id,
    platform: c.platform,
    community: c.community,
    title: c.title.slice(0, 130),
    snippet: (c.fullBodyPreview || c.snippet).slice(0, 360),
  }));

  const userPrompt = JSON.stringify({
    product: {
      name: profile.productName,
      oneLiner: profile.oneLiner,
      category: profile.category,
      competitors: profile.competitors,
    },
    candidates: compactCandidates,
  });

  const llmResult = await callStructuredJson<LlmScorerResponse>(
    systemPrompt,
    userPrompt,
    14_500,
    trace && { ...trace, name: "score_candidates" }
  );

  const scoredById = new Map<string, ScoredLead>();

  if (llmResult && Array.isArray(llmResult.data?.results)) {
    const llmById = new Map<string, LlmScoredItem>();
    for (const item of llmResult.data.results) {
      if (typeof item.id === "string") {
        llmById.set(item.id, item);
      }
    }

    for (const candidate of candidates) {
      const heuristic = heuristicMap.get(candidate.id)!;
      const llmItem = llmById.get(candidate.id);
      if (
        llmItem &&
        typeof llmItem.score === "number" &&
        Number.isFinite(llmItem.score)
      ) {
        const rawScore = clampScore(llmItem.score);
        const cleanScore = isStealthSelfPromo(
          `${candidate.title} ${candidate.fullBodyPreview || candidate.snippet}`
        )
          ? Math.min(rawScore, 4.2)
          : rawScore;
        const fitScore =
          typeof llmItem.fitScore === "number" &&
          Number.isFinite(llmItem.fitScore)
            ? clampScore(llmItem.fitScore)
            : cleanScore;
        const urgencyScore =
          typeof llmItem.urgencyScore === "number" &&
          Number.isFinite(llmItem.urgencyScore)
            ? clampScore(llmItem.urgencyScore)
            : cleanScore;

        const cleanReason =
          typeof llmItem.matchReason === "string" &&
          llmItem.matchReason.trim()
            ? llmItem.matchReason.trim().slice(0, 115)
            : heuristic.matchReason;

        const cleanAngle =
          typeof llmItem.replyAngle === "string" && llmItem.replyAngle.trim()
            ? llmItem.replyAngle.trim().slice(0, 115)
            : heuristic.replyAngle ?? null;

        const intentType = normalizeIntentType(
          llmItem.intentType,
          heuristic.intentType
        );
        const geoFit = evaluateGeoCitationFit({
          platform: candidate.platform,
          title: candidate.title,
          score: cleanScore,
          intentType,
          ranksOnGoogle: Boolean(candidate.ranksOnGoogle),
        });

        scoredById.set(candidate.id, {
          ...candidate,
          score: cleanScore,
          fitScore,
          urgencyScore,
          intentType,
          buyerStage: normalizeBuyerStage(
            llmItem.buyerStage,
            heuristic.buyerStage ?? "Comparing Options"
          ),
          matchReason: cleanReason,
          replyAngle: cleanAngle,
          supportingQuote: sanitizeSupportingQuote(
            llmItem.supportingQuote,
            heuristic.supportingQuote
          ),
          geoCandidate: geoFit.geoCandidate,
          geoReason: geoFit.geoReason,
        });
      } else {
        scoredById.set(candidate.id, heuristic);
      }
    }
  } else {
    for (const [id, lead] of heuristicMap.entries()) {
      scoredById.set(id, lead);
    }
  }

  const effectiveMinScore = options?.minScore ?? MIN_SCORE;
  const filtered = Array.from(scoredById.values())
    .filter((lead) => {
      if (lead.score < effectiveMinScore) return false;
      if (options?.relaxedPass) {
        // Keep anti-shill and spam blocks strict even in the broader secondary pass.
        if (isStealthSelfPromo(`${lead.title} ${lead.fullBodyPreview || lead.snippet}`)) {
          return false;
        }
        if (NOISE_PATTERNS.some((pattern) => pattern.test(lead.title))) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (b.postedTimestamp ?? 0) - (a.postedTimestamp ?? 0);
    })
    .slice(0, MAX_RETURNED_LEADS);

  const marketBrief = buildGroundedMarketBrief(
    filtered,
    profile,
    llmResult?.data?.marketBrief
  );

  return {
    leads: filtered,
    marketBrief,
    llmUsed: llmResult ? llmResult.provider : null,
  };
}
