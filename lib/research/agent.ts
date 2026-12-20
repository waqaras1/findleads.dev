import crypto from "node:crypto";
import {
  buildGeminiGenerationConfig,
  buildOpenAiChatBody,
  callAnthropicText,
  formatResearchModelLabel,
  getResearchModelProviderOrder,
  normalizeResearchModelChoice,
  type ResearchModelChoice,
  type ResearchModelProvider,
  resolveAnthropicChatModel,
  resolveGeminiModelChain,
  resolveOpenAiModelChain,
} from "../radar/llm-models.ts";
import { type LlmTraceContext } from "../radar/llm.ts";
import type { BrandVoiceProfile } from "../radar/types.ts";
import {
  type AnchorIdentity,
  buildCompanyAliases,
  extractLinkedInSlug,
  extractRoleKeyword,
  isCandidateSourceConsistentWithAnchor,
  isLikelyPersonalPortfolioHit,
  isPersonalHandleForPerson,
} from "./disambiguate.ts";
import { buildWhatsAppUrl, lookupDomainRdap } from "./domain-intel.ts";
import {
  discoverNpmMaintainerInfo,
  extractPypiPackageNamesFromUrls,
  fetchHackerNewsProfile,
  fetchPypiPackageOwner,
  type DeepOsintLeadContext,
  type HackerNewsProfile,
  type OssPackage,
} from "./deep-osint.ts";
import { enrichFromGravatar, type GravatarEnrichmentResult } from "./gravatar.ts";
import {
  analyzeDomainDnsStack,
  fingerprintHttpStack,
  mergeTechStackSignals,
} from "./tech-stack.ts";
import {
  extractAuthorFromLeadContext,
  extractCleanTopicFromTitle,
} from "./handoff.ts";
import {
  extractEmailsFromText,
  filterPublicEmailsByMx,
  isGenericRoleEmail,
  isPlaceholderOrJunkEmail,
  rankDiscoveredEmails,
  runEmailDiscoveryWaterfall,
} from "./email-waterfall.ts";
import { isPlausiblePersonName } from "./person-name.ts";
import { safeFetchPublicUrl } from "./safe-fetch.ts";
import {
  buildNameCompanySerperQueries,
  buildSerperXRayResultFromHits,
  discoverPodcastOwnerContacts,
  expandFirstNameVariants,
  extractCompanyFromHeadline,
  extractLinkedInAnchorFromSerperResult,
  extractPhoneFromSnippet,
  fetchGitHubCommitEmail,
  fetchGitHubProfile,
  fetchLinkedInProfile,
  fetchXUserProfile,
  parseEntityHints,
  type ParsedEntityHints,
  probeDirectCompanyDomain,
  resolveCompanyIntelViaSerper,
  searchPeopleExa,
  searchPersonSerperXRay,
  searchPersonWithGoogleGrounding,
  forceEmployerDomainProbe,
} from "./tools.ts";
import type {
  CompanySocials,
  DiscoveredEmail,
  LeadDossier,
  LeadSocials,
  OutreachDraftPayload,
  RelationshipType,
  ResearchCandidateOption,
  ResearchInput,
  ResearchSourceCitation,
  ResearchTracePlatform,
  ResearchTraceStep,
} from "./types.ts";
import {
  buildDeterministicBriefMarkdown,
  buildStructuredOutreachDraft,
  pickConcreteHeadline,
  truncateHeadlineWords,
  deduplicateSources,
  extractEmbeddedDomainFromUrl,
  extractRoleAndEmployerFromText,
  extractTitleFromSiteSnapshot,
  hasCreatorBrandSuffix,
  formatEmailStatusLabel,
  fuzzyTextContainsToken,
  humanizeEmailStatusText,
  hostMatchesEmployerName,
  isFreeEmailDomain,
  isDirectorySubdomainHost,
  isLikelyPlatformOrGenericEmail,
  isMarketplaceOrPlatformDomain,
  isMarketplaceOrPlatformName,
  isPersonalWebsiteHostForPerson,
  pickPreferredPersonName,
  isLikelyDirectoryOrListingUrl,
  matchesTargetPersonName,
  normalizeEmployerDomain,
  isPlaceholderIdentityValue,
  isSocialPlatformDomain,
  isSameEmailIdentity,
  isThirdPartyLinkedInPostTitle,
  looksLikePromotionalHeadline,
  normalizeCitationUrl,
  normalizePersonSearchName,
  promoteVerifiedSocialsFromCitations,
  sanitizeCompanyNameForEmployer,
  sanitizeEmailHonestyInBrief,
  sanitizeDirectoryBrandMentions,
  sanitizeLeadHeadline,
  shouldAllowCorporateEmailGuessing,
  shouldKeepEmailForExplicitOrgContext,
  stripEmployerLegalSuffixes,
  isEmailAlignedWithPerson,
  getVerifiedHandlesForDossier,
  getVerifiedDomainsForDossier,
  sanitizeDossierEmailAttribution,
  scopeTechStackToVerifiedDomain,
  resolveTechStackProbeDomain,
  extractDisambiguationCandidatesFromHits,
} from "./utils.ts";
import {
  classifySocialUrl,
  expandLinkInBioHub,
  extractBookingUrl,
  extractDirectoryProfileOutboundLinks,
  extractCanonicalSocialProfiles,
  extractJsonLdPeople,
  extractNextDataArtifacts,
  extractPublicPhone,
  fetchPagesWithJinaAndTavily,
  fetchSiteSupplementalDocs,
  isLinkInBioUrl,
  mergeLeadSocials,
  selectHighSignalInternalPages,
  type SiteSupplementalDocs,
} from "./web-enrichment.ts";

const RESEARCH_DEADLINE_MS = 16_000;

function extractExecutiveHeadlineFromCitation(
  text: string,
  fullName: string | null,
  companyAliases: string[]
): string | null {
  if (!text) return null;
  const clean = text.replace(/\s+/g, " ").trim();
  const roleRe =
    /\b((?:co-?founder\s*(?:&|and)\s*ceo|founder\s*(?:&|and)\s*ceo|ceo\s*(?:&|and)\s*(?:co-?)?founder|founder|co-?founder|ceo|cto|coo|cpo|managing\s+partner|partner|head\s+of\s+[a-z][a-z\s]{1,24}|vp\s+(?:of\s+)?[a-z][a-z\s]{1,24})\s*(?:@|\bat\b|\bof\b|,)\s*[A-Za-z0-9&.'\- ]{2,36})/i;
  const match = clean.match(roleRe);
  if (!match?.[1]) return null;
  const candidate = match[1].replace(/[.,;:|]+$/, "").trim();
  const candidateLower = candidate.toLowerCase();
  const hasCompanyMatch =
    companyAliases.length === 0 ||
    companyAliases.some(
      (alias) => alias.length >= 2 && candidateLower.includes(alias.toLowerCase())
    );
  if (!hasCompanyMatch) return null;
  if (fullName) {
    const first = fullName.toLowerCase().split(/\s+/)[0] ?? "";
    const last = fullName.toLowerCase().split(/\s+/).slice(-1)[0] ?? "";
    const textLower = clean.toLowerCase();
    if (first && last && !fuzzyTextContainsToken(last, textLower)) return null;
  }
  return candidate.slice(0, 90);
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const finish = (value: T) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(fallback), ms);
    promise.then(finish, () => finish(fallback));
  });
}

const BANNED_HOOK_RE =
  /\b(?:synerg(?:y|ies)|low-friction diagnostic question|practical peer observation|explore potential|initiatives in (?:the )?[a-z ]+)\b/i;

function stripEmojis(raw: string): string {
  return raw
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200D}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildDossierCacheKey(
  hints: ParsedEntityHints,
  leadAuthor?: string | null
): string {
  if (hints.linkedinUrl) {
    const slug = hints.linkedinUrl.split("/in/")[1]?.replace(/\/+$/, "").toLowerCase();
    if (slug) return `v7:li:${slug}`;
  }
  if (hints.xHandle) {
    return `v7:x:${hints.xHandle.toLowerCase()}`;
  }
  if (hints.githubUsername) {
    return `v7:gh:${hints.githubUsername.toLowerCase()}`;
  }
  if (hints.explicitEmail) {
    return `v7:em:${hints.explicitEmail.toLowerCase()}`;
  }
  if (hints.nameHint && (hints.companyHint || hints.domain)) {
    const comp = (hints.domain || hints.companyHint || "").toLowerCase().trim();
    return `v7:person:${hints.nameHint.toLowerCase()}|${comp}`;
  }
  if (hints.domain) {
    return `v7:domain:${hints.domain.toLowerCase()}`;
  }
  if (hints.redditHandle) {
    return `v7:rd:${hints.redditHandle.toLowerCase()}`;
  }
  const fallbackSeed = (leadAuthor || hints.rawPrompt).toLowerCase().trim();
  const digest = crypto
    .createHash("sha256")
    .update(fallbackSeed)
    .digest("hex")
    .slice(0, 16);
  return `v7:q:${digest}`;
}

function addCitation(
  citations: ResearchSourceCitation[],
  citation: ResearchSourceCitation
): void {
  const cleanUrl = citation.url.trim();
  const normKey = normalizeCitationUrl(cleanUrl);
  if (
    !cleanUrl ||
    !normKey ||
    citations.some((c) => normalizeCitationUrl(c.url) === normKey)
  ) {
    return;
  }
  citations.push({
    ...citation,
    title: stripEmojis(citation.title).slice(0, 90) || cleanUrl,
    url: cleanUrl,
  });
}

function extractReadableTextSnippet(html: string, maxChars = 1600): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxChars);
}

function extractSiteSnapshot(html: string, url: string): string {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const descMatch =
    html.match(
      /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i
    ) ??
    html.match(
      /<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i
    );
  const headingMatches = [...html.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/gi)]
    .map((m) => m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 4);

  const parts = [
    `URL: ${url}`,
    titleMatch?.[1]
      ? `Title: ${titleMatch[1].replace(/\s+/g, " ").trim().slice(0, 120)}`
      : "",
    descMatch?.[1]
      ? `Description: ${descMatch[1].replace(/\s+/g, " ").trim().slice(0, 220)}`
      : "",
    headingMatches.length > 0 ? `Headings: ${headingMatches.join(" | ")}` : "",
    `Body: ${extractReadableTextSnippet(html, 750)}`,
  ].filter(Boolean);

  return parts.join("\n").slice(0, 1200);
}

/**
 * Enforces deterministic tool provenance: LLM synthesis may ONLY provide
 * grounded prose (`bioSummary`) and outreach suggestions (`outreachHooks`).
 * All contacts, emails, phones, social profiles, and citations remain locked
 * strictly to verified tool discoveries.
 */
export function sanitizeSynthesizedDossier(params: {
  verifiedDossier: LeadDossier;
  llmSynthesis?: {
    bioSummary?: unknown;
    outreachHooks?: unknown;
  } | null;
}): LeadDossier {
  const { verifiedDossier, llmSynthesis } = params;
  const blockedContext =
    verifiedDossier.relationshipType !== "employee" &&
    ((verifiedDossier.companyDomain &&
      isMarketplaceOrPlatformDomain(verifiedDossier.companyDomain)) ||
      (verifiedDossier.companyName &&
        isMarketplaceOrPlatformName(verifiedDossier.companyName)));
  const candidateSummary = llmSynthesis?.bioSummary;
  const normalizedCandidateSummary =
    typeof candidateSummary === "string"
      ? stripEmojis(candidateSummary).replace(/\s+/g, " ").trim()
      : "";
  const mentionsBlockedDirectory =
    blockedContext ||
    (!verifiedDossier.companyName ||
    !/\b(?:inite|toolify|futurepedia|aibase|g2|capterra|trustpilot|similarweb|semrush|ahrefs)\b/i.test(
      verifiedDossier.companyName
    )
      ? /\b(?:inite\s*ai|INITE\s*AI|toolify|futurepedia|there'?s\s+an\s+ai\s+for\s+that|aibase)\b/i.test(
          normalizedCandidateSummary
        ) ||
        /\bassociated\s+with\s+inite\b/i.test(normalizedCandidateSummary)
      : false) ||
    /\boperating\s+at\b/i.test(normalizedCandidateSummary) ||
    /\bis\s+an?\s+(?:operator|professional)\b/i.test(normalizedCandidateSummary) ||
    /operating at\s+[a-z0-9-]+\.(?:app|com|co)\b[^.]*(?:job board|directory|talent|org chart)/i.test(
      normalizedCandidateSummary
    );
  const cleanSummary =
    normalizedCandidateSummary.length >= 20 && !mentionsBlockedDirectory
      ? normalizedCandidateSummary.slice(0, 520)
      : verifiedDossier.bioSummary;
  const hooks = Array.isArray(llmSynthesis?.outreachHooks)
    ? llmSynthesis.outreachHooks
        .filter((item): item is string => typeof item === "string")
        .map((item) => stripEmojis(item).slice(0, 180))
        .filter(
          (item) =>
            item.length >= 14 &&
            !BANNED_HOOK_RE.test(item) &&
            !/(?:leading\s+)?remote\s+job\s+board|operating\s+at\s+[a-z0-9.-]+/i.test(
              item
            ) &&
            !isMarketplaceOrPlatformName(item)
        )
        .slice(0, 3)
    : verifiedDossier.outreachHooks;

  const sanitizedBase = sanitizeDossierEmailAttribution({
    ...verifiedDossier,
    bioSummary: cleanSummary,
    outreachHooks: hooks.length > 0 ? hooks : verifiedDossier.outreachHooks,
  });

  return {
    ...sanitizedBase,
    emails: sanitizedBase.emails,
    bestEmail: sanitizedBase.bestEmail,
    phone: sanitizedBase.phone,
    whatsappUrl: sanitizedBase.whatsappUrl,
    socials: sanitizedBase.socials,
    sources: sanitizedBase.sources,
  };
}

function buildDeterministicSummary(dossier: {
  fullName: string | null;
  headline: string | null;
  companyName: string | null;
  companyDomain: string | null;
  bestEmail: DiscoveredEmail | null;
  socials: LeadSocials;
}): string {
  const subject = dossier.fullName || dossier.companyName || "This prospect";
  const cleanRole =
    dossier.headline && !/^(?:operator|professional)$/i.test(dossier.headline.trim())
      ? dossier.headline.replace(/\boperating at\b.*$/i, "").trim()
      : null;
  const rolePart = cleanRole
    ? ` works as ${cleanRole}`
    : dossier.companyName
      ? ` is associated with ${dossier.companyName}`
      : "";
  const safeSummaryDomain =
    dossier.companyDomain &&
    !isSocialPlatformDomain(dossier.companyDomain) &&
    !isMarketplaceOrPlatformDomain(dossier.companyDomain)
      ? dossier.companyDomain
      : null;
  const domainPart = safeSummaryDomain ? ` (${safeSummaryDomain})` : "";
  const contactPart = dossier.bestEmail
    ? ` Best contact route identified: ${dossier.bestEmail.email} (${dossier.bestEmail.status.replace("_", " ")}).`
    : " No verified work email was found on public records; direct social outreach is recommended.";

  const profileCount = Object.values(dossier.socials).filter(Boolean).length;
  const profilePart =
    profileCount > 0
      ? ` Resolved ${profileCount} public ${profileCount === 1 ? "profile" : "profiles"} across web records.`
      : "";

  return `${subject}${rolePart}${domainPart}.${contactPart}${profilePart}`.replace(
    /\s+/g,
    " "
  );
}

export function buildGroundedDeterministicHooks(params: {
  fullName: string | null;
  headline?: string | null;
  companyName: string | null;
  companyDomain?: string | null;
  websiteSnapshot?: string | null;
  githubRepos?: Array<{ name: string; description: string | null }>;
  recentSignals: LeadDossier["recentSignals"];
  leadContext?: ResearchInput["leadContext"];
  ossPackages?: Array<{ registry: "npm" | "pypi"; name: string; description?: string }>;
  techStack?: { emailProvider: string | null; tools: string[] } | null;
  hnAbout?: string | null;
  llmsTxtSummary?: string | null;
}): string[] {
  const hooks: string[] = [];
  if (params.leadContext?.title) {
    hooks.push(
      `Reference their live thread "${params.leadContext.title.slice(0, 95)}" rather than sending an unprompted cold intro.`
    );
  }
  if (params.recentSignals[0]) {
    hooks.push(
      `Mention their recent note ("${params.recentSignals[0].text.slice(0, 90)}") as context for why you are reaching out.`
    );
  }
  if (params.ossPackages && params.ossPackages.length > 0) {
    const pkg = params.ossPackages[0];
    hooks.push(
      `Reference their public ${pkg.registry === "npm" ? "npm" : "PyPI"} package ${pkg.name}${
        pkg.description ? ` (${pkg.description.slice(0, 60)})` : ""
      } to open on technical common ground.`
    );
  }
  if (params.githubRepos && params.githubRepos.length > 0) {
    const repo = params.githubRepos[0];
    hooks.push(
      `Reference their public repository ${repo.name}${
        repo.description ? ` (${repo.description.slice(0, 70)})` : ""
      } to open on technical common ground.`
    );
  }
  if (params.hnAbout) {
    const snippet = params.hnAbout.replace(/\s+/g, " ").trim().slice(0, 85);
    if (snippet.length >= 20) {
      hooks.push(`Reference their Hacker News bio ("${snippet}") as a natural conversation opener.`);
    }
  }
  if (params.techStack && (params.techStack.emailProvider || params.techStack.tools.length > 0)) {
    const labels = [
      params.techStack.emailProvider,
      ...params.techStack.tools.slice(0, 2),
    ].filter(Boolean);
    if (labels.length > 0) {
      hooks.push(
        `Mention their visible stack (${labels.join(", ")}) when framing the integration or workflow angle.`
      );
    }
  }
  if (params.llmsTxtSummary) {
    const snippet = params.llmsTxtSummary.replace(/\s+/g, " ").trim().slice(0, 85);
    if (snippet.length >= 30) {
      hooks.push(`Reference what ${params.companyName || params.companyDomain || "they"} publicly explain in their site docs ("${snippet}") to show real product understanding.`);
    }
  }
  if (params.websiteSnapshot && (params.companyDomain || params.companyName)) {
    const siteName = params.companyDomain || params.companyName || "their site";
    const titleLine = params.websiteSnapshot
      .split("\n")
      .find((line) => line.startsWith("Title:"))
      ?.replace(/^Title:\s*/i, "")
      .trim();
    hooks.push(
      titleLine
        ? `Tie your opener directly to ${siteName} ("${titleLine.slice(0, 75)}") and the workflow gap you help solve.`
        : `Anchor your first message to what they are shipping on ${siteName} and keep the ask to one specific teardown.`
    );
  } else if (params.headline) {
    hooks.push(
      `Speak directly to their priorities as ${params.headline.slice(0, 85)} rather than pitching broad team benefits.`
    );
  } else if (params.companyDomain || params.companyName) {
    const label = params.companyDomain || params.companyName;
    hooks.push(
      `Open with one concrete observation about ${label}'s product positioning and offer a concise 2-minute benchmark.`
    );
  }

  return hooks.filter((h) => !BANNED_HOOK_RE.test(h)).slice(0, 3);
}

function stripJsonFencesLocal(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

export function parseJsonFromModelText<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(stripJsonFencesLocal(raw)) as T;
  } catch {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(raw.slice(start, end + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}

async function callSingleGeminiText(params: {
  apiKey: string;
  model: string;
  system: string;
  userPrompt: string;
  maxTokens: number;
  temperature: number;
  timeoutMs: number;
  jsonMode: boolean;
  fetchFn: typeof fetch;
}): Promise<string | null> {
  try {
    const generationConfig = buildGeminiGenerationConfig(params.model, {
      temperature: params.temperature,
      maxOutputTokens: params.maxTokens,
    });
    if (!params.jsonMode) {
      delete generationConfig.responseMimeType;
    }
    const requestUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      params.model
    )}:generateContent`;
    const response = await params.fetchFn(requestUrl, {
      method: "POST",
      signal: AbortSignal.timeout(params.timeoutMs),
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": params.apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: params.system }] },
        contents: [{ role: "user", parts: [{ text: params.userPrompt }] }],
        generationConfig,
      }),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    return typeof text === "string" && text.trim() ? text.trim() : null;
  } catch {
    return null;
  }
}

async function callSingleOpenAiText(params: {
  apiKey: string;
  model: string;
  system: string;
  userPrompt: string;
  maxTokens: number;
  temperature: number;
  timeoutMs: number;
  jsonMode: boolean;
  fetchFn: typeof fetch;
}): Promise<string | null> {
  try {
    const body = buildOpenAiChatBody(
      params.model,
      params.system,
      params.userPrompt,
      {
        temperature: params.temperature,
        maxCompletionTokens: params.maxTokens,
      }
    );
    if (!params.jsonMode) {
      delete body.response_format;
    }
    const response = await params.fetchFn(
      "https://api.openai.com/v1/chat/completions",
      {
        method: "POST",
        signal: AbortSignal.timeout(params.timeoutMs),
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${params.apiKey}`,
        },
        body: JSON.stringify(body),
      }
    );
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = payload.choices?.[0]?.message?.content;
    return typeof text === "string" && text.trim() ? text.trim() : null;
  } catch {
    return null;
  }
}

