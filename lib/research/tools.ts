import { callStructuredJson, type LlmTraceContext } from "../radar/llm.ts";
import {
  buildCompanyAliases,
  extractLinkedInSlug,
  matchesExactLinkedInSlug,
} from "./disambiguate.ts";
import {
  checkDomainMx,
  extractEmailsFromText,
  isGenericRoleEmail,
  isPlaceholderOrJunkEmail,
} from "./email-waterfall.ts";
import {
  extractAuthorFromLeadContext,
  isGenericLeadAuthor,
} from "./handoff.ts";
import { isPlausiblePersonName } from "./person-name.ts";
import { fetchXUserFromScrapeCreators } from "../radar/x-provider.ts";
import { safeFetchPublicUrl } from "./safe-fetch.ts";
import type {
  DiscoveredEmail,
  LeadSocials,
  ResearchCandidateOption,
  ResearchLeadContext,
  ResearchSourceCitation,
} from "./types.ts";
import {
  areNameTokensFuzzyMatch,
  hostMatchesEmployerName,
  matchesTargetPersonName,
  normalizeCitationUrl,
  normalizePersonSearchName,
  isLikelyDirectoryOrListingUrl,
  isMarketplaceOrPlatformDomain,
  normalizeEmployerDomain,
  sanitizeCompanyNameForEmployer,
} from "./utils.ts";
import { classifySocialUrl, mergeLeadSocials } from "./web-enrichment.ts";

const LINKEDIN_TIMEOUT_MS = 5_500;
const EXA_TIMEOUT_MS = 5_000;
const GITHUB_TIMEOUT_MS = 4_500;
const SERPER_TIMEOUT_MS = 4_500;

const SOCIAL_OR_COMMUNITY_HOSTS = new Set([
  "linkedin.com",
  "x.com",
  "twitter.com",
  "github.com",
  "reddit.com",
  "bsky.app",
  "news.ycombinator.com",
  "ycombinator.com",
  "stackoverflow.com",
  "indiehackers.com",
  "facebook.com",
  "instagram.com",
  "youtube.com",
  "play.google.com",
  "apps.apple.com",
  "itunes.apple.com",
  "chromewebstore.google.com",
  "t.co",
  "bit.ly",
  "lnkd.in",
]);

const GENERIC_AMBIGUOUS_SINGLE_WORDS = new Set([
  "alex",
  "john",
  "mike",
  "michael",
  "david",
  "sarah",
  "chris",
  "mark",
  "sam",
  "ben",
  "dan",
  "matt",
  "james",
  "founder",
  "ceo",
  "cto",
  "help",
  "test",
  "hello",
  "hi",
  "research",
  "find",
]);

const GREETING_OR_HELP_RE =
  /^(?:hi|hello|hey|yo|hiya|sup|howdy|good\s+(?:morning|afternoon|evening)|thanks|thank\s+you|ok|okay|help|start|menu|what\s+can\s+you\s+do|how\s+does\s+this\s+work|who\s+are\s+you|how\s+to\s+use)[\s!?.]*$/i;

export function isConversationalGreetingOrHelp(prompt: string): boolean {
  const clean = cleanText(prompt);
  if (!clean) return true;
  if (
    /https?:\/\/|linkedin\.com\/|github\.com\/|(?:x|twitter)\.com\/|@|\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i.test(
      clean
    )
  ) {
    return false;
  }
  return GREETING_OR_HELP_RE.test(clean);
}

export interface ParsedEntityHints {
  rawPrompt: string;
  linkedinUrl: string | null;
  xHandle: string | null;
  githubUsername: string | null;
  redditHandle: string | null;
  explicitEmail: string | null;
  domain: string | null;
  websiteUrl: string | null;
  nameHint: string | null;
  nickname?: string | null;
  credentials?: string[];
  companyHint: string | null;
  displayLabel: string;
  ambiguousPrompt: boolean;
  isGreetingOrHelp: boolean;
  clarifyingQuestion: string | null;
}

function cleanText(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

function collapseToRootCompanyDomain(host: string): string {
  const clean = host.trim().toLowerCase().replace(/^www\./, "");
  const parts = clean.split(".");
  if (parts.length <= 2) return clean;
  // Don't collapse shared PaaS subdomains like waqaras.vercel.app or foo.github.io
  const tail2 = parts.slice(-2).join(".");
  if (
    /^(vercel\.app|netlify\.app|github\.io|pages\.dev|web\.app|herokuapp\.com|co\.uk|com\.au|org\.uk)$/i.test(
      tail2
    )
  ) {
    return clean;
  }
  const stripped = clean.replace(
    /^(?:(?:staging|dev|test|beta|sandbox)-)?(?:api|app|docs|portal|auth|admin|cdn|mail|dashboard|console|staging|dev|beta|webmail)\./i,
    ""
  );
  return stripped.split(".").length >= 2 ? stripped : clean;
}

function extractDomainIfCompany(rawHost: string): string | null {
  const clean = rawHost.trim().toLowerCase().replace(/^www\./, "");
  if (!clean || !clean.includes(".")) return null;
  for (const blocked of SOCIAL_OR_COMMUNITY_HOSTS) {
    if (clean === blocked || clean.endsWith(`.${blocked}`)) return null;
  }
  if (isMarketplaceOrPlatformDomain(clean)) return null;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(clean)) return null;
  return collapseToRootCompanyDomain(clean);
}

