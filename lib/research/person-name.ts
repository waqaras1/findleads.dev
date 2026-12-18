export const BLOCKED_AGENT_OR_NOISE_PATTERNS: RegExp[] = [
  /\blegalzoom\b/i,
  /\bnorthwest\s+registered\s+agent\b/i,
  /\bct\s+corporation\b/i,
  /\bcorporation\s+service\s+company\b/i,
  /\bcsc\s+global\b/i,
  /\bregistered\s+agents?\s+inc\b/i,
  /\bincfile\b/i,
  /\bzenbusiness\b/i,
  /\brocket\s+lawyer\b/i,
  /\bregistered\s+agent\b/i,
  /\bstatutory\s+agent\b/i,
  /\b(?:admin|administrator|webmaster|customer\s+support|customer\s+service|tech\s+support|help\s+desk|sales\s+team|office\s+manager|our\s+team|management\s+team|privacy\s+policy|terms\s+of\s+service|copyright|unknown|none|n\/a|test\s+user)\b/i,
];

export const NON_PERSON_NAME_TOKENS = new Set([
  "hvac",
  "plumbing",
  "plumber",
  "roofing",
  "roofer",
  "heating",
  "cooling",
  "expert",
  "experts",
  "specialist",
  "pro",
  "pros",
  "tech",
  "contractor",
  "service",
  "services",
  "team",
  "staff",
  "company",
  "corp",
  "llc",
  "inc",
  "owner",
  "founder",
  "president",
  "manager",
  "director",
  "admin",
  "support",
  "customer",
  "local",
  "commercial",
  "solutions",
  "group",
  "contact",
  "about",
  "software",
  "saas",
  "labs",
  "studio",
  "agency",
  "media",
  "digital",
]);

export function isBlockedRegisteredAgentOrNoise(
  name: string,
  options?: { allowSingleName?: boolean }
): boolean {
  const clean = name.replace(/\s+/g, " ").trim();
  const minLen = options?.allowSingleName ? 2 : 3;
  if (clean.length < minLen || clean.length > 60) return true;
  if (/[@\d]|https?:\/\/|\.com\b|\.net\b|\.org\b/i.test(clean)) return true;
  if (BLOCKED_AGENT_OR_NOISE_PATTERNS.some((re) => re.test(clean))) return true;

  const parts = clean.split(" ").filter((p) => /[a-z]/i.test(p));
  if (options?.allowSingleName) {
    if (parts.length < 1 || parts.length > 4) return true;
    if (
      parts.length === 1 &&
      (!parts[0] ||
        parts[0].length < 2 ||
        !/^[A-Z][A-Za-z'’-]{1,20}$/.test(parts[0]))
    ) {
      return true;
    }
    if (
      parts.length > 1 &&
      parts.some((p) => p.length === 1 && !/^[A-Z]\.?$/.test(p))
    ) {
      return true;
    }
    return false;
  }

  if (parts.length < 2 || parts.length > 4) return true;
  if (parts.some((p) => p.length === 1 && !/^[A-Z]\.?$/.test(p))) return true;

  return false;
}

export function isPlausiblePersonName(
  name: string,
  companyName?: string,
  options?: { allowSingleName?: boolean }
): boolean {
  const clean = name.replace(/\s+/g, " ").trim();
  if (isBlockedRegisteredAgentOrNoise(clean, options)) return false;
  if (companyName && clean.toLowerCase() === companyName.trim().toLowerCase()) {
    return false;
  }

  const parts = clean.split(" ");
  if (options?.allowSingleName) {
    if (parts.length < 1 || parts.length > 4) return false;
  } else if (parts.length < 2 || parts.length > 4) {
    return false;
  }

  let hasSubstantiveWord = false;
  for (const part of parts) {
    if (!/^(?:[A-Z]\.|[A-Za-z][A-Za-z'’-]{0,24})$/.test(part)) {
      return false;
    }
    const stripped = part.replace(/\.$/, "");
    if (stripped.length >= 2) {
      hasSubstantiveWord = true;
    }
    for (const sub of stripped.toLowerCase().split(/[-'’]/)) {
      if (sub && NON_PERSON_NAME_TOKENS.has(sub)) {
        return false;
      }
    }
  }

  return hasSubstantiveWord;
}

export function splitFullName(
  fullName: string | null | undefined
): { firstName: string; lastName: string } | null {
  if (!fullName) return null;
  const cleaned = fullName
    .replace(/\([^)]*\)/g, " ")
    .replace(/,\s*(?:phd|md|mba|jr|sr|iii|ii)\.?$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!isPlausiblePersonName(cleaned)) return null;

  const tokens = cleaned
    .split(" ")
    .map((part) =>
      part
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z-]/g, "")
        .trim()
    )
    .filter((part) => part.length >= 2);

  if (tokens.length < 2) return null;
  return {
    firstName: tokens[0],
    lastName: tokens[tokens.length - 1],
  };
}
