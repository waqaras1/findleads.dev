import { isPlausiblePersonName } from "./person-name.ts";
import type {
  BestEmailSummaryStatus,
  DiscoveredEmail,
  DossierHistoryRecord,
  LeadDossier,
  LeadSocials,
  OutreachDraftPayload,
  ResearchCandidateOption,
  ResearchSourceCitation,
} from "./types.ts";

const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "yahoo.com",
  "icloud.com",
  "me.com",
  "proton.me",
  "protonmail.com",
  "hey.com",
  "fastmail.com",
]);

export function canonicalEmailDedupeKey(email: string): string {
  const clean = (email ?? "").trim().toLowerCase();
  if (!clean.includes("@")) return clean;
  const [local, domain] = clean.split("@");
  if (!local || !domain) return clean;
  if (domain === "gmail.com" || domain === "googlemail.com") {
    // Gmail ignores dots and googlemail.com is an alias of gmail.com.
    return `${local.replace(/\./g, "")}@gmail.com`;
  }
  return clean;
}

export function isSameEmailIdentity(a: string, b: string): boolean {
  return canonicalEmailDedupeKey(a) === canonicalEmailDedupeKey(b);
}

export function truncateHeadlineWords(raw: string, maxChars: number): string {
  const clean = (raw ?? "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  const sliced = clean.slice(0, maxChars + 1);
  const lastSpace = sliced.lastIndexOf(" ");
  if (lastSpace <= Math.floor(maxChars * 0.45)) {
    return clean.slice(0, maxChars).replace(/[\s,;:·|-]+$/, "").trim();
  }
  const wordSafe = sliced
    .slice(0, lastSpace)
    .replace(/[\s,;:·|-]+$/, "")
    .trim();
  // If cutting leaves a dangling word inside the budget, keep the full word when it is short.
  return wordSafe;
}

const PROMOTIONAL_HEADLINE_RE =
  /\b(?:automate(?:s|d|ing)?|supercharge|revolutioni[sz]e|transform(?:s|ing)?|unlock(?:s|ing)?|streamline|elevate|boost|scale\s+your|grow\s+your|10x|cutting[- ]edge|game[- ]chang(?:er|ing)|all[- ]in[- ]one|level\s+up|turn\s+your|save\s+(?:time|hours)|book\s+more|get\s+more|we\s+help|helping\s+(?:teams|businesses|companies|founders)|your\s+(?:business|team|workflow|website)|the\s+work\b)/i;

export function looksLikePromotionalHeadline(raw: string | null | undefined): boolean {
  const clean = (raw ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return false;
  const words = clean.split(/\s+/).filter(Boolean);
  const endsWithSentencePunct = /[.!]$/.test(clean);
  const hasEmoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(clean);
  const hasPromoPhrase = PROMOTIONAL_HEADLINE_RE.test(clean);
  const longSentence = clean.length > 70 && (endsWithSentencePunct || words.length >= 10);
  if (hasPromoPhrase && (endsWithSentencePunct || words.length >= 4 || words.length <= 8)) {
    return true;
  }
  if (hasEmoji && words.length >= 4) return true;
  if (longSentence && !/\b(?:engineer|developer|designer|manager|director|founder|ceo|cto|consultant|analyst|scientist|recruiter)\b/i.test(clean)) {
    return true;
  }
  return false;
}

export function pickConcreteHeadline(
  candidates: Array<string | null | undefined>
): string | null {
  for (const candidate of candidates) {
    const clean = (candidate ?? "").replace(/\s+/g, " ").trim();
    if (clean.length < 3) continue;
    if (/^(?:operator|professional|individual|person)$/i.test(clean)) continue;
    if (/\boperating at\b/i.test(clean)) continue;
    if (looksLikePromotionalHeadline(clean)) continue;
    return truncateHeadlineWords(clean, 120);
  }
  return null;
}

export function isFreeEmailDomain(email: string | null | undefined): boolean {
  if (!email) return false;
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  return FREE_EMAIL_DOMAINS.has(domain);
}

export function buildStructuredOutreachDraft(
  channel: OutreachDraftPayload["channel"],
  rawText: string
): OutreachDraftPayload {
  const clean = rawText.replace(/\r\n/g, "\n").trim();
  let subject: string | null = null;
  let body = clean;

  if (channel === "cold_email") {
    const lines = clean.split("\n");
    const subjectIdx = lines.findIndex((line) =>
      /^(?:\*\*)?Subject(?:\*\*)?:\s*(.+)$/i.test(line.trim())
    );
    if (subjectIdx >= 0 && subjectIdx <= 2) {
      const subjectMatch = lines[subjectIdx]
        .trim()
        .match(/^(?:\*\*)?Subject(?:\*\*)?:\s*(.+)$/i);
      if (subjectMatch?.[1]) {
        const rawSubject = subjectMatch[1].replace(/^\*\*|\*\*$/g, "").trim();
        const remainingBody = lines
          .filter((_, idx) => idx !== subjectIdx)
          .join("\n")
          .replace(/^\s+/, "")
          .trim();
        if (remainingBody) {
          subject = rawSubject;
          body = remainingBody;
        } else {
          // Handle single-line LLM output like "Subject: Quick question Hi Despina, ..."
          const greetingSplit = rawSubject.match(
            /^(.{3,90}?)\s+((?:Hi|Hey|Hello|Dear)\s+[A-Z][\s\S]+)$/
          );
          if (greetingSplit?.[1] && greetingSplit?.[2]) {
            subject = greetingSplit[1].trim();
            body = greetingSplit[2].trim();
          } else {
            subject = rawSubject;
            body = "";
          }
        }
      }
    }
  }

  const wordSource = body || clean;
  const words = wordSource.split(/\s+/).filter(Boolean);

  const maxChars =
    channel === "linkedin_note" ? 300 : channel === "x_dm" ? 280 : undefined;

  return {
    channel,
    subject,
    body: body || clean,
    wordCount: words.length,
    charCount: (body || clean).length,
    ...(maxChars ? { maxChars } : {}),
  };
}

const LEADING_HONORIFICS_RE = /^(?:dr|prof|mr|mrs|ms|rev|sir)\.?\s+/i;

const PRONOUN_OR_TAG_RE =
  /^(?:he\/him|she\/her|they\/them|he\/they|she\/they|hiring!?|we(?:'|’)?re\s+hiring!?|open\s+to\s+work|lto|lfg|phd|mba|pmp|dtm|cpa|cfa|md|verified|author|host)$/i;

const CREDENTIAL_TOKENS = new Set([
  "pmp",
  "dtm",
  "mba",
  "phd",
  "md",
  "do",
  "jd",
  "llm",
  "cissp",
  "cism",
  "aws",
  "csm",
  "cspo",
  "pe",
  "peng",
  "fcca",
  "acca",
  "aca",
  "fca",
  "cpa",
  "cfa",
  "rn",
  "bsn",
  "msn",
  "lcsw",
  "cfp",
  "shrmcp",
  "sphr",
  "msc",
  "bsc",
  "ma",
  "ba",
  "frsa",
  "jr",
  "sr",
  "ii",
  "iii",
  "iv",
  "cc",
  "alb",
  "als",
  "acb",
  "acs",
  "acg",
]);

export function normalizePersonSearchName(raw: string): {
  cleanFullName: string;
  nickname: string | null;
  credentials: string[];
  displayName: string;
} {
  let working = raw.replace(/\s+/g, " ").trim();
  if (!working) {
    return { cleanFullName: "", nickname: null, credentials: [], displayName: "" };
  }

  let nickname: string | null = null;
  working = working.replace(/\(\s*["'“”]?([^()]+?)["'“”]?\s*\)/g, (_, inner: string) => {
    const cleanInner = inner.replace(/\s+/g, " ").trim();
    if (cleanInner && !PRONOUN_OR_TAG_RE.test(cleanInner) && !nickname) {
      nickname = cleanInner;
    }
    return " ";
  });

  working = working.replace(LEADING_HONORIFICS_RE, "").trim();

  // Strip trailing credentials (comma- or space-separated post-nominals like ", PhD, MBA" or "PMP DTM")
  const credentials: string[] = [];
  const rawParts = working
    .replace(/\s*,\s*/g, " , ")
    .split(/\s+/)
    .filter(Boolean);

  while (rawParts.length > 1) {
    const last = rawParts[rawParts.length - 1];
    if (last === ",") {
      rawParts.pop();
      continue;
    }
    const normLast = last.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (CREDENTIAL_TOKENS.has(normLast)) {
      credentials.unshift(last.replace(/[.,;:]+$/g, ""));
      rawParts.pop();
      continue;
    }
    break;
  }

  const cleanFullName = rawParts
    .filter((tok) => tok !== ",")
    .join(" ")
    .replace(/[,;:\s]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return {
    cleanFullName,
    nickname,
    credentials,
    displayName: cleanFullName,
  };
}

export function isThirdPartyLinkedInPostTitle(
  title: string,
  fullName?: string | null
): boolean {
  if (!title || !/linkedin/i.test(title)) return false;
  // Matches e.g. "Roy Coughlan PMP DTM - The Authority Alliance | LinkedIn | Stephen P."
  const parts = title.split(/\s*\|\s*/).map((p) => p.trim()).filter(Boolean);
  const liIdx = parts.findIndex((p) => /^linkedin$/i.test(p));
  if (liIdx >= 0 && liIdx < parts.length - 1) {
    const trailingAuthor = parts[liIdx + 1];
    if (trailingAuthor && trailingAuthor.length >= 3) {
      if (!fullName) return true;
      const fnLower = fullName.toLowerCase();
      const trLower = trailingAuthor.toLowerCase();
      const first = fnLower.split(/\s+/)[0] ?? "";
      if (first && !trLower.includes(first)) {
        return true;
      }
    }
  }
  return false;
}

export function looksLikeNewResearchTarget(rawInput: string): boolean {
  const trimmed = rawInput.trim();
  if (!trimmed) return false;
  if (/https?:\/\/|linkedin\.com\/in\/|github\.com\/|(?:x|twitter)\.com\//i.test(trimmed)) {
    return true;
  }
  if (/(?:^|\s)@[a-zA-Z0-9_]{2,30}\b/.test(trimmed)) {
    return true;
  }
  if (/^(?:research|find|lookup|look up|enrich)\s+/i.test(trimmed)) {
    return true;
  }
  if (/^[A-Za-z][A-Za-z.'-]+(?:\s+[A-Za-z][A-Za-z.'-]+){1,3}\s+at\s+[A-Za-z0-9][A-Za-z0-9.-]+/i.test(trimmed)) {
    return true;
  }
  return false;
}

const PROMPT_PREFIX_RE =
  /^(?:tell me about|find\s+|research\s+|who is\s+|look up\s+|lookup\s+|get email|check\s+)/i;

const URL_IN_HEADLINE_RE =
  /(?:https?:\/\/|www\.|linkedin\.com\/|x\.com\/|twitter\.com\/)/i;

function normalizeCompare(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, " ").trim();
}

export function extractTitleFromSiteSnapshot(
  snapshot: string | null | undefined
): string | null {
  if (!snapshot) return null;
  const line = snapshot
    .split("\n")
    .find((entry) => entry.startsWith("Title:"));
  if (!line) return null;
  const value = line.replace(/^Title:\s*/i, "").trim();
  return value || null;
}

const SMALL_TITLE_WORDS = new Set([
  "of",
  "and",
  "or",
  "for",
  "at",
  "in",
  "on",
  "to",
  "a",
  "an",
  "by",
  "with",
]);

function normalizeHeadlineFormatting(raw: string): string {
  const collapsed = raw
    .replace(/\s*(?:\|{2,}|\/{2,}|\s\|\s)\s*/g, " · ")
    .replace(/\s*·\s*/g, " · ")
    .replace(/(?:\s*·\s*){2,}/g, " · ")
    .replace(/^[·|,;:\s-]+|[·|,;:\s-]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const segments = collapsed.split(" · ").map((segment) => {
    const subParts = segment.split(/(\s*,\s*)/).map((part) => {
      if (/^\s*,\s*$/.test(part)) return part;
      const lettersOnly = part.replace(/[^a-zA-Z]/g, "");
      if (lettersOnly.length >= 4 && part === part.toLowerCase()) {
        return part
          .split(" ")
          .map((word, idx) => {
            if (!word) return word;
            if (idx > 0 && SMALL_TITLE_WORDS.has(word)) return word;
            return word[0].toUpperCase() + word.slice(1);
          })
          .join(" ");
      }
      return part;
    });
    return subParts.join("");
  });

  const joined = segments.join(" · ");
  if (joined.length <= 110) return joined;
  return truncateHeadlineWords(joined, 110);
}

export function sanitizeLeadHeadline(
  raw?: string | null,
  originalPrompt?: string | null,
  siteTitle?: string | null,
  fullName?: string | null,
  companyName?: string | null,
  companyHomepageTitle?: string | null
): string | null {
  const promptNorm = originalPrompt ? normalizeCompare(originalPrompt) : "";
  const companyNorm = companyName ? normalizeCompare(companyName) : "";
  const companyTitleNorm = companyHomepageTitle
    ? normalizeCompare(companyHomepageTitle)
    : "";
  const escapedCompany =
    companyName && companyName.trim().length >= 2
      ? companyName.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      : "";
  const startsWithCompanyRe = escapedCompany
    ? new RegExp(`^${escapedCompany}\\s*[·|–—:\\-]`, "i")
    : null;

  const isRejected = (value: string): boolean => {
    const clean = value.replace(/\s+/g, " ").trim();
    if (clean.length < 3) return true;
    if (/^(?:operator|professional|individual|person)$/i.test(clean)) return true;
    if (/\boperating at\b/i.test(clean)) return true;
    if (URL_IN_HEADLINE_RE.test(clean)) return true;
    if (PROMPT_PREFIX_RE.test(clean)) return true;
    const cleanNorm = normalizeCompare(clean);
    if (promptNorm && cleanNorm === promptNorm) return true;
    if (companyNorm && cleanNorm === companyNorm) return true;
    if (companyTitleNorm && cleanNorm === companyTitleNorm) return true;
    if (startsWithCompanyRe && startsWithCompanyRe.test(clean)) return true;
    if (looksLikePromotionalHeadline(clean) && !/\b(?:engineer|developer|designer|manager|director|founder|ceo|cto|consultant|analyst|scientist|recruiter)\b/i.test(clean)) {
      return true;
    }
    return false;
  };

  if (raw && !isRejected(raw)) {
    return normalizeHeadlineFormatting(raw);
  }

  // Only parse a personal site <title> if it explicitly contains the person's name
  if (siteTitle && fullName && fullName.trim().length >= 2) {
    const cleanSiteTitle = siteTitle.replace(/\s+/g, " ").trim();
    const containsPerson = normalizeCompare(cleanSiteTitle).includes(
      normalizeCompare(fullName)
    );
    if (containsPerson) {
      const escapedName = fullName
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      let parsed = cleanSiteTitle.replace(
        new RegExp(`^${escapedName}\\s*[:|–—\\s-]+`, "i"),
        ""
      );
      parsed = parsed.replace(
        new RegExp(`\\s*[:|–—-]+\\s*${escapedName}$`, "i"),
        ""
      );
      parsed = parsed.replace(/^[:|–—\s-]+|[:|–—\s-]+$/g, "").trim();
      if (parsed && !isRejected(parsed)) {
        return normalizeHeadlineFormatting(parsed);
      }
    }
  }

  return null;
}

export function formatEmailStatusLabel(
  status: DiscoveredEmail["status"] | "not_found"
): string {
  switch (status) {
    case "verified":
      return "Verified";
    case "public":
      return "Public Email";
    case "catch_all":
      return "Catch-All";
    case "pattern":
      return "Best Match (MX OK)";
    default:
      return "Unconfirmed";
  }
}

export function humanizeEmailStatusText(text: string): string {
  return text
    .replace(/\(\s*pattern\s*\)/gi, "(Best Match (MX OK))")
    .replace(/\(\s*likely match\s*\)/gi, "(Best Match (MX OK))")
    .replace(/\(\s*catch[_ ]all\s*\)/gi, "(catch-all)")
    .replace(/\(\s*public\s*\)/gi, "(public email)")
    .replace(/\(\s*verified\s*\)/gi, "(verified)");
}

export function sanitizeEmailHonestyInBrief(
  brief: string,
  bestEmail: DiscoveredEmail | null | undefined
): string {
  if (!brief || !bestEmail) return brief;
  if (bestEmail.status !== "pattern" && bestEmail.status !== "catch_all") {
    return brief;
  }
  return brief
    .replace(/\bverified\s+backups?\b/gi, "likely alternate patterns")
    .replace(/\bverified\s+alternates?\b/gi, "likely alternate patterns")
    .replace(/\bverified\s+(?:work\s+)?e-?mails?\b/gi, "likely email")
    .replace(/\bconfirmed\s+(?:work\s+)?e-?mails?\b/gi, "likely email")
    .replace(/\bconfirmed\s+backups?\b/gi, "likely alternate patterns")
    .replace(/\bverified\s+address(?:es)?\b/gi, "likely alternate pattern");
}

export function categorizeResearchError(err: unknown): {
  code: "timeout" | "network" | "upstream" | "unknown";
  message: string;
} {
  const name = err instanceof Error ? err.name : "";
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const combined = `${name} ${msg}`.toLowerCase();

  if (
    name === "TimeoutError" ||
    name === "AbortError" ||
    /\b(?:timeout|timed?\s*out|aborted|deadline)\b/.test(combined)
  ) {
    return {
      code: "timeout",
      message:
        "Live sources took too long to respond before the profile could finish.",
    };
  }
  if (
    /\b(?:enotfound|econnreset|econnrefused|fetch failed|network|socket|ehostunreach|etimedout)\b/.test(
      combined
    )
  ) {
    return {
      code: "network",
      message: "Connection was interrupted while checking public sources.",
    };
  }
  if (/\b(?:502|503|504|bad gateway|service unavailable)\b/.test(combined)) {
    return {
      code: "upstream",
      message: "Live sources didn't respond cleanly for this lookup.",
    };
  }
  return {
    code: "unknown",
    message: "Live sources didn't respond cleanly for this lookup.",
  };
}

function sanitizeLegacyMarketplaceEmail(
  record: DossierHistoryRecord
): DossierHistoryRecord {
  const rel = record.dossier.relationshipType;
  const isFabricatedMarketplace = (
    email: string | null | undefined,
    status: string
  ) => {
    if (!email || !email.includes("@")) return false;
    const dom = email.split("@")[1]?.toLowerCase() ?? "";
    return (
      isMarketplaceOrPlatformDomain(dom) &&
      (status === "catch_all" || status === "pattern") &&
      rel !== "employee"
    );
  };

  const cleanedEmails: DiscoveredEmail[] = [];
  const seenEmailKeys = new Set<string>();
  for (const e of record.dossier.emails ?? []) {
    if (isFabricatedMarketplace(e.email, e.status)) continue;
    const key = canonicalEmailDedupeKey(e.email);
    if (!key || seenEmailKeys.has(key)) continue;
    seenEmailKeys.add(key);
    cleanedEmails.push(e);
  }
  const currentBestInvalid =
    record.dossier.bestEmail &&
    isFabricatedMarketplace(
      record.dossier.bestEmail.email,
      record.dossier.bestEmail.status
    );
  const recordBestInvalid = isFabricatedMarketplace(
    record.bestEmail,
    record.bestEmailStatus
  );

  if (
    !currentBestInvalid &&
    !recordBestInvalid &&
    cleanedEmails.length === (record.dossier.emails ?? []).length
  ) {
    return record;
  }

  const nextBest = currentBestInvalid
    ? (cleanedEmails[0] ?? null)
    : record.dossier.bestEmail;
  const nextBestEmail = nextBest?.email ?? null;
  const nextBestStatus: DossierHistoryRecord["bestEmailStatus"] =
    nextBest && nextBest.status !== "invalid" ? nextBest.status : "not_found";

  return {
    ...record,
    bestEmail: nextBestEmail,
    bestEmailStatus: nextBestStatus,
    dossier: {
      ...record.dossier,
      emails: cleanedEmails,
      bestEmail: nextBest,
    },
  };
}

export function cleanAndDeduplicateDossiers(
  records: DossierHistoryRecord[]
): DossierHistoryRecord[] {
  const sorted = [...records].sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
  );
  const seenKeys = new Set<string>();
  const result: DossierHistoryRecord[] = [];

  for (const raw of sorted) {
    if (
      !hasVerifiedSubstance(raw.dossier) ||
      isPlaceholderIdentityValue(raw.fullName) ||
      isLegacyGreetingContactRow({
        fullName: raw.fullName,
        companyDomain: raw.companyDomain,
        inputQuery: raw.inputQuery,
      })
    ) {
      continue;
    }

    const sanitized = sanitizeLegacyMarketplaceEmail(raw);
    const normalizedName = sanitized.fullName
      ? normalizePersonSearchName(sanitized.fullName).cleanFullName.toLowerCase()
      : "";
    const rawDomain = (sanitized.companyDomain ?? "")
      .toLowerCase()
      .replace(/^www\./, "")
      .trim();
    const isMarketplaceCompany =
      isMarketplaceOrPlatformDomain(rawDomain) ||
      isMarketplaceOrPlatformName(sanitized.companyName);
    const normalizedDomain = isMarketplaceCompany ? "" : rawDomain;
    const dedupKey = normalizedName
      ? `${normalizedName}|${normalizedDomain}`
      : sanitized.cacheKey;

    if (seenKeys.has(dedupKey)) {
      continue;
    }
    if (normalizedName && !normalizedDomain) {
      const hasNewerWithName = [...seenKeys].some((k) =>
        k.startsWith(`${normalizedName}|`)
      );
      if (hasNewerWithName) continue;
    }

    seenKeys.add(dedupKey);
    result.push(sanitized);
  }

  return result;
}

function phoneticNormalizeToken(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .replace(/ph/g, "f")
    .replace(/([a-z])\1+/g, "$1")
    .replace(/(?:ou|oo|oa|ua|au|o|u)+/g, "o")
    .replace(/(?:ee|ei|ie|ea|i|y)+/g, "i")
    .replace(/(?:ae|ai|ay|e)+/g, "e");
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

const DIRECTORY_SUBDOMAIN_PREFIXES = new Set([
  "people",
  "members",
  "directory",
  "profiles",
  "alumni",
  "community",
  "talent",
  "speakers",
  "authors",
  "creators",
  "experts",
]);

export function isDirectorySubdomainHost(
  domainOrHost: string | null | undefined
): boolean {
  const clean = normalizeDomainOnly(domainOrHost);
  if (!clean || !clean.includes(".")) return false;
  const firstLabel = clean.split(".")[0] ?? "";
  return DIRECTORY_SUBDOMAIN_PREFIXES.has(firstLabel);
}

function levenshteinTokenDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

function personTokenVariantsMatch(a: string, b: string): boolean {
  const cleanA = a.toLowerCase().replace(/[^a-z0-9]/g, "");
  const cleanB = b.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!cleanA || !cleanB) return false;
  if (cleanA === cleanB) return true;
  const maxLen = Math.max(cleanA.length, cleanB.length);
  if (maxLen < 4) return false;
  if (phoneticNormalizeToken(cleanA) === phoneticNormalizeToken(cleanB)) {
    return true;
  }
  const dist = levenshteinTokenDistance(cleanA, cleanB);
  if (maxLen <= 5) return dist <= 1;
  return dist <= 2;
}

function splitComparableTokens(raw: string): string[] {
  return raw
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((tok) => tok.trim())
    .filter((tok) => tok.length >= 2);
}

export function matchesTargetPersonName(
  textOrUrl: string,
  targetNames: string[]
): boolean {
  const hay = (textOrUrl ?? "").toLowerCase();
  if (!hay.trim()) return false;
  const candidateTokens = splitComparableTokens(hay);
  const candidateCompact = hay.replace(/[^a-z0-9]/g, "");
  if (candidateTokens.length === 0) return false;

  for (const rawTarget of targetNames ?? []) {
    const parsed = normalizePersonSearchName(rawTarget ?? "").cleanFullName;
    const target = parsed || (rawTarget ?? "").trim();
    if (!target) continue;
    const tokens = splitComparableTokens(target);
    if (tokens.length === 0) continue;

    if (tokens.length === 1) {
      const only = tokens[0];
      if (only.length < 4) continue;
      if (candidateTokens.some((tok) => personTokenVariantsMatch(only, tok))) {
        return true;
      }
      if (candidateCompact.includes(only)) return true;
      continue;
    }

    const first = tokens[0];
    const last = tokens[tokens.length - 1];
    const firstMatches = candidateTokens.some((tok) =>
      personTokenVariantsMatch(first, tok)
    );
    const lastMatches = candidateTokens.some((tok) =>
      personTokenVariantsMatch(last, tok)
    );
    if (firstMatches && lastMatches) return true;

    // Verified unique handle / domain: full name concatenated as a single token
    if (first.length >= 3 && last.length >= 3) {
      const compactFull = `${first}${last}`;
      if (
        candidateCompact.includes(compactFull) ||
        (first.length >= 3 &&
          candidateCompact.includes(`${first}${last[0]}`))
      ) {
        return true;
      }
    }
    // initial + last token (e.g. mshoaib / m-shoaib)
    if (first.length >= 1 && last.length >= 4) {
      if (candidateTokens.some((tok) => personTokenVariantsMatch(last, tok)) &&
          candidateTokens.some((tok) => tok === `${first[0]}${last}` || tok === `${first[0]}${last.slice(0, 4)}`)) {
        return true;
      }
    }
  }
  return false;
}

export function stripEmployerLegalSuffixes(name: string | null | undefined): string {
  return (name ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(
      /[\s,]+(?:llc|l\.l\.c\.?|inc\.?|incorporated|ltd\.?|limited|pvt\.?|private\s+limited|plc|llp|corp\.?|corporation|co\.?|company)\s*$/gi,
      ""
    )
    .trim();
}

const CREATOR_BRAND_SUFFIXES = new Set([
  "builds",
  "dev",
  "devs",
  "hq",
  "labs",
  "official",
  "tv",
  "tech",
  "ai",
  "studio",
  "studio's",
  "channel",
  "media",
  "creates",
  "digital",
  "hq's",
  "show",
  "podcast",
  "academy",
]);

export function hasCreatorBrandSuffix(name: string | null | undefined): boolean {
  const tokens = (name ?? "")
    .trim()
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (tokens.length < 2) return false;
  const last = tokens[tokens.length - 1] ?? "";
  return CREATOR_BRAND_SUFFIXES.has(last);
}

export function stripCreatorBrandSuffix(name: string | null | undefined): string | null {
  if (!name) return null;
  const parts = name.trim().split(/\s+/).filter(Boolean);
  while (parts.length > 1) {
    const last = parts[parts.length - 1]?.toLowerCase().replace(/[^a-z0-9]/g, "") ?? "";
    if (!CREATOR_BRAND_SUFFIXES.has(last)) break;
    parts.pop();
  }
  return parts.length > 0 ? parts.join(" ") : null;
}

export function pickPreferredPersonName(params: {
  currentName: string | null | undefined;
  candidateNames: Array<{ name: string; contextText?: string | null }>;
  userFirstName: string | null | undefined;
  orgTerms?: string[];
}): string | null {
  const current = (params.currentName ?? "").trim();
  const first = (params.userFirstName ?? current.split(/\s+/)[0] ?? "")
    .trim()
    .toLowerCase();
  if (!first) return current || null;

  const isBrandy = (name: string): boolean => {
    const clean = name.trim();
    if (!clean) return true;
    if (hasCreatorBrandSuffix(clean)) return true;
    const tokens = clean.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    return tokens.length < 2 || tokens[0] !== first;
  };
  if (current && !isBrandy(current)) return current;

  const orgTerms = (params.orgTerms ?? [])
    .map((t) => (t ?? "").trim().toLowerCase())
    .filter((t) => t.length >= 2);
  const mentionsOrg = (text: string): boolean => {
    if (orgTerms.length === 0) return true;
    const hay = (text ?? "").toLowerCase();
    const compact = hay.replace(/[^a-z0-9]/g, "");
    return orgTerms.some((term) => {
      const clean = term.replace(/^https?:\/\//, "").replace(/^www\./, "");
      const compactTerm = clean.replace(/[^a-z0-9]/g, "");
      return hay.includes(clean) || (compactTerm.length >= 3 && compact.includes(compactTerm));
    });
  };

  const accepted: string[] = [];
  for (const candidate of params.candidateNames) {
    const clean = (candidate.name ?? "").replace(/\s+/g, " ").trim();
    if (!clean || !isPlausiblePersonName(clean)) continue;
    if (hasCreatorBrandSuffix(clean)) continue;
    const tokens = clean.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    if (tokens.length < 2 || tokens[0] !== first) continue;
    if (!mentionsOrg(candidate.contextText ?? "")) continue;
    if (!accepted.some((n) => n.toLowerCase() === clean.toLowerCase())) {
      accepted.push(clean);
    }
  }
  return accepted[0] ?? (current || null);
}

export function shouldKeepEmailForExplicitOrgContext(params: {
  email: string;
  source?: string | null;
  sourceUrl?: string | null;
  contextText?: string | null;
  orgTerms: string[];
  ownedDomains?: string[];
}): boolean {
  const email = (params.email ?? "").trim().toLowerCase();
  if (!email.includes("@")) return false;
  const domain = email.split("@")[1] ?? "";
  const owned = new Set(
    (params.ownedDomains ?? []).map((d) => d.toLowerCase().replace(/^www\./, ""))
  );
  if (owned.has(domain)) return true;
  if (params.source === "Provided input") return true;
  if (isFreeEmailDomain(email)) return true;
  const local = email.split("@")[0] ?? "";
  if (GENERIC_EMAIL_LOCAL_PARTS_FOR_CONTEXT.has(local)) return true;

  const orgTerms = (params.orgTerms ?? [])
    .map((t) => (t ?? "").trim().toLowerCase())
    .filter((t) => t.length >= 2);
  if (orgTerms.length === 0) return true;
  const sourceText = `${params.source ?? ""} ${params.contextText ?? ""} ${params.sourceUrl ?? ""}`.toLowerCase();
  const compact = sourceText.replace(/[^a-z0-9]/g, "");
  return orgTerms.some((term) => {
    const clean = term.replace(/^https?:\/\//, "").replace(/^www\./, "");
    const compactTerm = clean.replace(/[^a-z0-9]/g, "");
    return sourceText.includes(clean) || (compactTerm.length >= 3 && compact.includes(compactTerm));
  });
}

const GENERIC_EMAIL_LOCAL_PARTS_FOR_CONTEXT = new Set([
  "info", "contact", "hello", "office", "admin", "support", "sales",
  "service", "services", "team", "help", "billing", "enquiries",
  "enquiry", "mail", "leads", "marketing", "hr", "jobs", "careers",
  "accounting", "accounts", "webmaster", "press", "media", "security",
  "privacy", "legal", "start", "hi", "hey", "founders", "growth", "partners",
]);

export function isPersonalWebsiteHostForPerson(
  urlOrHost: string | null | undefined,
  fullName: string | null | undefined
): boolean {
  if (!urlOrHost || !fullName) return false;
  let host = "";
  try {
    const candidate = /^https?:\/\//i.test(urlOrHost.trim())
      ? urlOrHost.trim()
      : `https://${urlOrHost.trim()}`;
    host = new URL(candidate).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return false;
  }
  if (!host || !host.includes(".")) return false;
  if (isMarketplaceOrPlatformDomain(host)) return false;
  if (isSocialPlatformDomain(host)) return false;
  if (isDirectorySubdomainHost(host)) return false;

  const paasSuffixes = [
    "vercel.app",
    "netlify.app",
    "github.io",
    "pages.dev",
    "web.app",
    "heroukuapp.com",
    "herokuapp.com",
    "onrender.com",
    "railway.app",
    "framer.website",
    "framer.app",
    "webflow.io",
    "carrd.co",
    "notion.site",
  ];
  let hostWithoutSuffix = host;
  for (const suffix of paasSuffixes) {
    if (host.endsWith(`.${suffix}`)) {
      hostWithoutSuffix = host.slice(0, -(suffix.length + 1));
      break;
    }
  }
  const stemPart = hostWithoutSuffix.split(".")[0] ?? "";
  const hostCompact = stemPart.replace(/[^a-z0-9]/g, "");
  if (hostCompact.length < 3) return false;

  const nameTokens = splitComparableTokens(fullName);
  if (nameTokens.length === 0) return false;
  const first = nameTokens[0];
  const last = nameTokens[nameTokens.length - 1];
  if (last.length >= 4 && hostCompact.includes(last)) return true;
  if (first.length >= 3 && last.length >= 3 && hostCompact.includes(first) && hostCompact.includes(last)) {
    return true;
  }
  if (
    first.length >= 1 &&
    last.length >= 3 &&
    (hostCompact.includes(`${first[0]}${last}`) ||
      hostCompact === `${first[0]}${last}`)
  ) {
    return true;
  }
  if (nameTokens.length >= 2) {
    const compactFull = `${first}${last}`;
    if (hostCompact.includes(compactFull)) return true;
    // First name + initials of all remaining name tokens (e.g. arslanjs.dev for Arslan Jan Soomro)
    const remainingInitials = nameTokens
      .slice(1)
      .map((tok) => tok[0])
      .join("");
    if (
      remainingInitials.length >= 2 &&
      hostCompact.includes(`${first}${remainingInitials}`)
    ) {
      return true;
    }
  }
  return false;
}

export function extractRoleAndEmployerFromText(
  rawText: string
): { headline: string | null; employer: string | null } {
  const clean = (rawText ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return { headline: null, employer: null };

  const rolePattern =
    /\b((?:(?:co-?founder|founder)\s*(?:&|and)\s*)?(?:ceo\s*(?:&|and)\s*(?:co-?)?founder|ceo|cto|coo|cfo|cmo|cpo|founder|co-?founder|managing\s+director|president|owner|principal|partner|director|head\s+of\s+[a-z][a-z0-9&/' -]{1,26}|vp\s+(?:of\s+)?[a-z][a-z0-9&/' -]{1,26}))((?:\s+(?:of|at|@|-|–|—)\s+|\s*,\s*))([^.!?\n|—;]+)/gi;

  let bestHeadline: string | null = null;
  let bestEmployer: string | null = null;
  const proseBreakRe =
    /\s+(?:over\s+the\s+past|over\s+\d|who\s+|that\s+|which\s+|with\s+over|helping\s+|building\s+|and\s+helping|formerly\s+|previously\s+|where\s+|while\s+|after\s+|before\s+|to\s+help)\b/i;
  const titleCaseRole = (role: string): string =>
    role
      .split(/(\s+|&|-)/)
      .map((part, idx) => {
        if (/^(?:\s+|&|-)$/.test(part)) return part;
        if (part.toLowerCase() === "of" || part.toLowerCase() === "and") return part.toLowerCase();
        if (idx === 0 || /^[a-z]/.test(part)) {
          return part.charAt(0).toUpperCase() + part.slice(1);
        }
        return part;
      })
      .join("");

  for (const match of clean.matchAll(rolePattern)) {
    const rawRole = (match[1] ?? "").replace(/\s+/g, " ").trim();
    const role = titleCaseRole(rawRole);
    let employerRaw = (match[3] ?? "").replace(/\s+/g, " ").trim();
    employerRaw = employerRaw
      .split(proseBreakRe)[0]
      .replace(/[.,;:|\-–—]+$/g, "")
      .trim();
    if (!role || !employerRaw) continue;
    const words = employerRaw.split(/\s+/).filter(Boolean);
    const kept: string[] = [];
    for (const word of words) {
      if (kept.length >= 5) break;
      if (
        kept.length > 0 &&
        /^[a-z]/.test(word) &&
        !/^(?:of|and|&|the|de|al|bin|van|von|la|le|for)$/i.test(word) &&
        !/^(?:llc|inc|ltd|pvt|corp|co|limited)$/i.test(word)
      ) {
        break;
      }
      if (
        kept.length > 0 &&
        /^(?:over|past|few|months|weeks|years|recently|recent|is|are|was|were|has|have|had)\b/i.test(word) &&
        /^[a-z]/.test(word)
      ) {
        break;
      }
      kept.push(word);
    }
    const employer = kept.join(" ").trim();
    if (!employer || employer.length < 2 || employer.length > 60) continue;
    if (isLikelyDirectoryOrListingUrl(employer) || isMarketplaceOrPlatformDomain(employer)) {
      continue;
    }
    if (isMarketplaceOrPlatformName(employer)) continue;
    bestEmployer = employer;
    const sep = match[2].trim() === "," ? "," : match[2].trim();
    bestHeadline = `${role}${sep === "," ? ", " : ` ${sep} `}${employer}`
      .replace(/\s+/g, " ")
      .replace(/\s+,/g, ",")
      .trim();
    break;
  }
  return { headline: bestHeadline, employer: bestEmployer };
}

export function areNameTokensFuzzyMatch(a: string, b: string): boolean {
  const cleanA = a.toLowerCase().replace(/[^a-z0-9]/g, "");
  const cleanB = b.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!cleanA || !cleanB) return false;
  if (cleanA === cleanB) return true;
  if (cleanA.length < 4 || cleanB.length < 4) return false;
  if (cleanA[0] !== cleanB[0]) return false;

  const phonA = phoneticNormalizeToken(cleanA);
  const phonB = phoneticNormalizeToken(cleanB);
  if (phonA && phonA === phonB) return true;

  const maxLen = Math.max(cleanA.length, cleanB.length);
  const dist = levenshteinDistance(cleanA, cleanB);
  if (maxLen <= 5) return dist <= 1;
  return dist <= 2;
}

export function fuzzyTextContainsToken(token: string, haystack: string): boolean {
  const cleanTok = token.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!cleanTok) return false;
  const hayLower = haystack.toLowerCase();
  if (hayLower.includes(cleanTok)) return true;
  if (cleanTok.length < 4) return false;
  const words = hayLower.split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
  return words.some((word) => areNameTokensFuzzyMatch(cleanTok, word));
}

export function extractExecutiveBriefOnly(markdown: string): string {
  const blocks = markdown.replace(/\r\n/g, "\n").trim().split(/\n{2,}/);
  const proseBlocks: string[] = [];
  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;
    if (/^\*\*key findings\*\*/i.test(trimmed)) break;
    if (trimmed.split("\n").every((line) => /^[-*]\s+/.test(line.trim()))) {
      continue;
    }
    proseBlocks.push(humanizeEmailStatusText(trimmed));
  }
  return humanizeEmailStatusText(proseBlocks.join("\n\n").trim() || markdown.trim());
}

export function buildDeterministicBriefMarkdown(params: {
  fullName: string | null;
  headline: string | null;
  companyName: string | null;
  companyDomain: string | null;
  bestEmail: DiscoveredEmail | null;
  emailCount: number;
  socials: LeadSocials;
  websiteSnapshot?: string | null;
  githubRepos?: Array<{ name: string; description: string | null }>;
}): string {
  const subject = params.fullName || params.companyName || params.companyDomain || "This contact";
  const rawRoleLabel = (params.headline ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\boperating at\b.*$/i, "")
    .replace(/[.,;:\s]+$/g, "");
  const roleLabel =
    rawRoleLabel &&
    !/^(?:operator|professional|individual|person|this contact|this prospect)$/i.test(rawRoleLabel)
      ? rawRoleLabel
      : null;
  const safeCompany = sanitizeCompanyNameForEmployer(
    params.companyName,
    params.headline
  );
  const safeDomain =
    isSocialPlatformDomain(params.companyDomain) ||
    isMarketplaceOrPlatformDomain(params.companyDomain)
      ? null
      : params.companyDomain;
  const orgLabel = safeCompany || safeDomain || null;

  const siteTitle = extractTitleFromSiteSnapshot(params.websiteSnapshot);
  const descLine = params.websiteSnapshot
    ?.split("\n")
    .find((entry) => entry.startsWith("Description:"))
    ?.replace(/^Description:\s*/i, "")
    .trim();

  const article = roleLabel && /^[aeiou]/i.test(roleLabel) ? "an" : "a";
  let introCore: string;
  if (roleLabel && orgLabel && !roleLabel.toLowerCase().includes(orgLabel.toLowerCase())) {
    introCore = `**${subject}** is ${article} **${roleLabel}** at **${orgLabel}**.`;
  } else if (roleLabel) {
    introCore = `**${subject}** is ${article} **${roleLabel}**.`;
  } else if (orgLabel) {
    introCore = `**${subject}** is associated with **${orgLabel}**.`;
  } else {
    introCore = `**${subject}** is a verified public profile.`;
  }

  const trimAtCleanBoundary = (text: string, maxLen: number): string => {
    const clean = text.replace(/\s+/g, " ").trim();
    const sentenceEndMatches = [...clean.matchAll(/[.!?](?:\s|$)/g)];
    let bestSentenceEnd = -1;
    for (const m of sentenceEndMatches) {
      const endPos = (m.index ?? 0) + 1;
      if (endPos >= 40 && endPos <= maxLen) {
        bestSentenceEnd = endPos;
      }
    }
    if (bestSentenceEnd > 0) {
      return clean.slice(0, bestSentenceEnd).trim();
    }
    if (clean.length <= maxLen) {
      return clean.replace(/\s+(?:and|or|the|with|in|of|for|to|a|an|at|by)[.,;:\s]*$/i, "").trim();
    }
    const sliced = clean.slice(0, maxLen);
    const lastSpace = sliced.lastIndexOf(" ");
    let trimmed = (lastSpace > maxLen * 0.55 ? sliced.slice(0, lastSpace) : sliced)
      .replace(/[,;:\s-]+$/, "")
      .trim();
    while (/\s+(?:and|or|the|with|in|of|for|to|a|an|at|by)$/i.test(trimmed)) {
      trimmed = trimmed
        .replace(/\s+(?:and|or|the|with|in|of|for|to|a|an|at|by)$/i, "")
        .replace(/[,;:\s-]+$/, "")
        .trim();
    }
    return trimmed;
  };

  let groundingSentence = "";
  if (descLine && descLine.length >= 24) {
    const cleanDesc = trimAtCleanBoundary(descLine, 150);
    groundingSentence = ` ${cleanDesc}${/[.!?]$/.test(cleanDesc) ? "" : "."}`;
  } else if (siteTitle && siteTitle.length >= 16) {
    const cleanTitle = trimAtCleanBoundary(siteTitle, 100);
    groundingSentence = ` Their site positions around ${cleanTitle}.`;
  } else if (params.githubRepos && params.githubRepos.length > 0) {
    const repo = params.githubRepos[0];
    groundingSentence = ` Active public code includes \`${repo.name}\`${repo.description ? ` (${trimAtCleanBoundary(repo.description, 75)})` : ""}.`;
  }

  const alternateCount = Math.max(0, params.emailCount - 1);
  const socialLabels: string[] = [];
  if (params.socials.linkedin) socialLabels.push("LinkedIn");
  if (params.socials.x) socialLabels.push("X");
  if (params.socials.github) socialLabels.push("GitHub");
  if (params.socials.instagram) socialLabels.push("Instagram");
  if (params.socials.facebook) socialLabels.push("Facebook");
  if (params.socials.website) socialLabels.push("Website");

  const emailNote = params.bestEmail
    ? ` Best route is \`${params.bestEmail.email}\` (${formatEmailStatusLabel(
        params.bestEmail.status
      ).toLowerCase()})${
        alternateCount > 0
          ? `, with ${alternateCount} backup ${alternateCount === 1 ? "address" : "addresses"} on file`
          : ""
      }${
        socialLabels.includes("LinkedIn") ? " — or a direct note on LinkedIn." : "."
      }`
    : socialLabels.length > 0
      ? ` No direct email surfaced yet, so ${socialLabels.slice(0, 2).join(" or ")} is the cleanest direct channel.`
      : " No direct email surfaced yet — add their website domain or LinkedIn URL to deepen this lookup.";

  return humanizeEmailStatusText(`${introCore}${groundingSentence}${emailNote}`);
}

export interface ResearchInputPreview {
  kind:
    | "linkedin"
    | "x"
    | "github"
    | "reddit"
    | "bluesky"
    | "website"
    | "email"
    | "person"
    | "empty";
  label: string | null;
  domain: string | null;
  handle: string | null;
}

export function detectResearchInputPreview(raw: string): ResearchInputPreview {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { kind: "empty", label: null, domain: null, handle: null };
  }

  const liMatch = trimmed.match(/linkedin\.com\/in\/([a-zA-Z0-9\-_%]+)/i);
  if (liMatch?.[1]) {
    const handle = liMatch[1].replace(/\/+$/, "");
    return {
      kind: "linkedin",
      label: `in/${handle}`,
      domain: "linkedin.com",
      handle,
    };
  }

  const xUrlMatch = trimmed.match(
    /(?:x|twitter)\.com\/([a-zA-Z0-9_]{1,30})(?:\/|\?|$|\s)/i
  );
  if (
    xUrlMatch?.[1] &&
    !/^(i|intent|share|search|home|explore)$/i.test(xUrlMatch[1])
  ) {
    return {
      kind: "x",
      label: `@${xUrlMatch[1]}`,
      domain: "x.com",
      handle: xUrlMatch[1],
    };
  }

  const ghMatch = trimmed.match(
    /github\.com\/([a-zA-Z0-9-]{1,39})(?:\/|\?|$|\s)/i
  );
  if (
    ghMatch?.[1] &&
    !/^(features|pricing|issues|pulls|orgs|topics|explore)$/i.test(ghMatch[1])
  ) {
    return {
      kind: "github",
      label: `github/${ghMatch[1]}`,
      domain: "github.com",
      handle: ghMatch[1],
    };
  }

  const bskyMatch = trimmed.match(/bsky\.app\/profile\/([a-zA-Z0-9.-]+)/i);
  if (bskyMatch?.[1]) {
    return {
      kind: "bluesky",
      label: bskyMatch[1],
      domain: "bsky.app",
      handle: bskyMatch[1],
    };
  }

  const redditMatch =
    trimmed.match(/reddit\.com\/(?:u|user)\/([a-zA-Z0-9_-]{2,32})/i) ??
    trimmed.match(/(?:^|\s)u\/([a-zA-Z0-9_-]{2,32})\b/i);
  if (redditMatch?.[1]) {
    return {
      kind: "reddit",
      label: `u/${redditMatch[1]}`,
      domain: "reddit.com",
      handle: redditMatch[1],
    };
  }

  const emailMatch = trimmed.match(/\b[a-z0-9._%+-]+@([a-z0-9.-]+\.[a-z]{2,})\b/i);
  if (emailMatch?.[1]) {
    const emailDomain = emailMatch[1].toLowerCase().replace(/^www\./, "");
    return {
      kind: "email",
      label: emailDomain,
      domain: emailDomain,
      handle: null,
    };
  }

  const atMatch = trimmed.match(/(?:^|\s)@([a-zA-Z0-9_]{2,30})\b/);
  if (atMatch?.[1]) {
    return {
      kind: "x",
      label: `@${atMatch[1]}`,
      domain: "x.com",
      handle: atMatch[1],
    };
  }

  const urlMatch = trimmed.match(
    /(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})(?:\/|\?|$|\s)/i
  );
  if (urlMatch?.[1]) {
    const host = urlMatch[1].toLowerCase().replace(/^www\./, "");
    if (
      !/^(linkedin|x|twitter|github|reddit|bsky)\.(com|app)$/i.test(host)
    ) {
      return {
        kind: "website",
        label: host,
        domain: host,
        handle: null,
      };
    }
  }

  return { kind: "person", label: null, domain: null, handle: null };
}

const HASH_OR_CACHE_KEY_RE =
  /^(?:v\d+:[a-z]+:.*|[a-f0-9]{12,})$/i;

const PLACEHOLDER_IDENTITY_RE =
  /^(?:unknown|unknown company|unknown contact|unknown person|n\/a|none|null|undefined|this contact|this prospect|professional|operator)$/i;

export function isPlaceholderIdentityValue(
  raw: string | null | undefined
): boolean {
  if (!raw) return true;
  const clean = raw.replace(/\s+/g, " ").trim();
  if (!clean) return true;
  if (HASH_OR_CACHE_KEY_RE.test(clean)) return true;
  if (PLACEHOLDER_IDENTITY_RE.test(clean)) return true;
  return false;
}

export function formatSafeDossierTitle(
  dossier:
    | {
        fullName?: string | null;
        companyName?: string | null;
        companyDomain?: string | null;
        cacheKey?: string | null;
      }
    | null
    | undefined
): string {
  if (!dossier) return "Unresolved Contact";
  if (!isPlaceholderIdentityValue(dossier.fullName)) {
    return dossier.fullName!.trim();
  }
  if (!isPlaceholderIdentityValue(dossier.companyName)) {
    return dossier.companyName!.trim();
  }
  if (!isPlaceholderIdentityValue(dossier.companyDomain)) {
    return dossier.companyDomain!.trim();
  }
  const rawKey = dossier.cacheKey?.trim() ?? "";
  if (rawKey) {
    // Only allow human-readable slug keys (e.g. v3:li:jordanmazer -> jordanmazer), NEVER hashes!
    const stripped = rawKey.replace(/^v\d+:(?:li|x|gh|rd|domain):/i, "");
    if (
      stripped !== rawKey &&
      stripped.length >= 2 &&
      !HASH_OR_CACHE_KEY_RE.test(stripped) &&
      !rawKey.includes(":q:")
    ) {
      return stripped.replace(/\|/g, " · ");
    }
  }
  return "Unresolved Contact";
}

export const SOCIAL_PLATFORM_COMPANY_BLOCKLIST = new Set([
  "linkedin",
  "linkedin post",
  "x",
  "twitter",
  "reddit",
  "github",
  "youtube",
  "instagram",
  "facebook",
  "tiktok",
  "bluesky",
  "hacker news",
  "hn",
  "stack overflow",
  "stackoverflow",
  "indie hackers",
  "indiehackers",
  "medium",
  "substack",
]);

const SOCIAL_PLATFORM_DOMAIN_BLOCKLIST = new Set([
  "linkedin.com",
  "lnkd.in",
  "x.com",
  "twitter.com",
  "t.co",
  "reddit.com",
  "github.com",
  "youtube.com",
  "youtu.be",
  "instagram.com",
  "facebook.com",
  "tiktok.com",
  "bsky.app",
  "news.ycombinator.com",
  "stackoverflow.com",
  "indiehackers.com",
  "medium.com",
  "substack.com",
]);

export function sanitizeCompanyNameForEmployer(
  companyName: string | null | undefined,
  headline?: string | null
): string | null {
  if (!companyName) return null;
  const clean = companyName.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  const lower = clean.toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (isDirectorySubdomainHost(lower)) return null;
  if (isBlockedDirectoryBrandName(clean)) return null;
  if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(lower) && isMarketplaceOrPlatformDomain(lower)) {
    return null;
  }
  if (SOCIAL_PLATFORM_COMPANY_BLOCKLIST.has(lower) || isMarketplaceOrPlatformName(clean)) {
    const escaped = lower.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const explicitEmployerRe = new RegExp(`(?:@|\\bat\\b|\\bfor\\b)\\s*${escaped}\\b`, "i");
    if (headline && explicitEmployerRe.test(headline)) {
      return clean;
    }
    return null;
  }
  return clean;
}

export const MARKETPLACE_OR_CREATOR_DOMAINS = new Set([
  // ── Job Boards & Talent Directories ─────────────────────────────────────
  "himalayas.app",
  "connectedpakistan.pk",
  "remoteok.com",
  "weworkremotely.com",
  "indeed.com",
  "glassdoor.com",
  "ziprecruiter.com",
  "monster.com",
  "flexjobs.com",
  "workingnomads.com",
  "remotive.com",
  "arc.dev",
  "turing.com",
  "gun.io",
  "angel.co",
  // ── Org-Chart, Company & People Databases ───────────────────────────────
  "theorg.com",
  "zoominfo.com",
  "apollo.io",
  "lusha.com",
  "signalhire.com",
  "contactout.com",
  "clay.earth",
  "crunchbase.com",
  "pitchbook.com",
  "tracxn.com",
  "dnb.com",
  "opencorporates.com",
  "craft.co",
  "growjo.com",
  "leadiq.com",
  "clearbit.com",
  "hunter.io",
  "snov.io",
  "adapt.io",
  "datanyze.com",
  "owler.com",
  "cbinsights.com",
  "clutch.co",
  "inite.ai",
  "aibase.com",
  "toolify.ai",
  "theresanaiforthat.com",
  "futurepedia.io",
  "similarweb.com",
  "builtwith.com",
  "semrush.com",
  "ahrefs.com",
  "g2.com",
  "capterra.com",
  "trustpilot.com",
  "sortlist.com",
  "goodfirms.co",
  // ── Publishing / Bio / Social Hosts ─────────────────────────────────────
  "producthunt.com",
  "dev.to",
  "hashnode.dev",
  "read.cv",
  "threads.net",
  "news.ycombinator.com",
  "rocketreach.co",
  "linkedin.com",
  "x.com",
  "twitter.com",
  "reddit.com",
  "github.com",
  "gitlab.com",
  "stackoverflow.com",
  "bsky.app",
  "indiehackers.com",
  "medium.com",
  "substack.com",
  "behance.net",
  "dribbble.com",
  "about.me",
  "linktr.ee",
  "bento.me",
  "carrd.co",
  "youtube.com",
  "tiktok.com",
  "instagram.com",
  "facebook.com",
  // Freelance & gig marketplaces
  "fiverr.com",
  "upwork.com",
  "freelancer.com",
  "toptal.com",
  "peopleperhour.com",
  "guru.com",
  "contra.com",
  "99designs.com",
  "bark.com",
  "thumbtack.com",
  "taskrabbit.com",
  "malt.com",
  "wellfound.com",
  // Creator, commerce & course platforms
  "patreon.com",
  "gumroad.com",
  "ko-fi.com",
  "buymeacoffee.com",
  "cameo.com",
  "etsy.com",
  "amazon.com",
  "ebay.com",
  "shopify.com",
  "airbnb.com",
  "uber.com",
  "udemy.com",
  "coursera.org",
  "skillshare.com",
  "teachable.com",
  "kajabi.com",
  "substack.com",
  "medium.com",
  "twitch.tv",
  "kick.com",
  "vimeo.com",
  "soundcloud.com",
  "spotify.com",
  "onlyfans.com",
  // Portfolio & link-in-bio hosts
  "behance.net",
  "dribbble.com",
  "artstation.com",
  "deviantart.com",
  "linktr.ee",
  "beacons.ai",
  "carrd.co",
  "bento.me",
  "about.me",
  "notion.site",
  "github.io",
  "wordpress.com",
  "wixsite.com",
  "blogspot.com",
  "tumblr.com",
  // Social & dev platforms
  "linkedin.com",
  "x.com",
  "twitter.com",
  "facebook.com",
  "instagram.com",
  "youtube.com",
  "tiktok.com",
  "reddit.com",
  "bsky.app",
  "github.com",
  "gitlab.com",
]);

const SELLER_OR_CREATOR_URL_RE =
  /(?:fiverr\.com\/(?!(?:about|jobs|careers|investors|company|newsroom|press)\b)[a-z0-9_.-]+|upwork\.com\/(?:freelancers|o\/profiles|agencies)\/|freelancer\.com\/u\/|peopleperhour\.com\/freelancer\/|toptal\.com\/|youtube\.com\/(?:@|channel\/|c\/)|etsy\.com\/shop\/|behance\.net\/[a-z0-9_.-]+|dribbble\.com\/[a-z0-9_.-]+|artstation\.com\/[a-z0-9_.-]+|substack\.com\/@|patreon\.com\/(?!(?:about|careers|press)\b)[a-z0-9_.-]+|gumroad\.com\/|ko-fi\.com\/|buymeacoffee\.com\/|linktr\.ee\/|beacons\.ai\/|tiktok\.com\/@|twitch\.tv\/|kick\.com\/)/i;

const INTERNAL_CORPORATE_TITLE_RE =
  /(?:software\s+engineer|staff\s+engineer|senior\s+engineer|principal\s+engineer|engineering\s+manager|product\s+manager|vp\s+|vice\s+president|head\s+of|director|account\s+executive|recruiter|talent\s+partner|marketing\s+manager|sales\s+manager|operations\s+manager|designer|data\s+scientist|finance\s+manager|counsel|general\s+counsel)\s+(?:at|@)\s+/i;

const FREELANCER_OR_CREATOR_CUE_RE =
  /\b(?:freelanc\w*|seller|creator|vendor|top\s*rated|level\s*[12]|gig\w*|youtuber|streamer|author\s+on|shop\s+owner|independent\s+contractor|fiverr\s+pro)\b/i;

function normalizeDomainOnly(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#]/)[0]
    ?.trim();
  return cleaned || null;
}

const DIRECTORY_OR_LISTING_PATH_RE =
  /\/(?:talent|org|people|profiles?|candidates|members|users|companies|company|directory|jobs|resume|in|u|atlas|visibility|whois|domain|site-report|reports?|rankings?|alternatives?|reviews?)(?:\/|$)/i;

const EMBEDDED_DOMAIN_PATH_RE =
  /\/[a-z0-9-]+\.(?:com|io|ai|dev|co|app|org|net|pk|uk)(?:\/|$)/i;

export function containsEmbeddedDomainPath(urlOrPath: string | null | undefined): boolean {
  if (!urlOrPath) return false;
  let path = urlOrPath;
  try {
    path = new URL(urlOrPath.trim()).pathname;
  } catch {
    // use raw string
  }
  return EMBEDDED_DOMAIN_PATH_RE.test(path);
}

export function extractEmbeddedDomainFromUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  let path = rawUrl;
  try {
    path = new URL(rawUrl.trim()).pathname;
  } catch {
    // raw
  }
  const match = path.toLowerCase().match(
    /\/([a-z0-9-]+\.(?:com|io|ai|dev|co|app|org|net|pk|uk))(?:\/|$)/
  );
  if (!match?.[1]) return null;
  const domain = match[1].replace(/^www\./, "");
  if (isMarketplaceOrPlatformDomain(domain)) return null;
  return domain;
}

export function isLikelyDirectoryOrListingUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (isMarketplaceOrPlatformDomain(host) || isSocialPlatformDomain(host)) {
      return true;
    }
    if (containsEmbeddedDomainPath(parsed.toString())) return true;
    return DIRECTORY_OR_LISTING_PATH_RE.test(parsed.pathname);
  } catch {
    return DIRECTORY_OR_LISTING_PATH_RE.test(url) || EMBEDDED_DOMAIN_PATH_RE.test(url);
  }
}