export function parseEntityHints(
  prompt: string,
  leadContext?: ResearchLeadContext
): ParsedEntityHints {
  const trimmed = cleanText(prompt);
  let linkedinUrl: string | null = null;
  let xHandle: string | null = null;
  let githubUsername: string | null = null;
  let redditHandle: string | null = null;
  let explicitEmail: string | null = null;
  let domain: string | null = null;
  let websiteUrl: string | null = null;
  let nameHint: string | null = null;
  let companyHint: string | null = leadContext?.companyHint?.trim() || null;

  const handoff = leadContext ? extractAuthorFromLeadContext(leadContext) : null;
  if (handoff?.fullName && !nameHint) {
    nameHint = handoff.fullName;
  }
  if (handoff?.derivedProfileUrl) {
    if (
      !linkedinUrl &&
      /linkedin\.com\/in\//i.test(handoff.derivedProfileUrl)
    ) {
      linkedinUrl = handoff.derivedProfileUrl;
    } else if (
      !xHandle &&
      /(?:x|twitter)\.com\//i.test(handoff.derivedProfileUrl) &&
      handoff.handle
    ) {
      xHandle = handoff.handle.replace(/^@/, "");
    } else if (
      !redditHandle &&
      /reddit\.com\/user\//i.test(handoff.derivedProfileUrl) &&
      handoff.handle
    ) {
      redditHandle = handoff.handle.replace(/^u\//i, "");
    }
  }

  // 1. Scan prompt + optional leadContext URL/author for direct profile identifiers
  const combinedInspect = [
    trimmed,
    leadContext?.url ?? "",
    leadContext?.author && !isGenericLeadAuthor(leadContext.author)
      ? leadContext.author
      : "",
    leadContext?.authorHeadline ?? "",
    handoff?.derivedProfileUrl ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  const liMatch = combinedInspect.match(
    /https?:\/\/(?:[\w.]+\.)?linkedin\.com\/in\/([a-zA-Z0-9\-_%]+)/i
  );
  if (liMatch?.[1]) {
    linkedinUrl = `https://www.linkedin.com/in/${liMatch[1]}`;
  } else {
    const bareLi = trimmed.match(/\blinkedin\.com\/in\/([a-zA-Z0-9\-_%]+)/i);
    if (bareLi?.[1]) {
      linkedinUrl = `https://www.linkedin.com/in/${bareLi[1]}`;
    }
  }

  const ghMatch = combinedInspect.match(
    /(?:https?:\/\/)?(?:www\.)?github\.com\/([a-zA-Z0-9-]{1,39})(?:\/|$|\s)/i
  );
  if (
    ghMatch?.[1] &&
    !/^(features|pricing|issues|pulls|orgs|topics|explore)$/i.test(ghMatch[1])
  ) {
    githubUsername = ghMatch[1];
  }

  const xUrlMatch = combinedInspect.match(
    /(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\/([a-zA-Z0-9_]{1,30})(?:\/|\s|$)/i
  );
  if (
    xUrlMatch?.[1] &&
    !/^(i|intent|share|search|home|explore)$/i.test(xUrlMatch[1])
  ) {
    xHandle = xUrlMatch[1];
  } else {
    const atMatch = trimmed.match(/(?:^|\s)@([a-zA-Z0-9_]{2,30})\b/);
    if (atMatch?.[1]) {
      xHandle = atMatch[1];
    } else if (
      leadContext?.platform === "x" &&
      typeof leadContext.author === "string"
    ) {
      const ctxHandle = leadContext.author.trim().replace(/^@/, "");
      if (/^[a-zA-Z0-9_]{2,30}$/.test(ctxHandle)) {
        xHandle = ctxHandle;
      }
    }
  }

  const redditMatch = combinedInspect.match(/\bu\/([a-zA-Z0-9_-]{2,32})\b/i);
  if (redditMatch?.[1]) {
    redditHandle = redditMatch[1];
  }

  const emailMatch = combinedInspect.match(
    /\b([a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,})\b/i
  );
  if (emailMatch?.[1] && !isPlaceholderOrJunkEmail(emailMatch[1])) {
    explicitEmail = emailMatch[1].toLowerCase();
    const emailDomain = extractDomainIfCompany(explicitEmail.split("@")[1] ?? "");
    if (emailDomain && !/^(gmail\.com|yahoo\.com|outlook\.com|icloud\.com|hotmail\.com|proton\.me|protonmail\.com)$/i.test(emailDomain)) {
      domain = emailDomain;
      websiteUrl = `https://${emailDomain}`;
    }
  }

  // Extract explicit company domain or URL from prompt (excluding social platforms)
  for (const urlMatch of trimmed.matchAll(
    /(?:https?:\/\/)?([a-z0-9-]+(?:\.[a-z0-9-]+)+)(\/[^\s]*)?/gi
  )) {
    const rawHost = urlMatch[1];
    if (!rawHost) continue;
    if (isLikelyDirectoryOrListingUrl(urlMatch[0])) continue;
    const candidateDomain = extractDomainIfCompany(rawHost);
    if (candidateDomain) {
      domain = domain ?? candidateDomain;
      websiteUrl = websiteUrl ?? `https://${candidateDomain}`;
      break;
    }
  }

  // Early return for pure conversational greetings / help asks before person-name heuristics
  if (
    !linkedinUrl &&
    !xHandle &&
    !githubUsername &&
    !redditHandle &&
    !explicitEmail &&
    !domain &&
    !leadContext?.author &&
    !leadContext?.url &&
    isConversationalGreetingOrHelp(trimmed)
  ) {
    return {
      rawPrompt: trimmed,
      linkedinUrl: null,
      xHandle: null,
      githubUsername: null,
      redditHandle: null,
      explicitEmail: null,
      domain: null,
      websiteUrl: null,
      nameHint: null,
      companyHint: null,
      displayLabel: "New Research",
      ambiguousPrompt: true,
      isGreetingOrHelp: true,
      clarifyingQuestion:
        "I can look up any buyer, founder, or operator across public profiles and company sites. Drop a LinkedIn /in/ URL, an @handle, a domain, or Name, Company (for example: Waqar Ahmed, BotraAI).",
    };
  }

  // Parse "Name, Company" / "Name - Company" / "Name | Company" / "Name (Company)" / "Name at Company" / "Name @ Company"
  const strippedForName = trimmed
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\b(?:linkedin|github|reddit)\.com\/\S+/gi, " ")
    .replace(/\b(?:x|twitter)\.com\/\S+/gi, " ")
    .replace(/\b[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}\b/gi, " ")
    .replace(/(?:^|\s)@[a-zA-Z0-9_]{2,30}\b/g, " ")
    .replace(
      /^(?:tell\s+me\s+about|research|find|lookup|look\s+up|who\s+is|enrich)\s+(?:contact\s+(?:for|on)\s+)?/i,
      ""
    )
    .replace(/\s+/g, " ")
    .trim();

  const parenMatch = strippedForName.match(
    /^([A-Za-z0-9][A-Za-z0-9'’.\-\s]{2,45}?)\s*\(\s*([A-Za-z0-9][A-Za-z0-9&.'’\-\s]{1,50})\s*\)$/
  );
  const sepSplit =
    parenMatch ??
    strippedForName.match(
      /^([A-Za-z0-9][A-Za-z0-9'’.\-\s]{2,45}?)\s*(?:,|\||\s[-–—/]\s|\s+(?:at|from|of|@)\s+)\s*([A-Za-z0-9][A-Za-z0-9&.'’\-\s]{1,50})$/i
    );

  if (sepSplit?.[1] && sepSplit?.[2]) {
    const candidatePerson = cleanText(sepSplit[1]);
    const candidateComp = cleanText(sepSplit[2])
      .replace(/^(?:from|on|via|in|at)\s+/i, "")
      .replace(/\b(?:email|contact|linkedin|reddit|twitter|github|bluesky|stackoverflow|hacker\s+news)\b/gi, "")
      .replace(/[.,;]+$/, "")
      .trim();
    if (isPlausiblePersonName(candidatePerson)) {
      nameHint = candidatePerson;
    }
    const isNoiseCompany =
      !candidateComp ||
      candidateComp.length < 2 ||
      /^(?:from|on|via|in|at|the|post|author|web|x|hn)$/i.test(candidateComp) ||
      isGenericLeadAuthor(candidateComp);
    if (!isNoiseCompany && !companyHint) {
      companyHint = candidateComp;
    }
  } else {
    // Check if stripped text itself starts with a plausible 2-word person name
    const cleanCandidate = strippedForName
      .replace(/\b(?:linkedin|email|contact|company|domain)\b/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (isPlausiblePersonName(cleanCandidate)) {
      nameHint = cleanCandidate;
    } else if (
      !nameHint &&
      leadContext?.author &&
      !isGenericLeadAuthor(leadContext.author) &&
      !leadContext.author.startsWith("@") &&
      !leadContext.author.startsWith("u/") &&
      isPlausiblePersonName(leadContext.author)
    ) {
      nameHint = cleanText(leadContext.author);
    }
  }

  // Extract company hint from authorHeadline like "CTO @ Acme" or "Founder at Linear"
  if (!companyHint && leadContext?.authorHeadline) {
    const headlineComp = leadContext.authorHeadline.match(
      /(?:@|\bat\b|\bof\b)\s*([A-Z][A-Za-z0-9&.\-\s]{1,36})/
    );
    if (headlineComp?.[1]) {
      companyHint = cleanText(headlineComp[1]).split(/[|,·•]/)[0]?.trim() || null;
    }
  }

  let nickname: string | null = null;
  let credentials: string[] = [];
  if (nameHint) {
    const norm = normalizePersonSearchName(nameHint);
    if (norm.cleanFullName) nameHint = norm.cleanFullName;
    if (norm.nickname) nickname = norm.nickname;
    if (norm.credentials.length > 0) credentials = norm.credentials;
  } else {
    const rawNorm = normalizePersonSearchName(
      strippedForName
        .replace(/\b(?:linkedin|email|contact|company|domain)\b/gi, " ")
        .replace(/\s+/g, " ")
        .trim()
    );
    if (
      rawNorm.cleanFullName &&
      isPlausiblePersonName(rawNorm.cleanFullName)
    ) {
      nameHint = rawNorm.cleanFullName;
      nickname = rawNorm.nickname;
      credentials = rawNorm.credentials;
    }
  }

  const wordTokens = strippedForName.split(" ").filter(Boolean);
  const hasDirectAnchor = Boolean(
    linkedinUrl ||
      xHandle ||
      githubUsername ||
      redditHandle ||
      explicitEmail ||
      domain ||
      (nameHint && companyHint) ||
      leadContext?.author ||
      leadContext?.url
  );
  const isGreetingOrHelp =
    !hasDirectAnchor && isConversationalGreetingOrHelp(trimmed);
  const looksSingleCommonWord =
    !hasDirectAnchor &&
    wordTokens.length <= 1 &&
    (wordTokens.length === 0 ||
      GENERIC_AMBIGUOUS_SINGLE_WORDS.has(wordTokens[0].toLowerCase()) ||
      wordTokens[0].length < 4);

  const ambiguousPrompt = Boolean(isGreetingOrHelp || looksSingleCommonWord);
  const clarifyingQuestion = isGreetingOrHelp
    ? "I can look up any buyer, founder, or operator across public profiles and company sites. Drop a LinkedIn /in/ URL, an @handle, a domain, or Name, Company (for example: Waqar Ahmed, BotraAI)."
    : ambiguousPrompt
      ? "Who are we researching? Share a full name + company, a LinkedIn /in/ URL, an @handle, or a domain."
      : null;

  const displayLabel =
    nameHint && companyHint
      ? `${nameHint} · ${companyHint}`
      : nameHint && domain
        ? `${nameHint} · ${domain}`
        : nameHint
          ? nameHint
          : linkedinUrl
            ? `in/${linkedinUrl.split("/in/")[1]?.replace(/\/+$/, "") ?? ""}`
            : xHandle
              ? `@${xHandle}`
              : githubUsername
                ? `github/${githubUsername}`
                : domain
                  ? domain
                  : explicitEmail
                    ? explicitEmail
                    : ambiguousPrompt
                      ? "New Research"
                      : strippedForName.slice(0, 44) || "New Research";

  return {
    rawPrompt: trimmed,
    linkedinUrl,
    xHandle,
    githubUsername,
    redditHandle,
    explicitEmail,
    domain,
    websiteUrl,
    nameHint,
    ...(nickname ? { nickname } : {}),
    ...(credentials.length > 0 ? { credentials } : {}),
    companyHint,
    displayLabel,
    ambiguousPrompt,
    isGreetingOrHelp,
    clarifyingQuestion,
  };
}

export interface LinkedInProfileData {
  fullName: string | null;
  headline: string | null;
  location: string | null;
  avatarUrl: string | null;
  companyName: string | null;
  companyDomain: string | null;
  emails: DiscoveredEmail[];
  socials: LeadSocials;
  recentSignals: Array<{ text: string; url?: string | null; source: string }>;
  sourceUrl: string;
}

function normalizeCompanyDomainFromUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  try {
    const candidate = /^https?:\/\//i.test(rawUrl.trim())
      ? rawUrl.trim()
      : `https://${rawUrl.trim()}`;
    const host = new URL(candidate).hostname.toLowerCase().replace(/^www\./, "");
    if (isMarketplaceOrPlatformDomain(host)) return null;
    if (isLikelyDirectoryOrListingUrl(candidate)) return null;
    return extractDomainIfCompany(host);
  } catch {
    return null;
  }
}

export async function fetchLinkedInProfile(
  linkedinUrl: string
): Promise<LinkedInProfileData | null> {
  const apiKey = process.env.SCRAPECREATORS_API_KEY?.trim();
  if (!apiKey || !linkedinUrl) return null;

  try {
    const response = await fetch(
      `https://api.scrapecreators.com/v1/linkedin/profile?url=${encodeURIComponent(
        linkedinUrl
      )}`,
      {
        method: "GET",
        headers: {
          "x-api-key": apiKey,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(LINKEDIN_TIMEOUT_MS),
      }
    );
    if (!response.ok) return null;

    const payload = (await response.json()) as Record<string, unknown>;
    const root =
      payload.data && typeof payload.data === "object"
        ? (payload.data as Record<string, unknown>)
        : payload;

    const fullNameRaw =
      typeof root.name === "string"
        ? root.name
        : typeof root.fullName === "string"
          ? root.fullName
          : [root.firstName, root.lastName]
              .filter((v): v is string => typeof v === "string" && Boolean(v.trim()))
              .join(" ");
    const fullName = fullNameRaw.trim() || null;

    const headline =
      typeof root.headline === "string" && root.headline.trim()
        ? cleanText(root.headline).slice(0, 140)
        : typeof root.subTitle === "string" && root.subTitle.trim()
          ? cleanText(root.subTitle).slice(0, 140)
          : typeof root.sub_title === "string" && root.sub_title.trim()
            ? cleanText(root.sub_title).slice(0, 140)
            : typeof root.position === "string" && root.position.trim()
              ? cleanText(root.position).slice(0, 140)
              : null;

    const location =
      typeof root.location === "string"
        ? cleanText(root.location).slice(0, 90)
        : typeof root.city === "string"
          ? cleanText(root.city).slice(0, 90)
          : null;

    const avatarUrl =
      typeof root.image === "string"
        ? root.image.trim()
        : typeof root.avatar === "string"
          ? root.avatar.trim()
          : typeof root.profilePicture === "string"
            ? root.profilePicture.trim()
            : null;

    const experiences = Array.isArray(root.experience)
      ? root.experience
      : Array.isArray(root.positions)
        ? root.positions
        : [];
    const firstExp =
      experiences[0] && typeof experiences[0] === "object"
        ? (experiences[0] as Record<string, unknown>)
        : null;
    const currentCompanyObj =
      root.current_company && typeof root.current_company === "object"
        ? (root.current_company as Record<string, unknown>)
        : null;

    const rawCompanyName =
      typeof firstExp?.companyName === "string"
        ? cleanText(firstExp.companyName)
        : typeof firstExp?.company_name === "string"
          ? cleanText(firstExp.company_name)
          : typeof firstExp?.company === "string"
            ? cleanText(firstExp.company)
            : typeof root.current_company_name === "string"
              ? cleanText(root.current_company_name)
              : typeof currentCompanyObj?.name === "string"
                ? cleanText(currentCompanyObj.name)
                : typeof root.company === "string"
                  ? cleanText(root.company)
                  : null;
    const companyName =
      sanitizeCompanyNameForEmployer(rawCompanyName, headline) ||
      extractCompanyFromHeadline(headline);

    const companyUrlCandidate =
      typeof firstExp?.companyUrl === "string"
        ? firstExp.companyUrl
        : typeof firstExp?.company_url === "string"
          ? firstExp.company_url
          : typeof firstExp?.website === "string"
            ? firstExp.website
            : typeof currentCompanyObj?.link === "string"
              ? currentCompanyObj.link
              : typeof root.website === "string"
                ? root.website
                : null;
    const companyDomain = normalizeCompanyDomainFromUrl(companyUrlCandidate);

    const aboutText = [
      typeof root.about === "string" ? root.about : "",
      typeof root.summary === "string" ? root.summary : "",
      headline ?? "",
    ]
      .filter(Boolean)
      .join(" ");

    const emails = extractEmailsFromText(
      aboutText,
      linkedinUrl,
      "LinkedIn profile"
    );

    const socials: LeadSocials = { linkedin: linkedinUrl };
    if (companyDomain) {
      socials.website = `https://${companyDomain}`;
    }

    const recentSignals: Array<{ text: string; url?: string | null; source: string }> =
      [];
    const activity = Array.isArray(root.activity)
      ? root.activity
      : Array.isArray(root.posts)
        ? root.posts
        : Array.isArray(root.recent_posts)
          ? root.recent_posts
          : [];

    for (const entry of activity.slice(0, 3)) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const text =
        typeof item.text === "string"
          ? item.text
          : typeof item.title === "string"
            ? item.title
            : typeof item.commentary === "string"
              ? item.commentary
              : "";
      const cleaned = cleanText(text).slice(0, 180);
      if (!cleaned) continue;
      recentSignals.push({
        text: cleaned,
        url: typeof item.url === "string" ? item.url : linkedinUrl,
        source: "LinkedIn",
      });
    }

    if (!fullName && !headline && recentSignals.length === 0) return null;

    return {
      fullName,
      headline,
      location,
      avatarUrl,
      companyName,
      companyDomain,
      emails,
      socials,
      recentSignals,
      sourceUrl: linkedinUrl,
    };
  } catch {
    return null;
  }
}

export function buildExaPeopleRequestBody(query: string): {
  query: string;
  category: "people";
  numResults: number;
  contents: { highlights: true };
} {
  return {
    query,
    category: "people",
    numResults: 5,
    contents: { highlights: true },
  };
}

export interface ExaPeopleResult {
  matches: Array<{
    title: string;
    url: string;
    highlightText: string;
  }>;
  socials: LeadSocials;
  emails: DiscoveredEmail[];
  citations: ResearchSourceCitation[];
}

export async function searchPeopleExa(
  query: string,
  targetNames: string[] = []
): Promise<ExaPeopleResult | null> {
  const apiKey = process.env.EXA_API_KEY?.trim();
  if (!apiKey || !query.trim()) return null;

  try {
    const response = await fetch("https://api.exa.ai/search", {
      method: "POST",
      signal: AbortSignal.timeout(EXA_TIMEOUT_MS),
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(buildExaPeopleRequestBody(query.trim())),
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      results?: Array<{
        title?: string;
        url?: string;
        highlights?: string[];
        text?: string;
      }>;
    };

    const matches: ExaPeopleResult["matches"] = [];
    let socials: LeadSocials = {};
    const emails: DiscoveredEmail[] = [];
    const citations: ResearchSourceCitation[] = [];

    for (const item of payload.results ?? []) {
      const url = typeof item.url === "string" ? item.url.trim() : "";
      if (!url) continue;
      const title =
        typeof item.title === "string" ? cleanText(item.title) : url;
      const highlightText = Array.isArray(item.highlights)
        ? cleanText(item.highlights.join(" "))
        : typeof item.text === "string"
          ? cleanText(item.text.slice(0, 320))
          : "";

      if (targetNames.length > 0) {
        const combined = `${title} ${url} ${highlightText}`;
        if (!matchesTargetPersonName(combined, targetNames)) {
          continue;
        }
      }

      matches.push({ title, url, highlightText });

      const classified = classifySocialUrl(url);
      if (classified) {
        socials = mergeLeadSocials(socials, { [classified.key]: classified.url });
      }
      citations.push({
        title: title.slice(0, 90),
        url,
        kind:
          classified?.key === "linkedin"
            ? "linkedin"
            : classified?.key === "x"
              ? "x"
              : classified?.key === "github"
                ? "github"
                : "web",
      });

      if (highlightText) {
        emails.push(
          ...extractEmailsFromText(highlightText, url, "Web profile snippet")
        );
      }
    }

    return { matches, socials, emails, citations };
  } catch {
    return null;
  }
}

export interface XUserProfileData {
  handle: string;
  fullName: string | null;
  bio: string | null;
  location: string | null;
  followers: number | null;
  websiteUrl: string | null;
  companyDomain: string | null;
  avatarUrl: string | null;
  emails: DiscoveredEmail[];
  profileUrl: string;
}

export async function fetchXUserProfile(
  rawHandle: string
): Promise<XUserProfileData | null> {
  const hint = await fetchXUserFromScrapeCreators(rawHandle);
  if (!hint) return null;
  const companyDomain = normalizeCompanyDomainFromUrl(hint.websiteUrl);
  const profileUrl = hint.profileUrl;
  const emails = hint.bio
    ? extractEmailsFromText(hint.bio, profileUrl, "X bio")
    : [];
  return {
    handle: hint.handle,
    fullName: hint.fullName,
    bio: hint.bio,
    location: hint.location,
    followers: hint.followers,
    websiteUrl: companyDomain ? `https://${companyDomain}` : null,
    companyDomain,
    avatarUrl: hint.avatarUrl,
    emails,
    profileUrl,
  };
}

export interface GitHubRepoHighlight {
  name: string;
  description: string | null;
  stars: number;
}

export interface GitHubProfileData {
  username: string;
  fullName: string | null;
  bio: string | null;
  companyName: string | null;
  companyDomain: string | null;
  websiteUrl: string | null;
  location: string | null;
  xHandle: string | null;
  avatarUrl: string | null;
  emails: DiscoveredEmail[];
  topRepos: GitHubRepoHighlight[];
  profileUrl: string;
}

export async function fetchGitHubProfile(
  rawUsername: string
): Promise<GitHubProfileData | null> {
  const username = rawUsername.trim().replace(/^@/, "");
  if (!username) return null;

  const token = process.env.GITHUB_TOKEN?.trim();
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "FindLeadsResearch/1.0",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  try {
    const [userRes, eventsRes, reposRes] = await Promise.allSettled([
      fetch(`https://api.github.com/users/${encodeURIComponent(username)}`, {
        headers,
        signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
      }),
      fetch(
        `https://api.github.com/users/${encodeURIComponent(
          username
        )}/events/public?per_page=15`,
        {
          headers,
          signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
        }
      ),
      fetch(
        `https://api.github.com/users/${encodeURIComponent(
          username
        )}/repos?sort=updated&per_page=4`,
        {
          headers,
          signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
        }
      ),
    ]);

    if (userRes.status !== "fulfilled" || !userRes.value.ok) return null;
    const userJson = (await userRes.value.json()) as {
      login?: string;
      name?: string | null;
      bio?: string | null;
      company?: string | null;
      blog?: string | null;
      location?: string | null;
      email?: string | null;
      twitter_username?: string | null;
      avatar_url?: string | null;
      html_url?: string | null;
    };

    const profileUrl =
      userJson.html_url || `https://github.com/${userJson.login || username}`;
    const emails: DiscoveredEmail[] = [];

    if (
      typeof userJson.email === "string" &&
      !isPlaceholderOrJunkEmail(userJson.email)
    ) {
      const clean = userJson.email.trim().toLowerCase();
      emails.push({
        email: clean,
        status: "public",
        source: "GitHub profile",
        sourceUrl: profileUrl,
        isGeneric: isGenericRoleEmail(clean),
      });
    }

    if (eventsRes.status === "fulfilled" && eventsRes.value.ok) {
      const events = (await eventsRes.value.json()) as Array<{
        payload?: {
          commits?: Array<{
            author?: { email?: string; name?: string };
          }>;
        };
      }>;

      if (Array.isArray(events)) {
        for (const event of events) {
          for (const commit of event.payload?.commits ?? []) {
            const rawEmail = commit.author?.email?.trim().toLowerCase() ?? "";
            if (
              !rawEmail ||
              rawEmail.includes("noreply.github.com") ||
              isPlaceholderOrJunkEmail(rawEmail)
            ) {
              continue;
            }
            if (!emails.some((entry) => entry.email === rawEmail)) {
              emails.push({
                email: rawEmail,
                status: "public",
                source: "GitHub public activity",
                sourceUrl: profileUrl,
                isGeneric: isGenericRoleEmail(rawEmail),
              });
            }
          }
        }
      }
    }

    const topRepos: GitHubRepoHighlight[] = [];
    if (reposRes.status === "fulfilled" && reposRes.value.ok) {
      const repos = (await reposRes.value.json()) as Array<{
        name?: string;
        description?: string | null;
        stargazers_count?: number;
        fork?: boolean;
      }>;
      if (Array.isArray(repos)) {
        for (const repo of repos) {
          if (repo.fork || typeof repo.name !== "string" || !repo.name.trim()) {
            continue;
          }
          topRepos.push({
            name: repo.name.trim(),
            description:
              typeof repo.description === "string" && repo.description.trim()
                ? cleanText(repo.description).slice(0, 120)
                : null,
            stars:
              typeof repo.stargazers_count === "number"
                ? repo.stargazers_count
                : 0,
          });
          if (topRepos.length >= 3) break;
        }
      }
    }

    const companyDomain = normalizeCompanyDomainFromUrl(userJson.blog);
    const companyName =
      typeof userJson.company === "string" && userJson.company.trim()
        ? cleanText(userJson.company).replace(/^@/, "")
        : null;

    return {
      username: userJson.login || username,
      fullName: userJson.name ? cleanText(userJson.name) : null,
      bio: userJson.bio ? cleanText(userJson.bio) : null,
      companyName,
      companyDomain,
      websiteUrl: companyDomain ? `https://${companyDomain}` : null,
      location: userJson.location ? cleanText(userJson.location) : null,
      xHandle: userJson.twitter_username?.trim() || null,
      avatarUrl: userJson.avatar_url || null,
      emails,
      topRepos,
      profileUrl,
    };
  } catch {
    return null;
  }
}

const FIRST_NAME_VARIANT_GROUPS: string[][] = [
  ["nick", "nicolas", "nicholas"],
  ["mike", "michael"],
  ["rob", "bob", "robert"],
  ["alex", "alexander", "alexandra"],
  ["dave", "david"],
  ["chris", "christopher"],
  ["matt", "matthew"],
  ["dan", "daniel"],
  ["sam", "samuel"],
  ["will", "bill", "william"],
  ["tom", "thomas"],
  ["jim", "james"],
  ["joe", "joseph"],
  ["ben", "benjamin"],
  ["jon", "jonathan"],
  ["josh", "joshua"],
  ["zach", "zachary"],
  ["kate", "katie", "katherine", "catherine"],
  ["liz", "elizabeth"],
  ["jen", "jennifer"],
];

export function expandFirstNameVariants(firstName: string): string[] {
  const clean = firstName
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, "");
  if (!clean) return [];

  for (const group of FIRST_NAME_VARIANT_GROUPS) {
    if (group.includes(clean)) {
      return [clean, ...group.filter((v) => v !== clean)];
    }
  }
  return [clean];
}

export function buildNameCompanySerperQueries(
  fullName: string,
  companyName: string
): { naturalQuery: string; variantQuery: string } {
  const cleanName = cleanText(fullName);
  const cleanCompany = cleanText(companyName)
    .replace(/\b(?:inc|llc|ltd|corp|corporation|solutions)\b\.?/gi, "")
    .replace(/\s+/g, " ")
    .trim() || cleanText(companyName);

  const naturalQuery = `${cleanName} ${cleanCompany}`.trim();
  const parts = cleanName.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const variants = expandFirstNameVariants(parts[0]);
    if (variants.length > 1) {
      const last = parts.slice(1).join(" ");
      const orClause = variants
        .map((v) => v.charAt(0).toUpperCase() + v.slice(1))
        .join(" OR ");
      return {
        naturalQuery,
        variantQuery: `(${orClause}) ${last} ${cleanCompany}`.trim(),
      };
    }
  }

  return {
    naturalQuery,
    variantQuery: `"${cleanName}" "${cleanCompany}"`,
  };
}

