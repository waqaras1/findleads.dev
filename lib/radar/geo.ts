import {
  PLATFORM_DISPLAY_NAMES,
  type IntentType,
  type Platform,
} from "./types.ts";

const HIGH_CITATION_PLATFORMS = new Set<Platform>([
  "reddit",
  "hn",
  "stackoverflow",
  "github",
  "indiehackers",
]);

const COMPARISON_OR_QUESTION_PATTERN =
  /\?|\b(?:best|top|alternative|alternatives|vs\.?|compare|comparison|recommend|recommendation|should i|what tool|which tool|worth it)\b/i;

export function evaluateGeoCitationFit(input: {
  platform: Platform;
  title: string;
  score: number;
  intentType: IntentType;
  ranksOnGoogle: boolean;
}): { geoCandidate: boolean; geoReason: string | null } {
  if (!HIGH_CITATION_PLATFORMS.has(input.platform)) {
    return { geoCandidate: false, geoReason: null };
  }

  const platformName = PLATFORM_DISPLAY_NAMES[input.platform];
  const qualifiesByRanking = input.ranksOnGoogle;
  const qualifiesByIntent =
    input.score >= 8.2 &&
    (COMPARISON_OR_QUESTION_PATTERN.test(input.title) ||
      input.intentType === "Competitor Switch" ||
      input.intentType === "Tool Request");

  if (!qualifiesByRanking && !qualifiesByIntent) {
    return { geoCandidate: false, geoReason: null };
  }

  if (qualifiesByRanking) {
    return {
      geoCandidate: true,
      geoReason: `Top-3 Google thread on ${platformName} — strong AI answer citation odds.`,
    };
  }

  if (input.intentType === "Competitor Switch") {
    return {
      geoCandidate: true,
      geoReason: `High-intent ${platformName} comparison thread suited for AI search answers.`,
    };
  }

  if (input.intentType === "Tool Request") {
    return {
      geoCandidate: true,
      geoReason: `Direct ${platformName} recommendation thread suited for AI answer citations.`,
    };
  }

  return {
    geoCandidate: true,
    geoReason: `Structured ${platformName} discussion with high AI answer visibility.`,
  };
}
