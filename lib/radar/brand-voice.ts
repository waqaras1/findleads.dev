import type { BrandVoiceProfile, SavedLead } from "./types.ts";

const MAX_PERSONA_LEN = 220;
const MAX_PROOF_POINTS = 4;
const MAX_PROOF_POINT_LEN = 110;
const MAX_AVOID_PHRASES = 8;
const MAX_AVOID_PHRASE_LEN = 40;

function cleanPlainString(raw: unknown, maxLen: number): string {
  if (typeof raw !== "string") return "";
  return raw
    .replace(/[\p{Extended_Pictographic}\u2600-\u27BF\uFE0F]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function sanitizeStringList(
  raw: unknown,
  maxItems: number,
  maxLen: number
): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const items: string[] = [];

  for (const entry of raw) {
    const cleaned = cleanPlainString(entry, maxLen);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(cleaned);
    if (items.length >= maxItems) break;
  }

  return items;
}

export function sanitizeBrandVoice(raw: unknown): BrandVoiceProfile {
  if (!raw || typeof raw !== "object") {
    return {
      persona: "",
      proofPoints: [],
      avoidPhrases: [],
    };
  }

  const candidate = raw as Record<string, unknown>;
  return {
    persona: cleanPlainString(candidate.persona, MAX_PERSONA_LEN),
    proofPoints: sanitizeStringList(
      candidate.proofPoints,
      MAX_PROOF_POINTS,
      MAX_PROOF_POINT_LEN
    ),
    avoidPhrases: sanitizeStringList(
      candidate.avoidPhrases,
      MAX_AVOID_PHRASES,
      MAX_AVOID_PHRASE_LEN
    ),
  };
}

export function isEmptyBrandVoice(
  voice: BrandVoiceProfile | null | undefined
): boolean {
  if (!voice) return true;
  return (
    !voice.persona.trim() &&
    voice.proofPoints.length === 0 &&
    voice.avoidPhrases.length === 0
  );
}

export interface SafeReplyRatioSummary {
  totalReplied: number;
  valueOnlyCount: number;
  productMentionCount: number;
  valuePercent: number;
  status: "healthy" | "watch" | "insufficient";
}

export function calculateSafeReplyRatio(
  savedLeads: readonly SavedLead[]
): SafeReplyRatioSummary {
  const repliedLeads = savedLeads.filter(
    (lead) => lead.status === "replied" || lead.status === "won"
  );
  const totalReplied = repliedLeads.length;

  if (totalReplied === 0) {
    return {
      totalReplied: 0,
      valueOnlyCount: 0,
      productMentionCount: 0,
      valuePercent: 0,
      status: "insufficient",
    };
  }

  let valueOnlyCount = 0;
  let productMentionCount = 0;

  for (const lead of repliedLeads) {
    if (lead.mentionedProduct === false) {
      valueOnlyCount += 1;
    } else {
      productMentionCount += 1;
    }
  }

  const valuePercent = Math.round((valueOnlyCount / totalReplied) * 100);

  if (totalReplied < 3) {
    return {
      totalReplied,
      valueOnlyCount,
      productMentionCount,
      valuePercent,
      status: "insufficient",
    };
  }

  const mentionShare = productMentionCount / totalReplied;
  return {
    totalReplied,
    valueOnlyCount,
    productMentionCount,
    valuePercent,
    status: mentionShare > 0.7 ? "watch" : "healthy",
  };
}