export function sanitizeDirectoryBrandMentions(text: string): string {
  if (!text) return text;
  let out = text;
  const brandPatterns: RegExp[] = [
    /\bINITE\s*AI\b/gi,
    /\binite\.ai\b/gi,
    /\bAI\s*Base\b/gi,
    /\bToolify(?:\s*AI)?\b/gi,
    /\bThere'?s\s+An\s+AI\s+For\s+That\b/gi,
    /\bFuturepedia\b/gi,
    /\bG2\b(?!\s*[A-Za-z])/g,
    /\bCapterra\b/gi,
    /\bTrustpilot\b/gi,
    /\bSimilarWeb\b/gi,
    /\bBuiltWith\b/gi,
    /\bSemrush\b/gi,
    /\bAhrefs\b/gi,
  ];
  for (const re of brandPatterns) {
    out = out.replace(re, " ");
  }
  out = out
    .replace(/\bassociated\s+with\s+(?:the\s+)?(?:ai\s+)?(?:visibility|directory|atlas)\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([.,;:])/g, "$1")
    .trim();
  return out;
}

export function mentionsDirectoryBrandFromUrl(
  text: string,
  sourceUrl?: string | null
): string | null {
  if (!sourceUrl) return null;
  let host = "";
  try {
    host = new URL(sourceUrl).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
  if (!isMarketplaceOrPlatformDomain(host) && !isLikelyDirectoryOrListingUrl(sourceUrl)) {
    return null;
  }
  const stem = (host.split(".")[0] ?? "").replace(/[^a-z0-9]/g, "");
  if (!stem || stem.length < 3) return null;
  const compactText = text.toLowerCase().replace(/[^a-z0-9]/g, "");
  return compactText.includes(stem) ? stem : null;
}

export function isBlockedDirectoryBrandName(name: string | null | undefined): boolean {
  const clean = (name ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!clean) return false;
  const blockedBrands = [
    "initeai","inite","aibase","toolify","theresanaiforthat","futurepedia",
    "g2","capterra","trustpilot","similarweb","builtwith","semrush","ahrefs",
    "himalayas","theorg","wellfound","crunchbase","rocketreach","zoominfo",
    "apollo","lusha","signalhire","contactout","clearbit","hunter","clay",
  ];
  return blockedBrands.some((brand) => clean === brand || clean.replace(/ai$/, "") === brand);
}

export function hostMatchesEmployerName(host: string, employerName?: string | null): boolean {
  if (!employerName) return false;
  const cleanHost = host.toLowerCase().replace(/^www\./, "").split(".")[0] ?? "";
  const hostCompact = cleanHost.replace(/[^a-z0-9]/g, "");
  const tokens = employerName
    .toLowerCase()
    .replace(/\b(?:inc|llc|ltd|corp|corporation|co|company|group|the|of|and)\b/g, " ")
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 2);
  if (!hostCompact || tokens.length === 0) return false;
  const employerCompact = tokens.join("");
  if (hostCompact === employerCompact) return true;
  if (hostCompact.length >= 3 && employerCompact.includes(hostCompact)) return true;
  if (employerCompact.length >= 3 && hostCompact.includes(employerCompact)) return true;
  const acronym = tokens.map((tok) => tok[0]).join("");
  if (acronym.length >= 2 && hostCompact === acronym) return true;
  return tokens.some((tok) => tok.length >= 4 && hostCompact.startsWith(tok));
}

