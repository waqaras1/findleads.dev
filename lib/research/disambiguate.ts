import { areNameTokensFuzzyMatch } from "./utils.ts";

export interface AnchorIdentity {
  linkedinUrl: string | null;
  linkedinSlug: string | null;
  xHandle: string | null;
  githubUsername: string | null;
  fullName: string | null;
  headline: string | null;
  companyName: string | null;
  companyAliases: string[];
  companyDomain: string | null;
  location: string | null;
  isLocked: boolean;
  companyInferred?: boolean;
}

const KNOWN_COMPANY_ALIAS_GROUPS: string[][] = [
  ["a16z", "andreessen horowitz", "speedrun"],
  ["y combinator", "yc"],
  ["sequoia", "sequoia capital"],
  ["benchmark", "benchmark capital"],
  ["lightspeed", "lightspeed venture partners", "lsvp"],
  ["openai", "open ai"],
  ["vercel", "next.js", "nextjs"],
  ["cal.com", "calcom"],
];

const STOP_COMPANY_TOKENS = new Set([
  "inc",
  "llc",
  "ltd",
  "corp",
  "corporation",
  "co",
  "company",
  "the",
  "and",
  "of",
  "at",
  "group",
  "labs",
  "studio",
  "ventures",
  "capital",
  "partners",
]);

function escapeRegExp(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeToken(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, " ").trim();
}

function textContainsTerm(haystack: string, term: string): boolean {
  const cleanTerm = normalizeToken(term);
  if (!cleanTerm) return false;
  if (cleanTerm.length <= 5 && /^[a-z0-9]+$/i.test(cleanTerm)) {
    return new RegExp(`\\b${escapeRegExp(cleanTerm)}\\b`, "i").test(haystack);
  }
  return haystack.includes(cleanTerm);
}

export function extractLinkedInSlug(
  url: string | null | undefined
): string | null {
  if (!url) return null;
  const match = url.match(/linkedin\.com\/in\/([a-zA-Z0-9\-_%]+)/i);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]).replace(/\/+$/, "").toLowerCase();
  } catch {
    return match[1].replace(/\/+$/, "").toLowerCase();
  }
}

export function matchesExactLinkedInSlug(
  url: string | null | undefined,
  expectedSlug: string
): boolean {
  const slug = extractLinkedInSlug(url);
  if (!slug || !expectedSlug) return false;
  return slug === expectedSlug.trim().toLowerCase().replace(/\/+$/, "");
}