export function extractPhoneFromSnippet(text: string): string | null {
  if (!text) return null;
  const vanityMatch = text.match(
    /\b(?:\+?1[-.\s]?)?8(?:00|33|44|55|66|77|88)[-.\s]?[A-Z0-9]{3}[-.\s]?[A-Z0-9]{4}\b/i
  );
  if (vanityMatch?.[0]) {
    return vanityMatch[0].trim();
  }
  const stdMatch = text.match(
    /(?:\+\d{1,3}[-.\s]?)?(?:\(\d{3}\)|\d{3})[-.\s]\d{3}[-.\s]\d{4}\b/
  );
  if (stdMatch?.[0]) {
    const digits = stdMatch[0].replace(/\D/g, "");
    if (digits.length >= 10 && digits.length <= 15) {
      return stdMatch[0].trim();
    }
  }
  return null;
}

const NON_COMPANY_DIRECTORY_HOSTS_RE =
  /(?:^|\.)(?:google\.com|wikipedia\.org|wikimedia\.org|wikidata\.org|britannica\.com|crunchbase\.com|linkedin\.com|x\.com|twitter\.com|facebook\.com|instagram\.com|youtube\.com|bloomberg\.com|forbes\.com|techcrunch\.com|pitchbook\.com|tracxn\.com|zoominfo\.com|rocketreach\.co|apollo\.io|medium\.com|substack\.com|g2\.com|capterra\.com|contra\.com|play\.google\.com|apps\.apple\.com|itunes\.apple\.com|chromewebstore\.google\.com|apple\.com)$/i;