export function getEmployerDomainStem(domain?: string | null): string {
  return (domain ?? "").toLowerCase().replace(/^www\./, "").split(".")[0] ?? "";
}

const GENERIC_ROLE_LOCAL_PARTS = new Set([
  "info",
  "contact",
  "hello",
  "office",
  "admin",
  "support",
  "sales",
  "service",
  "services",
  "team",
  "help",
  "billing",
  "enquiries",
  "enquiry",
  "mail",
  "leads",
  "marketing",
  "hr",
  "jobs",
  "careers",
  "accounting",
  "accounts",
  "webmaster",
  "press",
  "media",
  "security",
  "privacy",
  "legal",
  "start",
  "hi",
  "hey",
  "founders",
  "growth",
  "partners",
]);

export function isGenericRoleEmail(email: string): boolean {
  const local = (email.toLowerCase().split("@")[0] ?? "").trim();
  return GENERIC_ROLE_LOCAL_PARTS.has(local);
}

export function isPlaceholderOrJunkEmail(rawEmail: string): boolean {
  const email = (rawEmail ?? "").trim().toLowerCase();
  if (!email || !email.includes("@")) return true;
  if (email.length <= 5 || email.length >= 90) return true;
  const [local, domain] = email.split("@");
  if (!local || !domain || !domain.includes(".")) return true;
  if (/(\.png|\.jpg|\.jpeg|\.gif|\.webp|\.svg)$/i.test(email)) return true;
  if (/(sentry|wixpress|noreply\.)/i.test(email)) return true;
  return false;
}

