import type { PublicLead } from "./types.ts";

export type LeadSortMode = "intent" | "newest" | "google" | "geo";

export const LEAD_SORT_OPTIONS: ReadonlyArray<{
  id: LeadSortMode;
  label: string;
}> = [
  { id: "intent", label: "Highest Intent" },
  { id: "newest", label: "Newest" },
  { id: "google", label: "Ranks on Google" },
  { id: "geo", label: "AI Citation" },
];

export function parseRelativeAgeMinutes(postedAt: string): number {
  const trimmed = postedAt.trim().toLowerCase();
  if (!trimmed) return Number.MAX_SAFE_INTEGER;
  if (trimmed === "just now" || trimmed === "now" || trimmed === "today") {
    return 0;
  }

  const compactMatch = trimmed.match(
    /^(\d+)\s*(mo|months?|mins?|minutes?|m|hrs?|hours?|h|days?|d|wks?|weeks?|w|yrs?|years?|y)\b/i
  );
  if (compactMatch) {
    const value = Number.parseInt(compactMatch[1], 10);
    const unit = compactMatch[2].toLowerCase();
    if (!Number.isFinite(value)) return Number.MAX_SAFE_INTEGER;

    if (unit.startsWith("mo")) return value * 43_200;
    if (unit.startsWith("m")) return value;
    if (unit.startsWith("h")) return value * 60;
    if (unit.startsWith("d")) return value * 1_440;
    if (unit.startsWith("w")) return value * 10_080;
    if (unit.startsWith("y")) return value * 525_600;
  }

  const parsedMs = Date.parse(postedAt);
  if (Number.isFinite(parsedMs)) {
    const diffMinutes = Math.max(
      0,
      Math.round((Date.now() - parsedMs) / 60_000)
    );
    return diffMinutes;
  }

  return Number.MAX_SAFE_INTEGER;
}

function getLeadRecencyEpochMs(
  lead: Pick<PublicLead, "postedTimestamp" | "postedAt">,
  referenceNowMs: number
): number {
  const ts = lead.postedTimestamp;
  if (typeof ts === "number" && Number.isFinite(ts) && ts > 0) {
    return ts < 1_000_000_000_000 ? ts * 1000 : ts;
  }
  const ageMinutes = parseRelativeAgeMinutes(lead.postedAt);
  if (ageMinutes >= Number.MAX_SAFE_INTEGER) {
    return 0;
  }
  return referenceNowMs - ageMinutes * 60_000;
}

export function sortPublicLeads<T extends PublicLead>(
  leads: readonly T[],
  mode: LeadSortMode
): T[] {
  const referenceNowMs = Date.now();
  const compareWithinPartition = (a: T, b: T): number => {
    if (mode === "newest") {
      const timeDiff =
        getLeadRecencyEpochMs(b, referenceNowMs) -
        getLeadRecencyEpochMs(a, referenceNowMs);
      if (timeDiff !== 0) return timeDiff;
      return b.score - a.score;
    }

    if (mode === "google") {
      const googleDiff =
        Number(Boolean(b.ranksOnGoogle)) - Number(Boolean(a.ranksOnGoogle));
      if (googleDiff !== 0) return googleDiff;
      const scoreDiff = b.score - a.score;
      if (scoreDiff !== 0) return scoreDiff;
      return (
        getLeadRecencyEpochMs(b, referenceNowMs) -
        getLeadRecencyEpochMs(a, referenceNowMs)
      );
    }

    if (mode === "geo") {
      const geoDiff =
        Number(Boolean(b.geoCandidate)) - Number(Boolean(a.geoCandidate));
      if (geoDiff !== 0) return geoDiff;
      const googleDiff =
        Number(Boolean(b.ranksOnGoogle)) - Number(Boolean(a.ranksOnGoogle));
      if (googleDiff !== 0) return googleDiff;
      const scoreDiff = b.score - a.score;
      if (scoreDiff !== 0) return scoreDiff;
      return (
        getLeadRecencyEpochMs(b, referenceNowMs) -
        getLeadRecencyEpochMs(a, referenceNowMs)
      );
    }

    const scoreDiff = b.score - a.score;
    if (scoreDiff !== 0) return scoreDiff;
    const googleDiff =
      Number(Boolean(b.ranksOnGoogle)) - Number(Boolean(a.ranksOnGoogle));
    if (googleDiff !== 0) return googleDiff;
    return (
      getLeadRecencyEpochMs(b, referenceNowMs) -
      getLeadRecencyEpochMs(a, referenceNowMs)
    );
  };

  const unlocked: T[] = [];
  const locked: T[] = [];
  for (const lead of leads) {
    if (lead.locked) {
      locked.push(lead);
    } else {
      unlocked.push(lead);
    }
  }

  unlocked.sort(compareWithinPartition);
  locked.sort(compareWithinPartition);

  return [...unlocked, ...locked];
}