export async function generateResearchTextWithModelChoice(params: {
  modelChoice?: ResearchModelChoice;
  system: string;
  userPrompt: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  jsonMode?: boolean;
  googleGrounded?: boolean;
  tier?: "fast" | "reply";
  fetchImpl?: typeof fetch;
}): Promise<{
  text: string | null;
  providerUsed: ResearchModelProvider | null;
  modelLabel: string | null;
}> {
  const choice = normalizeResearchModelChoice(params.modelChoice);
  const order = getResearchModelProviderOrder(choice);
  const fetchFn = params.fetchImpl ?? fetch;
  const maxTokens = params.maxTokens ?? 1200;
  const temperature = params.temperature ?? 0.25;
  const totalBudget = params.timeoutMs ?? 9_500;
  const jsonMode = params.jsonMode ?? true;
  const tier = params.tier ?? "reply";
  const startedAt = Date.now();

  for (const provider of order) {
    const remainingMs = totalBudget - (Date.now() - startedAt);
    if (remainingMs < 1_500) break;

    if (provider === "claude") {
      if (!process.env.ANTHROPIC_API_KEY?.trim()) continue;
      const text = await callAnthropicText({
        system: params.system,
        userPrompt: params.userPrompt,
        model: resolveAnthropicChatModel(),
        maxTokens,
        temperature,
        timeoutMs: Math.min(remainingMs, 8_500),
        fetchImpl: fetchFn,
      });
      if (text) {
        return {
          text,
          providerUsed: "claude",
          modelLabel: formatResearchModelLabel("claude", {
            googleGrounded: params.googleGrounded,
          }),
        };
      }
      continue;
    }

    if (provider === "openai") {
      const openaiKey = process.env.OPENAI_API_KEY?.trim();
      if (!openaiKey) continue;
      const models = resolveOpenAiModelChain(tier);
      for (const model of models) {
        const innerRemaining = totalBudget - (Date.now() - startedAt);
        if (innerRemaining < 1_500) break;
        const text = await callSingleOpenAiText({
          apiKey: openaiKey,
          model,
          system: params.system,
          userPrompt: params.userPrompt,
          maxTokens,
          temperature,
          timeoutMs: Math.min(innerRemaining, 8_500),
          jsonMode,
          fetchFn,
        });
        if (text) {
          return {
            text,
            providerUsed: "openai",
            modelLabel: formatResearchModelLabel("openai", {
              googleGrounded: params.googleGrounded,
            }),
          };
        }
      }
      continue;
    }

    if (provider === "gemini") {
      const geminiKey = process.env.GEMINI_API_KEY?.trim();
      if (!geminiKey) continue;
      const models = resolveGeminiModelChain(tier);
      for (let i = 0; i < models.length; i += 1) {
        const model = models[i];
        const innerRemaining = totalBudget - (Date.now() - startedAt);
        if (innerRemaining < 1_500) break;
        const budget =
          i === 0 && models.length > 1 && innerRemaining >= 6_000
            ? Math.min(4_500, innerRemaining - 2_000)
            : innerRemaining;
        const text = await callSingleGeminiText({
          apiKey: geminiKey,
          model,
          system: params.system,
          userPrompt: params.userPrompt,
          maxTokens,
          temperature,
          timeoutMs: budget,
          jsonMode,
          fetchFn,
        });
        if (text) {
          return {
            text,
            providerUsed: "gemini",
            modelLabel: formatResearchModelLabel("gemini", {
              googleGrounded: params.googleGrounded,
            }),
          };
        }
      }
    }
  }

  return { text: null, providerUsed: null, modelLabel: null };
}

async function callStructuredJson<T>(
  systemPrompt: string,
  userPrompt: string,
  timeoutMs = 10_000,
  _trace?: LlmTraceContext,
  options?: { tier?: "fast" | "reply"; modelChoice?: ResearchModelChoice }
): Promise<{ data: T; provider: ResearchModelProvider; modelLabel: string | null } | null> {
  const res = await generateResearchTextWithModelChoice({
    modelChoice: options?.modelChoice ?? "auto",
    system: systemPrompt,
    userPrompt,
    timeoutMs,
    tier: options?.tier ?? "fast",
    jsonMode: true,
  });
  const parsed = parseJsonFromModelText<T>(res.text);
  if (parsed && res.providerUsed) {
    return {
      data: parsed,
      provider: res.providerUsed,
      modelLabel: res.modelLabel,
    };
  }
  return null;
}

export interface ResearchPipelineDiagnostics {
  rawSearchHits: number;
  keptSources: number;
  droppedSources: number;
  personalSite: string | null;
  companyDomain: string | null;
  emailsFound: number;
  durationMs: number;
}

export interface DisambiguationCandidatesResult {
  candidates: ResearchCandidateOption[];
}