export function isLikelyPlatformOrGenericEmail(
  email: string,
  context?: {
    employerDomain?: string | null;
    employerName?: string | null;
    sourceUrl?: string | null;
    personName?: string | null;
  }
): boolean {
  if (!email || !email.includes("@")) return true;
  const [local, domain] = email.toLowerCase().split("@");
  if (!local || !domain) return true;
  const sourceHost = (() => {
    try {
      return new URL(context?.sourceUrl ?? "").hostname.toLowerCase().replace(/^www\./, "");
    } catch {
      return "";
    }
  })();
  const employerDomain = (context?.employerDomain ?? "").toLowerCase().replace(/^www\./, "");
  const isConfirmedEmployerDomain =
    Boolean(employerDomain) &&
    (domain === employerDomain || domain.endsWith(`.${employerDomain}`));
  const platformDomain =
    isMarketplaceOrPlatformDomain(domain) ||
    (sourceHost &&
      (sourceHost === domain || sourceHost.endsWith(`.${domain}`)) &&
      isMarketplaceOrPlatformDomain(sourceHost));

  // If the email belongs to the employee's confirmed employer, allow role mailboxes like info@ or hi@.
  if (isConfirmedEmployerDomain) return false;

  // Malformed tag-concatenation artifacts like "logohi", "iconhi", "emailinfo", "mailinfo".
  if (/^(?:logo|icon|img|image|brand|site)(?:hi|hello|info|contact|mail|email|support|team|admin)$/i.test(local)) {
    return true;
  }
  if (/(?:hi|info|contact|hello|mail|email)$/i.test(local) && local.length >= 6 && !/[._-]/.test(local)) {
    const stem = local.replace(/(?:hi|info|contact|hello|mail|email)$/i, "");
    if (stem.length >= 3 && (stem === "logo" || stem === "icon" || stem === "image" || stem === "brand" || stem === "email" || stem === "mail")) {
      return true;
    }
  }

  // On third-party profile/directory pages, reject the platform's own site-wide footer addresses
  // and generic role boxes.
  const isThirdPartyDirectoryPage =
    platformDomain || (sourceHost && isMarketplaceOrPlatformDomain(sourceHost));
  if (isThirdPartyDirectoryPage) {
    if (GENERIC_ROLE_LOCAL_PARTS.has(local)) return true;
    // Allow only a personal free-mail address explicitly present in the bio.
    if (isFreeEmailDomain(email)) return false;
    return true;
  }

  // If the email matches neither the person's name, employer, nor a free personal domain, flag it.
  const personTokens = (context?.personName ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 3);
  if (personTokens.length > 0 && !isFreeEmailDomain(email)) {
    const match = personTokens.some((tok) => local.includes(tok) || domain.includes(tok));
    if (!match) return true;
  }
  return false;
}