export function buildCompanyAliases(
  companyName?: string | null,
  headline?: string | null,
  snippet?: string | null
): string[] {
  const aliases = new Set<string>();
  const combined = [companyName, headline, snippet]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (companyName) {
    const clean = normalizeToken(companyName.replace(/[|]/g, " "));
    if (clean.length >= 2) {
      aliases.add(clean);
      const compact = clean
        .split(" ")
        .filter((part) => part.length >= 2 && !STOP_COMPANY_TOKENS.has(part))
        .join(" ");
      if (compact.length >= 2) aliases.add(compact);
    }
  }

  // Pull employer after "@", "at", "of" inside headline
  if (headline) {
    const atMatch = headline.match(/(?:@|\bat\b|\bof\b)\s*([A-Za-z0-9&.'\-\s]{2,40})/i);
    if (atMatch?.[1]) {
      const emp = normalizeToken(atMatch[1].split(/[|,·•(]/)[0] ?? "");
      if (emp.length >= 2 && !STOP_COMPANY_TOKENS.has(emp)) {
        aliases.add(emp);
      }
    }
  }

  for (const group of KNOWN_COMPANY_ALIAS_GROUPS) {
    if (group.some((alias) => textContainsTerm(combined, alias))) {
      for (const alias of group) {
        aliases.add(alias);
      }
    }
  }

  return [...aliases];
}

export function extractRoleKeyword(headline?: string | null): string | null {
  if (!headline) return null;
  const match = headline.match(
    /\b(partner|investor|principal|founder|co-founder|ceo|cto|cpo|coo|vp|director|head of|engineer|designer|manager|advisor)\b/i
  );
  return match?.[1] ? match[1].toLowerCase() : null;
}

function extractCityToken(location?: string | null): string | null {
  if (!location) return null;
  const firstPart = normalizeToken(location.split(",")[0] ?? "");
  return firstPart.length >= 4 ? firstPart : null;
}

const CONFLICT_ROLE_RE =
  /\b(graphic designer|illustrator|packaging design|tattoo|wedding photographer|photographer|musician|real estate agent|realtor|chef|baker|florist|hair stylist|fitness coach)\b/i;

const BUSINESS_LEAD_RE =
  /\b(partner|investor|vc|venture|founder|ceo|cto|cpo|coo|vp|director|software engineer|product manager)\b/i;

const DISTINCT_US_CITIES = [
  "philadelphia",
  "new york",
  "san francisco",
  "los angeles",
  "chicago",
  "austin",
  "seattle",
  "boston",
  "miami",
  "denver",
  "atlanta",
  "portland",
  "dallas",
  "houston",
];

const DIRECTORY_PROFILE_HOST_RE =
  /(?:^|\.)(?:himalayas\.app|theorg\.com|wellfound\.com|angel\.co|remoteok\.com|weworkremotely\.com|indeed\.com|glassdoor\.com|ziprecruiter\.com|contactout\.com|rocketreach\.co|zoominfo\.com|apollo\.io|lusha\.com|signalhire\.com|clay\.earth|crunchbase\.com|pitchbook\.com|leadiq\.com|adapt\.io|clearbit\.com|hunter\.io|peopleperhour\.com|upwork\.com|fiverr\.com|freelancer\.com|contra\.com|arc\.dev|turing\.com|gun\.io|linkedin\.com|x\.com|twitter\.com|github\.com|stackoverflow\.com|bsky\.app|reddit\.com|producthunt\.com|about\.me|linktr\.ee|read\.cv|behance\.net|dribbble\.com)$/i;

function candidateTextMentionsFullName(
  candidate: { url: string; title?: string; snippet?: string; bodyText?: string },
  fullName: string | null | undefined
): boolean {
  if (!fullName) return false;
  const tokens = fullName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 3);
  if (tokens.length === 0) return false;
  const hay = `${candidate.url} ${candidate.title ?? ""} ${candidate.snippet ?? ""}`.toLowerCase();
  const compactHay = hay.replace(/[^a-z0-9]/g, "");
  return tokens.every(
    (tok) => hay.includes(tok) || compactHay.includes(tok)
  );
}

export function isLikelyPersonalPortfolioHit(
  candidate: { url: string; title?: string; snippet?: string },
  fullName: string | null | undefined
): boolean {
  if (!fullName) return false;
  let host = "";
  try {
    host = new URL(candidate.url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return false;
  }
  if (DIRECTORY_PROFILE_HOST_RE.test(host)) return false;
  const hostCompact = host.replace(/[^a-z0-9]/g, "");
  const tokens = fullName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 3);
  if (tokens.length === 0) return false;
  const first = tokens[0];
  const last = tokens[tokens.length - 1];
  const hostHasName =
    (hostCompact.includes(first) && hostCompact.includes(last)) ||
    (first.length >= 1 && hostCompact.includes(`${first[0]}${last}`)) ||
    (last.length >= 4 && hostCompact.includes(last));
  const personalTld =
    /\.(?:dev|me|app|io|co|xyz|site|tech)$/i.test(host) ||
    /(?:vercel\.app|netlify\.app|github\.io|pages\.dev|web\.app|about\.me|read\.cv)$/i.test(host);
  const mentionsName = candidateTextMentionsFullName(candidate, fullName);
  return mentionsName && (hostHasName || personalTld);
}

export function isCandidateSourceConsistentWithAnchor(
  candidate: {
    url: string;
    title?: string;
    snippet?: string;
    bodyText?: string;
  },
  anchor: AnchorIdentity
): boolean {
  if (!anchor.isLocked) return true;

  const urlLower = candidate.url.toLowerCase();

  // 1. Strict LinkedIn /in/ slug isolation (ONLY when an exact slug is already locked!)
  if (urlLower.includes("linkedin.com/in/") && anchor.linkedinSlug) {
    return matchesExactLinkedInSlug(candidate.url, anchor.linkedinSlug);
  }

  // 2. Strict LinkedIn /posts/ slug isolation
  if (urlLower.includes("linkedin.com/posts/") && anchor.linkedinSlug) {
    const postPath = urlLower.split("linkedin.com/posts/")[1] ?? "";
    const slugLower = anchor.linkedinSlug.toLowerCase();
    return (
      postPath.startsWith(`${slugLower}_`) ||
      postPath.startsWith(`${slugLower}-`) ||
      postPath.startsWith(`${slugLower}/`)
    );
  }

  // 3. Exact anchor handle / domain matches are always consistent
  if (
    anchor.xHandle &&
    new RegExp(`(?:x|twitter)\\.com/${escapeRegExp(anchor.xHandle)}(?:$|/|\\?)`, "i").test(
      urlLower
    )
  ) {
    return true;
  }
  if (
    anchor.githubUsername &&
    new RegExp(`github\\.com/${escapeRegExp(anchor.githubUsername)}(?:$|/|\\?)`, "i").test(
      urlLower
    )
  ) {
    return true;
  }
  if (
    anchor.companyDomain &&
    urlLower.includes(anchor.companyDomain.toLowerCase().replace(/^www\./, ""))
  ) {
    return true;
  }

  const combinedText = normalizeToken(
    [
      candidate.url,
      candidate.title ?? "",
      candidate.snippet ?? "",
      (candidate.bodyText ?? "").slice(0, 1800),
    ].join(" ")
  );

  // Positive corroboration against company aliases or domain
  const matchesCompany =
    anchor.companyAliases.some((alias) =>
      textContainsTerm(combinedText, alias)
    ) ||
    (anchor.companyDomain
      ? textContainsTerm(
          combinedText,
          anchor.companyDomain.toLowerCase().replace(/^www\./, "")
        )
      : false);

  if (matchesCompany) return true;

  // Check explicit role conflict (e.g. Partner @ a16z vs Graphic Designer)
  const anchorIsBusinessLead = BUSINESS_LEAD_RE.test(anchor.headline ?? "");
  const candidateIsCreativeConflict =
    CONFLICT_ROLE_RE.test(combinedText) &&
    !CONFLICT_ROLE_RE.test(anchor.headline ?? "");
  if (anchorIsBusinessLead && candidateIsCreativeConflict) {
    return false;
  }

  // Check explicit city conflict (e.g. Los Angeles vs Philadelphia)
  const anchorCity = extractCityToken(anchor.location);
  if (anchorCity && !combinedText.includes(anchorCity)) {
    const conflictingCity = DISTINCT_US_CITIES.find(
      (city) => city !== anchorCity && textContainsTerm(combinedText, city)
    );
    if (conflictingCity) {
      return false;
    }
  }

  // Directory / platform profile pages explicitly matching the target's full name
  // are valid identity sources even when they don't mention the employer.
  let candidateHost = "";
  try {
    candidateHost = new URL(candidate.url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    candidateHost = "";
  }
  const mentionsPerson = candidateTextMentionsFullName(candidate, anchor.fullName);
  if (candidateHost && DIRECTORY_PROFILE_HOST_RE.test(candidateHost) && mentionsPerson) {
    return true;
  }
  // Personal portfolio sites matching the person's name remain first-class sources
  // when the employer was only inferred (not explicitly typed by the user).
  if (
    mentionsPerson &&
    isLikelyPersonalPortfolioHit(
      { url: candidate.url, title: candidate.title, snippet: candidate.snippet },
      anchor.fullName
    )
  ) {
    return true;
  }

  // Strict positive corroboration required when anchor has locked company aliases
  if (anchor.companyAliases.length > 0) {
    const roleKeyword = extractRoleKeyword(anchor.headline);
    const matchesCityAndRole = Boolean(
      anchorCity &&
        roleKeyword &&
        combinedText.includes(anchorCity) &&
        textContainsTerm(combinedText, roleKeyword)
    );
    return matchesCityAndRole;
  }

  return true;
}

const GENERIC_SOCIAL_SEGMENTS = new Set([
  "in",
  "company",
  "posts",
  "profile",
  "user",
  "u",
  "share",
  "intent",
  "home",
  "search",
  "explore",
  "watch",
]);

function extractSocialHandleToken(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const parts = parsed.pathname.split("/").filter(Boolean);
    if (parts.length === 0) return null;

    if (host.includes("linkedin.com")) {
      if (parts[0]?.toLowerCase() === "in" && parts[1]) {
        return parts[1].toLowerCase();
      }
      if (parts[0]?.toLowerCase() === "company" && parts[1]) {
        return parts[1].toLowerCase();
      }
      return null;
    }
    if (host.includes("bsky.app") && parts[0]?.toLowerCase() === "profile" && parts[1]) {
      return parts[1].toLowerCase().replace(/\.bsky\.social$/, "");
    }
    if (host.includes("reddit.com") && (parts[0]?.toLowerCase() === "u" || parts[0]?.toLowerCase() === "user") && parts[1]) {
      return parts[1].toLowerCase();
    }
    const seg = parts[0]?.toLowerCase() ?? "";
    if (!seg || GENERIC_SOCIAL_SEGMENTS.has(seg)) return null;
    return seg.replace(/^@/, "");
  } catch {
    return null;
  }
}

export function isPersonalHandleForPerson(
  url: string,
  fullName: string | null,
  companyAliases: string[]
): boolean {
  const handle = extractSocialHandleToken(url);
  if (!handle) return false;
  const compactHandle = handle.replace(/[^a-z0-9]/g, "");
  if (!compactHandle) return false;

  // Reject handles that directly match an employer company alias/name
  for (const alias of companyAliases) {
    const compactAlias = alias.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!compactAlias || compactAlias.length < 2) continue;
    if (compactHandle === compactAlias) {
      return false;
    }
  }

  // If we know the person's full name, require overlap with first or last name (or first-initial + last name)
  if (fullName && fullName.trim().length >= 2) {
    const nameParts = fullName
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((part) => part.length >= 2);
    if (nameParts.length >= 1) {
      const first = nameParts[0];
      const last = nameParts.length >= 2 ? nameParts[nameParts.length - 1] : "";
      const handleChunks = handle
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((chunk) => chunk.length >= 4);
      const hasFirst =
        compactHandle.includes(first) ||
        handleChunks.some((chunk) => areNameTokensFuzzyMatch(first, chunk));
      const hasLast =
        last.length >= 3 &&
        (compactHandle.includes(last) ||
          handleChunks.some((chunk) => areNameTokensFuzzyMatch(last, chunk)));
      const hasInitialLast =
        first.length >= 1 &&
        last.length >= 3 &&
        compactHandle.includes(`${first[0]}${last}`);
      return hasFirst || hasLast || hasInitialLast;
    }
  }

  return true;
}