export function buildCandidateBrandDomains(companyName: string): string[] {
  const base = companyName
    .toLowerCase()
    .replace(/\b(?:inc|llc|ltd|corp|corporation|co|company|solutions|technologies|technology|group)\.?\b/gi, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
  if (!base || base.length < 3 || base.length > 36) return [];

  const candidates: string[] = [`${base}.com`];
  if (base.endsWith("ai") && base.length >= 5) {
    const stem = base.slice(0, -2);
    if (stem.length >= 3) {
      candidates.push(`${stem}.ai`);
    }
  }
  return candidates.slice(0, 2);
}

export function extractCorporateIntelFromSnippets(
  hits: Array<{ title: string; link: string; snippet: string }>,
  companyName: string
): {
  domain: string | null;
  emails: DiscoveredEmail[];
  phones: string[];
} {
  const brandSlug = companyName
    .toLowerCase()
    .replace(/\b(?:inc|llc|ltd|corp|corporation|co|company|solutions)\.?\b/gi, "")
    .replace(/[^a-z0-9]/g, "");

  let exactDomain: string | null = null;
  let fallbackDomain: string | null = null;
  const emails: DiscoveredEmail[] = [];
  const seenEmails = new Set<string>();
  const phones: string[] = [];

  for (const hit of hits) {
    const dom = normalizeCompanyDomainFromUrl(hit.link);
    if (dom && !isMarketplaceOrPlatformDomain(dom) && !NON_COMPANY_DIRECTORY_HOSTS_RE.test(dom)) {
      const domCompact = dom.replace(/\.[a-z]+$/i, "").replace(/[^a-z0-9]/g, "");
      const titleCompact = hit.title.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (brandSlug && domCompact === brandSlug && !exactDomain) {
        exactDomain = dom;
      } else if (
        !fallbackDomain &&
        brandSlug &&
        (domCompact.includes(brandSlug) ||
          (brandSlug.length >= 4 && titleCompact.includes(brandSlug)))
      ) {
        fallbackDomain = dom;
      }
    }

    const snippetEmails = extractEmailsFromText(
      hit.snippet,
      hit.link,
      "Public search listing"
    );
    for (const email of snippetEmails) {
      if (seenEmails.has(email.email)) continue;
      const emailDomain = email.email.split("@")[1]?.toLowerCase() ?? "";
      const emailDomCompact = emailDomain
        .replace(/\.[a-z]+$/i, "")
        .replace(/[^a-z0-9]/g, "");
      if (
        (brandSlug && emailDomCompact.includes(brandSlug)) ||
        (exactDomain && emailDomain === exactDomain)
      ) {
        seenEmails.add(email.email);
        emails.push(email);
        if (
          !exactDomain &&
          !isMarketplaceOrPlatformDomain(emailDomain) &&
          !NON_COMPANY_DIRECTORY_HOSTS_RE.test(emailDomain)
        ) {
          exactDomain = emailDomain;
        }
      }
    }

    const phoneHit = extractPhoneFromSnippet(`${hit.title} ${hit.snippet}`);
    if (phoneHit && !phones.includes(phoneHit)) {
      phones.push(phoneHit);
    }
  }

  return {
    domain: exactDomain ?? fallbackDomain,
    emails,
    phones,
  };
}

export async function probeDirectCompanyDomain(
  companyName: string,
  options?: {
    hintsText?: string;
    resolveMxFn?: typeof checkDomainMx;
    fetchSiteFn?: (url: string) => Promise<{ status: number; bodyText: string } | null>;
  }
): Promise<string | null> {
  const candidates = buildCandidateBrandDomains(companyName);
  if (candidates.length === 0) return null;

  const mxCheck = options?.resolveMxFn ?? checkDomainMx;
  const hintsLower = (options?.hintsText ?? "").toLowerCase();
  const brandSlug = companyName
    .toLowerCase()
    .replace(/\b(?:inc|llc|ltd|corp|corporation|co|company|solutions)\.?\b/gi, "")
    .replace(/[^a-z0-9]/g, "");

  for (const candidate of candidates) {
    const hasMx = await Promise.race([
      mxCheck(candidate),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 2_500)),
    ]);
    if (!hasMx) continue;

    if (hintsLower.includes(candidate)) {
      return candidate;
    }

    const fetcher =
      options?.fetchSiteFn ??
      (async (url: string) => {
        try {
          const res = await safeFetchPublicUrl(url, {
            timeoutMs: 3_000,
            headers: {
              "User-Agent": "Mozilla/5.0 (compatible; FindLeadsResearch/1.0)",
              Accept: "text/html",
            },
          });
          return { status: res.status, bodyText: res.bodyText };
        } catch {
          return null;
        }
      });

    const page = await fetcher(`https://${candidate}`);
    if (page && page.status >= 200 && page.status < 400 && page.bodyText) {
      const compactBody = page.bodyText
        .slice(0, 8_000)
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
      if (brandSlug && compactBody.includes(brandSlug)) {
        return candidate;
      }
    }
  }

  return null;
}

export interface SerperXRayResult {
  hits: Array<{ title: string; link: string; snippet: string }>;
  socials: LeadSocials;
  candidateDomains: string[];
  emails: DiscoveredEmail[];
  citations: ResearchSourceCitation[];
}

export function buildSerperXRayResultFromHits(
  rawHits: Array<{ title?: string; link?: string; snippet?: string }>
): SerperXRayResult {
  const hits: SerperXRayResult["hits"] = [];
  let socials: LeadSocials = {};
  const candidateDomains: string[] = [];
  const emails: DiscoveredEmail[] = [];
  const citations: ResearchSourceCitation[] = [];
  const seenUrls = new Set<string>();

  for (const item of rawHits) {
    const link = typeof item.link === "string" ? item.link.trim() : "";
    if (!link) continue;
    // Skip opaque Google redirect wrappers
    if (/^https?:\/\/(?:www\.)?google\.[a-z.]+\/(?:goto|url)\b/i.test(link)) {
      continue;
    }
    const normLink = link.toLowerCase().replace(/\/+$/, "");
    if (seenUrls.has(normLink)) continue;
    seenUrls.add(normLink);

    const title =
      typeof item.title === "string" ? cleanText(item.title) : link;
    const snippet =
      typeof item.snippet === "string" ? cleanText(item.snippet) : "";
    hits.push({ title, link, snippet });

    const classified = classifySocialUrl(link);
    if (classified) {
      socials = mergeLeadSocials(socials, { [classified.key]: classified.url });
    } else {
      const companyDom = normalizeCompanyDomainFromUrl(link);
      if (
        companyDom &&
        !isMarketplaceOrPlatformDomain(companyDom) &&
        !isLikelyDirectoryOrListingUrl(link) &&
        !NON_COMPANY_DIRECTORY_HOSTS_RE.test(companyDom) &&
        !candidateDomains.includes(companyDom)
      ) {
        candidateDomains.push(companyDom);
      }
    }

    citations.push({
      title: title.slice(0, 90),
      url: link,
      kind:
        classified?.key === "linkedin"
          ? "linkedin"
          : classified?.key === "x"
            ? "x"
            : classified?.key === "github"
              ? "github"
              : "web",
    });

    if (snippet) {
      for (const foundEmail of extractEmailsFromText(
        snippet,
        link,
        "Public search listing"
      )) {
        emails.push({
          ...foundEmail,
          contextText: `${title} ${snippet}`,
        });
      }
    }
  }

  return { hits, socials, candidateDomains, emails, citations };
}