export function normalizeEmployerDomain(
  candidateDomain: string | null | undefined,
  employerName?: string | null,
  options?: { confirmedEmployee?: boolean; sourceUrl?: string | null }
): string | null {
  const clean = (candidateDomain ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#]/)[0];
  if (!clean || !clean.includes(".")) return null;
  if (isSocialPlatformDomain(clean) || isFreeEmailDomain(`probe@${clean}`)) return null;
  if (isDirectorySubdomainHost(clean)) return null;
  const sourceUrl = options?.sourceUrl ?? "";
  if (sourceUrl && isLikelyDirectoryOrListingUrl(sourceUrl)) {
    const embedded = extractEmbeddedDomainFromUrl(sourceUrl);
    if (embedded && embedded !== clean) return null;
    if (containsEmbeddedDomainPath(sourceUrl)) {
      const sourceHost = (() => {
        try {
          return new URL(sourceUrl).hostname.toLowerCase().replace(/^www\./, "");
        } catch {
          return "";
        }
      })();
      if (sourceHost === clean || sourceHost.endsWith(`.${clean}`)) {
        // Only allow the directory's own brand domain if employer name actually matches it
        if (!hostMatchesEmployerName(clean, employerName)) return null;
      }
    }
  }
  const sourceIsDirectoryListing =
    Boolean(sourceUrl) &&
    isLikelyDirectoryOrListingUrl(sourceUrl) &&
    !isMarketplaceOrPlatformDomain(sourceUrl);
  if (!isMarketplaceOrPlatformDomain(clean)) {
    if (sourceIsDirectoryListing) {
      try {
        const sourceHost = new URL(sourceUrl).hostname
          .toLowerCase()
          .replace(/^www\./, "");
        if (sourceHost === clean) {
          const allowedEmployee =
            options?.confirmedEmployee === true ||
            hostMatchesEmployerName(clean, employerName);
          if (!allowedEmployee) return null;
        }
      } catch {
        // keep normal domain
      }
    }
    return clean;
  }
  if (options?.confirmedEmployee || hostMatchesEmployerName(clean, employerName)) {
    return clean;
  }
  // If the employer name explicitly matches the platforms (e.g. "Himalayas" or "The Org"), allow.
  const name = (employerName ?? "").toLowerCase();
  if (name.includes("himalayas") || name.includes("the org") || name.includes("theorg")) {
    return clean;
  }
  return null;
}

export function isMarketplaceOrPlatformDomain(
  domainOrHost?: string | null
): boolean {
  const clean = normalizeDomainOnly(domainOrHost);
  if (!clean) return false;
  if (isDirectorySubdomainHost(clean)) return true;
  for (const blocked of MARKETPLACE_OR_CREATOR_DOMAINS) {
    if (clean === blocked || clean.endsWith(`.${blocked}`)) {
      return true;
    }
  }
  return false;
}

export function isMarketplaceOrPlatformName(
  name?: string | null
): boolean {
  if (!name) return false;
  const trimmed = name.trim().toLowerCase();
  if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(trimmed) && isMarketplaceOrPlatformDomain(trimmed)) {
    return true;
  }
  const compact = trimmed.replace(/[^a-z0-9]/g, "");
  if (!compact) return false;
  if (isBlockedDirectoryBrandName(trimmed)) return true;
  for (const blocked of MARKETPLACE_OR_CREATOR_DOMAINS) {
    const stem = blocked.split(".")[0]?.replace(/[^a-z0-9]/g, "") ?? "";
    if (stem.length >= 3 && compact === stem) {
      return true;
    }
  }
  return false;
}

