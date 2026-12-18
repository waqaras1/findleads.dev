import {
  callStructuredJson,
  type LlmProvider,
  type LlmTraceContext,
} from "@/lib/radar/llm";
import type {
  IntentType,
  ProductProfile,
  RawCandidatePost,
  ScoredLead,
} from "@/lib/radar/types";

const MIN_SCORE = 5.2;
const MAX_RETURNED_LEADS = 15;

interface LlmScoredItem {
  id?: string;
  score?: number;
  intentType?: string;
  matchReason?: string;
}

interface LlmScorerResponse {
  results?: LlmScoredItem[];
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

function scoreCandidateHeuristically(
  candidate: RawCandidatePost,
  profile: ProductProfile
): ScoredLead {
  const text = `${candidate.title} ${candidate.snippet}`.toLowerCase();

  let score = 4.6;

  const hasRequest = BUYER_REQUEST_PATTERNS.some((p) => p.test(text));
  const hasSwitch = SWITCH_PATTERNS.some((p) => p.test(text));
  const hasPain = PAIN_PATTERNS.some((p) => p.test(text));
  const hasNoise = NOISE_PATTERNS.some((p) => p.test(candidate.title));

  if (hasRequest) score += 2.2;
  if (hasSwitch) score += 2.1;
  if (hasPain) score += 1.2;
  if (candidate.title.includes("?")) score += 0.6;
  if (candidate.community === "Ask HN" || candidate.platform === "reddit") {
    score += 0.5;
  }

  const matchedCompetitor = profile.competitors.find((comp) =>
    text.includes(comp.toLowerCase())
  );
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
  if (!matchedCompetitor && !matchedKeyword && !hasCategoryMatch && !mentionsProduct) {
    score -= 0.9;
  }

  if (hasNoise) score -= 2.4;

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

  return {
    ...candidate,
    score: clampScore(score),
    intentType,
    matchReason: matchReason.slice(0, 115),
  };
}

export async function scoreCandidates(
  candidates: RawCandidatePost[],
  profile: ProductProfile,
  trace?: Omit<LlmTraceContext, "name">
): Promise<{
  leads: ScoredLead[];
  llmUsed: LlmProvider | null;
}> {
  if (candidates.length === 0) {
    return { leads: [], llmUsed: null };
  }

  const heuristicMap = new Map<string, ScoredLead>();
  for (const candidate of candidates) {
    heuristicMap.set(
      candidate.id,
      scoreCandidateHeuristically(candidate, profile)
    );
  }

  const systemPrompt = [
    `You evaluate real online threads for genuine buying intent for ${profile.productName} (${profile.oneLiner}).`,
    "Return valid JSON only with key 'results': array of { id, score, intentType, matchReason }.",
    "Scoring rubric (1.0 to 10.0, 1 decimal):",
    "- 9.0-10.0: Actively asking for a tool, recommendation, or competitor alternative right now.",
    "- 7.5-8.9: Strong workflow pain or evaluating switches matching the product.",
    "- 5.2-7.4: Moderate relevant need or early evaluation.",
    "- < 5.2: News announcement, self-promotion, job post, or off-topic.",
    "Rules:",
    "- intentType MUST be one of: 'Tool Request', 'Competitor Switch', 'Pain Point'.",
    "- matchReason MUST be 1 concrete sentence <= 115 chars with zero emojis.",
  ].join("\n");

  const compactCandidates = candidates.map((c) => ({
    id: c.id,
    platform: c.platform,
    community: c.community,
    title: c.title.slice(0, 160),
    snippet: c.snippet.slice(0, 340),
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
    12_000,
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
      if (llmItem && typeof llmItem.score === "number" && Number.isFinite(llmItem.score)) {
        const cleanReason =
          typeof llmItem.matchReason === "string" && llmItem.matchReason.trim()
            ? llmItem.matchReason.trim().slice(0, 115)
            : heuristic.matchReason;

        scoredById.set(candidate.id, {
          ...candidate,
          score: clampScore(llmItem.score),
          intentType: normalizeIntentType(
            llmItem.intentType,
            heuristic.intentType
          ),
          matchReason: cleanReason,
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

  const filtered = Array.from(scoredById.values())
    .filter((lead) => lead.score >= MIN_SCORE)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (b.postedTimestamp ?? 0) - (a.postedTimestamp ?? 0);
    })
    .slice(0, MAX_RETURNED_LEADS);

  return {
    leads: filtered,
    llmUsed: llmResult ? llmResult.provider : null,
  };
}