export async function searchPersonSerperXRay(
  query: string
): Promise<SerperXRayResult | null> {
  const apiKey = process.env.SERPER_API_KEY?.trim();
  if (!apiKey || !query.trim()) return null;

  try {
    const response = await fetch("https://google.serper.dev/search", {
      method: "POST",
      signal: AbortSignal.timeout(SERPER_TIMEOUT_MS),
      headers: {
        "X-API-KEY": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ q: query.trim(), num: 6 }),
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      organic?: Array<{
        title?: string;
        link?: string;
        snippet?: string;
      }>;
    };

    return buildSerperXRayResultFromHits(payload.organic ?? []);
  } catch {
    return null;
  }
}

export interface LinkedInAnchorExtraction {
  fullName: string | null;
  headline: string | null;
  companyName: string | null;
  companyAliases: string[];
  location: string | null;
  signalText: string | null;
  isPost: boolean;
  sourceUrl: string;
}

const GENERIC_NON_COMPANY_HEADLINE_RE =
  /^(?:self[- ]?employed|stealth(?:\s+startup)?|freelance(?:r)?|independent|entrepreneur|open\s+to\s+work|consultant|creator|writer|copywriter|marketing\s+copywriter|designer|developer|engineer|ai\s+enthusiast|enthusiast|speaker|author|advisor|investor|mentor|coach|helping\b|building\b|we\s+help\b|i\s+help\b|sharing\b|empowering\b|turning\b|scaling\b|making\b|teaching\b|leading\b)/i;