export function shouldAllowCorporateEmailGuessing(params: {
  companyDomain?: string | null;
  companyName?: string | null;
  headline?: string | null;
  relationshipType?: string | null;
  knownUrls?: string[];
}): boolean {
  const cleanDomain = normalizeDomainOnly(params.companyDomain);
  if (!cleanDomain || !cleanDomain.includes(".")) return false;
  if (isFreeEmailDomain(`probe@${cleanDomain}`)) return false;
  if (
    params.relationshipType === "freelancer" ||
    params.relationshipType === "creator"
  ) {
    return false;
  }

  if (isMarketplaceOrPlatformDomain(cleanDomain)) {
    const urls = params.knownUrls ?? [];
    const domainStem = cleanDomain.split(".")[0] ?? cleanDomain;
    const hasProfileOnSamePlatform = urls.some(
      (url) =>
        url.toLowerCase().includes(domainStem.toLowerCase()) &&
        SELLER_OR_CREATOR_URL_RE.test(url)
    );
    if (hasProfileOnSamePlatform) return false;

    const headline = params.headline ?? "";
    if (
      params.relationshipType === "employee" &&
      INTERNAL_CORPORATE_TITLE_RE.test(headline) &&
      !FREELANCER_OR_CREATOR_CUE_RE.test(headline)
    ) {
      return true;
    }
    return false;
  }

  return true;
}

export function promoteVerifiedSocialsFromCitations(params: {
  socials: LeadSocials;
  citations: ResearchSourceCitation[];
  fullName?: string | null;
  lockedLinkedInSlug?: string | null;
}): LeadSocials {
  const next: LeadSocials = { ...params.socials };
  const nameTokens = (params.fullName ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 3);

  const corroboratesPerson = (text: string): boolean => {
    if (nameTokens.length === 0) return true;
    const lower = text.toLowerCase();
    const hits = nameTokens.filter((tok) =>
      fuzzyTextContainsToken(tok, lower)
    ).length;
    return hits >= Math.min(2, nameTokens.length);
  };

  for (const cite of params.citations) {
    const url = cite.url?.trim();
    if (!url || !url.startsWith("http")) continue;
    if (/vertexaisearch\.cloud\.google\.com/i.test(url)) continue;

    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      continue;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const path = parsed.pathname.replace(/\/+$/, "");

    if (!next.fiverr && (host === "fiverr.com" || host.endsWith(".fiverr.com"))) {
      const seg = path.match(/^\/([a-zA-Z0-9_.-]{2,48})(?:\/|$)/)?.[1];
      if (
        seg &&
        !/^(?:categories|gigs|search|cp|support|jobs|careers|about|investors|business|pro|stores|sellers|resources|blog|community|terms|privacy)$/i.test(
          seg
        ) &&
        corroboratesPerson(`${seg} ${cite.title}`)
      ) {
        next.fiverr = `https://www.fiverr.com/${seg}`;
      }
      continue;
    }

    if (!next.upwork && (host === "upwork.com" || host.endsWith(".upwork.com"))) {
      if (
        /^\/(?:freelancers|agencies)\/[^/]+/i.test(path) &&
        corroboratesPerson(`${path} ${cite.title}`)
      ) {
        next.upwork = `https://www.upwork.com${path}`;
      }
      continue;
    }

    if (!next.youtube && (host === "youtube.com" || host.endsWith(".youtube.com"))) {
      const ytMatch = path.match(
        /^\/(@[a-zA-Z0-9_.-]+|channel\/[^/]+|c\/[^/]+)(?:\/|$)/i
      );
      if (ytMatch?.[1] && corroboratesPerson(`${ytMatch[1]} ${cite.title}`)) {
        next.youtube = `https://www.youtube.com/${ytMatch[1]}`;
      }
      continue;
    }

    if (!next.behance && (host === "behance.net" || host.endsWith(".behance.net"))) {
      const seg = path.match(/^\/([a-zA-Z0-9_.-]{2,48})(?:\/|$)/)?.[1];
      if (
        seg &&
        !/^(?:galleries|search|assets|joblist|hire|about)$/i.test(seg) &&
        corroboratesPerson(`${seg} ${cite.title}`)
      ) {
        next.behance = `https://www.behance.net/${seg}`;
      }
      continue;
    }

    if (!next.dribbble && (host === "dribbble.com" || host.endsWith(".dribbble.com"))) {
      const seg = path.match(/^\/([a-zA-Z0-9_.-]{2,48})(?:\/|$)/)?.[1];
      if (
        seg &&
        !/^(?:shots|designers|jobs|pro|about|search|tags)$/i.test(seg) &&
        corroboratesPerson(`${seg} ${cite.title}`)
      ) {
        next.dribbble = `https://dribbble.com/${seg}`;
      }
      continue;
    }

    if (
      !next.facebook &&
      (host === "facebook.com" ||
        host.endsWith(".facebook.com") ||
        host === "m.facebook.com")
    ) {
      const seg = path.match(/^\/([a-zA-Z0-9_.-]{2,64})(?:\/|$)/)?.[1];
      if (
        seg &&
        !/^(?:share|sharer|login|groups|pages|watch|events|marketplace|photo|reel)$/i.test(
          seg
        ) &&
        corroboratesPerson(`${seg} ${cite.title}`)
      ) {
        next.facebook = `https://www.facebook.com/${seg}`;
      }
      continue;
    }

    if (
      !next.instagram &&
      (host === "instagram.com" || host.endsWith(".instagram.com"))
    ) {
      const seg = path.match(/^\/([a-zA-Z0-9_.]{2,40})(?:\/|$)/)?.[1];
      if (
        seg &&
        !/^(?:p|reel|reels|explore|stories|accounts|about)$/i.test(seg) &&
        corroboratesPerson(`${seg} ${cite.title}`)
      ) {
        next.instagram = `https://www.instagram.com/${seg}`;
      }
      continue;
    }

    if (!next.tiktok && (host === "tiktok.com" || host.endsWith(".tiktok.com"))) {
      const seg = path.match(/^\/(@[a-zA-Z0-9_.]+)(?:\/|$)/i)?.[1];
      if (seg && corroboratesPerson(`${seg} ${cite.title}`)) {
        next.tiktok = `https://www.tiktok.com/${seg}`;
      }
      continue;
    }

    if (
      !next.linkedin &&
      !params.lockedLinkedInSlug &&
      (host === "linkedin.com" || host.endsWith(".linkedin.com"))
    ) {
      const seg = path.match(/^\/in\/([a-zA-Z0-9\-_%]+)(?:\/|$)/i)?.[1];
      if (seg && corroboratesPerson(`${seg} ${cite.title}`)) {
        next.linkedin = `https://www.linkedin.com/in/${seg}`;
      }
      continue;
    }

    if (
      !next.github &&
      (host === "github.com" || host.endsWith(".github.com"))
    ) {
      const seg = path.match(/^\/([a-zA-Z0-9-]{1,39})(?:\/|$)/)?.[1];
      if (
        seg &&
        !/^(?:features|pricing|orgs|topics|explore|settings|login|signup)$/i.test(
          seg
        ) &&
        corroboratesPerson(`${seg} ${cite.title}`)
      ) {
        next.github = `https://github.com/${seg}`;
      }
      continue;
    }

    if (!next.skool && (host === "skool.com" || host.endsWith(".skool.com"))) {
      const seg = path.match(/^\/([a-zA-Z0-9_.-]{2,64})(?:\/|$)/)?.[1];
      if (seg && !/^(?:about|pricing|login|signup|discovery)$/i.test(seg)) {
        next.skool = `https://www.skool.com/${seg}`;
      }
      continue;
    }

    if (
      !next.podcast &&
      ((host === "podcasts.apple.com" && /\/podcast\//i.test(path)) ||
        (host === "open.spotify.com" && /\/show\//i.test(path)))
    ) {
      next.podcast = url;
    }
  }

  return next;
}

export function isSocialPlatformDomain(domain: string | null | undefined): boolean {
  if (!domain) return false;
  const clean = domain.trim().toLowerCase().replace(/^www\./, "");
  for (const blocked of SOCIAL_PLATFORM_DOMAIN_BLOCKLIST) {
    if (clean === blocked || clean.endsWith(`.${blocked}`)) {
      return true;
    }
  }
  return false;
}

export function normalizeCitationUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const path = parsed.pathname.replace(/\/+$/, "").toLowerCase();
    const keepParams: string[] = [];
    parsed.searchParams.forEach((value, key) => {
      const lowerKey = key.toLowerCase();
      if (
        lowerKey.startsWith("utm_") ||
        lowerKey === "ref" ||
        lowerKey === "ref_src" ||
        lowerKey === "trk" ||
        lowerKey === "rcm" ||
        lowerKey === "fbclid" ||
        lowerKey === "gclid" ||
        lowerKey === "igshid"
      ) {
        return;
      }
      keepParams.push(`${lowerKey}=${value.toLowerCase()}`);
    });
    keepParams.sort();
    const qs = keepParams.length > 0 ? `?${keepParams.join("&")}` : "";
    return `${parsed.protocol}//${host}${path}${qs}`;
  } catch {
    return trimmed.toLowerCase().replace(/\/+$/, "");
  }
}

export function deduplicateSources(
  sources: ResearchSourceCitation[]
): ResearchSourceCitation[] {
  const seen = new Set<string>();
  const out: ResearchSourceCitation[] = [];
  for (const source of sources) {
    const key = normalizeCitationUrl(source.url);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(source);
  }
  return out;
}

const LEGACY_GREETING_NAME_RE =
  /^(?:hi|hello|hey|yo|sup|hiya|howdy|whats?\s+up|what's\s+up|how\s+are\s+you|how's\s+it\s+going|good\s+(?:morning|afternoon|evening)|thanks?|thank\s+you|ok(?:ay)?|cool|nice|help|test|who\s+are\s+you|what\s+can\s+you\s+do)[\s!?.]*$/i;

export function isLegacyGreetingContactRow(row: {
  fullName?: string | null;
  companyDomain?: string | null;
  inputQuery?: string | null;
}): boolean {
  const cleanName = (row.fullName ?? "").replace(/\s+/g, " ").trim();
  if (cleanName && LEGACY_GREETING_NAME_RE.test(cleanName)) {
    return true;
  }
  const cleanQuery = (row.inputQuery ?? "").replace(/\s+/g, " ").trim();
  if (
    cleanQuery &&
    LEGACY_GREETING_NAME_RE.test(cleanQuery) &&
    (!cleanName || row.companyDomain === "google.com")
  ) {
    return true;
  }
  return false;
}

export function formatContactCardSubtitle(dossier: {
  fullName?: string | null;
  headline?: string | null;
  companyName?: string | null;
  companyDomain?: string | null;
}): string {
  const safeCompany = sanitizeCompanyNameForEmployer(
    dossier.companyName,
    dossier.headline
  );
  const safeDomain = isSocialPlatformDomain(dossier.companyDomain)
    ? null
    : dossier.companyDomain?.trim() || null;

  const cleanedHeadline = sanitizeLeadHeadline(
    dossier.headline,
    null,
    null,
    dossier.fullName,
    safeCompany,
    null
  );

  // Also strip trailing marketing taglines after "Company · Tagline" when companyName is unset
  const headlineWithoutTagline =
    cleanedHeadline &&
    safeDomain &&
    (() => {
      const domStem = safeDomain.split(".")[0]?.replace(/[^a-z0-9]/gi, "").toLowerCase() ?? "";
      const domFull = safeDomain.replace(/[^a-z0-9]/gi, "").toLowerCase();
      const firstSeg = cleanedHeadline.split(/\s*[·|]\s*/)[0]?.replace(/[^a-z0-9]/gi, "").toLowerCase() ?? "";
      return (
        domStem.length >= 2 &&
        (firstSeg === domStem || firstSeg === domFull) &&
        /[·|]/.test(cleanedHeadline)
      );
    })()
      ? null
      : cleanedHeadline;

  if (headlineWithoutTagline) {
    return headlineWithoutTagline;
  }
  if (safeCompany) {
    return safeCompany;
  }
  if (safeDomain) {
    return safeDomain;
  }
  return "Verified profile";
}

export function hasVerifiedSubstance(
  dossier: LeadDossier | null | undefined
): boolean {
  if (!dossier) return false;
  const hasRealName = !isPlaceholderIdentityValue(dossier.fullName);
  const safeCompany = sanitizeCompanyNameForEmployer(
    dossier.companyName,
    dossier.headline
  );
  const hasRealCompany = !isPlaceholderIdentityValue(safeCompany);
  if (!hasRealName && !hasRealCompany) {
    return false;
  }

  const hasVerifiedEmail = dossier.bestEmail !== null;
  const socials = dossier.socials;
  const hasPersonalSocial = Boolean(
    socials &&
      (socials.linkedin ||
        socials.x ||
        socials.github ||
        socials.reddit ||
        socials.bluesky ||
        socials.facebook ||
        socials.instagram ||
        socials.youtube ||
        socials.tiktok ||
        socials.fiverr ||
        socials.upwork ||
        socials.behance ||
        socials.dribbble ||
        socials.podcast ||
        socials.skool ||
        (socials.website && !isSocialPlatformDomain(socials.website)))
  );
  const dedupedSources = deduplicateSources(dossier.sources ?? []);
  return hasVerifiedEmail || hasPersonalSocial || dedupedSources.length > 0;
}

const UI_GREETING_RE =
  /^(?:hi|hello|hey|yo|hiya|sup|howdy|good\s+(?:morning|afternoon|evening)|thanks|thank\s+you|ok|okay|help|start|menu|what\s+can\s+you\s+do|how\s+does\s+this\s+work|who\s+are\s+you|how\s+to\s+use)[\s!?.]*$/i;

export function classifyPromptForUi(prompt: string): {
  isGreeting: boolean;
  label: string;
} {
  const clean = prompt.replace(/\s+/g, " ").trim();
  if (!clean) return { isGreeting: true, label: "New Research" };

  const preview = detectResearchInputPreview(clean);
  if (preview.label) {
    return { isGreeting: false, label: preview.label };
  }

  if (UI_GREETING_RE.test(clean)) {
    return { isGreeting: true, label: "New Research" };
  }

  const stripped = clean
    .replace(
      /^(?:tell\s+me\s+about|research|find|lookup|look\s+up|who\s+is|enrich)\s+/i,
      ""
    )
    .trim();

  const sep = stripped.match(
    /^([A-Za-z][A-Za-z'’.\-\s]{2,40}?)\s*(?:,|\||\s[-–—/]\s|\s+(?:at|from|of|@)\s+|\()\s*([A-Za-z0-9][A-Za-z0-9&.'’\-\s]{1,40})\)?$/i
  );
  if (sep?.[1] && sep?.[2]) {
    return {
      isGreeting: false,
      label: `${sep[1].trim()} · ${sep[2].trim()}`,
    };
  }

  return {
    isGreeting: false,
    label: stripped.slice(0, 44) || "New Research",
  };
}


