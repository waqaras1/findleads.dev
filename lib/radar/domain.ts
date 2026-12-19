const IPV4_OR_IPV6_HOST_REGEX = /^(?:\d{1,3}\.){3}\d{1,3}$|^\[.*\]$/;

/**
 * Extracts a normalized root/subdomain hostname suitable for live favicon lookup
 * while the user types into a product URL input. Returns null for empty,
 * incomplete, single-word, or raw IP inputs.
 */
export function extractDomainPreview(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return null;
  }

  let candidate = trimmed;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    if (!/^https?:\/\//i.test(candidate)) {
      return null;
    }
  } else {
    candidate = `https://${candidate}`;
  }

  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (!host || host === "localhost" || IPV4_OR_IPV6_HOST_REGEX.test(host)) {
      return null;
    }
    const labels = host.split(".").filter(Boolean);
    if (labels.length < 2) {
      return null;
    }
    const tld = labels[labels.length - 1];
    if (tld.length < 2 || !/^[a-z0-9-]+$/i.test(tld)) {
      return null;
    }
    return host;
  } catch {
    return null;
  }
}


export function truncateAtWord(
  input: string,
  maxChars: number,
  ellipsis = "..."
): string {
  const clean = input.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  const budget = Math.max(1, maxChars - ellipsis.length);
  const sliced = clean.slice(0, budget + 1);
  const lastSpace = sliced.lastIndexOf(" ");
  const base =
    lastSpace > 0 ? sliced.slice(0, lastSpace) : clean.slice(0, budget);
  return `${base.replace(/[\s,;:.!?-]+$/, "")}${ellipsis}`;
}

export function getBrandKeys(host: string, productName?: string): string[] {
  const keys = new Set<string>();
  const cleanHost = host.toLowerCase().replace(/^www\./, "");
  const hostRoot = cleanHost.split(".")[0] ?? "";
  if (hostRoot) keys.add(hostRoot);
  if (cleanHost) keys.add(cleanHost);
  if (productName) {
    const normalized = productName.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (normalized.length >= 3) keys.add(normalized);
  }
  return Array.from(keys);
}

export function isSelfBrandCompetitor(
  competitor: string,
  host: string,
  productName?: string
): boolean {
  const raw = competitor
    .toLowerCase()
    .replace(/\balternatives?\b/g, "")
    .replace(/[^a-z0-9.]/g, "")
    .trim();
  if (!raw) return false;
  const brandKeys = getBrandKeys(host, productName);
  return brandKeys.some((key) => {
    const compactKey = key.replace(/[^a-z0-9]/g, "");
    if (!compactKey) return false;
    return raw.includes(compactKey) || compactKey.includes(raw);
  });
}

export function sanitizeCompetitorsForProduct(
  competitors: unknown,
  host: string,
  productName?: string
): string[] {
  if (!Array.isArray(competitors)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of competitors) {
    if (typeof item !== "string") continue;
    const cleaned = item
      .replace(/\s+/g, " ")
      .replace(/\balternatives?\b/gi, "")
      .trim()
      .slice(0, 40);
    if (cleaned.length < 2) continue;
    if (isSelfBrandCompetitor(cleaned, host, productName)) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= 5) break;
  }
  return out;
}

export function getDisplayCompetitors(profile: {
  host: string;
  productName: string;
  competitors: string[];
}): string[] {
  return sanitizeCompetitorsForProduct(
    profile.competitors,
    profile.host,
    profile.productName
  );
}