const EXECUTIVE_ROLE_PREFIX_RE =
  /^(?:co-?founder|founder|ceo|cto|coo|cfo|cmo|cpo|president|partner|head\s+of\s+[a-z0-9 &/'-]{2,28}|vp\s+(?:of\s+)?[a-z0-9 &/'-]{2,28}|director(?:\s+of\s+[a-z0-9 &/'-]{2,28})?|managing\s+director|managing\s+partner|owner|principal)(?:\s*(?:&|and|\/)\s*[a-z\s]{2,24})?$/i;

const SOCIAL_PLATFORM_EMPLOYER_RE =
  /^(?:linkedin|x|twitter|reddit|github|hacker\s*news|stack\s*overflow|bluesky|indie\s*hackers|facebook|instagram|youtube|tiktok)$/i;

export function extractCompanyFromHeadline(
  headline?: string | null
): string | null {
  if (!headline) return null;
  const clean = cleanText(headline);
  if (!clean) return null;

  const acceptCompany = (raw: string | null | undefined): string | null => {
    if (!raw) return null;
    const candidate = cleanText(
      raw
        .replace(/^(?:the\s+)/i, "")
        .replace(/[|,·•(–—]+.*$/, "")
        .replace(/\s+(?:and\s+helping|helping|building|formerly|previously|ex[- ]).*$/i, "")
        .replace(/[.,;:]+$/, "")
    );
    if (candidate.length < 2 || candidate.length > 48) return null;
    if (GENERIC_NON_COMPANY_HEADLINE_RE.test(candidate)) return null;
    if (SOCIAL_PLATFORM_EMPLOYER_RE.test(candidate)) return null;
    return sanitizeCompanyNameForEmployer(candidate, clean);
  };

  // 1. Preposition style: "Partner @ a16z", "Head of Campaigns at 8x social", "VP Sales for Linear"
  const atMatch = clean.match(
    /(?:@|\bat\b|\bof\b|\bfor\b)\s*([A-Za-z0-9&.'\-\s]{2,48})/i
  );
  if (atMatch?.[1]) {
    const parsed = acceptCompany(atMatch[1]);
    if (parsed) return parsed;
  }

  // 2. Comma style: "Founder, OneUpAI | Concierge Video", "CEO, Outsource Origin LLC", "Co-Founder & CTO, Cal.com"
  const commaMatch = clean.match(
    /^(?:co-?founder|founder|ceo|cto|coo|cfo|cmo|cpo|president|partner|head\s+of\s+[^,|–—-]+|vp\s+[^,|–—-]+|director[^,|–—-]*|managing\s+director|managing\s+partner|owner|principal)(?:\s*(?:&|and|\/)\s*[a-z\s]{2,24})?,\s*([^|,–—•·(]{2,48})/i
  );
  if (commaMatch?.[1]) {
    const parsed = acceptCompany(commaMatch[1]);
    if (parsed) return parsed;
  }

  // 3. Pipe / Dash / Bullet style: "Founder | OneUpAI", "CEO - BotraAI"
  const segments = clean
    .split(/\s*[|•·–—]\s*|\s+-\s+/)
    .map((s) => cleanText(s))
    .filter(Boolean);
  if (segments.length >= 2 && EXECUTIVE_ROLE_PREFIX_RE.test(segments[0])) {
    const nextSeg = segments[1];
    const wordCount = nextSeg.split(/\s+/).filter(Boolean).length;
    if (
      wordCount >= 1 &&
      wordCount <= 4 &&
      nextSeg.length <= 40 &&
      !GENERIC_NON_COMPANY_HEADLINE_RE.test(nextSeg)
    ) {
      const parsed = acceptCompany(nextSeg);
      if (parsed) return parsed;
    }
  }

  return null;
}

export function extractLinkedInAnchorFromSerperResult(
  result: { title: string; link: string; snippet: string },
  expectedSlug: string
): LinkedInAnchorExtraction | null {
  const link = result.link.trim();
  const slugLower = expectedSlug.trim().toLowerCase().replace(/\/+$/, "");
  if (!link || !slugLower) return null;

  const isExactProfile = matchesExactLinkedInSlug(link, slugLower);
  const postPath = link.toLowerCase().split("linkedin.com/posts/")[1] ?? "";
  const isExactPost =
    link.toLowerCase().includes("linkedin.com/posts/") &&
    (postPath.startsWith(`${slugLower}_`) ||
      postPath.startsWith(`${slugLower}-`) ||
      postPath.startsWith(`${slugLower}/`));

  if (!isExactProfile && !isExactPost) {
    return null;
  }

  if (isExactPost) {
    return {
      fullName: null,
      headline: null,
      companyName: null,
      companyAliases: buildCompanyAliases(null, null, `${result.title} ${result.snippet}`),
      location: null,
      signalText: cleanText(result.snippet || result.title).slice(0, 180) || null,
      isPost: true,
      sourceUrl: link,
    };
  }

  // Strip trailing " | LinkedIn"
  const cleanTitle = result.title.replace(/\s*\|\s*LinkedIn\s*$/i, "").trim();
  const parts = cleanTitle.split(/\s+[-–—]\s+/);
  const rawName = parts[0]?.trim() ?? "";
  const rawHeadline = parts.slice(1).join(" - ").trim() || null;
  const fullName = isPlausiblePersonName(rawName) ? rawName : null;

  let companyName: string | null = extractCompanyFromHeadline(rawHeadline);

  // Extract explicit employer name from snippet when available (e.g. "Partner @ a16z Andreessen Horowitz")
  const snippetClean = cleanText(result.snippet || "");
  if (/andreessen\s+horowitz/i.test(snippetClean) && (!companyName || /^a16z$/i.test(companyName))) {
    companyName = "Andreessen Horowitz";
  } else if (!companyName) {
    companyName = extractCompanyFromHeadline(
      snippetClean.match(
        /((?:Co-?Founder|Founder|CEO|CTO|COO|VP|Partner|Director)[^.]{0,56})/i
      )?.[1]
    );
  }

  // Extract city/state/country pattern from LinkedIn snippet (e.g. "Los Angeles, California, United States")
  const locMatch = snippetClean.match(
    /\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2},\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2}(?:,\s+United States|,\s+[A-Z][a-z]+)?)\b/
  );
  const location = locMatch?.[1] ? cleanText(locMatch[1]).slice(0, 80) : null;

  return {
    fullName,
    headline: rawHeadline ? rawHeadline.slice(0, 120) : null,
    companyName,
    companyAliases: buildCompanyAliases(companyName, rawHeadline, snippetClean),
    location,
    signalText: null,
    isPost: false,
    sourceUrl: link,
  };
}

export function buildExaCompanyRescueRequestBody(employerName: string): {
  query: string;
  type: "lite";
  category: "company";
  numResults: number;
  contents: { highlights: { maxCharacters: number } };
} {
  const cleanName = cleanText(employerName);
  return {
    query: `"${cleanName}" official website`,
    type: "lite",
    category: "company",
    numResults: 3,
    contents: { highlights: { maxCharacters: 400 } },
  };
}

export async function rescueEmployerDomainViaExa(
  employerName: string
): Promise<string | null> {
  const apiKey = process.env.EXA_API_KEY?.trim();
  const cleanName = cleanText(employerName);
  if (!apiKey || !cleanName) return null;

  try {
    const response = await fetch("https://api.exa.ai/search", {
      method: "POST",
      signal: AbortSignal.timeout(4_500),
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(buildExaCompanyRescueRequestBody(cleanName)),
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      results?: Array<{
        url?: string;
        title?: string;
        highlights?: string[];
      }>;
    };

    for (const item of payload.results ?? []) {
      const rawUrl = typeof item.url === "string" ? item.url.trim() : "";
      if (!rawUrl) continue;
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        continue;
      }
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") continue;
      const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
      if (!host || !host.includes(".")) continue;
      if (isMarketplaceOrPlatformDomain(host)) continue;
      if (isLikelyDirectoryOrListingUrl(parsed.toString())) continue;
      const rootDomain = extractDomainIfCompany(host);
      if (!rootDomain) continue;
      if (!hostMatchesEmployerName(host, cleanName)) continue;
      if (!hostMatchesEmployerName(rootDomain, cleanName)) continue;
      return rootDomain;
    }
    return null;
  } catch {
    return null;
  }
}

export async function resolveCompanyIntelViaSerper(
  companyName: string
): Promise<{
  domain: string | null;
  emails: DiscoveredEmail[];
  phones: string[];
  hits: Array<{ title: string; link: string; snippet: string }>;
}> {
  const apiKey = process.env.SERPER_API_KEY?.trim();
  const cleanCompany = companyName.trim();
  if (!cleanCompany) {
    return { domain: null, emails: [], phones: [], hits: [] };
  }

  const applyExaCompanyRescue = async (intel: {
    domain: string | null;
    emails: DiscoveredEmail[];
    phones: string[];
    hits: Array<{ title: string; link: string; snippet: string }>;
  }) => {
    if (intel.domain) return intel;
    const exaDomain = await rescueEmployerDomainViaExa(cleanCompany);
    if (!exaDomain) return intel;
    return {
      ...intel,
      domain: exaDomain,
      hits: [
        ...intel.hits,
        {
          title: `${cleanCompany} official website`,
          link: `https://${exaDomain}`,
          snippet: "Resolved via Exa company search",
        },
      ],
    };
  };

  if (!apiKey) {
    return applyExaCompanyRescue({
      domain: null,
      emails: [],
      phones: [],
      hits: [],
    });
  }

  try {
    const response = await fetch("https://google.serper.dev/search", {
      method: "POST",
      signal: AbortSignal.timeout(SERPER_TIMEOUT_MS),
      headers: {
        "X-API-KEY": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ q: `"${cleanCompany}" official website`, num: 5 }),
    });
    if (!response.ok) {
      return applyExaCompanyRescue({
        domain: null,
        emails: [],
        phones: [],
        hits: [],
      });
    }

    const payload = (await response.json()) as {
      organic?: Array<{ title?: string; link?: string; snippet?: string }>;
    };

      const hits = (payload.organic ?? [])
      .filter((item): item is { title?: string; link: string; snippet?: string } =>
        Boolean(
          item.link &&
            typeof item.link === "string" &&
            !/^https?:\/\/(?:www\.)?google\.[a-z.]+\/(?:goto|url)\b/i.test(
              item.link
            )
        )
      )
      .map((item) => ({
        title: typeof item.title === "string" ? cleanText(item.title) : item.link,
        link: item.link.trim(),
        snippet: typeof item.snippet === "string" ? cleanText(item.snippet) : "",
      }));

    const intel = extractCorporateIntelFromSnippets(hits, cleanCompany);
    return applyExaCompanyRescue({ ...intel, hits });
  } catch {
    return applyExaCompanyRescue({
      domain: null,
      emails: [],
      phones: [],
      hits: [],
    });
  }
}

export async function forceEmployerDomainProbe(
  companyName: string
): Promise<string | null> {
  const stripped = companyName
    .replace(/\b(?:inc|llc|ltd|corp|corporation|co|company|solutions|technologies|technology|group|pvt|private\s+limited|plc|llp)\.?\b/gi, " ")
    .replace(/[^a-z0-9\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  const candidates = buildCandidateBrandDomains(stripped || companyName);
  const tried = new Set<string>();
  for (const candidate of candidates) {
    if (tried.has(candidate) || isMarketplaceOrPlatformDomain(candidate)) continue;
    tried.add(candidate);
    try {
      const res = await safeFetchPublicUrl(`https://${candidate}`, {
        timeoutMs: 3_000,
        maxBytes: 96 * 1024,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; FindLeadsResearch/1.0)",
          Accept: "text/html",
        },
      });
      if (res.status >= 200 && res.status < 400 && res.bodyText) {
        const visible = res.bodyText.slice(0, 16_000).toLowerCase();
        const brandCompact = stripped.replace(/[^a-z0-9]/g, "").toLowerCase();
        if (brandCompact && visible.replace(/[^a-z0-9]/g, "").includes(brandCompact)) {
          return candidate;
        }
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

export async function resolveCompanyDomainViaSerper(
  companyName: string
): Promise<string | null> {
  const intel = await resolveCompanyIntelViaSerper(companyName);
  return intel.domain;
}

const ENCYCLOPEDIA_OR_HISTORICAL_RE =
  /\b(?:wikipedia\.org|britannica\.com|wiktionary\.org|quran|islamic\s+prophet|prophet\s+in\s+islam|bible|scripture|messenger\s+of\s+(?:god|allah)|fictional\s+character|historical\s+figure)\b/i;

const BARE_NAME_DISCOVERY_TIMEOUT_MS = 8_500;

function detectCandidatePlatform(
  url: string | null
): ResearchCandidateOption["platform"] {
  if (!url) return "website";
  const lower = url.toLowerCase();
  if (lower.includes("linkedin.com/in/")) return "linkedin";
  if (lower.includes("x.com/") || lower.includes("twitter.com/")) return "x";
  if (lower.includes("github.com/")) return "github";
  if (
    /(?:crunchbase\.com|wellfound\.com|rocketreach\.co|apollo\.io|signal\.nfx\.com|connectedpakistan\.pk|pitchbook\.com)/i.test(
      lower
    )
  ) {
    return "directory";
  }
  return "website";
}

export function filterAndValidateCandidateOptions(
  rawCandidates: unknown[],
  searchedFullName: string,
  allowedHits: Array<{ title: string; link: string; snippet: string }>
): ResearchCandidateOption[] {
  const queryTokens = searchedFullName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 2);
  const minMatches = Math.min(2, queryTokens.length);

  const allowedUrlMap = new Map<string, string>();
  const allowedHosts = new Set<string>();
  for (const hit of allowedHits) {
    if (!hit.link) continue;
    const norm = normalizeCitationUrl(hit.link);
    if (norm) allowedUrlMap.set(norm, hit.link);
    const host = normalizeCompanyDomainFromUrl(hit.link);
    if (host) allowedHosts.add(host);
  }

  const results: ResearchCandidateOption[] = [];
  const seenKeys = new Set<string>();

  for (const entry of rawCandidates) {
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const fullName =
      typeof rec.fullName === "string" ? cleanText(rec.fullName) : "";
    if (!fullName || !isPlausiblePersonName(fullName)) continue;

    const headline =
      typeof rec.headline === "string" && rec.headline.trim()
        ? cleanText(rec.headline).slice(0, 96)
        : null;
    const companyName =
      typeof rec.companyName === "string" && rec.companyName.trim()
        ? cleanText(rec.companyName).slice(0, 64)
        : null;
    const location =
      typeof rec.location === "string" && rec.location.trim()
        ? cleanText(rec.location).slice(0, 64)
        : null;
    const bioSnippet =
      typeof rec.bioSnippet === "string" && rec.bioSnippet.trim()
        ? cleanText(rec.bioSnippet).slice(0, 160)
        : null;
    const rawProfileUrl =
      typeof rec.profileUrl === "string" && rec.profileUrl.trim()
        ? rec.profileUrl.trim()
        : null;
    const rawDomain =
      typeof rec.companyDomain === "string" && rec.companyDomain.trim()
        ? rec.companyDomain
            .trim()
            .toLowerCase()
            .replace(/^https?:\/\//, "")
            .replace(/^www\./, "")
            .split("/")[0]
        : null;

    // Filter out religious / historical / encyclopedia articles (e.g. "Shuaib - Wikipedia")
    const combinedCheck = [
      fullName,
      headline ?? "",
      companyName ?? "",
      bioSnippet ?? "",
      rawProfileUrl ?? "",
    ].join(" ");
    if (ENCYCLOPEDIA_OR_HISTORICAL_RE.test(combinedCheck)) {
      continue;
    }

    // Require strict token/transliteration match against the searched person name
    const candidateText = `${fullName} ${headline ?? ""} ${bioSnippet ?? ""} ${rawProfileUrl ?? ""}`;
    const strictNameMatch = matchesTargetPersonName(
      candidateText,
      queryTokens.length > 0 ? [queryTokens.join(" ")] : [searchedFullName]
    );
    const candTokens = fullName
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((tok) => tok.length >= 2);
    const matchedQueryTokens = queryTokens.filter((qt) =>
      candTokens.some((ct) => areNameTokensFuzzyMatch(qt, ct))
    ).length;
    if (!strictNameMatch && matchedQueryTokens < minMatches) continue;

    // Validate profileUrl strictly against actual SERP URLs (zero hallucinated URLs)
    const normalizedProfile = rawProfileUrl
      ? normalizeCitationUrl(rawProfileUrl)
      : null;
    const verifiedProfileUrl = normalizedProfile
      ? (allowedUrlMap.get(normalizedProfile) ?? null)
      : null;

    let companyDomain =
      rawDomain &&
      rawDomain.includes(".") &&
      !NON_COMPANY_DIRECTORY_HOSTS_RE.test(rawDomain) &&
      !SOCIAL_OR_COMMUNITY_HOSTS.has(rawDomain)
        ? rawDomain
        : null;
    if (!companyDomain && verifiedProfileUrl && !isLikelyDirectoryOrListingUrl(verifiedProfileUrl)) {
      const derived = normalizeCompanyDomainFromUrl(verifiedProfileUrl);
      if (
        derived &&
        !NON_COMPANY_DIRECTORY_HOSTS_RE.test(derived) &&
        !SOCIAL_OR_COMMUNITY_HOSTS.has(derived) &&
        !isMarketplaceOrPlatformDomain(derived)
      ) {
        companyDomain = derived;
      }
    }
    companyDomain = normalizeEmployerDomain(companyDomain, companyName, {
      confirmedEmployee: false,
      sourceUrl: verifiedProfileUrl,
    });
    if (companyDomain && !allowedHosts.has(companyDomain)) {
      const domainMentioned = allowedHits.some((hit) =>
        `${hit.link} ${hit.title} ${hit.snippet}`
          .toLowerCase()
          .includes(companyDomain!)
      );
      if (!domainMentioned) {
        companyDomain = null;
      }
    }

    // Require at least one grounded anchor (verified URL, company name, or domain)
    if (!verifiedProfileUrl && !companyName && !companyDomain) continue;

    // Build crisp human displayPrompt + preserve LinkedIn / company context cleanly
    const liSlug = extractLinkedInSlug(verifiedProfileUrl);
    const cleanLiUrl = liSlug ? `https://www.linkedin.com/in/${liSlug}` : null;
    const roleLabel =
      headline && companyName && !headline.toLowerCase().includes(companyName.toLowerCase())
        ? `${headline} · ${companyName}`
        : headline || companyName || companyDomain || null;
    const displayPrompt = roleLabel ? `${fullName} · ${roleLabel}` : fullName;
    const selectPrompt = displayPrompt;

    const dedupeKey = liSlug
      ? `li:${liSlug}`
      : `p:${fullName.toLowerCase().replace(/[^a-z0-9]/g, "")}|${(
          companyDomain ||
          companyName ||
          headline ||
          ""
        )
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "")}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    results.push({
      id: `cand-${results.length + 1}`,
      fullName,
      headline,
      companyName,
      companyDomain,
      location,
      bioSnippet,
      profileUrl: cleanLiUrl ?? verifiedProfileUrl,
      platform: detectCandidatePlatform(cleanLiUrl ?? verifiedProfileUrl),
      selectPrompt,
      displayPrompt,
    });

    if (results.length >= 4) break;
  }

  // Merge duplicate entries that represent the SAME real person
  // (e.g., Roy Coughlan / The Authority Alliance + Roy Coughlan / PodFather!)
  const NICHE_DEDUPE_TOKENS = [
    "podfather",
    "podcast",
    "authority alliance",
    "outsource origin",
    "oneupai",
    "a16z",
    "andreessen",
    "8x social",
    "8x",
  ];
  const isSamePersonCandidate = (
    a: ResearchCandidateOption,
    b: ResearchCandidateOption
  ): boolean => {
    const nameA = normalizePersonSearchName(a.fullName).cleanFullName.toLowerCase();
    const nameB = normalizePersonSearchName(b.fullName).cleanFullName.toLowerCase();
    const toksA = nameA.split(/\s+/).filter(Boolean);
    const toksB = nameB.split(/\s+/).filter(Boolean);
    const namesMatch =
      nameA === nameB ||
      (toksA.length >= 2 &&
        toksB.length >= 2 &&
        toksA.filter((ta) => toksB.some((tb) => areNameTokensFuzzyMatch(ta, tb))).length >=
          Math.min(2, toksA.length));
    if (!namesMatch) return false;

    const slugA = extractLinkedInSlug(a.profileUrl);
    const slugB = extractLinkedInSlug(b.profileUrl);
    if (slugA && slugB && slugA === slugB) return true;
    if (
      a.companyDomain &&
      b.companyDomain &&
      a.companyDomain.toLowerCase() === b.companyDomain.toLowerCase()
    ) {
      return true;
    }

    const blobA = `${a.headline ?? ""} ${a.companyName ?? ""} ${a.bioSnippet ?? ""} ${a.companyDomain ?? ""}`.toLowerCase();
    const blobB = `${b.headline ?? ""} ${b.companyName ?? ""} ${b.bioSnippet ?? ""} ${b.companyDomain ?? ""}`.toLowerCase();

    if (
      a.companyName &&
      a.companyName.length >= 4 &&
      blobB.includes(a.companyName.toLowerCase())
    ) {
      return true;
    }
    if (
      b.companyName &&
      b.companyName.length >= 4 &&
      blobA.includes(b.companyName.toLowerCase())
    ) {
      return true;
    }

    for (const niche of NICHE_DEDUPE_TOKENS) {
      if (blobA.includes(niche) && blobB.includes(niche)) {
        return true;
      }
    }
    return false;
  };

  const merged: ResearchCandidateOption[] = [];
  for (const cand of results) {
    const existingIdx = merged.findIndex((m) => isSamePersonCandidate(m, cand));
    if (existingIdx < 0) {
      merged.push(cand);
      continue;
    }
    const existing = merged[existingIdx];
    const preferCandUrl =
      !extractLinkedInSlug(existing.profileUrl) &&
      Boolean(extractLinkedInSlug(cand.profileUrl));
    const bestProfileUrl = preferCandUrl
      ? cand.profileUrl
      : existing.profileUrl || cand.profileUrl;
    const bestCompanyName = existing.companyName || cand.companyName;
    const bestCompanyDomain = existing.companyDomain || cand.companyDomain;
    const bestHeadline =
      (cand.headline?.length ?? 0) > (existing.headline?.length ?? 0)
        ? cand.headline
        : existing.headline;
    const bestBio =
      (cand.bioSnippet?.length ?? 0) > (existing.bioSnippet?.length ?? 0)
        ? cand.bioSnippet
        : existing.bioSnippet;
    merged[existingIdx] = {
      ...existing,
      headline: bestHeadline,
      companyName: bestCompanyName,
      companyDomain: bestCompanyDomain,
      location: existing.location || cand.location,
      bioSnippet: bestBio,
      profileUrl: bestProfileUrl,
      platform: preferCandUrl ? cand.platform : existing.platform,
      displayPrompt: bestCompanyName
        ? `${existing.fullName} · ${bestCompanyName}`
        : existing.fullName,
      selectPrompt: bestCompanyName
        ? `${existing.fullName} · ${bestCompanyName}`
        : existing.fullName,
    };
  }

  return merged.map((cand, idx) => ({ ...cand, id: `cand-${idx + 1}` }));
}

async function fetchUnquotedSerperHits(
  query: string,
  num = 10,
  timeoutMs = BARE_NAME_DISCOVERY_TIMEOUT_MS
): Promise<Array<{ title: string; link: string; snippet: string }>> {
  const apiKey = process.env.SERPER_API_KEY?.trim();
  if (!apiKey || !query.trim()) return [];
  try {
    const response = await fetch("https://google.serper.dev/search", {
      method: "POST",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "X-API-KEY": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ q: query.trim(), num }),
    });
    if (!response.ok) return [];
    const payload = (await response.json()) as {
      organic?: Array<{ title?: string; link?: string; snippet?: string }>;
    };
    const hits: Array<{ title: string; link: string; snippet: string }> = [];
    for (const item of payload.organic ?? []) {
      const link = typeof item.link === "string" ? item.link.trim() : "";
      if (
        !link ||
        /^https?:\/\/(?:www\.)?google\.[a-z.]+\/(?:goto|url)\b/i.test(link)
      ) {
        continue;
      }
      hits.push({
        title: typeof item.title === "string" ? cleanText(item.title) : link,
        link,
        snippet:
          typeof item.snippet === "string" ? cleanText(item.snippet) : "",
      });
    }
    return hits;
  } catch {
    return [];
  }
}

export async function discoverCandidatePeopleForBareName(
  fullName: string,
  trace?: LlmTraceContext
): Promise<{
  candidates: ResearchCandidateOption[];
  hitsCount: number;
  rawSerpResults: Array<{ title: string; link: string; snippet: string }>;
}> {
  const cleanName = cleanText(fullName);
  if (!cleanName) return { candidates: [], hitsCount: 0, rawSerpResults: [] };

  const [generalHits, roleHits] = await Promise.all([
    fetchUnquotedSerperHits(cleanName, 10, BARE_NAME_DISCOVERY_TIMEOUT_MS),
    fetchUnquotedSerperHits(
      `${cleanName} linkedin OR founder OR CEO OR company`,
      10,
      BARE_NAME_DISCOVERY_TIMEOUT_MS
    ),
  ]);

  const seenUrls = new Set<string>();
  const mergedHits: Array<{ title: string; link: string; snippet: string }> = [];
  for (const hit of [...roleHits, ...generalHits]) {
    const norm = normalizeCitationUrl(hit.link) ?? hit.link;
    if (seenUrls.has(norm)) continue;
    seenUrls.add(norm);
    mergedHits.push(hit);
    if (mergedHits.length >= 16) break;
  }

  if (mergedHits.length === 0) {
    return { candidates: [], hitsCount: 0, rawSerpResults: [] };
  }

  const systemPrompt = [
    "You extract DISTINCT real living professionals from Google search results matching a bare person name.",
    "PHONETIC SPELLING: Allow close phonetic variants (e.g., 'Mairaj Shoaib' matches 'Mairaj Shuaib'; 'Mohammad' matches 'Muhammad').",
    "IGNORE non-person pages, Wikipedia religious/historical figures (like Prophet Shuaib), dictionaries, or unrelated people.",
    "GROUP results belonging to the SAME person into ONE candidate entry (do NOT list the same person twice for their website and LinkedIn).",
    "Extract up to 4 distinct real people. Copy profileUrl EXACTLY from the provided hit links (never invent URLs).",
    "Prefer a person's LinkedIn /in/ URL as profileUrl if it appears in the results; otherwise use their company website or best bio page.",
    "NEVER use job boards, talent directories, org-chart sites, or people databases (himalayas.app, theorg.com, wellfound.com, remoteok.com, rocketreach.co, zoominfo.com, apollo.io, crunchbase.com, etc.) as companyName or companyDomain — they are profile sources only.",
    'Return valid JSON only: {"candidates":[{"fullName":"...","headline":"...","companyName":"...","companyDomain":"example.com or null","location":"City, Country or null","bioSnippet":"1 short factual line","profileUrl":"exact link from results or null"}]}',
  ].join("\n");

  const userPrompt = JSON.stringify({
    searchedName: cleanName,
    results: mergedHits.map((h) => ({
      title: h.title,
      link: h.link,
      snippet: h.snippet.slice(0, 260),
    })),
  });

  const llmRes = await callStructuredJson<{ candidates?: unknown[] }>(
    systemPrompt,
    userPrompt,
    5_500,
    trace && { ...trace, name: "bare_name_candidates" },
    { tier: "fast" }
  );

  const rawList = Array.isArray(llmRes?.data?.candidates)
    ? llmRes.data.candidates
    : [];
  const candidates = filterAndValidateCandidateOptions(
    rawList,
    cleanName,
    mergedHits
  );

  return {
    candidates,
    hitsCount: mergedHits.length,
    rawSerpResults: mergedHits,
  };
}

export interface GoogleGroundingChunk {
  uri: string;
  title: string;
}

export interface GoogleGroundingResult {
  summaryText: string;
  chunks: GoogleGroundingChunk[];
  webSearchQueries: string[];
  modelUsed?: string;
}

export function parseGoogleGroundingPayload(
  payload: unknown,
  modelUsed?: string
): GoogleGroundingResult | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: unknown }> };
      groundingMetadata?: {
        groundingChunks?: Array<{
          web?: { uri?: unknown; title?: unknown };
        }>;
        webSearchQueries?: unknown[];
      };
    }>;
  };
  const candidate = Array.isArray(root.candidates) ? root.candidates[0] : null;
  if (!candidate) return null;

  const parts = Array.isArray(candidate.content?.parts)
    ? candidate.content.parts
    : [];
  const summaryText = parts
    .map((p) => (typeof p?.text === "string" ? p.text : ""))
    .filter(Boolean)
    .join("\n")
    .trim();

  const rawChunks = Array.isArray(candidate.groundingMetadata?.groundingChunks)
    ? candidate.groundingMetadata.groundingChunks
    : [];
  const chunks: GoogleGroundingChunk[] = [];
  const seen = new Set<string>();
  for (const ch of rawChunks) {
    const uri = typeof ch?.web?.uri === "string" ? ch.web.uri.trim() : "";
    const title =
      typeof ch?.web?.title === "string" ? cleanText(ch.web.title) : "";
    if (!uri && !title) continue;
    const key = `${uri}|${title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    chunks.push({ uri, title: title || uri });
  }

  const rawQueries = Array.isArray(
    candidate.groundingMetadata?.webSearchQueries
  )
    ? candidate.groundingMetadata.webSearchQueries
    : [];
  const webSearchQueries = rawQueries
    .filter((q): q is string => typeof q === "string" && q.trim().length > 0)
    .map((q) => q.trim());

  if (!summaryText && chunks.length === 0) return null;
  return {
    summaryText,
    chunks,
    webSearchQueries,
    ...(modelUsed ? { modelUsed } : {}),
  };
}

export async function searchPersonWithGoogleGrounding(
  query: string,
  contextHint?: string | null
): Promise<GoogleGroundingResult | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const cleanQuery = cleanText(query);
  if (!apiKey || !cleanQuery) return null;

  const configured = process.env.GEMINI_GROUNDING_MODEL?.trim().replace(
    /^models\//,
    ""
  );
  const models = Array.from(
    new Set(
      [
        configured,
        "gemini-3.5-flash-lite",
        "gemini-3.8-flash",
        "gemini-4-hydrogen",
      ].filter((m): m is string => Boolean(m))
    )
  );

  const prompt = [
    `Search Google thoroughly for the person: "${cleanQuery}"${
      contextHint ? ` (context: ${cleanText(contextHint)})` : ""
    }.`,
    "Return a concise, strictly factual intelligence report covering:",
    "1. Verified full name & known aliases (e.g. LinkedIn name if different).",
    "2. Exact relationship to any mentioned platform: FREELANCER / SELLER on Fiverr/Upwork/etc. vs EMPLOYEE of that company vs FOUNDER of their own studio/company.",
    "3. Real job title, craft/services, key skills or tools (e.g. Premiere Pro, After Effects, Photoshop), ratings/reviews/metrics, location, education, and their own agency/company/website if any.",
    "4. All real public profile URLs found (Fiverr, Upwork, LinkedIn, Facebook, YouTube, X, Instagram, TikTok, GitHub, Behance, Dribbble, personal website).",
    "5. Any explicitly published email or phone number (STRICTLY write 'None published' if none — NEVER guess or fabricate an email address!).",
    "6. If multiple unrelated homonyms exist, clearly distinguish them.",
    "Zero emojis. Factual plain text only.",
  ].join("\n");

  for (const model of models) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent`,
        {
          method: "POST",
          signal: AbortSignal.timeout(5_800),
          headers: {
            "x-goog-api-key": apiKey,
            "Content-Type": "application/json",
          },
          // CRITICAL: Do NOT set responseMimeType: "application/json" alongside tools: [{ google_search: {} }]!
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            tools: [{ google_search: {} }],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 900,
            },
          }),
        }
      );
      if (!response.ok) continue;
      const payload = (await response.json()) as unknown;
      const parsed = parseGoogleGroundingPayload(payload, model);
      if (parsed && parsed.summaryText.length >= 20) {
        return parsed;
      }
    } catch {
      // Try next fallback model safely
    }
  }

  return null;
}

const PODCAST_HOST_SUPPORT_DOMAINS = new Set([
  "podbean.com",
  "anchor.fm",
  "buzzsprout.com",
  "libsyn.com",
  "transistor.fm",
  "spotify.com",
  "apple.com",
  "spreaker.com",
  "captivate.fm",
  "simplecast.com",
  "megaphone.fm",
  "audioboom.com",
  "podomatic.com",
  "redcircle.com",
  "acast.com",
  "omnycontent.com",
  "soundcloud.com",
  "castos.com",
  "pinecast.com",
  "rss.com",
  "zencastr.com",
]);

function isGenericPodcastHostEmail(email: string): boolean {
  const parts = email.toLowerCase().trim().split("@");
  if (parts.length !== 2) return true;
  const [local, domain] = parts;
  if (!local || !domain) return true;
  if (
    /^(?:podcasts?@spotify\.com|support@podbean\.com|noreply@anchor\.fm)$/i.test(
      email
    )
  ) {
    return true;
  }
  for (const host of PODCAST_HOST_SUPPORT_DOMAINS) {
    if (domain === host || domain.endsWith(`.${host}`)) {
      if (
        /^(?:support|help|noreply|no-reply|donotreply|podcasts|info|contact|abuse|privacy|legal|billing|admin|team)$/.test(
          local
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

export function parsePodcastRssFeed(xml: string): {
  ownerEmail: string | null;
  channelLink: string | null;
  title: string | null;
} {
  const ownerBlock =
    xml.match(/<itunes:owner>([\s\S]*?)<\/itunes:owner>/i)?.[1] ?? "";
  const rawEmail =
    ownerBlock.match(
      /<itunes:email>\s*(?:<!\[CDATA\[)?([^<\]]+)(?:\]\]>)?\s*<\/itunes:email>/i
    )?.[1] ??
    xml.match(
      /<itunes:email>\s*(?:<!\[CDATA\[)?([^<\]]+)(?:\]\]>)?\s*<\/itunes:email>/i
    )?.[1] ??
    null;

  let ownerEmail: string | null = null;
  if (rawEmail) {
    const clean = rawEmail.trim().toLowerCase();
    if (
      /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/i.test(clean) &&
      !isPlaceholderOrJunkEmail(clean) &&
      !isGenericPodcastHostEmail(clean)
    ) {
      ownerEmail = clean;
    }
  }

  const channelHeader = xml.slice(0, Math.min(xml.length, 6000));
  const rawLink = channelHeader.match(
    /<link>\s*(?:<!\[CDATA\[)?(https?:\/\/[^<\]]+)(?:\]\]>)?\s*<\/link>/i
  )?.[1];
  const rawTitle = channelHeader.match(
    /<title>\s*(?:<!\[CDATA\[)?([^<\]]+)(?:\]\]>)?\s*<\/title>/i
  )?.[1];

  return {
    ownerEmail,
    channelLink: rawLink ? rawLink.trim() : null,
    title: rawTitle ? cleanText(rawTitle).slice(0, 120) : null,
  };
}

export async function discoverPodcastOwnerContacts(
  fullName: string,
  nickname?: string | null
): Promise<{
  emails: DiscoveredEmail[];
  websites: string[];
  podcastUrl: string | null;
  showTitles: string[];
}> {
  const cleanName = cleanText(fullName);
  if (!cleanName) {
    return { emails: [], websites: [], podcastUrl: null, showTitles: [] };
  }

  const searchTerms = [cleanName];
  if (nickname && nickname.length >= 3) {
    searchTerms.push(nickname);
  }

  const matchedShows: Array<{
    collectionName: string;
    artistName: string;
    feedUrl: string;
    collectionViewUrl?: string;
  }> = [];
  const seenFeeds = new Set<string>();

  const nameTokens = cleanName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
  const nickLower = nickname?.toLowerCase().trim() || "";

  await Promise.all(
    searchTerms.slice(0, 2).map(async (term) => {
      try {
        const res = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(
            term
          )}&entity=podcast&limit=5`,
          {
            signal: AbortSignal.timeout(4_000),
            headers: { Accept: "application/json" },
          }
        );
        if (!res.ok) return;
        const payload = (await res.json()) as {
          results?: Array<{
            collectionName?: string;
            artistName?: string;
            feedUrl?: string;
            collectionViewUrl?: string;
          }>;
        };
        for (const item of payload.results ?? []) {
          if (!item.feedUrl || seenFeeds.has(item.feedUrl)) continue;
          const hay =
            `${item.artistName ?? ""} ${item.collectionName ?? ""}`.toLowerCase();
          const nameHits = nameTokens.filter((t) => hay.includes(t)).length;
          const matchesNick = Boolean(nickLower && hay.includes(nickLower));
          if (nameHits >= Math.min(2, nameTokens.length) || matchesNick) {
            seenFeeds.add(item.feedUrl);
            matchedShows.push({
              collectionName: item.collectionName || "Podcast",
              artistName: item.artistName || cleanName,
              feedUrl: item.feedUrl,
              collectionViewUrl: item.collectionViewUrl,
            });
          }
        }
      } catch {
        // Non-blocking
      }
    })
  );

  const emails: DiscoveredEmail[] = [];
  const websites: string[] = [];
  const showTitles: string[] = [];
  const podcastUrl = matchedShows[0]?.collectionViewUrl ?? null;

  await Promise.all(
    matchedShows.slice(0, 2).map(async (show) => {
      try {
        const rssRes = await safeFetchPublicUrl(show.feedUrl, {
          timeoutMs: 4_500,
          maxBytes: 180 * 1024,
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; FindLeadsResearch/1.0)",
            Accept: "application/rss+xml, application/xml, text/xml, */*",
          },
        });
        if (!rssRes.bodyText) return;
        const parsed = parsePodcastRssFeed(rssRes.bodyText);
        showTitles.push(parsed.title || show.collectionName);
        if (parsed.ownerEmail) {
          emails.push({
            email: parsed.ownerEmail,
            status: "public",
            source: "Podcast RSS",
            sourceUrl: show.collectionViewUrl || show.feedUrl,
            isGeneric: isGenericRoleEmail(parsed.ownerEmail),
          });
        }
        if (parsed.channelLink) {
          websites.push(parsed.channelLink);
        }
      } catch {
        // Non-blocking
      }
    })
  );

  return {
    emails,
    websites: [...new Set(websites)].slice(0, 4),
    podcastUrl,
    showTitles: [...new Set(showTitles)].slice(0, 3),
  };
}