export function isNewPersonInExistingThread(
  existingFullName: string | null | undefined,
  incomingPersonName: string | null | undefined
): boolean {
  const cleanExisting = (existingFullName ?? "").trim().toLowerCase();
  const cleanIncoming = (incomingPersonName ?? "").trim().toLowerCase();
  if (!cleanExisting || !cleanIncoming) return false;
  return (
    cleanExisting !== cleanIncoming &&
    !cleanIncoming.includes(cleanExisting) &&
    !cleanExisting.includes(cleanIncoming)
  );
}

export function shouldRetryWithNameOnlySearch(params: {
  prompt: string;
  inferredCompany: string | null | undefined;
  verifiedSourceCount: number;
}): boolean {
  const company = (params.inferredCompany ?? "").trim();
  if (!company) return false;
  if (params.verifiedSourceCount > 0) return false;
  return !params.prompt.toLowerCase().includes(company.toLowerCase());
}


export type EmailAlignmentReason =
  | "no_person"
  | "name_token_match"
  | "verified_handle_match"
  | "verified_domain"
  | "generic_role"
  | "mismatched_other_person"
  | "unparseable";

export interface EmailPersonAlignment {
  aligned: boolean;
  quarantined: boolean;
  reason: EmailAlignmentReason;
}

function normalizeIdentityText(raw: string | null | undefined): string {
  return (raw ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

function getIdentityNameTokens(fullName: string | null | undefined): string[] {
  const parsed = normalizePersonSearchName(fullName ?? "").cleanFullName;
  const working = parsed || (fullName ?? "");
  return working
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((tok) => tok.trim())
    .filter((tok) => tok.length >= 2);
}

function normalizeHostValue(raw: string | null | undefined): string {
  const clean = (raw ?? "").trim().toLowerCase();
  if (!clean) return "";
  try {
    return new URL(/^https?:\/\//i.test(clean) ? clean : `https://${clean}`)
      .hostname.toLowerCase()
      .replace(/^www\./, "");
  } catch {
    return clean
      .replace(/^https?:\/\//, "")
      .replace(/^www\./, "")
      .split(/[/?#]/)[0] ?? "";
  }
}

function extractHandleTokensFromUrl(
  url: string | null | undefined,
  kind: "x" | "github" | "linkedin" | "reddit" | "bluesky"
): string[] {
  if (!url) return [];
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const segments = parsed.pathname.split("/").filter(Boolean);
    if (kind === "linkedin" && host.includes("linkedin.com")) {
      if (segments[0]?.toLowerCase() === "in" && segments[1]) {
        return [segments[1]];
      }
      return [];
    }
    if (kind === "github" && host.includes("github.com") && segments[0]) {
      return [segments[0]];
    }
    if ((kind === "x" && (host === "x.com" || host === "twitter.com")) && segments[0]) {
      return [segments[0].replace(/^@/, "")];
    }
    if (kind === "reddit" && host.includes("reddit.com")) {
      if ((segments[0]?.toLowerCase() === "u" || segments[0]?.toLowerCase() === "user") && segments[1]) {
        return [segments[1]];
      }
      return [];
    }
    if (kind === "bluesky" && host.includes("bsky.app") && segments[0] === "profile" && segments[1]) {
      return [segments[1].replace(/\.bsky\.social$/i, "")];
    }
  } catch {
    return [];
  }
  return [];
}

export function getVerifiedHandlesForDossier(
  dossier: Pick<LeadDossier, "fullName" | "alternateNames" | "socials"> | null | undefined
): string[] {
  if (!dossier) return [];
  const handles = new Set<string>();
  const add = (raw: string | null | undefined) => {
    const clean = normalizeIdentityText(raw ?? "");
    if (clean.length >= 3) handles.add(clean);
  };
  for (const alt of dossier.alternateNames ?? []) add(alt);
  const socials = dossier.socials ?? {};
  for (const token of extractHandleTokensFromUrl(socials.x, "x")) add(token);
  for (const token of extractHandleTokensFromUrl(socials.github, "github")) add(token);
  for (const token of extractHandleTokensFromUrl(socials.linkedin, "linkedin")) add(token);
  for (const token of extractHandleTokensFromUrl(socials.reddit, "reddit")) add(token);
  for (const token of extractHandleTokensFromUrl(socials.bluesky, "bluesky")) add(token);
  return [...handles];
}

export function getVerifiedDomainsForDossier(
  dossier: Pick<LeadDossier, "fullName" | "companyDomain" | "socials"> | null | undefined
): string[] {
  if (!dossier) return [];
  const domains = new Set<string>();
  const companyHost = normalizeHostValue(dossier.companyDomain);
  if (
    companyHost &&
    !isMarketplaceOrPlatformDomain(companyHost) &&
    !isDirectorySubdomainHost(companyHost) &&
    !isSocialPlatformDomain(companyHost)
  ) {
    domains.add(companyHost);
  }
  const siteHost = normalizeHostValue(dossier.socials?.website);
  if (
    siteHost &&
    isPersonalWebsiteHostForPerson(siteHost, dossier.fullName) &&
    !isMarketplaceOrPlatformDomain(siteHost) &&
    !isDirectorySubdomainHost(siteHost)
  ) {
    domains.add(siteHost);
  }
  return [...domains];
}

export function isEmailAlignedWithPerson(params: {
  email?: string | null;
  fullName?: string | null;
  companyDomain?: string | null;
  verifiedDomains?: Array<string | null | undefined>;
  verifiedHandles?: Array<string | null | undefined>;
}): EmailPersonAlignment {
  const email = (params.email ?? "").trim().toLowerCase();
  const atIndex = email.indexOf("@");
  if (atIndex <= 0 || atIndex === email.length - 1) {
    return { aligned: false, quarantined: true, reason: "unparseable" };
  }
  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1).replace(/^www\./, "");
  const localCompact = normalizeIdentityText(local);
  const domainCompact = normalizeIdentityText(domain);
  const isGeneric = isGenericRoleEmail(email);

  const verifiedDomains = new Set<string>();
  for (const raw of [params.companyDomain, ...(params.verifiedDomains ?? [])]) {
    const host = normalizeHostValue(raw ?? "");
    if (host) verifiedDomains.add(host);
  }
  const domainVerified = [...verifiedDomains].some(
    (candidate) => domain === candidate || domain.endsWith(`.${candidate}`)
  );

  const verifiedHandles = (params.verifiedHandles ?? [])
    .map((handle) => normalizeIdentityText(handle ?? ""))
    .filter((handle) => handle.length >= 3);
  if (
    verifiedHandles.some(
      (handle) => localCompact.includes(handle) || domainCompact.includes(handle)
    )
  ) {
    return { aligned: true, quarantined: false, reason: "verified_handle_match" };
  }

  const tokens = getIdentityNameTokens(params.fullName);
  if (tokens.length === 0) {
    if (isGeneric && !domainVerified) {
      return { aligned: false, quarantined: true, reason: "generic_role" };
    }
    return { aligned: true, quarantined: false, reason: "no_person" };
  }

  if (tokens.length === 1) {
    const only = tokens[0];
    if (
      (only.length >= 3 &&
        (localCompact.includes(only) || domainCompact.includes(only)))
    ) {
      return { aligned: true, quarantined: false, reason: "name_token_match" };
    }
    if (isGeneric && domainVerified) {
      return { aligned: true, quarantined: false, reason: "verified_domain" };
    }
    return {
      aligned: false,
      quarantined: true,
      reason: isGeneric ? "generic_role" : "mismatched_other_person",
    };
  }

  const first = tokens[0];
  const last = tokens[tokens.length - 1];
  const fullCompact = `${first}${last}`;
  const initialLast = `${first[0]}${last}`;
  const candidateMatchesName = (candidate: string): boolean => {
    if (!candidate) return false;
    if (
      (fullCompact.length >= 5 && candidate.includes(fullCompact)) ||
      (initialLast.length >= 4 && candidate.includes(initialLast))
    ) {
      return true;
    }
    const candidateParts = candidate.split(/[^a-z0-9]+/).filter(Boolean);
    if (
      candidateParts.some((part) =>
        tokens.some(
          (token) =>
            part === token ||
            (token.length >= 3 && areNameTokensFuzzyMatch(token, part))
        )
      )
    ) {
      return true;
    }
    return tokens.some(
      (token) => token.length >= 3 && candidate.includes(token)
    );
  };

  if (candidateMatchesName(localCompact) || candidateMatchesName(domainCompact)) {
    return { aligned: true, quarantined: false, reason: "name_token_match" };
  }
  if (isGeneric && domainVerified) {
    return { aligned: true, quarantined: false, reason: "verified_domain" };
  }
  return {
    aligned: false,
    quarantined: true,
    reason: isGeneric ? "generic_role" : "mismatched_other_person",
  };
}

export function isBioAlignedWithPerson(params: {
  fullName?: string | null;
  bio?: string | null;
}): boolean {
  const bio = (params.bio ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  const tokens = getIdentityNameTokens(params.fullName);
  if (!bio || tokens.length === 0) return true;
  const bioCompact = normalizeIdentityText(bio);
  if (tokens.length === 1) {
    const only = tokens[0];
    return only.length < 3 || bioCompact.includes(only);
  }
  const first = tokens[0];
  const last = tokens[tokens.length - 1];
  const bioWords = bio.split(/[^a-z0-9]+/).filter(Boolean);
  const matchesToken = (token: string) =>
    token.length >= 3 &&
    bioWords.some(
      (word) => word === token || areNameTokensFuzzyMatch(token, word)
    );
  if (matchesToken(first) || matchesToken(last)) return true;
  const fullCompact = `${first}${last}`;
  if (fullCompact.length >= 5 && bioCompact.includes(fullCompact)) return true;
  const initialLast = `${first[0]}${last}`;
  if (initialLast.length >= 4 && bioCompact.includes(initialLast)) return true;
  return false;
}

export function areDossierSourcesAlignedWithPerson(params: {
  fullName?: string | null;
  sources?: ResearchSourceCitation[] | null;
  companyName?: string | null;
  companyDomain?: string | null;
  socials?: LeadSocials | null;
}): boolean {
  const sources = params.sources ?? [];
  const tokens = getIdentityNameTokens(params.fullName);
  if (sources.length === 0 || tokens.length === 0) return true;
  const fullName = params.fullName ?? "";
  const employerCompact = normalizeIdentityText(
    stripEmployerLegalSuffixes(params.companyName ?? "") ||
      (params.companyName ?? "")
  );
  const domainHost = normalizeHostValue(params.companyDomain);
  for (const source of sources) {
    const text = `${source.title ?? ""} ${source.url ?? ""}`;
    if (matchesTargetPersonName(text, [fullName])) return true;
    const host = normalizeHostValue(source.url);
    if (domainHost && host && (host === domainHost || host.endsWith(`.${domainHost}`))) {
      return true;
    }
    if (employerCompact.length >= 4 && normalizeIdentityText(text).includes(employerCompact)) {
      return true;
    }
    if (params.socials) {
      const socialValues = Object.values(params.socials).filter(
        (value): value is string => typeof value === "string" && value.length > 0
      );
      if (socialValues.some((value) => source.url === value)) return true;
    }
  }
  return false;
}

export interface DossierVerificationResult {
  needsReview: boolean;
  bioAligned: boolean;
  sourceAligned: boolean;
  quarantinedEmails: DiscoveredEmail[];
  reasons: string[];
}

export function evaluateDossierVerification(
  dossier: LeadDossier | null | undefined
): DossierVerificationResult {
  if (!dossier) {
    return {
      needsReview: false,
      bioAligned: true,
      sourceAligned: true,
      quarantinedEmails: [],
      reasons: [],
    };
  }
  const tokens = getIdentityNameTokens(dossier.fullName);
  if (tokens.length === 0) {
    return {
      needsReview: false,
      bioAligned: true,
      sourceAligned: true,
      quarantinedEmails: [],
      reasons: [],
    };
  }
  const verifiedHandles = getVerifiedHandlesForDossier(dossier);
  const verifiedDomains = getVerifiedDomainsForDossier(dossier);
  const allEmails: DiscoveredEmail[] = [...(dossier.emails ?? [])];
  if (
    dossier.bestEmail &&
    !allEmails.some((entry) => isSameEmailIdentity(entry.email, dossier.bestEmail!.email))
  ) {
    allEmails.unshift(dossier.bestEmail);
  }
  const quarantinedEmails = allEmails.filter(
    (entry) =>
      !isEmailAlignedWithPerson({
        email: entry.email,
        fullName: dossier.fullName,
        companyDomain: dossier.companyDomain,
        verifiedDomains,
        verifiedHandles,
      }).aligned
  );
  const bioAligned = isBioAlignedWithPerson({
    fullName: dossier.fullName,
    bio: dossier.bioSummary,
  });
  const sourceAligned = areDossierSourcesAlignedWithPerson({
    fullName: dossier.fullName,
    sources: dossier.sources,
    companyName: dossier.companyName,
    companyDomain: dossier.companyDomain,
    socials: dossier.socials,
  });
  const reasons: string[] = [];
  if (!bioAligned) reasons.push("bio_mismatch");
  if (!sourceAligned) reasons.push("source_mismatch");
  if (quarantinedEmails.length > 0) reasons.push("email_mismatch");
  return {
    needsReview: reasons.length > 0,
    bioAligned,
    sourceAligned,
    quarantinedEmails,
    reasons,
  };
}

function buildSafeAlignedBio(dossier: LeadDossier): string {
  const name = dossier.fullName?.trim() || "";
  const role = dossier.headline?.trim() || "";
  const org = dossier.companyName?.trim() || dossier.companyDomain?.trim() || "";
  if (name && role && org && !role.toLowerCase().includes(org.toLowerCase())) {
    return `${name} is ${role} at ${org}.`;
  }
  if (name && (role || org)) {
    return `${name} — ${role || org}.`;
  }
  if (name) {
    return `${name} is a verified public profile.`;
  }
  return dossier.bioSummary;
}

export function isTechStackScopedToVerifiedDomain(
  techStack: LeadDossier["techStack"] | null | undefined,
  params: {
    companyDomain?: string | null;
    fullName?: string | null;
    socialsWebsite?: string | null;
  }
): boolean {
  if (!techStack || typeof techStack.domain !== "string") return false;
  const domain = normalizeHostValue(techStack.domain);
  if (!domain || !domain.includes(".")) return false;
  if (isMarketplaceOrPlatformDomain(domain) || isDirectorySubdomainHost(domain) || isSocialPlatformDomain(domain)) {
    return false;
  }
  const companyHost = normalizeHostValue(params.companyDomain);
  if (companyHost && domain === companyHost) return true;
  const siteHost = normalizeHostValue(params.socialsWebsite);
  if (
    siteHost &&
    domain === siteHost &&
    isPersonalWebsiteHostForPerson(domain, params.fullName)
  ) {
    return true;
  }
  return false;
}

export function resolveTechStackProbeDomain(params: {
  companyDomain?: string | null;
  fullName?: string | null;
  candidateDomains?: Array<string | null | undefined>;
}): string {
  const companyHost = normalizeHostValue(params.companyDomain);
  if (
    companyHost &&
    companyHost.includes(".") &&
    !isMarketplaceOrPlatformDomain(companyHost) &&
    !isDirectorySubdomainHost(companyHost) &&
    !isSocialPlatformDomain(companyHost) &&
    !isFreeEmailDomain(`probe@${companyHost}`)
  ) {
    return companyHost;
  }
  for (const raw of params.candidateDomains ?? []) {
    const host = normalizeHostValue(raw);
    if (
      !host ||
      !host.includes(".") ||
      isMarketplaceOrPlatformDomain(host) ||
      isDirectorySubdomainHost(host) ||
      isSocialPlatformDomain(host) ||
      isFreeEmailDomain(`probe@${host}`)
    ) {
      continue;
    }
    if (isPersonalWebsiteHostForPerson(host, params.fullName)) {
      return host;
    }
  }
  return "";
}

export function scopeTechStackToVerifiedDomain(
  techStack: LeadDossier["techStack"] | null | undefined,
  params: {
    companyDomain?: string | null;
    fullName?: string | null;
    socialsWebsite?: string | null;
  }
): NonNullable<LeadDossier["techStack"]> | null {
  if (!techStack) return null;
  return isTechStackScopedToVerifiedDomain(techStack, params) ? techStack : null;
}

export function sanitizeDossierEmailAttribution(dossier: LeadDossier): LeadDossier {
  const verifiedHandles = getVerifiedHandlesForDossier(dossier);
  const verifiedDomains = getVerifiedDomainsForDossier(dossier);
  const isAligned = (email: string) =>
    isEmailAlignedWithPerson({
      email,
      fullName: dossier.fullName,
      companyDomain: dossier.companyDomain,
      verifiedDomains,
      verifiedHandles,
    }).aligned;

  const originalEmails = dossier.emails ?? [];
  const emails = originalEmails.filter((entry) => isAligned(entry.email));
  const originalBest = dossier.bestEmail ?? null;
  const originalBestAligned = originalBest ? isAligned(originalBest.email) : false;
  let bestEmail: DiscoveredEmail | null = originalBestAligned ? originalBest : null;
  if (!bestEmail) {
    bestEmail = emails.find((entry) => !entry.isGeneric) ?? emails[0] ?? null;
  }
  const bestChanged =
    (originalBest?.email ?? null) !== (bestEmail?.email ?? null) ||
    (originalBest?.status ?? null) !== (bestEmail?.status ?? null);

  let next: LeadDossier = dossier;
  if (emails.length !== originalEmails.length || bestChanged) {
    next = { ...next, emails, bestEmail };
  }

  const bioAligned = isBioAlignedWithPerson({
    fullName: dossier.fullName,
    bio: next.bioSummary,
  });
  if (!bioAligned) {
    next = { ...next, bioSummary: buildSafeAlignedBio(next) };
  }

  if (
    next.techStack &&
    !isTechStackScopedToVerifiedDomain(next.techStack, {
      companyDomain: next.companyDomain,
      fullName: next.fullName,
      socialsWebsite: next.socials?.website,
    })
  ) {
    next = { ...next, techStack: null };
  }

  return next;
}

export function sanitizeDossierAttributionRecord(
  record: DossierHistoryRecord
): DossierHistoryRecord {
  const dossier = sanitizeDossierEmailAttribution(record.dossier);
  const best = dossier.bestEmail;
  const bestEmail = best?.email ?? null;
  const bestEmailStatus: BestEmailSummaryStatus =
    best && best.status !== "invalid" ? best.status : "not_found";
  if (
    dossier === record.dossier &&
    record.bestEmail === bestEmail &&
    record.bestEmailStatus === bestEmailStatus
  ) {
    return record;
  }
  return {
    ...record,
    bestEmail,
    bestEmailStatus,
    dossier,
  };
}

export function extractTargetPersonNameFromQuery(
  query: string | null | undefined
): string | null {
  let clean = (query ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return null;
  clean = clean
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\b[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}\b/gi, " ")
    .replace(/(?:^|\s)@[a-zA-Z0-9_]{2,30}\b/g, " ")
    .replace(
      /^(?:tell\s+me\s+about|research|find|lookup|look\s+up|who\s+is|enrich)\s+(?:contact\s+(?:for|on)\s+)?/i,
      ""
    )
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return null;
  const firstSegment =
    clean
      .split(/\s*(?:,|\||·|\s[-–—/]\s|\s+(?:at|from|of|@)\s+|\()\s*/i)[0]
      ?.replace(/\b(?:linkedin|email|contact|company|domain)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim() ?? "";
  if (!firstSegment) return null;
  const normalized =
    normalizePersonSearchName(firstSegment).cleanFullName || firstSegment;
  if (isPlausiblePersonName(normalized)) return normalized;
  const words = normalized.split(/\s+/).filter(Boolean);
  for (const count of [2, 3]) {
    if (words.length < count) continue;
    const slice = words.slice(0, count).join(" ");
    if (isPlausiblePersonName(slice)) return slice;
  }
  return null;
}

export function doesDossierMatchTargetQuery(
  dossier:
    | Pick<LeadDossier, "fullName" | "companyDomain" | "companyName">
    | null
    | undefined,
  queryOrLabel: string | null | undefined
): boolean {
  if (!dossier) return false;
  const targetName = extractTargetPersonNameFromQuery(queryOrLabel);
  if (!targetName) return true;
  const dossierName = dossier.fullName?.trim() ?? "";
  if (!dossierName || isPlaceholderIdentityValue(dossierName)) return false;
  return matchesTargetPersonName(dossierName, [targetName]);
}

export function isDossierIdentityCompatible(params: {
  record: Pick<DossierHistoryRecord, "fullName" | "inputQuery" | "dossier">;
  targetName?: string | null;
  targetQuery?: string | null;
}): boolean {
  const recordDossierName = params.record.dossier?.fullName?.trim() || null;
  const recordName = params.record.fullName?.trim() || recordDossierName;
  const queryName = extractTargetPersonNameFromQuery(params.record.inputQuery);

  if (
    params.record.fullName &&
    recordDossierName &&
    !matchesTargetPersonName(recordDossierName, [params.record.fullName])
  ) {
    return false;
  }
  if (recordName && queryName && !matchesTargetPersonName(recordName, [queryName])) {
    return false;
  }

  const expected =
    (params.targetName && params.targetName.trim()) ||
    extractTargetPersonNameFromQuery(params.targetQuery);
  if (!expected) return true;
  if (!recordName || isPlaceholderIdentityValue(recordName)) return false;
  return matchesTargetPersonName(recordName, [expected]);
}

export function isDossierRecordIdentityConsistent(
  record: Pick<DossierHistoryRecord, "fullName" | "inputQuery" | "dossier">
): boolean {
  return isDossierIdentityCompatible({ record });
}

export function isSupportedDossierSchemaVersion(
  version: unknown,
  supportedVersions: ReadonlySet<number>
): boolean {
  return typeof version === "number" && supportedVersions.has(version);
}

export function validateDossierCacheCandidate(params: {
  record: DossierHistoryRecord;
  schemaVersion?: number | null;
  supportedSchemaVersions: ReadonlySet<number>;
  cacheKey: string;
  subjectName?: string | null;
  subjectQuery?: string | null;
}): { accepted: boolean; reason?: string } {
  if (
    !isSupportedDossierSchemaVersion(
      params.schemaVersion,
      params.supportedSchemaVersions
    )
  ) {
    return { accepted: false, reason: "schema_unsupported" };
  }
  if (params.record.cacheKey !== params.cacheKey) {
    return { accepted: false, reason: "cache_key_mismatch" };
  }
  if (!isDossierRecordIdentityConsistent(params.record)) {
    return { accepted: false, reason: "record_identity_inconsistent" };
  }
  if (
    !isDossierIdentityCompatible({
      record: params.record,
      targetName: params.subjectName,
      targetQuery: params.subjectQuery,
    })
  ) {
    return { accepted: false, reason: "subject_identity_mismatch" };
  }
  return { accepted: true };
}

export function extractDisambiguationCandidatesFromHits(params: {
  hits: Array<{ title: string; link: string; snippet: string }>;
  targetName?: string | null;
  orgHint?: string | null;
  orgDomain?: string | null;
}): ResearchCandidateOption[] {
  const hits = params.hits ?? [];
  if (hits.length === 0) return [];
  const target =
    normalizePersonSearchName(params.targetName ?? "").cleanFullName ||
    (params.targetName ?? "").trim();
  const orgText = `${params.orgHint ?? ""} ${params.orgDomain ?? ""}`.trim();
  const orgLower = orgText.toLowerCase();
  const orgDomainHost = normalizeHostValue(params.orgDomain);
  const orgTokens = orgLower
    .split(/[^a-z0-9]+/)
    .filter(
      (token) =>
        token.length >= 2 &&
        !["the", "and", "inc", "llc", "ltd", "corp", "group", "ventures", "capital", "labs", "com"].includes(token)
    );
  const results: ResearchCandidateOption[] = [];
  const seen = new Set<string>();

  for (const hit of hits) {
    const link = (hit.link ?? "").trim();
    if (!link) continue;
    let host = "";
    let pathname = "";
    try {
      const parsed = new URL(link);
      host = parsed.hostname.toLowerCase().replace(/^www\./, "");
      pathname = parsed.pathname;
    } catch {
      continue;
    }
    const isSocialHost = /(?:linkedin\.com|x\.com|twitter\.com|github\.com|instagram\.com|facebook\.com|youtube\.com|tiktok\.com)$/i.test(
      host
    );
    if (
      isDirectorySubdomainHost(host) ||
      (isMarketplaceOrPlatformDomain(host) && !isSocialHost)
    ) {
      continue;
    }
    const titleClean = (hit.title ?? "")
      .replace(/\s*\|\s*(?:LinkedIn|Twitter|X|GitHub|YouTube)\s*$/i, "")
      .trim();
    const lead = (titleClean.split(/\s*(?:[-–—|·])\s*/)[0] ?? "")
      .replace(/\([^)]*\)/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    const fullName = normalizePersonSearchName(lead).cleanFullName || lead;
    if (!isPlausiblePersonName(fullName)) continue;

    const hitHay = `${hit.title ?? ""} ${hit.snippet ?? ""} ${link}`;
    const hitHayLower = hitHay.toLowerCase();
    const relatesToOrg =
      orgTokens.length > 0 &&
      (orgTokens.some((token) => hitHayLower.includes(token)) ||
        (orgDomainHost ? hitHayLower.includes(orgDomainHost) : false));
    const relatesToTarget =
      Boolean(target) &&
      (matchesTargetPersonName(hitHay, [target]) ||
        fullName.toLowerCase() === target.toLowerCase());
    if (orgTokens.length > 0 && !relatesToOrg) continue;
    if (!relatesToOrg && !relatesToTarget) continue;

    const linkedinSlug = host.includes("linkedin.com")
      ? pathname.match(/\/in\/([^/?#]+)/i)?.[1]?.toLowerCase() ?? null
      : null;
    const key = linkedinSlug
      ? `li:${linkedinSlug}`
      : `name:${fullName.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const headline =
      titleClean.includes(" - ") || titleClean.includes(" – ") || titleClean.includes(" — ")
        ? titleClean.split(/\s+[-–—]\s+/).slice(1).join(" - ").slice(0, 96)
        : null;
    const derivedDomain = !isSocialHost && host.includes(".") ? host : null;
    const companyDomain =
      derivedDomain && !isDirectorySubdomainHost(derivedDomain)
        ? derivedDomain
        : orgDomainHost || null;
    const orgLabel = params.orgHint?.trim() || null;
    const displayPrompt = orgLabel ? `${fullName} · ${orgLabel}` : fullName;
    results.push({
      id: `cand-${results.length + 1}`,
      fullName,
      headline,
      companyName: orgLabel,
      companyDomain: companyDomain || null,
      bioSnippet:
        (hit.snippet ?? "").replace(/\s+/g, " ").trim().slice(0, 160) || null,
      profileUrl: linkedinSlug
        ? `https://www.linkedin.com/in/${linkedinSlug}`
        : link,
      platform: linkedinSlug
        ? "linkedin"
        : host.includes("github.com")
          ? "github"
          : host === "x.com" || host === "twitter.com"
            ? "x"
            : "website",
      selectPrompt: displayPrompt,
      displayPrompt,
    });
    if (results.length >= 4) break;
  }

  return results;
}