export async function runLeadResearchWaterfall(params: {
  input: ResearchInput;
  onStep?: (step: ResearchTraceStep) => void;
  trace?: LlmTraceContext;
}): Promise<{
  ambiguous: boolean;
  clarifyingQuestion: string | null;
  dossier: LeadDossier | null;
  assistantMessage: string;
  modelUsedLabel?: string | null;
  steps: ResearchTraceStep[];
  diagnostics?: ResearchPipelineDiagnostics;
  inferredCompanyName?: string | null;
  disambiguationCandidates?: ResearchCandidateOption[];
}> {
  const { input, onStep, trace } = params;
  const startedAt = Date.now();
  const hints = parseEntityHints(input.prompt, input.leadContext);
  const promptExplicitlyNamedCompany = Boolean(
    hints.companyHint &&
      input.prompt.toLowerCase().includes(hints.companyHint.toLowerCase())
  );
  const companyWasInferredInitially =
    input.companyWasInferred === true || !promptExplicitlyNamedCompany;
  const selectedCand = input.selectedCandidate ?? null;
  if (selectedCand) {
    if (!hints.nameHint && selectedCand.fullName) {
      hints.nameHint = selectedCand.fullName.trim();
    }
    const candSafeCompany =
      sanitizeCompanyNameForEmployer(
        selectedCand.companyName,
        selectedCand.headline
      ) || extractCompanyFromHeadline(selectedCand.headline);
    if (!hints.companyHint && candSafeCompany) {
      hints.companyHint = candSafeCompany;
    }
    if (
      !hints.domain &&
      selectedCand.companyDomain &&
      !isSocialPlatformDomain(selectedCand.companyDomain) &&
      !isMarketplaceOrPlatformDomain(selectedCand.companyDomain) &&
      !isLikelyDirectoryOrListingUrl(selectedCand.profileUrl ?? null)
    ) {
      hints.domain = selectedCand.companyDomain.trim().toLowerCase();
    }
    if (
      !hints.linkedinUrl &&
      selectedCand.profileUrl &&
      /linkedin\.com\/in\//i.test(selectedCand.profileUrl)
    ) {
      const slug = extractLinkedInSlug(selectedCand.profileUrl);
      if (slug) {
        hints.linkedinUrl = `https://www.linkedin.com/in/${slug}`;
      }
    }
  }

  // Recognize marketplace/creator platform hints (e.g., "Gulfam Jokhio, Fiverr")
  // NEVER blindly lock Fiverr/Upwork/YouTube as the person's employer or email domain!
  const platformContextHint =
    hints.companyHint && isMarketplaceOrPlatformName(hints.companyHint)
      ? hints.companyHint.trim()
      : hints.domain && isMarketplaceOrPlatformDomain(hints.domain)
        ? hints.domain.trim()
        : null;
  const nonPlatformCompanyHint =
    hints.companyHint && !isMarketplaceOrPlatformName(hints.companyHint)
      ? hints.companyHint
      : null;
  const nonPlatformDomainHint =
    hints.domain && !isMarketplaceOrPlatformDomain(hints.domain)
      ? hints.domain
      : null;

  let relationshipType: RelationshipType | null = null;
  let alternateNames: string[] = [];
  let skillsOrTools: string[] = [];
  let bookingUrl: string | null = null;
  const parsedInputName = normalizePersonSearchName(
    hints.nameHint || selectedCand?.fullName || ""
  );
  const nicknameHint = hints.nickname || parsedInputName.nickname || null;
  const credentialHints =
    hints.credentials && hints.credentials.length > 0
      ? hints.credentials
      : parsedInputName.credentials;
  if (parsedInputName.cleanFullName) {
    hints.nameHint = parsedInputName.cleanFullName;
  }
  if (nicknameHint && !alternateNames.includes(nicknameHint)) {
    alternateNames.push(nicknameHint);
  }
  let podcastDiscovered = false;
  const steps: ResearchTraceStep[] = [];

  const emitStep = (step: ResearchTraceStep) => {
    const idx = steps.findIndex((s) => s.id === step.id);
    if (idx >= 0) {
      steps[idx] = step;
    } else {
      steps.push(step);
    }
    onStep?.(step);
  };

  if (hints.ambiguousPrompt) {
    return {
      ambiguous: true,
      clarifyingQuestion: hints.clarifyingQuestion,
      dossier: null,
      assistantMessage:
        hints.clarifyingQuestion ??
        "Share a full name + company, a LinkedIn /in/ URL, an @handle, or a domain to start.",
      steps: [],
    };
  }

  const cacheKey = buildDossierCacheKey(hints, input.leadContext?.author);
  const handoffAuthor = input.leadContext
    ? extractAuthorFromLeadContext(input.leadContext)
    : null;
  let externalDiscoveryCalls = 0;

  let fullName: string | null = hints.nameHint || handoffAuthor?.fullName || null;
  let headline: string | null = input.leadContext?.authorHeadline ?? null;
  let companyName: string | null = sanitizeCompanyNameForEmployer(
    hints.companyHint,
    headline
  );
  let seedCompanyNameForGuard: string | null = companyName;
  const isAllowedEmployerDomain = (
    candidate: string | null | undefined,
    employerNameOverride?: string | null,
    sourceUrl?: string | null
  ): string | null => {
    const employerNameForCheck =
      employerNameOverride ??
      seedCompanyNameForGuard ??
      companyName ??
      null;
    return normalizeEmployerDomain(candidate, employerNameForCheck, {
      confirmedEmployee: relationshipType === "employee",
      sourceUrl,
    });
  };
  let companyDomain: string | null = isAllowedEmployerDomain(
    hints.domain,
    hints.companyHint,
    null
  );
  let location: string | null = null;
  let githubAvatarUrl: string | null = null;
  let phone: string | null = null;

  const companySocials: CompanySocials = {};
  const assignCompanySocial = (
    key: keyof CompanySocials,
    url: string | null | undefined
  ) => {
    if (!url || companySocials[key]) return;
    companySocials[key] = url;
  };

  let socials: LeadSocials = {
    ...(hints.linkedinUrl ? { linkedin: hints.linkedinUrl } : {}),
    ...(hints.xHandle ? { x: `https://x.com/${hints.xHandle}` } : {}),
    ...(hints.githubUsername
      ? { github: `https://github.com/${hints.githubUsername}` }
      : {}),
    ...(hints.redditHandle
      ? { reddit: `https://www.reddit.com/user/${hints.redditHandle}` }
      : {}),
    ...(hints.websiteUrl ? { website: hints.websiteUrl } : {}),
  };

  const collectedEmails: DiscoveredEmail[] = [];
  if (hints.explicitEmail && !isPlaceholderOrJunkEmail(hints.explicitEmail)) {
    collectedEmails.push({
      email: hints.explicitEmail,
      status: "public",
      source: "Provided input",
      sourceUrl: null,
      isGeneric: isGenericRoleEmail(hints.explicitEmail),
    });
  }

  const recentSignals: LeadDossier["recentSignals"] = [];
  const seedTopic = input.leadContext?.title
    ? extractCleanTopicFromTitle(input.leadContext.title)
    : null;
  if (seedTopic) {
    recentSignals.push({
      text: seedTopic.slice(0, 180),
      url: input.leadContext?.url ?? null,
      source: input.leadContext?.community || "Buyer discussion",
    });
  }

  const citations: ResearchSourceCitation[] = [];
  if (input.leadContext?.url) {
    addCitation(citations, {
      title: input.leadContext.title || "Source thread",
      url: input.leadContext.url,
      kind: "web",
    });
  }

  // ── Phase 1A: Exact Anchor Lock ──────────────────────────────────────────
  const initialPlatforms: ResearchTracePlatform[] = [
    { id: "google", label: "Google", state: "scanning" },
    { id: "linkedin", label: "LinkedIn", state: "scanning" },
    ...(platformContextHint?.toLowerCase().includes("fiverr")
      ? [{ id: "fiverr" as const, label: "Fiverr", state: "scanning" as const }]
      : []),
    ...(platformContextHint?.toLowerCase().includes("upwork")
      ? [{ id: "upwork" as const, label: "Upwork", state: "scanning" as const }]
      : []),
    { id: "x", label: "X", state: "scanning" },
    { id: "github", label: "GitHub", state: "scanning" },
  ];

  emitStep({
    id: "profiles",
    label: "Checking public profiles",
    status: "running",
    detail: hints.linkedinUrl
      ? `Locking ${extractLinkedInSlug(hints.linkedinUrl) || "LinkedIn"} anchor`
      : undefined,
    platforms: initialPlatforms,
  });

  const explicitUserLinkedIn =
    Boolean(input.prompt && /linkedin\.com\/in\//i.test(input.prompt)) ||
    Boolean(
      input.leadContext?.url && /linkedin\.com\/in\//i.test(input.leadContext.url)
    ) ||
    Boolean(
      input.selectedCandidate?.profileUrl &&
        /linkedin\.com\/in\//i.test(input.selectedCandidate.profileUrl)
    );
  const expectedLinkedInSlug = extractLinkedInSlug(hints.linkedinUrl);
  let githubContext: {
    username: string;
    bio: string | null;
    topRepos: Array<{ name: string; description: string | null; stars: number }>;
  } | null = null;
  let websiteSnapshot: string | null = null;

  const rawSeedCompany =
    nonPlatformCompanyHint ||
    (selectedCand?.companyName &&
    !isMarketplaceOrPlatformName(selectedCand.companyName)
      ? selectedCand.companyName
      : null) ||
    extractCompanyFromHeadline(selectedCand?.headline || headline);
  const seedCompanyName =
    rawSeedCompany && !isMarketplaceOrPlatformName(rawSeedCompany)
      ? sanitizeCompanyNameForEmployer(
          rawSeedCompany,
          selectedCand?.headline || headline
        )
      : null;
  seedCompanyNameForGuard = seedCompanyName ?? seedCompanyNameForGuard;
  const seedHeadline = selectedCand?.headline?.trim() || null;

  const anchor: AnchorIdentity = {
    linkedinUrl: explicitUserLinkedIn ? hints.linkedinUrl : null,
    linkedinSlug: explicitUserLinkedIn ? expectedLinkedInSlug : null,
    xHandle: hints.xHandle,
    githubUsername: hints.githubUsername,
    fullName:
      hints.nameHint ||
      selectedCand?.fullName ||
      handoffAuthor?.fullName ||
      null,
    headline: seedHeadline,
    companyName: seedCompanyName,
    companyAliases: buildCompanyAliases(
      seedCompanyName,
      seedHeadline,
      null
    ),
    companyDomain: nonPlatformDomainHint
      ? isAllowedEmployerDomain(nonPlatformDomainHint, seedCompanyName, null)
      : null,
    location: null,
    isLocked: Boolean(
      (explicitUserLinkedIn && expectedLinkedInSlug) ||
        hints.xHandle ||
        hints.githubUsername ||
        (selectedCand && (seedCompanyName || nonPlatformDomainHint))
    ),
    companyInferred:
      companyWasInferredInitially &&
      Boolean(seedCompanyName) &&
      !promptExplicitlyNamedCompany,
  };

  if (!explicitUserLinkedIn && hints.linkedinUrl) {
    // Derived candidate from a /posts/ URL — clear until verified in Stage 1A/1B
    delete socials.linkedin;
  }

  const lockAnchorFields = (next: {
    fullName?: string | null;
    headline?: string | null;
    companyName?: string | null;
    companyAliases?: string[];
    companyDomain?: string | null;
    location?: string | null;
  }) => {
    const safeNextCompany = sanitizeCompanyNameForEmployer(
      next.companyName,
      next.headline ?? anchor.headline ?? headline
    );
    const safeNextDomain = isAllowedEmployerDomain(next.companyDomain);
    if (next.fullName && !anchor.fullName) anchor.fullName = next.fullName;
    if (next.headline && !anchor.headline) anchor.headline = next.headline;
    if (safeNextCompany && !anchor.companyName) {
      anchor.companyName = safeNextCompany;
      anchor.companyInferred = companyWasInferredInitially && !promptExplicitlyNamedCompany;
    }
    if (safeNextDomain && !anchor.companyDomain) {
      anchor.companyDomain = safeNextDomain;
    }
    if (next.location && !anchor.location) anchor.location = next.location;
    const mergedAliases = new Set([
      ...anchor.companyAliases,
      ...(next.companyAliases ?? []).filter(
        (alias) =>
          !sanitizeCompanyNameForEmployer(alias, next.headline ?? headline)
            ? false
            : true
      ),
      ...buildCompanyAliases(safeNextCompany, next.headline, null),
    ]);
    anchor.companyAliases = [...mergedAliases];
    if (anchor.companyAliases.length > 0 || anchor.headline || anchor.linkedinSlug) {
      anchor.isLocked = true;
    }
  };

  // Phase 1A: Exact anchor resolvers ONLY (NEVER bare person name!)
  const anchorExactSerperQuery = expectedLinkedInSlug
    ? `"linkedin.com/in/${expectedLinkedInSlug}"`
    : hints.xHandle
      ? `"@${hints.xHandle}" OR "x.com/${hints.xHandle}"`
      : hints.githubUsername
        ? `"github.com/${hints.githubUsername}"`
        : "";

  // Also launch Gemini Native Google Search Grounding in parallel with Phase 1A/1B!
  const groundingQuery = [
    anchor.fullName || hints.nameHint || input.prompt,
    platformContextHint || anchor.companyName || anchor.companyDomain || "",
  ]
    .filter(Boolean)
    .join(" ")
    .trim();
  const groundingPromise = groundingQuery
    ? withTimeout(
        searchPersonWithGoogleGrounding(
          groundingQuery,
          platformContextHint
            ? `Check carefully whether this person is a freelancer/seller/creator on ${platformContextHint} vs an internal employee.`
            : anchor.headline || null
        ),
        6_000,
        null
      )
    : Promise.resolve(null);

  const [liSettled, xSettled, ghSettled, anchorSerperSettled] =
    await Promise.allSettled([
      hints.linkedinUrl
        ? (() => {
            externalDiscoveryCalls += 1;
            return withTimeout(fetchLinkedInProfile(hints.linkedinUrl), 5_500, null);
          })()
        : Promise.resolve(null),
      hints.xHandle
        ? (() => {
            externalDiscoveryCalls += 1;
            return withTimeout(fetchXUserProfile(hints.xHandle), 5_000, null);
          })()
        : Promise.resolve(null),
      hints.githubUsername
        ? (() => {
            externalDiscoveryCalls += 1;
            return withTimeout(fetchGitHubProfile(hints.githubUsername), 5_000, null);
          })()
        : Promise.resolve(null),
      anchorExactSerperQuery
        ? (() => {
            externalDiscoveryCalls += 1;
            return withTimeout(searchPersonSerperXRay(anchorExactSerperQuery), 5_000, null);
          })()
        : Promise.resolve(null),
    ]);

  const liRes = liSettled.status === "fulfilled" ? liSettled.value : null;
  const xRes = xSettled.status === "fulfilled" ? xSettled.value : null;
  const ghRes = ghSettled.status === "fulfilled" ? ghSettled.value : null;
  const anchorSerperRes =
    anchorSerperSettled.status === "fulfilled" ? anchorSerperSettled.value : null;

  if (liRes) {
    fullName = fullName || liRes.fullName;
    headline = liRes.headline || headline;
    companyName = companyName || liRes.companyName;
    companyDomain = companyDomain || liRes.companyDomain;
    location = location || liRes.location;
    githubAvatarUrl = githubAvatarUrl || null;
    socials = mergeLeadSocials(socials, liRes.socials);
    collectedEmails.push(...liRes.emails);
    recentSignals.push(...liRes.recentSignals);
    lockAnchorFields({
      fullName: liRes.fullName,
      headline: liRes.headline,
      companyName: liRes.companyName,
      companyDomain: liRes.companyDomain,
      location: liRes.location,
    });
    addCitation(citations, {
      title: `${liRes.fullName || "LinkedIn"} profile`,
      url: liRes.sourceUrl,
      kind: "linkedin",
    });
  }

  if (anchorSerperRes && expectedLinkedInSlug) {
    for (const hit of anchorSerperRes.hits) {
      const extracted = extractLinkedInAnchorFromSerperResult(
        hit,
        expectedLinkedInSlug
      );
      if (!extracted) continue;
      if (extracted.isPost && extracted.signalText) {
        recentSignals.push({
          text: extracted.signalText,
          url: extracted.sourceUrl,
          source: "LinkedIn",
        });
        addCitation(citations, {
          title: hit.title.slice(0, 90),
          url: extracted.sourceUrl,
          kind: "linkedin",
        });
      } else {
        fullName = fullName || extracted.fullName;
        headline = headline || extracted.headline;
        companyName = companyName || extracted.companyName;
        location = location || extracted.location;
        lockAnchorFields({
          fullName: extracted.fullName,
          headline: extracted.headline,
          companyName: extracted.companyName,
          companyAliases: extracted.companyAliases,
          location: extracted.location,
        });
        addCitation(citations, {
          title: `${extracted.fullName || "LinkedIn"} profile`,
          url: extracted.sourceUrl,
          kind: "linkedin",
        });
      }
    }
  }

  if (xRes) {
    if (!fullName && xRes.fullName && isPlausiblePersonName(xRes.fullName)) {
      fullName = xRes.fullName;
    }
    if (!headline && xRes.bio && !looksLikePromotionalHeadline(xRes.bio)) {
      headline = truncateHeadlineWords(xRes.bio, 140);
    }
    location = location || xRes.location;
    companyDomain = companyDomain || xRes.companyDomain;
    
    socials = mergeLeadSocials(socials, {
      x: xRes.profileUrl,
      ...(xRes.websiteUrl ? { website: xRes.websiteUrl } : {}),
    });
    collectedEmails.push(...xRes.emails);
    lockAnchorFields({
      fullName: xRes.fullName && isPlausiblePersonName(xRes.fullName) ? xRes.fullName : null,
      headline: xRes.bio ? xRes.bio.slice(0, 120) : null,
      companyDomain: xRes.companyDomain,
      location: xRes.location,
    });
    addCitation(citations, {
      title: `@${xRes.handle} on X`,
      url: xRes.profileUrl,
      kind: "x",
    });
  }

  if (ghRes) {
    if (!fullName && ghRes.fullName && isPlausiblePersonName(ghRes.fullName)) {
      fullName = ghRes.fullName;
    }
    if (!headline && ghRes.bio && !looksLikePromotionalHeadline(ghRes.bio)) {
      headline = truncateHeadlineWords(ghRes.bio, 140);
    }
    companyName = companyName || ghRes.companyName;
    companyDomain = companyDomain || ghRes.companyDomain;
    location = location || ghRes.location;
    githubAvatarUrl = githubAvatarUrl || ghRes.avatarUrl || null;
    socials = mergeLeadSocials(socials, {
      github: ghRes.profileUrl,
      ...(ghRes.xHandle ? { x: `https://x.com/${ghRes.xHandle}` } : {}),
      ...(ghRes.websiteUrl ? { website: ghRes.websiteUrl } : {}),
    });
    collectedEmails.push(...ghRes.emails);
    githubContext = {
      username: ghRes.username,
      bio: ghRes.bio,
      topRepos: ghRes.topRepos,
    };
    lockAnchorFields({
      fullName: ghRes.fullName && isPlausiblePersonName(ghRes.fullName) ? ghRes.fullName : null,
      companyName: ghRes.companyName,
      companyDomain: ghRes.companyDomain,
      location: ghRes.location,
    });
    addCitation(citations, {
      title: `${ghRes.username} on GitHub`,
      url: ghRes.profileUrl,
      kind: "github",
    });
  }

  // Extract company name from LinkedIn/profile headline if still missing after Phase 1A
  // (handles comma/pipe/dash headlines like "Founder, OneUpAI | Concierge Video")
  if (!anchor.companyName && (anchor.headline || headline)) {
    const inferredCompany = extractCompanyFromHeadline(
      anchor.headline || headline
    );
    if (inferredCompany) {
      companyName = companyName || inferredCompany;
      lockAnchorFields({ companyName: inferredCompany });
    }
  }

  // Emit locked anchor feedback right away
  if (anchor.fullName && anchor.headline) {
    emitStep({
      id: "profiles",
      label: "Checking public profiles",
      status: "running",
      detail: `Locked ${anchor.fullName} · ${anchor.headline.slice(0, 40)}`,
    });
  }

  // ── Phase 1B: Strictly Anchored Cross-Platform Discovery ─────────────────
  const anchorRoleKeyword = extractRoleKeyword(anchor.headline);
  const anchorOrgTerms = anchor.companyAliases
    .filter((a) => a.length >= 2)
    .slice(0, 2)
    .map((a) => `"${a}"`);
  if (anchorRoleKeyword && anchorOrgTerms.length === 0) {
    anchorOrgTerms.push(`"${anchorRoleKeyword}"`);
  }

  const nameCompanyPair =
    !expectedLinkedInSlug && (anchor.fullName || hints.nameHint) && (anchor.companyName || hints.companyHint)
      ? buildNameCompanySerperQueries(
          anchor.fullName || hints.nameHint!,
          anchor.companyName || hints.companyHint!
        )
      : null;

  const exactNameQuery =
    (anchor.fullName || hints.nameHint) &&
    (anchor.companyName || hints.companyHint)
      ? `"${anchor.fullName || hints.nameHint}"`
      : "";

  const anchoredSerperQuery = (() => {
    if (anchor.fullName && anchorOrgTerms.length > 0 && expectedLinkedInSlug) {
      return `"${anchor.fullName}" (${anchorOrgTerms.join(" OR ")}) (site:x.com OR site:github.com OR email OR interview OR podcast)`;
    }
    if (nameCompanyPair) {
      return nameCompanyPair.naturalQuery;
    }
    if (hints.redditHandle) {
      return `"u/${hints.redditHandle}" OR "${hints.redditHandle}" (site:github.com OR site:x.com OR site:linkedin.com/in)`;
    }
    if ((fullName || hints.nameHint) && !anchor.companyName && !companyDomain) {
      const targetPerson = fullName || hints.nameHint!;
      const topicHint = handoffAuthor?.cleanTopic
        ? handoffAuthor.cleanTopic.split(/\s+/).slice(0, 4).join(" ")
        : "";
      return topicHint
        ? `"${targetPerson}" ${topicHint} linkedin OR portfolio OR website`
        : `"${targetPerson}" linkedin OR portfolio OR website`;
    }
    if (hints.domain) {
      return `site:${hints.domain} (founder OR ceo OR team OR contact OR about)`;
    }
    return expectedLinkedInSlug ? "" : cleanQueryForSearch(hints.rawPrompt);
  })();

  const anchoredExaQuery =
    anchor.fullName && anchor.companyName
      ? `${anchor.fullName} ${anchor.companyName} ${anchorRoleKeyword || ""}`.trim()
      : hints.nameHint || hints.companyHint || hints.xHandle || hints.domain
        ? [
            hints.nameHint,
            hints.companyHint || hints.domain,
            hints.xHandle ? `@${hints.xHandle}` : "",
          ]
            .filter(Boolean)
            .join(" ")
        : "";

  const shouldResolveCompanyDomain =
    !companyDomain &&
    Boolean(anchor.companyName) &&
    !isMarketplaceOrPlatformName(anchor.companyName);
  const exactPairSerperQuery = nameCompanyPair
    ? nameCompanyPair.variantQuery
    : platformContextHint && (fullName || hints.nameHint)
      ? `${fullName || hints.nameHint} ${platformContextHint}`
      : !anchor.companyName && !companyDomain && (fullName || hints.nameHint)
        ? `"${fullName || hints.nameHint}" site:linkedin.com/in`
        : !expectedLinkedInSlug && anchor.fullName && anchor.companyName
          ? `"${anchor.fullName}" "${anchor.companyName}"`
          : "";

  // Reuse prefetched bare-name SERP hits when available so we skip redundant Serper queries (saves 6–10s!)
  const prefetchedSerperRes =
    input.prefetchedSerpHits && input.prefetchedSerpHits.length > 0
      ? buildSerperXRayResultFromHits(input.prefetchedSerpHits)
      : null;
  const hasPrefetchedSerpHits = Boolean(
    prefetchedSerperRes && prefetchedSerperRes.hits.length > 0
  );

  // When searching a freelancer/creator platform hint (e.g. "Gulfam Jokhio, Fiverr"),
  // also run a bare-name query so Facebook, YouTube, LinkedIn, and Fiverr all surface!
  const barePlatformSocialQuery =
    platformContextHint && (fullName || hints.nameHint)
      ? `${fullName || hints.nameHint}`
      : "";

  const shouldRunAnchoredSerper = Boolean(
    anchoredSerperQuery &&
      externalDiscoveryCalls < 6 &&
      (!hasPrefetchedSerpHits || expectedLinkedInSlug)
  );
  const shouldRunExactPairSerper = Boolean(
    exactPairSerperQuery &&
      externalDiscoveryCalls < 6 &&
      !hasPrefetchedSerpHits
  );
  const shouldRunBarePlatformSerper = Boolean(
    barePlatformSocialQuery && !hasPrefetchedSerpHits
  );

  const shouldRunExactNameSerper = Boolean(
    exactNameQuery && externalDiscoveryCalls < 6 && !hasPrefetchedSerpHits
  );

  const [
    serper1Settled,
    exactPairSettled,
    exactNameSettled,
    exaSettled,
    resolvedCompanySettled,
    groundingSettled,
    barePlatformSettled,
  ] = await Promise.allSettled([
    shouldRunAnchoredSerper
      ? (() => {
          externalDiscoveryCalls += 1;
          return withTimeout(searchPersonSerperXRay(anchoredSerperQuery), 5_000, null);
        })()
      : Promise.resolve(null),
    shouldRunExactPairSerper
      ? (() => {
          externalDiscoveryCalls += 1;
          return withTimeout(searchPersonSerperXRay(exactPairSerperQuery), 5_000, null);
        })()
      : Promise.resolve(null),
    shouldRunExactNameSerper
      ? (() => {
          externalDiscoveryCalls += 1;
          return withTimeout(searchPersonSerperXRay(exactNameQuery), 5_000, null);
        })()
      : Promise.resolve(null),
    process.env.EXA_API_KEY?.trim() &&
    anchoredExaQuery &&
    externalDiscoveryCalls < 6
      ? (() => {
          externalDiscoveryCalls += 1;
          return withTimeout(
            searchPeopleExa(anchoredExaQuery, [
              ...new Set(
                [
                  anchor.fullName ?? "",
                  hints.nameHint ?? "",
                  handoffAuthor?.fullName ?? "",
                ].filter(Boolean)
              ),
            ]),
            5_000,
            null
          );
        })()
      : Promise.resolve(null),
    shouldResolveCompanyDomain && anchor.companyName
      ? withTimeout(resolveCompanyIntelViaSerper(anchor.companyName), 4_500, null)
      : Promise.resolve(null),
    groundingPromise,
    shouldRunBarePlatformSerper
      ? withTimeout(searchPersonSerperXRay(barePlatformSocialQuery), 5_000, null)
      : Promise.resolve(null),
  ]);

  const serper1Res =
    serper1Settled.status === "fulfilled" ? serper1Settled.value : null;
  const exactPairRes =
    exactPairSettled.status === "fulfilled" ? exactPairSettled.value : null;
  const exactNameRes =
    exactNameSettled.status === "fulfilled" ? exactNameSettled.value : null;
  const exaRes = exaSettled.status === "fulfilled" ? exaSettled.value : null;
  const resolvedCompanyIntel =
    resolvedCompanySettled.status === "fulfilled"
      ? resolvedCompanySettled.value
      : null;
  const groundingRes =
    groundingSettled.status === "fulfilled" ? groundingSettled.value : null;
  const barePlatformRes =
    barePlatformSettled.status === "fulfilled" ? barePlatformSettled.value : null;

  if (resolvedCompanyIntel) {
    if (!companyDomain && resolvedCompanyIntel.domain) {
      const safeResolvedDom = isAllowedEmployerDomain(
        resolvedCompanyIntel.domain,
        anchor.companyName ?? companyName,
        null
      );
      if (safeResolvedDom) {
        companyDomain = safeResolvedDom;
        lockAnchorFields({ companyDomain: safeResolvedDom });
      }
    }
    if (resolvedCompanyIntel.emails.length > 0) {
      collectedEmails.push(...resolvedCompanyIntel.emails);
    }
    if (!phone && resolvedCompanyIntel.phones[0]) {
      phone = resolvedCompanyIntel.phones[0];
    }
    if (companyDomain) {
      for (const hit of resolvedCompanyIntel.hits.slice(0, 2)) {
        if (hit.link.toLowerCase().includes(companyDomain.toLowerCase())) {
          addCitation(citations, {
            title: hit.title.slice(0, 90),
            url: hit.link,
            kind: "website",
          });
        }
      }
    }
  }

  // Fallback direct brand-domain probe (max 2 DNS MX checks) when Serper missed company domain,
  // including when every candidate URL found so far was a directory/job-board/org-chart profile.
  if (!companyDomain && anchor.companyName) {
    try {
      const hintsText = [
        ...(prefetchedSerperRes?.hits ?? []).map((h) => `${h.title} ${h.snippet} ${h.link}`),
        ...(serper1Res?.hits ?? []).map((h) => `${h.title} ${h.snippet} ${h.link}`),
        ...(exactPairRes?.hits ?? []).map((h) => `${h.title} ${h.snippet} ${h.link}`),
        ...(exactNameRes?.hits ?? []).map((h) => `${h.title} ${h.snippet} ${h.link}`),
        ...(resolvedCompanyIntel?.hits ?? []).map((h) => `${h.title} ${h.snippet} ${h.link}`),
      ].join(" ");
      const probed = await probeDirectCompanyDomain(anchor.companyName, {
        hintsText,
      });
      if (probed) {
        const safeProbed = isAllowedEmployerDomain(
          probed,
          anchor.companyName ?? companyName,
          null
        );
        if (safeProbed) {
          companyDomain = safeProbed;
          lockAnchorFields({ companyDomain: safeProbed });
        }
      }
    } catch {
      // Non-fatal domain probe error; keep waterfall moving
    }
  }

  // Strictly gate every Exa hit against AnchorIdentity
  if (exaRes) {
    const exaTargetNames = [
      ...new Set(
        [fullName ?? "", anchor.fullName ?? "", hints.nameHint ?? ""].filter(Boolean)
      ),
    ];
    for (const match of exaRes.matches) {
      if (
        !isCandidateSourceConsistentWithAnchor(
          { url: match.url, title: match.title, snippet: match.highlightText },
          anchor
        )
      ) {
        continue;
      }
      const mentionsTarget =
        exaTargetNames.length === 0 ||
        matchesTargetPersonName(
          `${match.title} ${match.url} ${match.highlightText}`,
          exaTargetNames
        );
      const mentionsEmployer = companyName
        ? matchesTargetPersonName(
            `${match.title} ${match.url} ${match.highlightText}`,
            [companyName]
          )
        : false;
      if (!mentionsTarget && !mentionsEmployer) continue;
      addCitation(citations, {
        title: match.title.slice(0, 90),
        url: match.url,
        kind: match.url.includes("linkedin.com")
          ? "linkedin"
          : match.url.includes("x.com") || match.url.includes("twitter.com")
            ? "x"
            : match.url.includes("github.com")
              ? "github"
              : "web",
      });
    }
    for (const [key, val] of Object.entries(exaRes.socials)) {
      if (!val) continue;
      if (!isCandidateSourceConsistentWithAnchor({ url: val }, anchor)) continue;
      if (
        exaTargetNames.length > 0 &&
        !matchesTargetPersonName(val, exaTargetNames)
      ) {
        continue;
      }
      socials = mergeLeadSocials(socials, { [key]: val });
    }
    for (const email of exaRes.emails) {
      if (!email.sourceUrl) continue;
      if (!isCandidateSourceConsistentWithAnchor({ url: email.sourceUrl }, anchor)) continue;
      if (
        exaTargetNames.length > 0 &&
        !matchesTargetPersonName(
          `${email.email} ${email.sourceUrl}`,
          exaTargetNames
        )
      ) {
        continue;
      }
      collectedEmails.push(email);
    }
    if (!fullName && exaRes.matches[0]?.title) {
      const candidateName = exaRes.matches[0].title.split(/[|\-–(]/)[0]?.trim() ?? "";
      if (isPlausiblePersonName(candidateName)) {
        fullName = candidateName;
      }
    }
  }

  // When a raw non-platform name+company query arrived, keep anchor locked so unrelated fuzzy SERP pages NEVER slip through.
  if (nonPlatformCompanyHint) {
    anchor.isLocked = true;
  }

  // Strictly gate every Serper Phase 1B & exact-pair hit against AnchorIdentity
  const rawPromptNoiseTokens = hints.rawPrompt
    .toLowerCase()
    .replace(
      /\b(?:research|find|lookup|look\s+up|tell\s+me\s+about|email|contact|founder|ceo|at|from|of|the|and|for|with)\b/g,
      " "
    )
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 4);
  const discoveredPersonalSiteUrls: string[] = [];
  const allSerperResults = [
    exactPairRes,
    exactNameRes,
    serper1Res,
    prefetchedSerperRes,
    barePlatformRes,
  ].filter((r): r is NonNullable<typeof r> => Boolean(r));
  const targetNamesForHitGate = () => {
    const employerGuarded =
      companyName && !isMarketplaceOrPlatformName(companyName)
        ? companyName
        : anchor.companyName && !isMarketplaceOrPlatformName(anchor.companyName)
          ? anchor.companyName
          : null;
    return [
      ...new Set(
        [
          fullName ?? "",
          anchor.fullName ?? "",
          hints.nameHint ?? "",
          handoffAuthor?.fullName ?? "",
          employerGuarded ?? "",
        ].filter(Boolean)
      ),
    ];
  };
  const isHitRelevantToTarget = (hit: {
    title: string;
    link: string;
    snippet: string;
  }): boolean => {
    const names = targetNamesForHitGate();
    if (names.length === 0) return true;
    if (matchesTargetPersonName(`${hit.title} ${hit.link} ${hit.snippet}`, names)) {
      return true;
    }
    const employer =
      companyName && !isMarketplaceOrPlatformName(companyName)
        ? companyName
        : anchor.companyName && !isMarketplaceOrPlatformName(anchor.companyName)
          ? anchor.companyName
          : null;
    if (employer && matchesTargetPersonName(`${hit.title} ${hit.link}`, [employer])) {
      return true;
    }
    return false;
  };
  const explicitOrgContextTerms = [
    nonPlatformCompanyHint,
    nonPlatformDomainHint,
    hints.companyHint && !isMarketplaceOrPlatformName(hints.companyHint)
      ? hints.companyHint
      : null,
  ]
    .filter((t): t is string => Boolean(t && t.trim().length >= 2))
    .map((t) => t.trim().toLowerCase());
  const hasExplicitOrgContext =
    explicitOrgContextTerms.length > 0 &&
    (promptExplicitlyNamedCompany ||
      Boolean(hints.companyHint && !isMarketplaceOrPlatformName(hints.companyHint)) ||
      Boolean(nonPlatformDomainHint));
  const textMentionsExplicitOrg = (text: string): boolean => {
    if (!hasExplicitOrgContext) return true;
    const hay = (text ?? "").toLowerCase();
    if (!hay) return false;
    for (const term of explicitOrgContextTerms) {
      const clean = term.replace(/^https?:\/\//, "").replace(/^www\./, "");
      const compactHay = hay.replace(/[^a-z0-9]/g, "");
      const compactTerm = clean.replace(/[^a-z0-9]/g, "");
      if (hay.includes(clean)) return true;
      if (compactTerm.length >= 3 && compactHay.includes(compactTerm)) return true;
    }
    return false;
  };
  const allowedContextHandles = new Set<string>();
  if (expectedLinkedInSlug) allowedContextHandles.add(`linkedin:${expectedLinkedInSlug}`);
  if (hints.xHandle) allowedContextHandles.add(`x:${hints.xHandle.toLowerCase()}`);
  if (hints.githubUsername) allowedContextHandles.add(`github:${hints.githubUsername.toLowerCase()}`);
  const seenHitUrls = new Set<string>();

  for (const resBundle of allSerperResults) {
    for (const hit of resBundle.hits) {
      if (seenHitUrls.has(hit.link)) continue;
      seenHitUrls.add(hit.link);
      if (
        !isCandidateSourceConsistentWithAnchor(
          { url: hit.link, title: hit.title, snippet: hit.snippet },
          anchor
        )
      ) {
        continue;
      }
      if (!isHitRelevantToTarget(hit)) {
        continue;
      }
      if (hasExplicitOrgContext) {
        const hitText = `${hit.title} ${hit.snippet} ${hit.link}`;
        const hitHandleKey = hit.link.includes("linkedin.com/in/")
          ? `linkedin:${extractLinkedInSlug(hit.link) ?? ""}`
          : (hit.link.match(/(?:x|twitter)\.com\/([a-zA-Z0-9_]{2,30})/i)?.[1]
              ? `x:${(hit.link.match(/(?:x|twitter)\.com\/([a-zA-Z0-9_]{2,30})/i)?.[1] ?? "").toLowerCase()}`
              : hit.link.match(/github\.com\/([a-zA-Z0-9-]{1,39})/i)?.[1]
                ? `github:${(hit.link.match(/github\.com\/([a-zA-Z0-9-]{1,39})/i)?.[1] ?? "").toLowerCase()}`
                : "");
        const handleAllowed = Boolean(hitHandleKey && allowedContextHandles.has(hitHandleKey));
        const isCompanyOwnDomain = explicitOrgContextTerms.some((term) => {
          const clean = term.replace(/^https?:\/\//, "").replace(/^www\./, "");
          return clean.includes(".") && hit.link.toLowerCase().includes(clean);
        });
        if (
          !handleAllowed &&
          !isCompanyOwnDomain &&
          !textMentionsExplicitOrg(hitText)
        ) {
          continue;
        }
      }
      // Embedded-domain directory report (e.g. inite.ai/en/atlas/botraai.com/visibility):
      // never treat the directory as company website; extract embedded employer domain.
      const embeddedHitDomain = extractEmbeddedDomainFromUrl(hit.link);
      if (embeddedHitDomain && !companyDomain) {
        const safeEmbedded = isAllowedEmployerDomain(
          embeddedHitDomain,
          companyName ?? nonPlatformCompanyHint,
          hit.link
        );
        if (safeEmbedded) {
          companyDomain = safeEmbedded;
          anchor.companyDomain = safeEmbedded;
        }
      }
      // Extra strict guard when no LinkedIn/X/GitHub/company anchor matched yet:
      // require at least 2 distinct significant query tokens (e.g. don't match "Pretend You're Xyzzy" on just "xyzzy")
      if (!anchor.isLocked && rawPromptNoiseTokens.length >= 2) {
        const hay = `${hit.title} ${hit.snippet} ${hit.link}`.toLowerCase();
        const overlapCount = new Set(
          rawPromptNoiseTokens.filter((tok) => fuzzyTextContainsToken(tok, hay))
        ).size;
        if (overlapCount < 2) {
          continue;
        }
      }

      if (hit.link.includes("linkedin.com/in/")) {
        const discoveredSlug = extractLinkedInSlug(hit.link);
        if (discoveredSlug && !socials.linkedin) {
          socials.linkedin = `https://www.linkedin.com/in/${discoveredSlug}`;
          if (!anchor.linkedinSlug) {
            anchor.linkedinSlug = discoveredSlug;
            anchor.linkedinUrl = socials.linkedin;
          }
        }
        // Always prefer LinkedIn SERP role/headline over company homepage slogans!
        if (discoveredSlug) {
          const liExtract = extractLinkedInAnchorFromSerperResult(
            hit,
            discoveredSlug
          );
          if (liExtract?.headline && !anchor.headline) {
            headline = liExtract.headline;
            anchor.headline = liExtract.headline;
          }
          if (liExtract?.location && !location) {
            location = liExtract.location;
            anchor.location = liExtract.location;
          }
        }
      } else if (!anchor.headline) {
        const citedHeadline = extractExecutiveHeadlineFromCitation(
          `${hit.title} ${hit.snippet}`,
          fullName || anchor.fullName,
          anchor.companyAliases
        );
        if (citedHeadline) {
          headline = citedHeadline;
          anchor.headline = citedHeadline;
        }
      }
      if (!phone) {
        const snippetPhone = extractPhoneFromSnippet(`${hit.title} ${hit.snippet}`);
        if (snippetPhone) {
          phone = snippetPhone;
        }
      }
      if (hit.link.includes("x.com/") || hit.link.includes("twitter.com/")) {
        const xMatch = hit.link.match(/(?:x|twitter)\.com\/([a-zA-Z0-9_]{2,30})/i);
        if (xMatch?.[1] && !/^(i|intent|share|search|home|status)$/i.test(xMatch[1])) {
          const xUrl = `https://x.com/${xMatch[1]}`;
          if (isPersonalHandleForPerson(xUrl, fullName, anchor.companyAliases)) {
            socials = mergeLeadSocials(socials, { x: xUrl });
          } else {
            assignCompanySocial("x", xUrl);
          }
        }
      } else if (hit.link.includes("github.com/")) {
        const ghMatch = hit.link.match(/github\.com\/([a-zA-Z0-9-]{1,39})/i);
        if (ghMatch?.[1] && !/^(features|pricing|issues|pulls|orgs|topics)$/i.test(ghMatch[1])) {
          const ghUrl = `https://github.com/${ghMatch[1]}`;
          if (isPersonalHandleForPerson(ghUrl, fullName, anchor.companyAliases)) {
            socials = mergeLeadSocials(socials, { github: ghUrl });
          }
        }
      }

      // Detect corroborated personal portfolio websites (e.g. waqaras.vercel.app)
      const hitDomain = resBundle.candidateDomains.find((d) =>
        hit.link.toLowerCase().includes(d.toLowerCase())
      );
      const hitLooksPersonal = isLikelyPersonalPortfolioHit(
        { url: hit.link, title: hit.title, snippet: hit.snippet },
        fullName || anchor.fullName
      );
      if (
        hitLooksPersonal &&
        isPersonalWebsiteHostForPerson(
          (() => {
            try {
              return new URL(hit.link).hostname;
            } catch {
              return "";
            }
          })(),
          fullName
        )
      ) {
        const personalUrl = new URL(hit.link).origin;
        if (!discoveredPersonalSiteUrls.includes(personalUrl)) {
          discoveredPersonalSiteUrls.push(personalUrl);
        }
        if (!socials.website && !isMarketplaceOrPlatformDomain(personalUrl)) {
          socials.website = personalUrl;
        }
        addCitation(citations, {
          title: fullName
            ? `${fullName} — Personal website`
            : hit.title.slice(0, 90),
          url: hit.link,
          kind: "website",
        });
      }
      if (hitDomain) {
        const cleanHitDomain = hitDomain.toLowerCase().replace(/^www\./, "");
        const cleanCompanyDom = (companyDomain ?? "").toLowerCase().replace(/^www\./, "");
        const isDirectoryHit =
          isDirectorySubdomainHost(cleanHitDomain) ||
          isMarketplaceOrPlatformDomain(cleanHitDomain);
        if (
          !isDirectoryHit &&
          cleanHitDomain !== cleanCompanyDom &&
          !socials.website &&
          isPersonalWebsiteHostForPerson(cleanHitDomain, fullName) &&
          /(?:portfolio|vercel\.app|netlify\.app|github\.io|\.dev$|\.me$)/i.test(
            cleanHitDomain + " " + hit.title
          )
        ) {
          socials.website = `https://${cleanHitDomain}`;
          discoveredPersonalSiteUrls.push(`https://${cleanHitDomain}`);
        } else if (
          !isDirectoryHit &&
          cleanHitDomain !== cleanCompanyDom &&
          discoveredPersonalSiteUrls.length < 2 &&
          isPersonalWebsiteHostForPerson(cleanHitDomain, fullName)
        ) {
          discoveredPersonalSiteUrls.push(`https://${cleanHitDomain}`);
        }
      }

      // Collect media / talks / podcasts / author pages into recentSignals
      const lowerLink = hit.link.toLowerCase();
      const isRichMediaOrPost =
        lowerLink.includes("youtube.com/") ||
        lowerLink.includes("youtu.be/") ||
        lowerLink.includes("open.spotify.com/") ||
        lowerLink.includes("podcasts.apple.com/") ||
        lowerLink.includes("linkedin.com/posts/") ||
        lowerLink.includes("/author/");
      if (
        isRichMediaOrPost &&
        !recentSignals.some((s) => s.url === hit.link) &&
        recentSignals.length < 4 &&
        !isThirdPartyLinkedInPostTitle(hit.title, fullName)
      ) {
        const mediaSource = lowerLink.includes("youtube.com") || lowerLink.includes("youtu.be")
          ? "YouTube"
          : lowerLink.includes("spotify.com")
            ? "Spotify"
            : lowerLink.includes("linkedin.com")
              ? "LinkedIn"
              : companyDomain || "Article";
        recentSignals.push({
          text: stripEmojis(hit.title).slice(0, 140),
          url: hit.link,
          source: mediaSource,
        });
      }

      if (!companyDomain && !anchor.linkedinSlug) {
        const dom = resBundle.candidateDomains.find((d) => hit.link.includes(d));
        const personalSiteShouldNotBeEmployer =
          hitLooksPersonal &&
          Boolean(anchor.companyName || companyName) &&
          !hostMatchesEmployerName(dom ?? "", anchor.companyName ?? companyName);
        const safeDom =
          dom && !personalSiteShouldNotBeEmployer && !isLikelyDirectoryOrListingUrl(hit.link)
            ? isAllowedEmployerDomain(dom, anchor.companyName ?? companyName, hit.link)
            : null;
        if (safeDom) {
          companyDomain = safeDom;
          socials = mergeLeadSocials(socials, { website: `https://${safeDom}` });
        }
      }

      addCitation(citations, {
        title: hit.title.slice(0, 90),
        url: hit.link,
        kind: hit.link.includes("linkedin.com")
          ? "linkedin"
          : hit.link.includes("x.com") || hit.link.includes("twitter.com")
            ? "x"
            : hit.link.includes("github.com")
              ? "github"
              : "web",
      });

      if (!fullName && hit.title && !anchor.linkedinSlug) {
        const titleName = hit.title.split(/[|\-–(]/)[0]?.trim() ?? "";
        if (isPlausiblePersonName(titleName)) {
          fullName = titleName;
        }
      }
    }

    for (const email of resBundle.emails) {
      const matchedHit = resBundle.hits.find((h) => h.link === email.sourceUrl);
      if (
        !email.sourceUrl ||
        !isCandidateSourceConsistentWithAnchor(
          {
            url: email.sourceUrl,
            title: matchedHit?.title,
            snippet: matchedHit?.snippet,
          },
          anchor
        )
      ) {
        continue;
      }
      if (!anchor.isLocked && rawPromptNoiseTokens.length >= 2) {
        const hay = `${matchedHit?.title ?? ""} ${matchedHit?.snippet ?? ""} ${email.sourceUrl}`.toLowerCase();
        const overlapCount = new Set(
          rawPromptNoiseTokens.filter((tok) => fuzzyTextContainsToken(tok, hay))
        ).size;
        if (overlapCount < 2) continue;
      }
      collectedEmails.push(email);
    }
  }

  // Always preserve locked anchor identity fields & strictly reject social/marketplace platforms as employer
  fullName = anchor.fullName || fullName || handoffAuthor?.fullName || null;
  // Prefer a real "First Last" name established by company-matched LinkedIn/profile sources
  // over creator/channel brand handles like "Waqar Builds".
  {
    const candidateNames: Array<{ name: string; contextText?: string | null }> = [];
    for (const bundle of allSerperResults) {
      for (const hit of bundle.hits) {
        const ctx = `${hit.title} ${hit.snippet} ${hit.link}`;
        if (/linkedin\.com\/in\//i.test(hit.link)) {
          const lead = hit.title.split(/\s*[|–—·-]\s*/)[0]?.trim() ?? "";
          const nameLead = lead.split(/\s*[-–—(,|]\s*/)[0]?.trim() ?? lead;
          candidateNames.push({ name: nameLead, contextText: ctx });
          const liExtract = extractLinkedInAnchorFromSerperResult(
            hit,
            extractLinkedInSlug(hit.link) ?? ""
          );
          if (liExtract?.fullName) {
            candidateNames.push({ name: liExtract.fullName, contextText: ctx });
          }
        } else if (
          hit.link.includes("linkedin.com/posts/") ||
          hit.link.includes("x.com/") ||
          hit.link.includes("github.com/")
        ) {
          const titleLead = hit.title.split(/\s*[|–—·-]\s*/)[0]?.trim() ?? "";
          if (titleLead && titleLead.split(/\s+/).length <= 4) {
            candidateNames.push({ name: titleLead, contextText: ctx });
          }
        }
      }
    }
    const preferredName = pickPreferredPersonName({
      currentName: fullName,
      candidateNames,
      userFirstName: hints.nameHint || fullName || anchor.fullName,
      orgTerms: hasExplicitOrgContext ? explicitOrgContextTerms : [],
    });
    if (
      preferredName &&
      preferredName.toLowerCase() !== (fullName ?? "").toLowerCase()
    ) {
      fullName = preferredName;
      if (!anchor.fullName || hasCreatorBrandSuffix(anchor.fullName)) {
        anchor.fullName = preferredName;
      }
    }
  }
  // Canonical spelling propagation: prefer a high-confidence directory/profile spelling
  // (e.g. "Mairaj Shoaib") over a transliteration variant in the query ("Mairaj Shuaib").
  if (fullName) {
    const queryName = hints.nameHint || handoffAuthor?.fullName || fullName;
    const queryTokens = queryName.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
    if (queryTokens.length >= 2) {
      for (const resBundle of allSerperResults) {
        for (const hit of resBundle.hits) {
          const linkHost = (() => {
            try {
              return new URL(hit.link).hostname.toLowerCase().replace(/^www\./, "");
            } catch {
              return "";
            }
          })();
          const isDirectoryProfile =
            Boolean(linkHost) &&
            (isDirectorySubdomainHost(linkHost) || isLikelyDirectoryOrListingUrl(hit.link));
          if (!isDirectoryProfile) continue;
          if (
            !matchesTargetPersonName(`${hit.title} ${hit.snippet} ${hit.link}`, [queryName]) &&
            !matchesTargetPersonName(`${hit.title} ${hit.snippet} ${hit.link}`, [fullName])
          ) {
            continue;
          }
          const titleLead = hit.title.split(/\s*[|–—·-]\s*/)[0]?.replace(/\s*[—|-].*$/, "").trim() ?? "";
          const titleTokens = titleLead.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
          if (titleTokens.length < 2) continue;
          if (!matchesTargetPersonName(titleLead, [fullName])) continue;
          // Keep the directory's canonical capitalization but reject if it is not a plausible person name.
          const normalizedTitleLead = titleLead
            .replace(/\b(?:profile|talent|member|directory)$/i, "")
            .trim();
          if (!normalizedTitleLead || !isPlausiblePersonName(normalizedTitleLead)) continue;
          if (
            normalizedTitleLead.length <= 60 &&
            normalizedTitleLead.toLowerCase() !== fullName.toLowerCase()
          ) {
            fullName = normalizedTitleLead;
            anchor.fullName = normalizedTitleLead;
            break;
          }
        }
        if (fullName && anchor.fullName === fullName && fullName.toLowerCase() !== queryName.toLowerCase()) {
          break;
        }
      }
    }
  }
  // Extract explicit role/employer from verified snippets/bios without ever letting a
  // directory hostname become the employer.
  if (!companyName || !headline || /^(?:operator|professional)$/i.test(headline ?? "")) {
    const profileCorpus = [
      ...allSerperResults
        .flatMap((b) => b.hits)
        .filter((h) =>
          isCandidateSourceConsistentWithAnchor(
            { url: h.link, title: h.title, snippet: h.snippet },
            anchor
          )
        )
        .map((h) => `${h.title}. ${h.snippet}`),
      groundingRes?.summaryText ?? "",
    ].join(" ");
    const extractedRole = extractRoleAndEmployerFromText(profileCorpus);
    if (extractedRole.employer) {
      const safeExtractedEmployer = sanitizeCompanyNameForEmployer(
        extractedRole.employer,
        extractedRole.headline
      );
      if (
        safeExtractedEmployer &&
        !isMarketplaceOrPlatformDomain(safeExtractedEmployer) &&
        !isDirectorySubdomainHost(safeExtractedEmployer)
      ) {
        if (!companyName) companyName = safeExtractedEmployer;
        if (!anchor.companyName) anchor.companyName = safeExtractedEmployer;
      }
    }
    if (
      extractedRole.headline &&
      (!headline || /^(?:operator|professional)$/i.test(headline))
    ) {
      headline = extractedRole.headline;
      if (!anchor.headline) anchor.headline = extractedRole.headline;
    }
  }
  // Never allow directory hosts to become companyDomain/website/socials.website
  if (companyDomain && (isDirectorySubdomainHost(companyDomain) || isMarketplaceOrPlatformDomain(companyDomain))) {
    companyDomain = null;
    anchor.companyDomain = null;
  }
  if (companyName && (isDirectorySubdomainHost(companyName) || isMarketplaceOrPlatformDomain(companyName))) {
    companyName = null;
    anchor.companyName = null;
  }
  if (headline && /\boperating\s+at\b/i.test(headline)) {
    headline = headline.replace(/\s+operating\s+at\s+\S+/gi, "").trim() || null;
  }
  companyName = sanitizeCompanyNameForEmployer(
    anchor.companyName || companyName,
    headline
  );
  const rawCompDom = anchor.companyDomain || companyDomain;
  companyDomain = isAllowedEmployerDomain(rawCompDom, companyName, null);
  location = anchor.location || location;
  if (anchor.linkedinUrl) {
    socials.linkedin = anchor.linkedinUrl;
  }

  // Resolve employer domain from a discovered employer name (e.g. Outsource Origin LLC → outsourceorigin.com)
  if (
    !companyDomain &&
    companyName &&
    !isMarketplaceOrPlatformDomain(companyName) &&
    !isDirectorySubdomainHost(companyName) &&
    Date.now() - startedAt < 20_000
  ) {
    try {
      const strippedEmployer = stripEmployerLegalSuffixes(companyName);
      const companyIntel = await withTimeout(
        resolveCompanyIntelViaSerper(strippedEmployer || companyName),
        4_800,
        null
      );
      if (companyIntel) {
        if (companyIntel.emails.length > 0) {
          collectedEmails.push(...companyIntel.emails);
        }
        if (companyIntel.domain) {
          const safeEmployerDom = isAllowedEmployerDomain(
            companyIntel.domain,
            companyName,
            null
          );
          if (safeEmployerDom) {
            companyDomain = safeEmployerDom;
            anchor.companyDomain = safeEmployerDom;
            socials = mergeLeadSocials(socials, { website: `https://${safeEmployerDom}` });
          }
        }
        if (!phone && companyIntel.phones[0]) phone = companyIntel.phones[0];
        for (const hit of companyIntel.hits.slice(0, 2)) {
          if (
            hit.link.toLowerCase().includes((companyIntel.domain ?? "").toLowerCase()) &&
            companyIntel.domain
          ) {
            addCitation(citations, {
              title: hit.title.slice(0, 90),
              url: hit.link,
              kind: "website",
            });
          }
        }
      }
      if (!companyDomain) {
        const probed = await withTimeout(
          forceEmployerDomainProbe(companyName),
          4_000,
          null
        );
        if (probed) {
          const safeProbed = isAllowedEmployerDomain(probed, companyName, null);
          if (safeProbed) {
            companyDomain = safeProbed;
            anchor.companyDomain = safeProbed;
            socials = mergeLeadSocials(socials, { website: `https://${safeProbed}` });
          }
        }
      }
    } catch {
      // Non-fatal employer domain resolution
    }
  }

  // Merge all real non-redirect profile links discovered in Serper hits (Fiverr, Upwork, YouTube, Facebook, Behance, Dribbble, TikTok, etc.)
  const allKnownHitUrls: string[] = [];
  for (const resBundle of allSerperResults) {
    for (const hit of resBundle.hits) {
      if (hit.link) allKnownHitUrls.push(hit.link);
      const classified = classifySocialUrl(hit.link);
      if (classified) {
        if (
          (classified.key === "linkedin" && anchor.linkedinSlug) ||
          (classified.key === "x" &&
            !isPersonalHandleForPerson(hit.link, fullName, anchor.companyAliases))
        ) {
          continue;
        }
        // Extra homonym guard on bare-name platform results: require person token overlap in title/snippet/url
        const hitText = `${hit.title} ${hit.snippet} ${hit.link}`.toLowerCase();
        const nameToks = (fullName || hints.nameHint || "")
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter((t) => t.length >= 3);
        const matchesName =
          nameToks.length === 0 ||
          nameToks.filter((t) => fuzzyTextContainsToken(t, hitText)).length >=
            Math.min(2, nameToks.length);
        if (matchesName && !socials[classified.key]) {
          socials = mergeLeadSocials(socials, { [classified.key]: classified.url });
        }
      }
    }
  }

  // ── Stage 2: Tool-Free Structured Entity Extraction (Grounds + Serper) ───
  if (
    (groundingRes && groundingRes.summaryText.length >= 25) ||
    platformContextHint
  ) {
    const serperDigest = allSerperResults
      .flatMap((b) => b.hits)
      .slice(0, 14)
      .map((h) => ({
        title: h.title,
        link: h.link,
        snippet: h.snippet.slice(0, 220),
      }));

    const extractSystem = [
      "You extract clean, strictly grounded structured profile facts for one person from a Google-grounded intelligence report and search snippets.",
      "CRITICAL RELATIONSHIP RULE: Classify relationshipType carefully:",
      '- "freelancer": sells services/gigs on Fiverr, Upwork, Freelancer, Toptal, etc.',
      '- "creator": publishes content/products on YouTube, Patreon, Gumroad, Etsy, Substack, Twitch, etc.',
      '- "founder": owns or co-founded a private company/agency/studio.',
      '- "employee": confirmed internal corporate employee of a company (e.g. Senior Engineer at Fiverr).',
      '- "independent": independent consultant/professional.',
      "CRITICAL COMPANY RULE: For freelancers/creators, ownCompanyName is their OWN studio/agency (e.g. \"Gulfam's Production\") or null — NEVER \"Fiverr\", \"Upwork\", \"YouTube\", \"Etsy\", or any marketplace/platform!",
      "companyDomain MUST be a real owned/employer domain (e.g. oneupai.com, a16z.com, btabcorp.com) or null — NEVER directory, job-board, org-chart, aggregator, or social hosts (himalayas.app, theorg.com, wellfound.com, remoteok.com, rocketreach.co, zoominfo.com, apollo.io, crunchbase.com, fiverr.com, upwork.com, linkedin.com, youtube.com, facebook.com, behance.net) unless relationshipType === 'employee' and the headline explicitly names that employer!",
      "NEVER invent emails, phone numbers, or URLs. Copy social URLs only if directly supported by the provided text/links.",
      'Return valid JSON only: {"relationshipType":"freelancer|creator|founder|employee|independent","headline":"...","ownCompanyName":null,"companyDomain":null,"location":null,"alternateNames":[],"skillsOrTools":[],"socials":{"fiverr":null,"upwork":null,"linkedin":null,"facebook":null,"youtube":null,"x":null,"instagram":null,"tiktok":null,"github":null,"behance":null,"dribbble":null,"website":null},"publicEmail":null,"publicPhone":null}',
    ].join("\n");

    const extractUser = JSON.stringify({
      targetQuery: input.prompt,
      platformContextHint,
      currentAnchor: {
        fullName,
        headline,
        companyName,
        companyDomain,
        location,
      },
      googleGroundedReport: groundingRes?.summaryText?.slice(0, 2600) ?? null,
      groundedSources: (groundingRes?.chunks ?? [])
        .filter((c) => !/vertexaisearch\.cloud\.google\.com/i.test(c.uri))
        .slice(0, 10),
      searchHits: serperDigest,
    });

    let extractedRes: {
      data?: {
        relationshipType?: string;
        headline?: string | null;
        ownCompanyName?: string | null;
        companyDomain?: string | null;
        location?: string | null;
        alternateNames?: unknown[];
        skillsOrTools?: unknown[];
        socials?: Record<string, unknown>;
        publicEmail?: string | null;
        publicPhone?: string | null;
      } | null;
    } | null = null;
    try {
      extractedRes = await callStructuredJson<{
        relationshipType?: string;
        headline?: string | null;
        ownCompanyName?: string | null;
        companyDomain?: string | null;
        location?: string | null;
        alternateNames?: unknown[];
        skillsOrTools?: unknown[];
        socials?: Record<string, unknown>;
        publicEmail?: string | null;
        publicPhone?: string | null;
      }>(
        extractSystem,
        extractUser,
        4_500,
        trace && { ...trace, name: "extract_grounded_entity" },
        { tier: "fast" }
      );
    } catch {
      extractedRes = null;
    }

    const ext = extractedRes?.data;
    if (ext) {
      const validRel = new Set([
        "employee",
        "founder",
        "freelancer",
        "creator",
        "independent",
      ]);
      if (
        typeof ext.relationshipType === "string" &&
        validRel.has(ext.relationshipType)
      ) {
        relationshipType = ext.relationshipType as RelationshipType;
      }

      if (
        typeof ext.headline === "string" &&
        ext.headline.trim().length >= 3 &&
        !/^(?:operator|professional)$/i.test(ext.headline.trim()) &&
        !/\boperating\s+at\b/i.test(ext.headline) &&
        (!headline ||
          /^(?:operator|professional)$/i.test(headline) ||
          relationshipType === "freelancer" ||
          relationshipType === "creator")
      ) {
        const candidateExtHeadline = truncateHeadlineWords(ext.headline.trim(), 120);
        if (
          candidateExtHeadline &&
          !looksLikePromotionalHeadline(candidateExtHeadline) &&
          !/^(?:operator|professional)$/i.test(candidateExtHeadline)
        ) {
          headline = candidateExtHeadline;
          anchor.headline = headline;
        }
      }

      if (
        typeof ext.location === "string" &&
        ext.location.trim().length >= 2 &&
        !location
      ) {
        location = ext.location.trim().slice(0, 80);
      }

      if (Array.isArray(ext.alternateNames)) {
        alternateNames = ext.alternateNames
          .filter((v): v is string => typeof v === "string" && v.trim().length >= 2)
          .map((v) => v.trim())
          .filter((v) => v.toLowerCase() !== (fullName ?? "").toLowerCase())
          .slice(0, 3);
      }

      if (Array.isArray(ext.skillsOrTools)) {
        skillsOrTools = ext.skillsOrTools
          .filter((v): v is string => typeof v === "string" && v.trim().length >= 2)
          .map((v) => v.trim().slice(0, 32))
          .slice(0, 6);
      }

      const ownComp =
        typeof ext.ownCompanyName === "string" && ext.ownCompanyName.trim()
          ? ext.ownCompanyName.trim()
          : null;
      if (
        ownComp &&
        !isMarketplaceOrPlatformName(ownComp) &&
        !isPlaceholderIdentityValue(ownComp) &&
        !isMarketplaceOrPlatformDomain(ownComp) &&
        !isDirectorySubdomainHost(ownComp)
      ) {
        const safeOwnComp = sanitizeCompanyNameForEmployer(ownComp, headline);
        if (safeOwnComp && !companyName) {
          companyName = safeOwnComp;
        } else if (
          safeOwnComp &&
          /^(?:operator|professional|unknown)$/i.test(companyName ?? "")
        ) {
          companyName = safeOwnComp;
        }
      } else if (
        (relationshipType === "freelancer" || relationshipType === "creator") &&
        isMarketplaceOrPlatformName(companyName)
      ) {
        companyName = null;
      }

      const extDom =
        typeof ext.companyDomain === "string" && ext.companyDomain.trim()
          ? ext.companyDomain
              .trim()
              .toLowerCase()
              .replace(/^https?:\/\//, "")
              .replace(/^www\./, "")
              .split("/")[0]
          : null;
      if (
        extDom &&
        extDom.includes(".") &&
        !isMarketplaceOrPlatformDomain(extDom) &&
        !isSocialPlatformDomain(extDom) &&
        !isLikelyDirectoryOrListingUrl(extDom)
      ) {
        const safeExtDom = isAllowedEmployerDomain(extDom, companyName, null);
        if (!companyDomain && safeExtDom) companyDomain = safeExtDom;
      } else if (
        (relationshipType === "freelancer" || relationshipType === "creator") &&
        isMarketplaceOrPlatformDomain(companyDomain)
      ) {
        companyDomain = null;
      }

      // Merge verified non-redirect social URLs supported by search hits or grounded text
      const corpusText = `${groundingRes?.summaryText ?? ""} ${allKnownHitUrls.join(" ")}`.toLowerCase();
      if (ext.socials && typeof ext.socials === "object") {
        for (const [k, rawVal] of Object.entries(ext.socials)) {
          if (typeof rawVal !== "string" || !rawVal.startsWith("http")) continue;
          if (/vertexaisearch\.cloud\.google\.com/i.test(rawVal)) continue;
          const classified = classifySocialUrl(rawVal);
          if (classified) {
            const slugPart = classified.url.toLowerCase().replace(/^https?:\/\/(www\.)?/, "");
            const handleOnly = slugPart.split("/").filter(Boolean).pop() ?? "";
            const isGrounded =
              allKnownHitUrls.some((u) =>
                u.toLowerCase().includes(handleOnly)
              ) || corpusText.includes(handleOnly);
            if (isGrounded && !socials[classified.key]) {
              if (classified.key === "linkedin" && anchor.linkedinSlug) continue;
              socials = mergeLeadSocials(socials, {
                [classified.key]: classified.url,
              });
            }
          } else if (
            k === "website" &&
            !isMarketplaceOrPlatformDomain(rawVal) &&
            !isDirectorySubdomainHost(rawVal) &&
            !isLikelyDirectoryOrListingUrl(rawVal) &&
            !socials.website
          ) {
            try {
              const host = new URL(rawVal).hostname.toLowerCase().replace(/^www\./, "");
              if (
                corpusText.includes(host) &&
                (isPersonalWebsiteHostForPerson(host, fullName) ||
                  (companyDomain && host === companyDomain.toLowerCase()))
              ) {
                socials = mergeLeadSocials(socials, { website: rawVal });
              }
            } catch {
              // ignore invalid URL
            }
          }
        }
      }

      // Public email ONLY if verbatim present in corpus text and NOT a guessed marketplace email
      if (
        typeof ext.publicEmail === "string" &&
        ext.publicEmail.includes("@") &&
        !isPlaceholderOrJunkEmail(ext.publicEmail)
      ) {
        const em = ext.publicEmail.trim().toLowerCase();
        const emDomain = em.split("@")[1] ?? "";
        const inCorpus =
          corpusText.includes(em) ||
          allSerperResults.some((b) =>
            b.hits.some((h) => `${h.title} ${h.snippet}`.toLowerCase().includes(em))
          );
        const blockedMarketplaceEmail =
          isMarketplaceOrPlatformDomain(emDomain) &&
          relationshipType !== "employee";
        if (inCorpus && !blockedMarketplaceEmail) {
          collectedEmails.push({
            email: em,
            status: "public",
            source: "Public search listing",
            sourceUrl: null,
            isGeneric: isGenericRoleEmail(em),
          });
        }
      }

      if (typeof ext.publicPhone === "string" && ext.publicPhone.trim() && !phone) {
        const extractedPh = extractPhoneFromSnippet(ext.publicPhone);
        if (extractedPh) phone = extractedPh;
      }
    }
  }

  // Final hard guardrail: freelancers/creators NEVER keep a marketplace domain as companyDomain/companyName
  if (
    (relationshipType === "freelancer" ||
      relationshipType === "creator" ||
      platformContextHint) &&
    relationshipType !== "employee"
  ) {
    if (isMarketplaceOrPlatformDomain(companyDomain)) {
      companyDomain = null;
    }
    if (isMarketplaceOrPlatformName(companyName)) {
      companyName = null;
    }
  }

  // Add non-redirect grounding chunks as attributed citations
  if (groundingRes?.chunks?.length) {
    for (const chunk of groundingRes.chunks) {
      if (!chunk.uri || /vertexaisearch\.cloud\.google\.com/i.test(chunk.uri)) {
        continue;
      }
      addCitation(citations, {
        title: chunk.title.slice(0, 90),
        url: chunk.uri,
        kind: chunk.uri.includes("linkedin.com")
          ? "linkedin"
          : chunk.uri.includes("x.com") || chunk.uri.includes("twitter.com")
            ? "x"
            : chunk.uri.includes("github.com")
              ? "github"
              : "web",
      });
    }
  }

  let techStack: LeadDossier["techStack"] = null;
  let llmsTxtSummary: string | null = null;
  const ossPackages: OssPackage[] = [];
  let hnProfile: HackerNewsProfile | null = null;

  // Run free OSINT expanders (Link-in-Bio Hubs + Apple Podcasts RSS + GitHub Commit-Email Miner) in parallel!
  const allCandidateHubUrls = new Set<string>();
  for (const u of allKnownHitUrls) {
    if (isLinkInBioUrl(u)) allCandidateHubUrls.add(u);
  }
  if (groundingRes?.summaryText) {
    for (const m of groundingRes.summaryText.matchAll(
      /https?:\/\/[a-zA-Z0-9._~:/?#[\]@!$&'*+,;=-]+/g
    )) {
      const cleaned = m[0].replace(/[).,;'"\]>]+$/, "");
      if (isLinkInBioUrl(cleaned)) allCandidateHubUrls.add(cleaned);
      if (!bookingUrl) {
        const bk = extractBookingUrl(cleaned);
        if (bk) bookingUrl = bk;
      }
    }
  }
  if (socials.website && isLinkInBioUrl(socials.website)) {
    allCandidateHubUrls.add(socials.website);
  }

  const podcastCueRe =
    /\b(?:podcast\w*|podfather|host|speaker|author|coach|episodes|show)\b/i;
  const shouldRunPodcastLookup = Boolean(
    (fullName || hints.nameHint) &&
      podcastCueRe.test(
        [
          input.prompt,
          nicknameHint ?? "",
          headline ?? "",
          groundingRes?.summaryText ?? "",
          allSerperResults
            .flatMap((b) => b.hits.slice(0, 4))
            .map((h) => `${h.title} ${h.snippet}`)
            .join(" "),
        ].join(" ")
      )
  );

  const ghUsernameForCommitMine =
    githubContext?.username ||
    socials.github?.match(/github\.com\/([a-zA-Z0-9-]{1,39})/i)?.[1] ||
    null;
  const shouldMineGitHubCommits = Boolean(
    ghUsernameForCommitMine &&
      !collectedEmails.some((e) => e.source === "GitHub profile")
  );

  const ghHandleForOsint =
    githubContext?.username ||
    socials.github?.match(/github\.com\/([a-zA-Z0-9-]{1,39})/i)?.[1] ||
    hints.githubUsername ||
    null;
  const xHandleForOsint =
    socials.x?.match(/(?:x|twitter)\.com\/([a-zA-Z0-9_]{1,30})/i)?.[1] ||
    hints.xHandle ||
    null;
  const explicitHnMatch = allKnownHitUrls
    .map((url) => url.match(/news\.ycombinator\.com\/user\?id=([^&#\s]+)/i)?.[1] ?? null)
    .find((value): value is string => Boolean(value));
  const hnCandidateHandle = explicitHnMatch || ghHandleForOsint || xHandleForOsint || null;
  const osintCueText = [
    headline ?? "",
    groundingRes?.summaryText ?? "",
    ...allSerperResults
      .flatMap((b) => b.hits.slice(0, 4))
      .map((h) => `${h.title} ${h.snippet}`),
  ].join(" ");
  const isDeveloperLead = Boolean(
    ghHandleForOsint ||
      /\b(?:developer|software\s+engineer|engineer|cto|founder|co-?founder|oss|maintainer|devops|programmer|architect|technical\s+founder)\b/i.test(
        osintCueText
      )
  );
  const personalDomainForOsint = (() => {
    const candidate = socials.website || discoveredPersonalSiteUrls[0] || companyDomain;
    if (!candidate) return null;
    try {
      return new URL(
        /^https?:\/\//i.test(candidate) ? candidate : `https://${candidate}`
      ).hostname.toLowerCase().replace(/^www\./, "");
    } catch {
      return null;
    }
  })();
  const deepOsintContext: DeepOsintLeadContext = {
    cleanFullName: fullName || anchor.fullName || hints.nameHint || null,
    personalDomain: personalDomainForOsint,
    employerName: companyName || anchor.companyName || null,
    githubHandle: ghHandleForOsint,
    knownSocialUrls: Object.values(socials).filter(
      (u): u is string => typeof u === "string" && u.startsWith("http")
    ),
    explicitHackerNews: Boolean(explicitHnMatch),
    isDeveloperLead,
  };
  const pypiPackageNames = extractPypiPackageNamesFromUrls([
    ...allKnownHitUrls,
    ...Object.values(socials).filter(
      (u): u is string => typeof u === "string" && u.startsWith("http")
    ),
    ...citations.map((c) => c.url),
  ]).slice(0, 2);
  const dnsFallbackDomain = !techStack
    ? resolveTechStackProbeDomain({
        companyDomain,
        fullName,
        candidateDomains: [
          personalDomainForOsint,
          socials.website,
          ...discoveredPersonalSiteUrls,
        ],
      })
    : "";

  const [hubResults, podcastRes, ghCommitEmail, hnResultRaw, npmResultRaw, pypiResultsRaw, dnsFallbackResult] =
    await Promise.all([
      allCandidateHubUrls.size > 0
        ? Promise.all(
            [...allCandidateHubUrls]
              .slice(0, 2)
              .map((hubUrl) =>
                withTimeout(expandLinkInBioHub(hubUrl), 3_800, null)
              )
          )
        : Promise.resolve([]),
      shouldRunPodcastLookup
        ? withTimeout(
            discoverPodcastOwnerContacts(
              fullName || hints.nameHint!,
              nicknameHint
            ),
            3_500,
            null
          )
        : Promise.resolve(null),
      shouldMineGitHubCommits && ghUsernameForCommitMine
        ? withTimeout(
            fetchGitHubCommitEmail(ghUsernameForCommitMine, fullName),
            2_500,
            null
          )
        : Promise.resolve(null),
      hnCandidateHandle
        ? withTimeout(
            fetchHackerNewsProfile(hnCandidateHandle, deepOsintContext),
            2_600,
            null
          )
        : Promise.resolve(null),
      ghHandleForOsint && isDeveloperLead
        ? withTimeout(
            discoverNpmMaintainerInfo(ghHandleForOsint, deepOsintContext),
            3_100,
            { emails: [], packages: [] }
          )
        : Promise.resolve({ emails: [], packages: [] }),
      pypiPackageNames.length > 0
        ? Promise.all(
            pypiPackageNames.map((name) =>
              withTimeout(
                fetchPypiPackageOwner(name, deepOsintContext),
                3_100,
                null
              )
            )
          )
        : Promise.resolve([]),
      dnsFallbackDomain
        ? withTimeout(analyzeDomainDnsStack(dnsFallbackDomain), 2_400, null)
        : Promise.resolve(null),
    ]);
  if (!techStack && dnsFallbackResult && dnsFallbackDomain) {
    const mergedFallback = mergeTechStackSignals(
      dnsFallbackDomain,
      dnsFallbackResult,
      []
    );
    if (
      mergedFallback.emailProvider ||
      mergedFallback.tools.length > 0 ||
      mergedFallback.dmarcPolicy
    ) {
      techStack = scopeTechStackToVerifiedDomain(mergedFallback, {
        companyDomain,
        fullName,
        socialsWebsite: socials.website,
      });
    }
  }
  const hnResult = hnResultRaw as HackerNewsProfile | null;
  const npmResult = npmResultRaw as { emails: string[]; packages: OssPackage[] };
  const pypiResults = pypiResultsRaw as Array<{ emails: string[]; package: OssPackage } | null>;

  if (hnResult) {
    hnProfile = hnResult;
    socials = mergeLeadSocials(socials, hnResult.socials);
    if (hnResult.websiteUrl && !socials.website) {
      socials = mergeLeadSocials(socials, { website: hnResult.websiteUrl });
    }
    if (hnResult.emails.length > 0) {
      const hnUrl = `https://news.ycombinator.com/user?id=${encodeURIComponent(hnResult.handle)}`;
      for (const hnEmail of hnResult.emails) {
        const clean = hnEmail.toLowerCase();
        if (!clean || collectedEmails.some((e) => e.email === clean)) continue;
        collectedEmails.push({
          email: clean,
          status: "public",
          source: "Hacker News profile",
          sourceUrl: hnUrl,
          isGeneric: isGenericRoleEmail(clean),
        });
      }
      addCitation(citations, {
        title: `${hnResult.handle} on Hacker News`,
        url: hnUrl,
        kind: "web",
      });
    }
  }

  if (npmResult) {
    for (const pkg of npmResult.packages) {
      if (!ossPackages.some((p) => p.registry === pkg.registry && p.name === pkg.name)) {
        ossPackages.push(pkg);
      }
    }
    for (const npmEmail of npmResult.emails) {
      const clean = npmEmail.toLowerCase();
      if (!clean || collectedEmails.some((e) => e.email === clean)) continue;
      collectedEmails.push({
        email: clean,
        status: "public",
        source: "npm registry",
        sourceUrl: ghHandleForOsint
          ? `https://github.com/${ghHandleForOsint}`
          : "https://www.npmjs.com/",
        isGeneric: isGenericRoleEmail(clean),
      });
    }
  }

  for (const pypiRes of pypiResults) {
    if (!pypiRes) continue;
    if (
      !ossPackages.some(
        (p) => p.registry === "pypi" && p.name === pypiRes.package.name
      )
    ) {
      ossPackages.push(pypiRes.package);
    }
    for (const pypiEmail of pypiRes.emails) {
      const clean = pypiEmail.toLowerCase();
      if (!clean || collectedEmails.some((e) => e.email === clean)) continue;
      collectedEmails.push({
        email: clean,
        status: "public",
        source: "PyPI metadata",
        sourceUrl: pypiRes.package.url,
        isGeneric: isGenericRoleEmail(clean),
      });
    }
  }

  const secondaryOwnedUrls: string[] = [];
  for (const hub of hubResults) {
    if (!hub) continue;
    socials = mergeLeadSocials(socials, hub.socials);
    if (!bookingUrl && hub.bookingUrl) bookingUrl = hub.bookingUrl;
    for (const site of hub.websites) {
      if (isMarketplaceOrPlatformDomain(site)) continue;
      if (!secondaryOwnedUrls.includes(site)) secondaryOwnedUrls.push(site);
      if (!discoveredPersonalSiteUrls.includes(site)) {
        discoveredPersonalSiteUrls.push(site);
      }
      if (!companyDomain && !isSocialPlatformDomain(site)) {
        try {
          const h = new URL(site).hostname.toLowerCase().replace(/^www\./, "");
          if (h && !isMarketplaceOrPlatformDomain(h) && !isDirectorySubdomainHost(h)) {
            companyDomain = h;
          }
        } catch {
          // ignore invalid URL
        }
      }
    }
    for (const em of hub.emails) {
      const dom = em.split("@")[1] ?? "";
      if (
        !isPlaceholderOrJunkEmail(em) &&
        !isMarketplaceOrPlatformDomain(dom) &&
        !collectedEmails.some((e) => e.email === em)
      ) {
        collectedEmails.push({
          email: em,
          status: "public",
          source: "Link-in-bio hub",
          sourceUrl: null,
          isGeneric: isGenericRoleEmail(em),
        });
      }
    }
  }

  if (podcastRes) {
    if (podcastRes.emails.length > 0 || podcastRes.podcastUrl) {
      podcastDiscovered = true;
    }
    if (podcastRes.podcastUrl && !socials.podcast) {
      socials = mergeLeadSocials(socials, { podcast: podcastRes.podcastUrl });
    }
    for (const em of podcastRes.emails) {
      if (!collectedEmails.some((e) => e.email === em.email)) {
        collectedEmails.push(em);
      }
    }
    for (const site of podcastRes.websites) {
      if (isMarketplaceOrPlatformDomain(site)) continue;
      if (!secondaryOwnedUrls.includes(site)) secondaryOwnedUrls.push(site);
      if (!companyDomain) {
        try {
          const h = new URL(site).hostname.toLowerCase().replace(/^www\./, "");
          if (h && !isMarketplaceOrPlatformDomain(h) && !isDirectorySubdomainHost(h)) companyDomain = h;
        } catch {
          // ignore
        }
      }
    }
    if (podcastRes.podcastUrl) {
      addCitation(citations, {
        title: podcastRes.showTitles[0] || "Podcast",
        url: podcastRes.podcastUrl,
        kind: "web",
      });
    }
  }

  if (
    ghCommitEmail &&
    !collectedEmails.some((e) => e.email === ghCommitEmail)
  ) {
    collectedEmails.push({
      email: ghCommitEmail,
      status: "public",
      source: "GitHub commit",
      sourceUrl: socials.github ?? null,
      isGeneric: isGenericRoleEmail(ghCommitEmail),
    });
  }

  // Normalize fullName so parenthetical nicknames & credentials never poison displays or email patterns
  if (fullName) {
    const cleanFull = normalizePersonSearchName(fullName);
    if (cleanFull.cleanFullName) {
      fullName = cleanFull.cleanFullName;
    }
    if (cleanFull.nickname && !alternateNames.includes(cleanFull.nickname)) {
      alternateNames.push(cleanFull.nickname);
    }
  }

  // Promote verified marketplace, video & social profile URLs from corroborated citations FIRST
  socials = promoteVerifiedSocialsFromCitations({
    socials,
    citations,
    fullName,
    lockedLinkedInSlug: anchor.linkedinSlug,
  });

  const profileNames: string[] = [];
  if (socials.linkedin) profileNames.push("LinkedIn");
  if (socials.fiverr) profileNames.push("Fiverr");
  if (socials.upwork) profileNames.push("Upwork");
  if (socials.youtube) profileNames.push("YouTube");
  if (socials.facebook) profileNames.push("Facebook");
  if (socials.x) profileNames.push("X");
  if (socials.github) profileNames.push("GitHub");
  if (socials.behance) profileNames.push("Behance");
  if (socials.dribbble) profileNames.push("Dribbble");
  if (socials.instagram) profileNames.push("Instagram");
  if (socials.tiktok) profileNames.push("TikTok");
  if (socials.website) profileNames.push("Website");

  const normalizedStepHeadline = anchor.headline
    ? sanitizeLeadHeadline(anchor.headline, input.prompt, null, fullName, companyName, null)
    : null;
  const profileDetail = normalizedStepHeadline
    ? `Locked ${fullName || "profile"} · ${normalizedStepHeadline.slice(0, 42)}`
    : profileNames.length > 0
      ? fullName
        ? `Matched ${fullName} · ${profileNames.slice(0, 3).join(" & ")}`
        : `Matched ${profileNames.slice(0, 3).join(", ")}`
      : "Completed public profile pass";

  const extractDiscoveredHosts = (): string[] => {
    const hosts = new Set<string>();
    const addHost = (rawUrl?: string | null) => {
      if (!rawUrl || !rawUrl.startsWith("http")) return;
      if (/vertexaisearch\.cloud\.google\.com/i.test(rawUrl)) return;
      try {
        const h = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
        if (h) hosts.add(h);
      } catch {
        // ignore invalid URL
      }
    };
    if (companyDomain) hosts.add(companyDomain.toLowerCase().replace(/^www\./, ""));
    for (const u of Object.values(socials)) addHost(u);
    for (const c of citations) addHost(c.url);
    return [...hosts].slice(0, 6);
  };

  const countCitationsFor = (needle: string): number =>
    citations.filter((c) => c.url.toLowerCase().includes(needle)).length;

  const step1Platforms: ResearchTracePlatform[] = [
    {
      id: "google",
      label: "Google",
      state: groundingRes || allSerperResults.length > 0 ? "found" : "checked",
      count: citations.length || undefined,
    },
    {
      id: "linkedin",
      label: "LinkedIn",
      state: socials.linkedin ? "found" : "checked",
      count: countCitationsFor("linkedin.com") || undefined,
    },
    ...(socials.fiverr || platformContextHint?.toLowerCase().includes("fiverr")
      ? [
          {
            id: "fiverr" as const,
            label: "Fiverr",
            state: socials.fiverr || countCitationsFor("fiverr.com") > 0 ? ("found" as const) : ("checked" as const),
            count: countCitationsFor("fiverr.com") || undefined,
          },
        ]
      : []),
    ...(socials.upwork || platformContextHint?.toLowerCase().includes("upwork")
      ? [
          {
            id: "upwork" as const,
            label: "Upwork",
            state: socials.upwork || countCitationsFor("upwork.com") > 0 ? ("found" as const) : ("checked" as const),
            count: countCitationsFor("upwork.com") || undefined,
          },
        ]
      : []),
    ...(socials.youtube
      ? [
          {
            id: "youtube" as const,
            label: "YouTube",
            state: "found" as const,
            count: countCitationsFor("youtube.com") || undefined,
          },
        ]
      : []),
    ...(shouldRunPodcastLookup || podcastDiscovered || socials.podcast
      ? [
          {
            id: "podcast" as const,
            label: "Podcast",
            state:
              podcastDiscovered || socials.podcast
                ? ("found" as const)
                : ("checked" as const),
          },
        ]
      : []),
    ...(socials.instagram
      ? [{ id: "instagram" as const, label: "Instagram", state: "found" as const }]
      : []),
    ...(socials.facebook
      ? [{ id: "facebook" as const, label: "Facebook", state: "found" as const }]
      : []),
    {
      id: "x",
      label: "X",
      state: socials.x ? "found" : "checked",
    },
    {
      id: "github",
      label: "GitHub",
      state: socials.github ? "found" : "checked",
    },
  ];

  emitStep({
    id: "profiles",
    label: "Checking public profiles",
    status: "done",
    detail: profileDetail,
    platforms: step1Platforms,
    discoveredDomains: extractDiscoveredHosts(),
  });

  // ── Step 2: Crawl company domain, portfolio & RDAP ───────────────────────
  const step2RunningPlatforms: ResearchTracePlatform[] = [
    { id: "web", label: companyDomain || "Web", state: companyDomain || socials.website ? "scanning" : "checked" },
    { id: "youtube", label: "YouTube", state: socials.youtube ? "found" : "scanning" },
    { id: "instagram", label: "Instagram", state: socials.instagram ? "found" : "scanning" },
    { id: "facebook", label: "Facebook", state: socials.facebook ? "found" : "scanning" },
  ];
  const matchedProfileCountBeforeStep2 = Object.values(socials).filter(Boolean).length;
  emitStep({
    id: "company",
    label: "Cross-referencing web & socials",
    status: companyDomain || socials.website ? "running" : "done",
    detail:
      companyDomain ??
      socials.website ??
      (matchedProfileCountBeforeStep2 > 0
        ? `Matched ${matchedProfileCountBeforeStep2} ${
            matchedProfileCountBeforeStep2 === 1 ? "profile" : "profiles"
          } across ${profileNames.slice(0, 3).join(", ")}`
        : "No website domain resolved"),
    platforms: step2RunningPlatforms,
    discoveredDomains: extractDiscoveredHosts(),
  });

  const extraSubpageUrls: string[] = [];
  const safeSocialWebsite =
    socials.website &&
    !isMarketplaceOrPlatformDomain(socials.website) &&
    isAllowedEmployerDomain(
      (() => {
        try {
          return new URL(socials.website).hostname.toLowerCase().replace(/^www\./, "");
        } catch {
          return null;
        }
      })(),
      companyName,
      socials.website
    )
      ? socials.website
      : null;
  const discoveredPersonalCandidate = [
    ...discoveredPersonalSiteUrls,
    ...secondaryOwnedUrls,
  ].find(
    (u) =>
      !isMarketplaceOrPlatformDomain(u) &&
      !isLikelyDirectoryOrListingUrl(u) &&
      !isLinkInBioUrl(u)
  );
  let primarySiteUrl = companyDomain
    ? `https://${companyDomain}`
    : safeSocialWebsite || discoveredPersonalCandidate || null;

  // Crawl verified directory profile pages to harvest person-scoped outbound socials
  // and company links (people.connectedpakistan.pk/mairaj-shoaib → outsourceorigin.com).
  const directoryProfileUrls = [
    ...new Set(
      allKnownHitUrls
        .concat(citations.map((c) => c.url))
        .filter(
          (u) =>
            Boolean(u) &&
            (isLikelyDirectoryOrListingUrl(u) || (() => {
              try {
                return isDirectorySubdomainHost(new URL(u).hostname);
              } catch {
                return false;
              }
            })())
        )
        .filter((u) =>
          matchesTargetPersonName(u, [
            fullName ?? "",
            hints.nameHint ?? "",
          ].filter(Boolean))
        )
        .filter((u) => {
          try {
            const host = new URL(u).hostname.toLowerCase().replace(/^www\./, "");
            if (isMarketplaceOrPlatformDomain(host) && !isDirectorySubdomainHost(host)) {
              return false;
            }
            return true;
          } catch {
            return false;
          }
        })
        .slice(0, 2)
    ),
  ];
  if (directoryProfileUrls.length > 0 && Date.now() - startedAt < RESEARCH_DEADLINE_MS - 9_000) {
    const dirPages = await withTimeout(
      fetchPagesWithJinaAndTavily(directoryProfileUrls),
      7_500,
      [] as Array<Awaited<ReturnType<typeof fetchPagesWithJinaAndTavily>>[number]>
    );
    for (let idx = 0; idx < directoryProfileUrls.length; idx += 1) {
      const page = dirPages[idx];
      if (!page || !page.text) continue;
      const outbound = extractDirectoryProfileOutboundLinks(page.text, page.url);
      if (Object.keys(outbound.socials).length > 0) {
        socials = mergeLeadSocials(socials, outbound.socials);
      }
      if (!bookingUrl && outbound.bookingUrl) bookingUrl = outbound.bookingUrl;
      for (const email of outbound.emails) {
        if (!collectedEmails.some((e) => e.email.toLowerCase() === email)) {
          collectedEmails.push({
            email,
            status: "public",
            source: "Directory profile",
            sourceUrl: page.url,
            isGeneric: isGenericRoleEmail(email),
          });
        }
      }
      // Extract explicit role/employer if still missing.
      if (!companyName || !headline || /^(?:operator|professional)$/i.test(headline ?? "")) {
        const dirRole = extractRoleAndEmployerFromText(outbound.cleanedText);
        if (dirRole.employer) {
          const safeEmp = sanitizeCompanyNameForEmployer(dirRole.employer, dirRole.headline);
          if (
            safeEmp &&
            !isMarketplaceOrPlatformDomain(safeEmp) &&
            !isDirectorySubdomainHost(safeEmp)
          ) {
            if (!companyName) companyName = safeEmp;
            if (!anchor.companyName) anchor.companyName = safeEmp;
          }
        }
        if (dirRole.headline && (!headline || /^(?:operator|professional)$/i.test(headline))) {
          headline = dirRole.headline;
          if (!anchor.headline) anchor.headline = dirRole.headline;
        }
      }
      for (const site of outbound.websites) {
        let siteHost = "";
        try {
          siteHost = new URL(site).hostname.toLowerCase().replace(/^www\./, "");
        } catch {
          continue;
        }
        if (
          !siteHost ||
          isDirectorySubdomainHost(siteHost) ||
          isMarketplaceOrPlatformDomain(siteHost) ||
          isSocialPlatformDomain(siteHost) ||
          isLikelyDirectoryOrListingUrl(site)
        ) {
          continue;
        }
        if (!companyDomain) {
          const safeOutbound = isAllowedEmployerDomain(
            siteHost,
            companyName,
            null
          );
          if (safeOutbound) {
            companyDomain = safeOutbound;
            anchor.companyDomain = safeOutbound;
            socials = mergeLeadSocials(socials, { website: `https://${safeOutbound}` });
          }
        }
        addCitation(citations, {
          title: `${companyName || siteHost} website`,
          url: `https://${siteHost}`,
          kind: "website",
        });
      }
    }
  }
  // If employer domain was still unresolved, run a second targeted resolution now that
  // directory profiles may have revealed the employer name.
  if (
    !companyDomain &&
    companyName &&
    !isMarketplaceOrPlatformDomain(companyName) &&
    !isDirectorySubdomainHost(companyName) &&
    Date.now() - startedAt < RESEARCH_DEADLINE_MS - 7_000
  ) {
    try {
      const strippedEmployer = stripEmployerLegalSuffixes(companyName);
      const [intel, probed] = await Promise.all([
        withTimeout(resolveCompanyIntelViaSerper(strippedEmployer || companyName), 4_500, null),
        withTimeout(forceEmployerDomainProbe(strippedEmployer || companyName), 4_000, null),
      ]);
      if (intel?.domain) {
        const safeDom = isAllowedEmployerDomain(intel.domain, companyName, null);
        if (safeDom) {
          companyDomain = safeDom;
          anchor.companyDomain = safeDom;
          socials = mergeLeadSocials(socials, { website: `https://${safeDom}` });
          for (const email of intel.emails) {
            if (!collectedEmails.some((e) => e.email === email.email)) {
              collectedEmails.push(email);
            }
          }
        }
      }
      if (!companyDomain && probed) {
        const safeProbed = isAllowedEmployerDomain(probed, companyName, null);
        if (safeProbed) {
          companyDomain = safeProbed;
          anchor.companyDomain = safeProbed;
          socials = mergeLeadSocials(socials, { website: `https://${safeProbed}` });
        }
      }
    } catch {
      // Non-fatal
    }
  }
  primarySiteUrl = companyDomain
    ? `https://${companyDomain}`
    : safeSocialWebsite ||
      discoveredPersonalCandidate ||
      null;

  // Verify company homepage mentions the person or employer before crawling it.
  if (
    companyDomain &&
    !isMarketplaceOrPlatformDomain(companyDomain) &&
    !isDirectorySubdomainHost(companyDomain) &&
    Date.now() - startedAt < RESEARCH_DEADLINE_MS - 6_500
  ) {
    try {
      const verifier = await safeFetchPublicUrl(`https://${companyDomain}`, {
        timeoutMs: 3_000,
        maxBytes: 96 * 1024,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; FindLeadsResearch/1.0)",
          Accept: "text/html",
        },
      }).catch(() => null);
      if (verifier && verifier.status >= 200 && verifier.status < 400 && verifier.bodyText) {
        const visible = verifier.bodyText.slice(0, 16_000).toLowerCase();
        const employerNameCheck = stripEmployerLegalSuffixes(companyName);
        const employerCompact = (employerNameCheck || "").replace(/[^a-z0-9]/g, "");
        const mentionsEmployer =
          Boolean(employerCompact) &&
          employerCompact.length >= 4 &&
          visible.replace(/[^a-z0-9]/g, "").includes(employerCompact);
        const mentionsPerson =
          Boolean(fullName) &&
          matchesTargetPersonName(verifier.bodyText.slice(0, 40_000), [
            fullName ?? "",
          ]);
        if (!mentionsEmployer && !mentionsPerson) {
          const previousDomain = companyDomain.toLowerCase();
          companyDomain = null;
          anchor.companyDomain = null;
          if (
            socials.website &&
            socials.website.toLowerCase().includes(previousDomain)
          ) {
            delete socials.website;
          }
        }
      }
    } catch {
      // Keep resolved domain if homepage check fails transiently
    }
  }
  if (
    primarySiteUrl &&
    Date.now() - startedAt < RESEARCH_DEADLINE_MS - 5_500
  ) {
    const personalPortfolioToCrawl = [
      ...secondaryOwnedUrls,
      ...discoveredPersonalSiteUrls,
    ].find(
      (u) =>
        !isMarketplaceOrPlatformDomain(u) &&
        !isLikelyDirectoryOrListingUrl(u) &&
        !isLinkInBioUrl(u) &&
        u.replace(/\/+$/, "").toLowerCase() !==
          primarySiteUrl.replace(/\/+$/, "").toLowerCase()
    );
    const crawlTargets = [
      primarySiteUrl,
      ...(personalPortfolioToCrawl ? [personalPortfolioToCrawl] : []),
    ];
    let stackDomain = "";
    try {
      const primaryHost = new URL(primarySiteUrl)
        .hostname.toLowerCase()
        .replace(/^www\./, "");
      stackDomain = resolveTechStackProbeDomain({
        companyDomain,
        fullName,
        candidateDomains: [primaryHost, socials.website],
      });
    } catch {
      stackDomain = "";
    }
    const [crawledPages, rdapRes, dnsStackRes, supplementalRes] = await Promise.all([
      withTimeout(
        fetchPagesWithJinaAndTavily(crawlTargets),
        8_500,
        [] as Array<Awaited<ReturnType<typeof fetchPagesWithJinaAndTavily>>[number]>
      ),
      withTimeout(lookupDomainRdap(primarySiteUrl), 3_000, null),
      stackDomain
        ? withTimeout(analyzeDomainDnsStack(stackDomain), 2_400, null)
        : Promise.resolve(null),
      withTimeout(
        fetchSiteSupplementalDocs(primarySiteUrl, {
          hasDirectEmail: collectedEmails.length > 0,
          timeoutMs: 3_000,
        }),
        3_200,
        null as SiteSupplementalDocs | null
      ),
    ]);
    const homepageJinaRes = crawledPages[0] ?? null;
    const personalJinaRes = crawledPages[1] ?? null;
    const supplementalDocs = supplementalRes;

    const homepageRes = homepageJinaRes
      ? {
          status: 200,
          url: homepageJinaRes.url,
          bodyText: homepageJinaRes.text,
          headers: homepageJinaRes.headers,
        }
      : null;
    const personalSiteRes = personalJinaRes
      ? {
          status: 200,
          url: personalJinaRes.url,
          bodyText: personalJinaRes.text,
        }
      : null;

    if (homepageJinaRes && stackDomain) {
      const httpTools = dnsStackRes
        ? fingerprintHttpStack(homepageJinaRes.text, homepageJinaRes.headers ?? {})
        : [];
      if (dnsStackRes || httpTools.length > 0) {
        const merged = mergeTechStackSignals(
          stackDomain,
          dnsStackRes,
          httpTools
        );
        const scopedStack = scopeTechStackToVerifiedDomain(merged, {
          companyDomain,
          fullName,
          socialsWebsite: socials.website,
        });
        if (
          scopedStack &&
          (scopedStack.emailProvider ||
            scopedStack.tools.length > 0 ||
            scopedStack.dmarcPolicy)
        ) {
          techStack = scopedStack;
        }
      }
    }

    let foundEmailOnSitePage = false;

    if (homepageRes && !bookingUrl) {
      bookingUrl = extractBookingUrl(homepageRes.bodyText);
    }
    if (personalSiteRes && !bookingUrl) {
      bookingUrl = extractBookingUrl(personalSiteRes.bodyText);
    }

    if (homepageRes) {
      const nextArtifacts = extractNextDataArtifacts(homepageRes.bodyText);
      if (!bookingUrl && nextArtifacts.bookingUrl) {
        bookingUrl = nextArtifacts.bookingUrl;
      }
      if (Object.keys(nextArtifacts.socials).length > 0) {
        socials = mergeLeadSocials(socials, nextArtifacts.socials);
      }
      for (const nextEmail of nextArtifacts.emails) {
        if (!collectedEmails.some((e) => e.email === nextEmail)) {
          collectedEmails.push({
            email: nextEmail,
            status: "public",
            source: "Next.js data",
            sourceUrl: homepageRes.url,
            isGeneric: isGenericRoleEmail(nextEmail),
          });
        }
      }
    }
    if (personalSiteRes) {
      const nextArtifacts = extractNextDataArtifacts(personalSiteRes.bodyText);
      if (!bookingUrl && nextArtifacts.bookingUrl) {
        bookingUrl = nextArtifacts.bookingUrl;
      }
      if (Object.keys(nextArtifacts.socials).length > 0) {
        socials = mergeLeadSocials(socials, nextArtifacts.socials);
      }
      for (const nextEmail of nextArtifacts.emails) {
        if (!collectedEmails.some((e) => e.email === nextEmail)) {
          collectedEmails.push({
            email: nextEmail,
            status: "public",
            source: "Next.js data",
            sourceUrl: personalSiteRes.url,
            isGeneric: isGenericRoleEmail(nextEmail),
          });
        }
      }
    }

    if (
      personalSiteRes &&
      personalSiteRes.status >= 200 &&
      personalSiteRes.status < 400
    ) {
      const pSocials = extractCanonicalSocialProfiles(
        personalSiteRes.bodyText,
        personalSiteRes.url
      );
      for (const [key, val] of Object.entries(pSocials)) {
        if (!val) continue;
        if (isPersonalHandleForPerson(val, fullName, anchor.companyAliases)) {
          socials = mergeLeadSocials(socials, { [key]: val });
        }
      }
      const personalEmails = extractEmailsFromText(
        personalSiteRes.bodyText,
        personalSiteRes.url,
        "Personal website"
      );
      for (const foundEmail of personalEmails) {
        const cleanEmail = foundEmail.email;
        if (
          isLikelyPlatformOrGenericEmail(cleanEmail, {
            employerDomain: companyDomain,
            employerName: companyName,
            sourceUrl: personalSiteRes.url,
            personName: fullName,
          }) &&
          !isFreeEmailDomain(cleanEmail)
        ) {
          continue;
        }
        foundEmailOnSitePage = true;
        if (!collectedEmails.some((e) => e.email === cleanEmail)) {
          collectedEmails.push({
            email: cleanEmail,
            status: "public",
            source: "Personal website",
            sourceUrl: personalSiteRes.url,
            isGeneric: isGenericRoleEmail(cleanEmail),
          });
        }
      }
      extraSubpageUrls.push(personalSiteRes.url);
      addCitation(citations, {
        title: personalSiteRes.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, ""),
        url: personalSiteRes.url,
        kind: "website",
      });
    }

    if (
      homepageRes &&
      homepageRes.status >= 200 &&
      homepageRes.status < 400 &&
      isCandidateSourceConsistentWithAnchor(
        { url: homepageRes.url, bodyText: homepageRes.bodyText },
        anchor
      )
    ) {
      try {
        websiteSnapshot = extractSiteSnapshot(homepageRes.bodyText, homepageRes.url);
        addCitation(citations, {
          title: companyDomain || homepageRes.url,
          url: homepageRes.url,
          kind: "website",
        });

        const pageSocials = extractCanonicalSocialProfiles(
          homepageRes.bodyText,
          homepageRes.url
        );
        // Separate employer/company footer socials from personal socials strictly!
        for (const [key, val] of Object.entries(pageSocials)) {
          if (!val) continue;
          if (isPersonalHandleForPerson(val, fullName, anchor.companyAliases)) {
            socials = mergeLeadSocials(socials, { [key]: val });
          } else if (
            key === "linkedin" ||
            key === "x" ||
            key === "instagram" ||
            key === "facebook" ||
            key === "website"
          ) {
            assignCompanySocial(key, val);
          }
        }
        if (companyDomain) {
          assignCompanySocial("website", `https://${companyDomain}`);
        }

        phone = phone || extractPublicPhone(homepageRes.bodyText);

        const homepageEmails = extractEmailsFromText(
          homepageRes.bodyText,
          homepageRes.url,
          "Company website"
        );
        for (const foundEmail of homepageEmails) {
          const cleanEmail = foundEmail.email;
          if (
            isLikelyPlatformOrGenericEmail(cleanEmail, {
              employerDomain: companyDomain,
              employerName: companyName,
              sourceUrl: homepageRes.url,
              personName: fullName,
            }) &&
            !isFreeEmailDomain(cleanEmail)
          ) {
            continue;
          }
          foundEmailOnSitePage = true;
          if (!collectedEmails.some((e) => e.email === cleanEmail)) {
            collectedEmails.push({
              email: cleanEmail,
              status: "public",
              source: "Company website",
              sourceUrl: homepageRes.url,
              isGeneric: isGenericRoleEmail(cleanEmail),
            });
          }
        }

        const jsonLdPeople = extractJsonLdPeople(homepageRes.bodyText);
        for (const person of jsonLdPeople) {
          if (!fullName && isPlausiblePersonName(person.name)) {
            fullName = person.name;
          }
          if (!headline && person.jobTitle) {
            headline = person.jobTitle;
          }
          if (
            !companyName &&
            person.companyName &&
            !isMarketplaceOrPlatformDomain(person.companyName) &&
            !isDirectorySubdomainHost(person.companyName)
          ) {
            const safeJsonLdCompany = sanitizeCompanyNameForEmployer(person.companyName, person.jobTitle);
            if (safeJsonLdCompany) companyName = safeJsonLdCompany;
          }
          if (person.email && !isPlaceholderOrJunkEmail(person.email)) {
            foundEmailOnSitePage = true;
            collectedEmails.push({
              email: person.email,
              status: "public",
              source: "Structured website metadata",
              sourceUrl: homepageRes.url,
              isGeneric: isGenericRoleEmail(person.email),
            });
          }
        }

        extraSubpageUrls.push(
          ...selectHighSignalInternalPages(homepageRes.bodyText, homepageRes.url)
        );
      } catch {
        // Non-fatal HTML parsing error; continue with already collected signals
      }
    }

    if (supplementalDocs) {
      if (supplementalDocs.llmsTxtSummary) {
        llmsTxtSummary = supplementalDocs.llmsTxtSummary;
      } else if (!llmsTxtSummary && primarySiteUrl) {
        llmsTxtSummary = null;
      }
      if (!foundEmailOnSitePage && collectedEmails.length === 0) {
        if (Object.keys(supplementalDocs.socials).length > 0) {
          socials = mergeLeadSocials(socials, supplementalDocs.socials);
        }
        for (const em of supplementalDocs.emails) {
          if (collectedEmails.some((e) => e.email === em.email)) continue;
          collectedEmails.push({
            ...em,
            source: em.source || "Legal imprint",
            isGeneric: isGenericRoleEmail(em.email),
          });
        }
        for (const imprintUrl of supplementalDocs.imprintUrls) {
          addCitation(citations, {
            title: `Legal imprint (${new URL(imprintUrl).hostname.replace(/^www\./, "")})`,
            url: imprintUrl,
            kind: "website",
          });
        }
      }
    }

    if (rdapRes) {
      addCitation(citations, {
        title: `Domain registry (${rdapRes.ageYears}y)`,
        url: rdapRes.rdapUrl,
        kind: "rdap",
      });
    }
    // Mine role/employer from crawled homepage + verified sources before final synthesis.
    const postCrawlCorpus = [
      websiteSnapshot ?? "",
      ...(homepageRes?.bodyText ?? ""),
      ...(personalSiteRes?.bodyText ?? ""),
      ...allSerperResults
        .flatMap((b) => b.hits)
        .map((h) => `${h.title}. ${h.snippet}`),
      groundingRes?.summaryText ?? "",
    ].join(" ");
    const postCrawlRole = extractRoleAndEmployerFromText(postCrawlCorpus);
    if (postCrawlRole.employer) {
      const safePostEmployer = sanitizeCompanyNameForEmployer(
        postCrawlRole.employer,
        postCrawlRole.headline
      );
      if (
        safePostEmployer &&
        !isMarketplaceOrPlatformDomain(safePostEmployer) &&
        !isDirectorySubdomainHost(safePostEmployer) &&
        (!companyName ||
          /^(?:operator|professional|unknown)$/i.test(companyName) ||
          isDirectorySubdomainHost(companyName) ||
          isMarketplaceOrPlatformName(companyName))
      ) {
        companyName = safePostEmployer;
        anchor.companyName = anchor.companyName || safePostEmployer;
      }
    }
    if (
      postCrawlRole.headline &&
      (!headline ||
        /^(?:operator|professional)$/i.test(headline) ||
        /\boperating\s+at\b/i.test(headline))
    ) {
      headline = postCrawlRole.headline.replace(/\s+operating\s+at\s+\S+/gi, "").trim();
      anchor.headline = anchor.headline || headline;
    }


    const scannedProfileCount = Object.values(socials).filter(Boolean).length;
    emitStep({
      id: "company",
      label: "Cross-referencing web & socials",
      status: "done",
      detail: `Scanned ${companyDomain || primarySiteUrl}${
        scannedProfileCount > 0 ? ` · ${scannedProfileCount} profiles` : ""
      }`,
    });
  }

  // Optional targeted Serper query 2 if email & company domain are still missing and budget remains
  if (
    collectedEmails.length === 0 &&
    (fullName || hints.xHandle) &&
    (companyDomain || companyName) &&
    externalDiscoveryCalls < 5 &&
    Date.now() - startedAt < 9_500
  ) {
    try {
      externalDiscoveryCalls += 1;
      const contactQuery = `"${fullName || hints.xHandle}" "${companyDomain || companyName}" email OR contact OR substack OR podcast`;
      const serper2 = await withTimeout(
        searchPersonSerperXRay(contactQuery),
        4_500,
        null
      );
      if (serper2) {
        const filteredSerper2Emails = serper2.emails.filter(
          (em) => em.sourceUrl && isHitRelevantToTarget({
            title: em.source ?? "",
            link: em.sourceUrl,
            snippet: em.email,
          })
        );
        collectedEmails.push(...filteredSerper2Emails);
        socials = mergeLeadSocials(socials, serper2.socials);
        const relevantCitations = serper2.citations.filter((c) =>
          isHitRelevantToTarget({ title: c.title, link: c.url, snippet: "" })
        );
        for (const c of relevantCitations.slice(0, 2)) {
          addCitation(citations, c);
        }
      }
    } catch {
      // Non-fatal follow-up Serper error
    }
  }

  // ── Step 3: Run Email Waterfall + Verification ───────────────────────────
  emitStep({
    id: "email",
    label: "Scanning domain & verifying mailbox",
    status: "running",
    platforms: [
      { id: "mail", label: "Mailbox", state: "scanning" },
      ...(companyDomain
        ? [{ id: "web" as const, label: companyDomain, state: "scanning" as const }]
        : []),
    ],
    discoveredDomains: extractDiscoveredHosts(),
  });

  const firstNameToken = fullName?.trim().split(/\s+/)[0] ?? "";
  const firstNameVariants = firstNameToken
    ? expandFirstNameVariants(firstNameToken)
    : [];

  const allKnownUrlsForGate = [
    ...allKnownHitUrls,
    ...Object.values(socials).filter((u): u is string => typeof u === "string"),
    ...citations.map((c) => c.url),
  ];
  const allowCorporateGuessing = shouldAllowCorporateEmailGuessing({
    companyDomain,
    companyName,
    headline,
    relationshipType,
    knownUrls: allKnownUrlsForGate,
  });

  // Never keep unverified pattern emails on marketplace/platform domains OR third-party personal emails (e.g. david@edgestudio.com for Roy Coughlan!)
  const ownerMatchTokens = new Set<string>();
  for (const tok of (fullName ?? "").toLowerCase().split(/[^a-z0-9]+/)) {
    if (tok.length >= 3) ownerMatchTokens.add(tok);
  }
  for (const alt of alternateNames) {
    for (const tok of alt.toLowerCase().split(/[^a-z0-9]+/)) {
      if (tok.length >= 4 && !/^(?:the|and|for)$/.test(tok)) {
        ownerMatchTokens.add(tok);
      }
    }
  }
  const ownedDomainSet = new Set<string>();
  if (companyDomain) ownedDomainSet.add(companyDomain.toLowerCase().replace(/^www\./, ""));
  for (const siteUrl of secondaryOwnedUrls) {
    try {
      ownedDomainSet.add(new URL(siteUrl).hostname.toLowerCase().replace(/^www\./, ""));
    } catch {
      // ignore
    }
  }

  const filteredInitialEmails = collectedEmails.filter((em) => {
    const [local = "", dom = ""] = em.email.toLowerCase().split("@");
    const cleanDom = dom.replace(/^www\./, "");
    if (
      isLikelyPlatformOrGenericEmail(em.email, {
        employerDomain: companyDomain,
        employerName: companyName,
        sourceUrl: em.sourceUrl,
        personName: fullName,
      })
    ) {
      return false;
    }
    if (
      isMarketplaceOrPlatformDomain(cleanDom) &&
      em.status === "pattern" &&
      !allowCorporateGuessing
    ) {
      return false;
    }
    if (
      isMarketplaceOrPlatformDomain(cleanDom) &&
      relationshipType !== "employee"
    ) {
      return false;
    }
    // Common-name + explicit-company context lock: drop institutional/personal emails
    // from unrelated sources (e.g. @ccny.cuny.edu) unless the source mentions the target company.
    if (
      hasExplicitOrgContext &&
      !shouldKeepEmailForExplicitOrgContext({
        email: em.email,
        source: em.source,
        sourceUrl: em.sourceUrl,
        contextText: em.contextText,
        orgTerms: explicitOrgContextTerms,
        ownedDomains: [...ownedDomainSet],
      })
    ) {
      return false;
    }
    // Strict third-party personal email guard: drop e.g. david@edgestudio.com when researching Roy Coughlan!
    if (
      em.source !== "Provided input" &&
      em.source !== "Podcast RSS" &&
      em.source !== "GitHub profile" &&
      em.source !== "GitHub commit" &&
      em.source !== "Hacker News profile" &&
      em.source !== "npm registry" &&
      em.source !== "PyPI metadata" &&
      em.source !== "Gravatar" &&
      ownerMatchTokens.size > 0 &&
      !ownedDomainSet.has(cleanDom) &&
      !isGenericRoleEmail(em.email)
    ) {
      const localMatchesOwner = [...ownerMatchTokens].some(
        (tok) => local.includes(tok) || cleanDom.includes(tok)
      );
      if (!localMatchesOwner) {
        return false;
      }
    }
    return true;
  });

  const mxGatedInitialEmails = await withTimeout(
    filterPublicEmailsByMx(filteredInitialEmails),
    2_500,
    filteredInitialEmails
  );
  let waterfallResult: Awaited<ReturnType<typeof runEmailDiscoveryWaterfall>>;
  if (Date.now() - startedAt < RESEARCH_DEADLINE_MS - 2_000) {
    try {
      waterfallResult = await runEmailDiscoveryWaterfall({
        companyDomain: allowCorporateGuessing ? companyDomain : null,
        companyName,
        headline,
        relationshipType,
        knownUrls: allKnownUrlsForGate,
        allowPatternGuessing: allowCorporateGuessing,
        fullName,
        firstNameVariants,
        initialEmails: mxGatedInitialEmails,
        extraPageUrls: extraSubpageUrls,
      });
    } catch {
      const fallbackEmails = rankDiscoveredEmails(mxGatedInitialEmails);
      waterfallResult = {
        emails: fallbackEmails,
        bestEmail: fallbackEmails[0] ?? null,
        pagesScanned: 0,
        hasMx: false,
      };
    }
  } else {
    const fallbackEmails = rankDiscoveredEmails(mxGatedInitialEmails);
    waterfallResult = {
      emails: fallbackEmails,
      bestEmail: fallbackEmails[0] ?? null,
      pagesScanned: 0,
      hasMx: false,
    };
  }

  // Gravatar v3 enrichment (max 2 candidate emails, strict name/social identity match)
  const gravatarCandidates = (() => {
    const rank: Record<string, number> = {
      verified: 0,
      public: 1,
      catch_all: 2,
      pattern: 3,
      invalid: 9,
    };
    const sorted = [...(waterfallResult.emails ?? [])]
      .filter((e) => e.email && e.email.includes("@") && e.status !== "invalid")
      .sort((a, b) => (rank[a.status] ?? 5) - (rank[b.status] ?? 5))
      .map((e) => e.email);
    const generated: string[] = [];
    if (
      companyDomain &&
      fullName &&
      !isMarketplaceOrPlatformDomain(companyDomain)
    ) {
      const parts = fullName.trim().split(/\s+/).filter(Boolean);
      if (parts.length >= 2) {
        const first = parts[0].toLowerCase().replace(/[^a-z]/g, "");
        const last = parts[parts.length - 1].toLowerCase().replace(/[^a-z]/g, "");
        if (first && last) {
          generated.push(`${first}@${companyDomain}`, `${first}.${last}@${companyDomain}`);
        }
      }
    }
    return [...new Set([...sorted, ...generated])];
  })();
  let gravatarEnrichment: GravatarEnrichmentResult | null = null;
  if (
    gravatarCandidates.length > 0 &&
    (fullName || Object.keys(socials).length > 0) &&
    Date.now() - startedAt < RESEARCH_DEADLINE_MS - 1_000
  ) {
    gravatarEnrichment = await withTimeout(
      enrichFromGravatar(
        gravatarCandidates,
        fullName || anchor.fullName || "",
        Object.values(socials).filter(
          (u): u is string => typeof u === "string" && u.startsWith("http")
        )
      ),
      2_600,
      null
    );
  }
  if (gravatarEnrichment) {
    if (Object.keys(gravatarEnrichment.verifiedSocials).length > 0) {
      socials = mergeLeadSocials(socials, gravatarEnrichment.verifiedSocials);
    }
    if (!bookingUrl && gravatarEnrichment.websiteUrl) {
      // keep website URL in socials only; booking handled elsewhere
    }
    const matchedEmail = gravatarEnrichment.email.toLowerCase();
    let boosted = false;
    waterfallResult.emails = waterfallResult.emails.map((entry) => {
      if (entry.email.toLowerCase() !== matchedEmail) return entry;
      boosted = true;
      const upgradedStatus =
        entry.status === "verified" || entry.status === "public"
          ? entry.status
          : "public";
      return {
        ...entry,
        status: upgradedStatus,
        source: entry.source.includes("Gravatar")
          ? entry.source
          : `${entry.source} · Gravatar`,
      };
    });
    if (!boosted) {
      waterfallResult.emails = [
        {
          email: matchedEmail,
          status: "public",
          source: "Gravatar",
          sourceUrl: "https://gravatar.com/",
          isGeneric: isGenericRoleEmail(matchedEmail),
        },
        ...waterfallResult.emails,
      ];
    }
    const ranked = rankDiscoveredEmails(waterfallResult.emails);
    waterfallResult.emails = ranked;
    waterfallResult.bestEmail = ranked[0] ?? waterfallResult.bestEmail;
  }

  // Per-person email attribution guard: never promote another person's mailbox
  // (e.g. a colleague at the same org) into the primary WORK EMAIL slot.
  {
    const verifiedHandles = getVerifiedHandlesForDossier({
      fullName,
      alternateNames,
      socials,
    });
    const verifiedDomains = getVerifiedDomainsForDossier({
      fullName,
      companyDomain,
      socials,
    });
    const alignedEmails = waterfallResult.emails.filter((entry) =>
      isEmailAlignedWithPerson({
        email: entry.email,
        fullName,
        companyDomain,
        verifiedDomains,
        verifiedHandles,
      }).aligned
    );
    waterfallResult.emails = alignedEmails;
    waterfallResult.bestEmail = waterfallResult.bestEmail
      ? alignedEmails.find((entry) =>
          isSameEmailIdentity(entry.email, waterfallResult.bestEmail!.email)
        ) ?? alignedEmails[0] ?? null
      : alignedEmails[0] ?? null;
  }

  const emailSkippedForFreelancer =
    !waterfallResult.bestEmail &&
    !allowCorporateGuessing &&
    (relationshipType === "freelancer" ||
      relationshipType === "creator" ||
      Boolean(platformContextHint));

  const emailDetail = waterfallResult.bestEmail
    ? `Found ${waterfallResult.bestEmail.email} (${formatEmailStatusLabel(
        waterfallResult.bestEmail.status
      )})`
    : emailSkippedForFreelancer
      ? `Skipped corporate guess (${
          relationshipType === "creator" ? "creator" : "freelancer"
        } profile)`
      : "No verified work email found";

  emitStep({
    id: "email",
    label: "Scanning domain & verifying mailbox",
    status: emailSkippedForFreelancer ? "skipped" : "done",
    detail: emailDetail,
    platforms: [
      {
        id: "mail",
        label: "Mailbox",
        state: waterfallResult.bestEmail
          ? "found"
          : emailSkippedForFreelancer
            ? "skipped"
            : "checked",
      },
    ],
    discoveredDomains: extractDiscoveredHosts(),
  });

  // ── Step 4: Synthesize grounded bio & hooks (zero hallucinated facts) ────
  emitStep({
    id: "synthesize",
    label: "Synthesizing brief & hooks",
    status: "running",
  });

  const companyHomepageTitle = extractTitleFromSiteSnapshot(websiteSnapshot);
  const sanitizedAnchorHeadline = anchor.headline
    ? sanitizeLeadHeadline(
        anchor.headline,
        input.prompt,
        null,
        fullName,
        companyName,
        companyHomepageTitle
      )
    : null;
  const sanitizedHeadline = headline
    ? sanitizeLeadHeadline(
        headline,
        input.prompt,
        null,
        fullName,
        companyName,
        companyHomepageTitle
      )
    : null;
  const cleanHeadline = pickConcreteHeadline([
    sanitizedAnchorHeadline,
    sanitizedHeadline,
    anchor.headline,
    headline,
  ]);

  // Ensure every corroborated social/owned profile URL is registered in citations before final substance check
  const socialCitationLabels: Array<[keyof LeadSocials, string, ResearchSourceCitation["kind"]]> = [
    ["linkedin", "LinkedIn profile", "linkedin"],
    ["fiverr", "Fiverr profile", "web"],
    ["upwork", "Upwork profile", "web"],
    ["podcast", "Podcast", "web"],
    ["youtube", "YouTube channel", "web"],
    ["facebook", "Facebook profile", "web"],
    ["instagram", "Instagram profile", "web"],
    ["x", "X profile", "x"],
    ["github", "GitHub profile", "github"],
    ["skool", "Skool community", "web"],
    ["website", "Personal website", "website"],
  ];
  for (const [key, label, kind] of socialCitationLabels) {
    const val = socials[key];
    if (typeof val !== "string" || !val.startsWith("http")) continue;
    if (
      key === "website" &&
      (isDirectorySubdomainHost(val) || isLikelyDirectoryOrListingUrl(val))
    ) {
      continue;
    }
    addCitation(citations, {
      title: fullName ? `${fullName} — ${label}` : label,
      url: val,
      kind,
    });
  }
  const socialUrlNormSet = new Set(
    Object.values(socials)
      .filter((u): u is string => typeof u === "string" && u.startsWith("http"))
      .map((u) => normalizeCitationUrl(u))
  );

  // Preserve matching directory/profile sources even when employer-domain gating
  // rejected them as employer websites: a title/snippet naming the full person
  // is a valid identity public record.
  const matchingProfileSourceMap = new Map<string, ResearchSourceCitation>();
  for (const bundle of allSerperResults) {
    for (const hit of bundle.hits) {
      const hay = `${hit.title} ${hit.snippet} ${hit.link}`;
      const targetNamesForMap = [fullName ?? "", anchor.fullName ?? "", hints.nameHint ?? ""].filter(Boolean);
      const matchesFullName =
        targetNamesForMap.length > 0 &&
        matchesTargetPersonName(hay, targetNamesForMap);
      if (!matchesFullName) continue;
      if (hasExplicitOrgContext) {
        const hitHay = `${hit.title} ${hit.snippet} ${hit.link}`;
        const hitHost = (() => {
          try {
            return new URL(hit.link).hostname.toLowerCase().replace(/^www\./, "");
          } catch {
            return "";
          }
        })();
        const isDirectoryProfileHost =
          Boolean(hitHost) &&
          (isDirectorySubdomainHost(hitHost) ||
            /(?:himalayas\.app|theorg\.com|wellfound\.com|angel\.co|connectedpakistan\.pk)$/i.test(
              hitHost
            ));
        const isSocialProfileHost =
          Boolean(hitHost) &&
          /(?:linkedin\.com|x\.com|twitter\.com|instagram\.com|facebook\.com|tiktok\.com|youtube\.com)$/i.test(
            hitHost
          );
        const isOwnedCompanyDomain = explicitOrgContextTerms.some((term) => {
          const clean = term.replace(/^https?:\/\//, "").replace(/^www\./, "");
          return clean.includes(".") && hit.link.toLowerCase().includes(clean);
        });
        const isVerifiedSocialUrl = socialUrlNormSet.has(normalizeCitationUrl(hit.link));
        const mentionsOrg = textMentionsExplicitOrg(hitHay);
        // Directory profiles that explicitly name the person stay as identity records;
        // social/secondary profiles and unrelated sources require company context.
        if (
          !mentionsOrg &&
          !isOwnedCompanyDomain &&
          !isVerifiedSocialUrl &&
          (isSocialProfileHost || !isDirectoryProfileHost)
        ) {
          continue;
        }
      }
      if (isThirdPartyLinkedInPostTitle(hit.title, fullName)) continue;
      const norm = normalizeCitationUrl(hit.link);
      if (!norm || matchingProfileSourceMap.has(norm)) continue;
      matchingProfileSourceMap.set(norm, {
        title: hit.title.slice(0, 90) || norm,
        url: hit.link,
        kind: hit.link.includes("linkedin.com")
          ? "linkedin"
          : hit.link.includes("x.com") || hit.link.includes("twitter.com")
            ? "x"
            : hit.link.includes("github.com")
              ? "github"
              : "web",
      });
    }
  }

  // Final homonym purge & filter out third-party LinkedIn posts (never drop already-verified profile URLs!)
  const finalTargetNames = [
    ...new Set(
      [fullName ?? "", anchor.fullName ?? "", hints.nameHint ?? ""].filter(Boolean)
    ),
  ];
  const cleanCitations = deduplicateSources([
    ...citations.filter((citation) => {
      if (isThirdPartyLinkedInPostTitle(citation.title, fullName)) return false;
      const citeUrl = citation.url;
      if (socialUrlNormSet.has(normalizeCitationUrl(citeUrl))) return true;
      if (
        companyDomain &&
        citeUrl.toLowerCase().includes(companyDomain.toLowerCase())
      ) {
        return true;
      }
      if (citation.kind === "rdap") return true;
      const citeHost = (() => {
        try {
          return new URL(citeUrl).hostname.toLowerCase().replace(/^www\./, "");
        } catch {
          return "";
        }
      })();
      const isDirectorySource =
        Boolean(citeHost) &&
        (isDirectorySubdomainHost(citeHost) ||
          isMarketplaceOrPlatformDomain(citeHost));
      const citeText = `${citation.title} ${citeUrl}`;
      const mentionsTarget =
        finalTargetNames.length === 0 ||
        matchesTargetPersonName(citeText, finalTargetNames);
      const mentionsEmployer = companyName
        ? matchesTargetPersonName(citeText, [companyName])
        : false;
      if (!isDirectorySource && !mentionsTarget && !mentionsEmployer) {
        return false;
      }
      if (
        !isDirectorySource &&
        finalTargetNames.length > 0 &&
        !mentionsTarget &&
        !mentionsEmployer
      ) {
        return false;
      }
      return isCandidateSourceConsistentWithAnchor(
        { url: citation.url, title: citation.title },
        anchor
      );
    }),
    ...matchingProfileSourceMap.values(),
  ]);
  const cleanRecentSignals = recentSignals.filter(
    (sig) => !isThirdPartyLinkedInPostTitle(sig.text, fullName)
  );

  const deterministicBrief = buildDeterministicBriefMarkdown({
    fullName,
    headline: cleanHeadline,
    companyName,
    companyDomain,
    bestEmail: waterfallResult.bestEmail,
    emailCount: waterfallResult.emails.length,
    socials,
    websiteSnapshot,
    githubRepos: githubContext?.topRepos,
  });

  const safeFullName = isPlaceholderIdentityValue(fullName)
    ? anchor.fullName && !isPlaceholderIdentityValue(anchor.fullName)
      ? anchor.fullName
      : handoffAuthor?.fullName && !isPlaceholderIdentityValue(handoffAuthor.fullName)
        ? handoffAuthor.fullName
        : null
    : fullName;
  const safeCompanyName = sanitizeCompanyNameForEmployer(
    isPlaceholderIdentityValue(companyName)
      ? anchor.companyName && !isPlaceholderIdentityValue(anchor.companyName)
        ? anchor.companyName
        : null
      : companyName,
    cleanHeadline
  );
  const safeCompanyDomain = normalizeEmployerDomain(
    companyDomain,
    safeCompanyName,
    {
      confirmedEmployee: relationshipType === "employee",
      sourceUrl: null,
    }
  );

  if (
    socials.website &&
    (isDirectorySubdomainHost(socials.website) ||
      isLikelyDirectoryOrListingUrl(socials.website) ||
      isMarketplaceOrPlatformDomain(socials.website))
  ) {
    delete socials.website;
  }
  if (hasExplicitOrgContext) {
    const strictName = fullName && fullName.trim().split(/\s+/).length >= 2 ? fullName : null;
    for (const socialKey of ["instagram", "facebook", "x"] as const) {
      const socialUrl = socials[socialKey];
      if (!socialUrl) continue;
      const handle = socialUrl.toLowerCase().replace(/^https?:\/\/(?:www\.)?/, "").replace(/\/+$/, "");
      const isExplicitHandle =
        (socialKey === "x" && hints.xHandle && handle.includes(hints.xHandle.toLowerCase()));
      if (isExplicitHandle) continue;
      // With an explicit company lock, only accept handles matching the full real name
      // (not just the first name, which lets homonyms like @waquarr slip in).
      const matchesName = strictName
        ? matchesTargetPersonName(handle, [strictName])
        : matchesTargetPersonName(handle, [fullName ?? "", hints.nameHint ?? ""].filter(Boolean));
      if (!matchesName) {
        delete socials[socialKey];
      }
    }
  }
  const osintSignals: NonNullable<LeadDossier["osintSignals"]> = {
    ...(gravatarEnrichment ? { gravatarMatched: true } : {}),
    hnHandle: hnProfile?.handle ?? null,
    hnKarma: hnProfile?.karma ?? null,
    hnAbout: hnProfile?.aboutText ?? null,
    ...(ossPackages.length > 0 ? { ossPackages: ossPackages.slice(0, 4) } : {}),
    llmsTxtSummary,
  };
  const resolvedAvatarUrl =
    githubAvatarUrl ||
    gravatarEnrichment?.avatarUrl ||
    null;

  const baseDossier: LeadDossier = {
    cacheKey,
    fullName: safeFullName,
    headline: isPlaceholderIdentityValue(cleanHeadline) ? null : cleanHeadline,
    companyName: safeCompanyName,
    companyDomain: safeCompanyDomain,
    location,
    ...(relationshipType ? { relationshipType } : {}),
    ...(alternateNames.length > 0 ? { alternateNames } : {}),
    ...(skillsOrTools.length > 0 ? { skillsOrTools } : {}),
    ...(bookingUrl ? { bookingUrl } : {}),
    bioSummary: buildDeterministicSummary({
      fullName: safeFullName,
      headline: isPlaceholderIdentityValue(cleanHeadline) ? null : cleanHeadline,
      companyName: safeCompanyName,
      companyDomain: safeCompanyDomain,
      bestEmail: waterfallResult.bestEmail,
      socials,
    }),
    avatarUrl: resolvedAvatarUrl,
    ...(techStack ? { techStack } : {}),
    osintSignals,
    emails: waterfallResult.emails,
    bestEmail: waterfallResult.bestEmail,
    phone,
    whatsappUrl: buildWhatsAppUrl(phone),
    socials,
    ...(Object.keys(companySocials).length > 0 ? { companySocials } : {}),
    recentSignals: cleanRecentSignals.slice(0, 4),
    outreachHooks: buildGroundedDeterministicHooks({
      fullName,
      headline: cleanHeadline,
      companyName,
      companyDomain,
      websiteSnapshot,
      githubRepos: githubContext?.topRepos,
      recentSignals: cleanRecentSignals,
      leadContext: input.leadContext,
      ossPackages,
      techStack,
      hnAbout: hnProfile?.aboutText ?? null,
      llmsTxtSummary,
    }),
    sources: cleanCitations.slice(0, 8),
    updatedAt: new Date().toISOString(),
  };

  let llmSynthesis: {
    bioSummary?: string;
    briefMarkdown?: string;
    outreachHooks?: string[];
  } | null = null;

  // Stage 4 synthesis ALWAYS gets its own dedicated un-starved 9s timeout!
  const systemPrompt = [
    "You are an executive B2B lead researcher summarizing verified dossier findings.",
    "CRITICAL RULE: NEVER invent or guess any email address, phone number, job title, or URL that is not in the provided verified JSON.",
    "NEVER claim a person works at or is 'operating at LinkedIn', 'operating at Reddit', 'operating at X', or any social/job-board/directory/org-chart platform (himalayas.app, theorg.com, inite.ai, toolify.ai, g2.com, etc.) just because a profile or report is hosted there! Use their real employer name (e.g. BTAB Group) and only mention a verified employer domain (e.g. btabcorp.com) — otherwise omit the domain.",
    "FOCUS ON THE PERSON: Focus strictly on what THIS specific person talks about, builds, or leads (using recentSignals, talks, podcasts, posts, GitHub repos, OSS packages, Hacker News bio, tech stack, and headline). NEVER repeat generic corporate homepage boilerplate.",
    "When techStack, ossPackages, hnAbout, or llmsTxtSummary are present, weave 1-2 concrete references into outreachHooks (e.g. their npm/PyPI package or visible email stack) — never invent unlisted tools or packages.",
    "When bestEmail is null, write natural human prose (e.g. 'No direct work email surfaced yet, so LinkedIn is the cleanest way in.'). NEVER print raw system strings like 'Primary contact: `None` (unavailable)'.",
    "bioSummary: Write a crisp 2-sentence plain-text overview about this person (<= 260 chars, zero emojis, zero markdown).",
    "briefMarkdown: Write 2 to 3 concrete, high-signal conversational sentences like a sharp human researcher speaking beside the Contact Profile panel (strictly <= 105 words, zero emojis, zero bullet lists, 100% grounded in verified facts). Draw naturally on skillsOrTools, location, studio/company name, and ALL verified reachable platforms (never just echoing the raw headline verbatim!). DO NOT print headings like 'Key Findings' or rigid fields like 'Best route:', 'Active presence:', or 'Positioning angle:'.",
    "RELATIONSHIP ACCURACY: If relationshipType is 'freelancer' or 'creator', NEVER say they 'work at Fiverr' or 'are employed by Upwork/YouTube'. Describe them accurately as a freelance specialist / creator on that platform (mentioning their own studio, skills/tools, location, and reachable profile channels when present in groundedReport).",
    "Example founder style: \"Found **Nick Zarzycki**, Founder of **OneUpAI** (`oneupai.com`), where he builds concierge video and AI automation tools. Best route is `nick@oneupai.com` (catch-all) — with `start@oneupai.com` and `+1-833-663-8724` publicly listed as backups — or a direct note on LinkedIn.\"",
    "Example freelancer style: \"Found **Gulfam Jokhio**, a Karachi-based freelance video editor and graphic designer active on Fiverr, LinkedIn, Instagram, and YouTube, specializing in video editing, filmmaking, and crowdfunding videos. No direct email is publicly listed, so reaching out via LinkedIn or Fiverr is the cleanest direct channel.\"",
    "outreachHooks: Return 2 to 3 hyper-specific hooks (<= 150 chars each) referencing their actual LinkedIn posts, YouTube talks, Spotify podcasts, author articles, or GitHub repos. NEVER write generic website tagline hooks like 'Tie your opener directly to X.com'.",
    "STRICTLY FORBIDDEN FILLER: NEVER use 'synergy', 'synergies', 'explore potential', 'initiatives in', 'low-friction diagnostic question', 'practical peer observation', or generic platitudes.",
    "CRITICAL HONESTY RULE: Check `emailVerificationState` strictly! If status is 'pattern' (UNVERIFIED PATTERN GUESS) or 'catch_all' (CATCH-ALL DOMAIN), NEVER call the primary email or ANY alternate email 'verified', 'confirmed', or 'verified backups' — call them 'likely match' or 'likely alternate patterns'!",
    "Return valid JSON only: {\"bioSummary\":\"...\",\"briefMarkdown\":\"...\",\"outreachHooks\":[\"...\",\"...\"]}",
  ].join("\n");

  const emailVerificationState = baseDossier.bestEmail
    ? baseDossier.bestEmail.status === "verified"
      ? "VERIFIED via SMTP"
      : baseDossier.bestEmail.status === "public"
        ? "PUBLICLY LISTED"
        : baseDossier.bestEmail.status === "catch_all"
          ? "CATCH-ALL DOMAIN (unconfirmed inbox)"
          : "UNVERIFIED PATTERN GUESS (likely match)"
    : "NONE";

  const userPrompt = JSON.stringify({
    fullName: baseDossier.fullName,
    headline: baseDossier.headline,
    companyName: baseDossier.companyName,
    companyDomain: baseDossier.companyDomain,
    location: baseDossier.location,
    relationshipType: baseDossier.relationshipType ?? null,
    alternateNames: baseDossier.alternateNames ?? [],
    credentials: credentialHints,
    skillsOrTools: baseDossier.skillsOrTools ?? [],
    bookingUrl: baseDossier.bookingUrl ?? null,
    groundedReport: groundingRes?.summaryText
      ? sanitizeDirectoryBrandMentions(groundingRes.summaryText).slice(0, 1200)
      : null,
    emailCount: baseDossier.emails.length,
    emailVerificationState,
    phone: baseDossier.phone ?? null,
    bestEmail: baseDossier.bestEmail
      ? {
          email: baseDossier.bestEmail.email,
          status: formatEmailStatusLabel(
            baseDossier.bestEmail.status
          ).toLowerCase(),
        }
      : null,
    alternateEmails: baseDossier.emails
      .filter(
        (e) =>
          !isSameEmailIdentity(
            e.email,
            baseDossier.bestEmail?.email ?? ""
          )
      )
      .slice(0, 2)
      .map((e) => e.email),
    personalSocials: Object.keys(baseDossier.socials).filter(
      (key) => Boolean(baseDossier.socials[key as keyof LeadSocials])
    ),
    recentSignals: baseDossier.recentSignals,
    websiteSnapshot: websiteSnapshot
      ? sanitizeDirectoryBrandMentions(websiteSnapshot)
      : websiteSnapshot,
    githubContext,
    techStack,
    ossPackages: ossPackages.slice(0, 4),
    hnAbout: hnProfile?.aboutText?.slice(0, 300) ?? null,
    hnKarma: hnProfile?.karma ?? null,
    llmsTxtSummary: llmsTxtSummary?.slice(0, 500) ?? null,
    leadThread: input.leadContext?.title ?? null,
  });

  let synthesisModelLabel: string | null = null;
  const googleGrounded = Boolean(groundingRes && groundingRes.chunks.length > 0);
  try {
    const llmRes = await generateResearchTextWithModelChoice({
      modelChoice: input.modelChoice ?? "auto",
      system: systemPrompt,
      userPrompt,
      maxTokens: 1200,
      temperature: 0.25,
      timeoutMs: 9_000,
      jsonMode: true,
      googleGrounded,
      tier: "reply",
    });
    const parsed = parseJsonFromModelText<{
      bioSummary?: string;
      briefMarkdown?: string;
      outreachHooks?: string[];
    }>(llmRes.text);
    if (parsed) {
      llmSynthesis = parsed;
      synthesisModelLabel = llmRes.modelLabel;
    }
  } catch {
    llmSynthesis = null;
  }

  const finalDossier = sanitizeSynthesizedDossier({
    verifiedDossier: baseDossier,
    llmSynthesis,
  });

  const rawBrief =
    typeof llmSynthesis?.briefMarkdown === "string"
      ? llmSynthesis.briefMarkdown
          .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200D}]/gu, "")
          .trim()
      : "";
  const briefHasPlaceholder =
    /\b(?:unknown company|unknown contact|unknown is a)\b/i.test(rawBrief);
  const finalBriefMarkdown = sanitizeEmailHonestyInBrief(
    humanizeEmailStatusText(
      rawBrief.length >= 60 && rawBrief.includes("**") && !briefHasPlaceholder
        ? rawBrief
        : deterministicBrief
    ),
    finalDossier.bestEmail
  );

  emitStep({
    id: "synthesize",
    label: "Synthesizing brief & hooks",
    status: "done",
    detail: "Structured brief & outreach angles ready",
  });

  const rawSearchHits = allSerperResults.reduce(
    (sum, bundle) => sum + bundle.hits.length,
    0
  );
  const isUsablePersonalSite = (url: string | null | undefined): boolean => {
    if (!url) return false;
    if (isMarketplaceOrPlatformDomain(url)) return false;
    if (isLikelyDirectoryOrListingUrl(url)) return false;
    try {
      const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
      if (isDirectorySubdomainHost(host)) return false;
      return isPersonalWebsiteHostForPerson(host, fullName);
    } catch {
      return false;
    }
  };
  const personalSite =
    discoveredPersonalSiteUrls.find(isUsablePersonalSite) ??
    (isUsablePersonalSite(socials.website) ? socials.website : null);
  const diagnostics: ResearchPipelineDiagnostics = {
    rawSearchHits,
    keptSources: cleanCitations.length,
    droppedSources: Math.max(0, rawSearchHits - cleanCitations.length),
    personalSite: personalSite ?? null,
    companyDomain: finalDossier.companyDomain ?? null,
    emailsFound: finalDossier.emails.length,
    durationMs: Date.now() - startedAt,
  };
  console.info("[research] pipeline breakdown", {
    query: input.prompt,
    rawSearchHits: diagnostics.rawSearchHits,
    keptSources: diagnostics.keptSources,
    droppedSources: diagnostics.droppedSources,
    personalSite: diagnostics.personalSite,
    companyDomain: diagnostics.companyDomain,
    emailsFound: diagnostics.emailsFound,
    durationMs: diagnostics.durationMs,
  });

  const disambiguationCandidates = extractDisambiguationCandidatesFromHits({
    hits: allSerperResults.flatMap((bundle) => bundle.hits),
    targetName: fullName || hints.nameHint || null,
    orgHint: companyName || anchor.companyName || null,
    orgDomain: companyDomain || null,
  });

  return {
    ambiguous: false,
    clarifyingQuestion: null,
    dossier: finalDossier,
    assistantMessage: finalBriefMarkdown,
    modelUsedLabel:
      synthesisModelLabel ??
      (googleGrounded ? formatResearchModelLabel("gemini", { googleGrounded: true }) : null),
    steps,
    diagnostics,
    inferredCompanyName:
      anchor.companyInferred ? anchor.companyName ?? companyName : null,
    ...(disambiguationCandidates.length >= 2
      ? { disambiguationCandidates }
      : {}),
  };
}

function cleanQueryForSearch(raw: string): string {
  return raw
    .replace(/["'()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 110);
}

export async function runLeadFollowUpTurn(params: {
  prompt: string;
  dossier: LeadDossier;
  brandVoice?: BrandVoiceProfile | null;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  modelChoice?: ResearchModelChoice;
  trace?: LlmTraceContext;
}): Promise<{
  switchToNewResearch: boolean;
  reply: string;
  steps: ResearchTraceStep[];
  draft?: OutreachDraftPayload | null;
  modelUsedLabel?: string | null;
}> {
  const { prompt, dossier, brandVoice, history, modelChoice } = params;
  const trimmed = prompt.trim();

  // If user dropped a brand-new LinkedIn URL or explicit "research X" instruction, trigger fresh waterfall
  const hints = parseEntityHints(trimmed);
  const droppedNewUrl =
    Boolean(hints.linkedinUrl && hints.linkedinUrl !== dossier.socials.linkedin) ||
    Boolean(
      hints.xHandle &&
        `https://x.com/${hints.xHandle}`.toLowerCase() !==
          (dossier.socials.x ?? "").toLowerCase()
    ) ||
    Boolean(
      hints.githubUsername &&
        `https://github.com/${hints.githubUsername}`.toLowerCase() !==
          (dossier.socials.github ?? "").toLowerCase()
    );

  if (
    droppedNewUrl ||
    /^(?:research|find|lookup|look up|enrich)\s+/i.test(trimmed)
  ) {
    return { switchToNewResearch: true, reply: "", steps: [] };
  }

  const steps: ResearchTraceStep[] = [];
  let websiteContext: string | null = null;

  // Live company site/pricing lookup when asked
  if (
    dossier.companyDomain &&
    /\b(pricing|price|website|site|product|plan|tier|company|check)\b/i.test(
      trimmed
    )
  ) {
    const cleanDomain = dossier.companyDomain.replace(/^www\./, "");
    const targetPaths = /\bpricing|price|plan|tier\b/i.test(trimmed)
      ? [`https://${cleanDomain}/pricing`, `https://${cleanDomain}`]
      : [`https://${cleanDomain}`];

    for (const targetUrl of targetPaths) {
      const fetched = await safeFetchPublicUrl(targetUrl, {
        timeoutMs: 4_500,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; FindLeadsResearch/1.0)",
          Accept: "text/html",
        },
      }).catch(() => null);
      if (fetched && fetched.status >= 200 && fetched.status < 400) {
        const snippet = extractReadableTextSnippet(fetched.bodyText, 1_500);
        if (snippet.length >= 80) {
          websiteContext = `${fetched.url}: ${snippet}`;
          steps.push({
            id: "site-check",
            label: "Checked company webpage",
            status: "done",
            detail: fetched.url,
          });
          break;
        }
      }
    }
  }

  const wantsLinkedInNote = /\blinkedin\b.*\b(note|connect|invite|message)\b/i.test(
    trimmed
  );
  const wantsXdm = /\b(x\s*dm|twitter\s*dm|dm\b)/i.test(trimmed);
  const wantsColdEmail = /\b(cold\s*email|email|draft|rewrite|shorter|direct|softer)\b/i.test(
    trimmed
  );

  const systemPrompt = [
    "You are an executive B2B lead research copilot helping a founder engage a verified prospect.",
    "STRICT GROUNDING: Never invent unverified email addresses, URLs, or facts outside the dossier and live webpage snippet.",
    "ZERO emojis, zero corporate buzzwords ('synergy', 'revolutionize', 'game-changer', 'delve into').",
    wantsLinkedInNote
      ? "Write a crisp LinkedIn connection note strictly <= 280 characters total."
      : wantsColdEmail
        ? "Write a concise, natural cold email under 85 words with a plain Subject line on line 1 ('Subject: ...')."
        : "Answer concisely in plain English grounded strictly in the verified dossier.",
    brandVoice?.persona ? `Sender voice persona: ${brandVoice.persona}` : "",
    brandVoice?.proofPoints?.length
      ? `Sender proof points: ${brandVoice.proofPoints.join(" | ")}`
      : "",
    brandVoice?.avoidPhrases?.length
      ? `STRICTLY FORBID: ${brandVoice.avoidPhrases.join(", ")}`
      : "",
    'Return valid JSON only: {"reply":"..."}',
  ]
    .filter(Boolean)
    .join("\n");

  const userPrompt = JSON.stringify({
    question: trimmed,
    dossier: {
      fullName: dossier.fullName,
      headline: dossier.headline,
      companyName: dossier.companyName,
      companyDomain: dossier.companyDomain,
      bestEmail: dossier.bestEmail?.email ?? null,
      bioSummary: dossier.bioSummary,
      recentSignals: dossier.recentSignals,
      outreachHooks: dossier.outreachHooks,
      socials: dossier.socials,
      techStack: dossier.techStack ?? null,
      ossPackages: dossier.osintSignals?.ossPackages ?? [],
      hnAbout: dossier.osintSignals?.hnAbout ?? null,
      llmsTxtSummary: dossier.osintSignals?.llmsTxtSummary ?? null,
    },
    ...(websiteContext ? { liveWebsiteExcerpt: websiteContext } : {}),
    recentHistory: history.slice(-6),
  });

  const llmGen = await generateResearchTextWithModelChoice({
    modelChoice: modelChoice ?? "auto",
    system: systemPrompt,
    userPrompt,
    maxTokens: 1200,
    temperature: 0.3,
    timeoutMs: 9_500,
    jsonMode: true,
    tier: "reply",
  });
  const parsedFollowUp = parseJsonFromModelText<{ reply?: string }>(llmGen.text);

  let reply =
    typeof parsedFollowUp?.reply === "string" && parsedFollowUp.reply.trim()
      ? stripEmojis(parsedFollowUp.reply)
      : "";

  if (!reply) {
    const firstName = dossier.fullName?.split(/\s+/)[0] || "there";
    if (wantsLinkedInNote) {
      const hook =
        dossier.recentSignals[0]?.text.slice(0, 90) ||
        dossier.companyName ||
        "your recent work";
      reply = `Hi ${firstName} — saw your note around "${hook}". Building something lean in this space and would love to connect and swap notes.`;
      reply = reply.slice(0, 275);
    } else if (wantsColdEmail) {
      const hook =
        dossier.outreachHooks[0] ||
        `Noticed what you are building at ${dossier.companyName || "your team"}.`;
      reply = [
        `Subject: Quick question on ${dossier.companyName || "your workflow"}`,
        "",
        `Hi ${firstName},`,
        "",
        `${hook} Most teams we talk to hit friction once manual configuration scales up.`,
        "",
        "Worth sharing a 2-minute teardown of what changed for similar teams?",
      ].join("\n");
    } else if (websiteContext) {
      reply = `Checked ${dossier.companyDomain}: ${websiteContext.slice(0, 420)}`;
    } else {
      reply = dossier.bioSummary;
    }
  }

  if ((wantsLinkedInNote || wantsXdm) && reply.length > 280) {
    reply = `${reply.slice(0, 276).trimEnd()}...`;
  }

  const draftChannel: OutreachDraftPayload["channel"] | null = wantsLinkedInNote
    ? "linkedin_note"
    : wantsXdm
      ? "x_dm"
      : wantsColdEmail
        ? "cold_email"
        : null;

  return {
    switchToNewResearch: false,
    reply,
    steps,
    draft: draftChannel ? buildStructuredOutreachDraft(draftChannel, reply) : null,
    modelUsedLabel: llmGen.modelLabel,
  };
}

export async function runConversationalChatTurn(params: {
  prompt: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  activeDossier?: LeadDossier | null;
  brandVoice?: BrandVoiceProfile | null;
  modelChoice?: ResearchModelChoice;
  trace?: LlmTraceContext;
}): Promise<{ reply: string; modelUsedLabel: string | null }> {
  const { prompt, history, activeDossier, brandVoice, modelChoice } = params;
  const trimmed = prompt.trim();

  const systemPrompt = [
    "You are FindLeads.dev's AI Lead Research & Outreach Partner.",
    "Talk like a sharp, warm, concise collaborator (like ChatGPT or Claude) — natural, direct, zero robotic canned boilerplate.",
    "Do NOT repeat templates like 'I can look up any buyer, founder, or operator...'.",
    "Answer casual greetings warmly in 1-2 short sentences and naturally invite a name, company, LinkedIn URL, or question.",
    "Answer sales, cold email, deliverability (e.g., catch-all emails, SMTP verification), and outreach strategy questions genuinely well using crisp Markdown when helpful.",
    activeDossier
      ? "When answering questions about the active dossier, stick strictly to the provided verified facts — never invent emails, roles, or URLs."
      : "",
    "ZERO emojis or hype clichés ('game-changer', 'synergy', 'revolutionize').",
    brandVoice?.persona ? `Sender voice context: ${brandVoice.persona}` : "",
    'Return valid JSON only: {"reply":"..."}',
  ]
    .filter(Boolean)
    .join("\n");

  const userPrompt = JSON.stringify({
    message: trimmed,
    activeDossier: activeDossier
      ? {
          fullName: activeDossier.fullName,
          headline: activeDossier.headline,
          companyName: activeDossier.companyName,
          companyDomain: activeDossier.companyDomain,
          location: activeDossier.location,
          bestEmail: activeDossier.bestEmail
            ? {
                email: activeDossier.bestEmail.email,
                status: activeDossier.bestEmail.status,
              }
            : null,
          bioSummary: activeDossier.bioSummary,
          outreachHooks: activeDossier.outreachHooks,
          recentSignals: activeDossier.recentSignals.slice(0, 3),
        }
      : null,
    recentHistory: history.slice(-6),
  });

  try {
    const llmGen = await generateResearchTextWithModelChoice({
      modelChoice: modelChoice ?? "auto",
      system: systemPrompt,
      userPrompt,
      maxTokens: 900,
      temperature: 0.4,
      timeoutMs: 9_000,
      jsonMode: true,
      tier: "reply",
    });
    const parsed = parseJsonFromModelText<{ reply?: string }>(llmGen.text);
    const reply =
      typeof parsed?.reply === "string" ? stripEmojis(parsed.reply) : "";
    if (reply.length >= 2) {
      return { reply, modelUsedLabel: llmGen.modelLabel };
    }
  } catch {
    // Fall back safely to natural response below
  }

  if (/^(?:hi|hello|hey|yo|sup|whats?\s+up|what's\s+up)/i.test(trimmed)) {
    return {
      reply:
        "Hey! Good to see you. Who are we looking into today, or want to sharpen an outreach angle?",
      modelUsedLabel: null,
    };
  }
  if (/^thanks?|^thank\s+you/i.test(trimmed)) {
    return {
      reply:
        "Anytime. Let me know who you want to pull up next or if you want to tweak a draft.",
      modelUsedLabel: null,
    };
  }
  return {
    reply:
      "Tell me what you're working on — I can research a prospect, verify their email, or help tighten your outreach copy.",
    modelUsedLabel: null,
  };
}