export function extractEmailFromGitHubEvents(
  events: unknown[],
  username: string,
  fullName?: string | null
): string | null {
  const userLower = username.trim().toLowerCase();
  const fullTokens = (fullName ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

  for (const event of events) {
    if (!event || typeof event !== "object") continue;
    const rec = event as {
      type?: string;
      payload?: {
        commits?: Array<{
          author?: { name?: string; email?: string };
        }>;
      };
    };
    if (rec.type !== "PushEvent" || !Array.isArray(rec.payload?.commits)) {
      continue;
    }
    for (const commit of rec.payload.commits) {
      const email =
        typeof commit?.author?.email === "string"
          ? commit.author.email.trim().toLowerCase()
          : "";
      const authorName =
        typeof commit?.author?.name === "string"
          ? commit.author.name.trim().toLowerCase()
          : "";
      if (!email || !email.includes("@")) continue;
      if (
        /users\.noreply\.github\.com|dependabot|github-actions|\[bot\]|noreply|no-reply/i.test(
          email
        )
      ) {
        continue;
      }
      if (isPlaceholderOrJunkEmail(email)) continue;

      const matchesOwner =
        authorName.includes(userLower) ||
        email.includes(userLower) ||
        (fullTokens.length > 0 &&
          fullTokens.some(
            (tok) => authorName.includes(tok) || email.includes(tok)
          ));
      if (matchesOwner) {
        return email;
      }
    }
  }
  return null;
}

export async function fetchGitHubCommitEmail(
  username: string,
  fullName?: string | null
): Promise<string | null> {
  const cleanUser = username.trim().replace(/^@/, "");
  if (!cleanUser) return null;
  try {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "FindLeads-Research",
    };
    const token = process.env.GITHUB_TOKEN?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(
      `https://api.github.com/users/${encodeURIComponent(
        cleanUser
      )}/events/public?per_page=15`,
      {
        signal: AbortSignal.timeout(3_500),
        headers,
      }
    );
    if (!res.ok) return null;
    const events = (await res.json()) as unknown;
    if (!Array.isArray(events)) return null;
    return extractEmailFromGitHubEvents(events, cleanUser, fullName);
  } catch {
    return null;
  }
}
