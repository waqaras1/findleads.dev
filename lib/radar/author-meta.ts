export interface BuyerMetaInput {
  locked?: boolean;
  community?: string;
  author?: string | null;
  authorHeadline?: string | null;
  authorFollowers?: number | null;
}

export function formatFollowerCount(count: number | null | undefined): string | null {
  if (typeof count !== "number" || !Number.isFinite(count) || count <= 0) {
    return null;
  }
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, "")}M followers`;
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(1).replace(/\.0$/, "")}k followers`;
  }
  return `${Math.round(count)} followers`;
}

export function formatBuyerContext(
  lead: BuyerMetaInput,
  options?: { maxHeadlineChars?: number; includeAuthor?: boolean }
): string | null {
  if (lead.locked) return null;

  const maxHeadline = options?.maxHeadlineChars ?? 46;
  const parts: string[] = [];

  if (
    options?.includeAuthor &&
    lead.author &&
    (!lead.community || !lead.community.includes(lead.author))
  ) {
    parts.push(lead.author);
  }

  const rawHeadline =
    typeof lead.authorHeadline === "string" ? lead.authorHeadline.trim() : "";
  if (rawHeadline) {
    const truncated =
      rawHeadline.length > maxHeadline
        ? `${rawHeadline.slice(0, Math.max(8, maxHeadline - 3)).trimEnd()}...`
        : rawHeadline;
    parts.push(truncated);
  }

  const followers = formatFollowerCount(lead.authorFollowers);
  if (followers) {
    parts.push(followers);
  }

  return parts.length > 0 ? parts.join(" · ") : null;
}
