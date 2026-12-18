import crypto from "node:crypto";
import { callStructuredJson, type LlmTraceContext } from "../radar/llm.ts";
import type { BrandVoiceProfile } from "../radar/types.ts";
import { buildWhatsAppUrl, lookupDomainRdap } from "./domain-intel.ts";
import {
  isGenericRoleEmail,
  isPlaceholderOrJunkEmail,
  rankDiscoveredEmails,
  runEmailDiscoveryWaterfall,
} from "./email-waterfall.ts";
import { isPlausiblePersonName } from "./person-name.ts";
import { safeFetchPublicUrl } from "./safe-fetch.ts";
import {
  fetchGitHubProfile,
  fetchLinkedInProfile,
  fetchXUserProfile,
  parseEntityHints,
  type ParsedEntityHints,
  searchPeopleExa,
  searchPersonSerperXRay,
} from "./tools.ts";
import type {
  DiscoveredEmail,
  LeadDossier,
  LeadSocials,
  ResearchInput,
  ResearchSourceCitation,
  ResearchTraceStep,
} from "./types.ts";
import {
  extractCanonicalSocialProfiles,
  extractJsonLdPeople,
  extractPublicPhone,
  mergeLeadSocials,
  selectHighSignalInternalPages,
} from "./web-enrichment.ts";

const RESEARCH_DEADLINE_MS = 20_000;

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
    if (slug) return `li:${slug}`;
  }
  if (hints.xHandle) {
    return `x:${hints.xHandle.toLowerCase()}`;
  }
  if (hints.githubUsername) {
    return `gh:${hints.githubUsername.toLowerCase()}`;
  }
  if (hints.explicitEmail) {
    return `em:${hints.explicitEmail.toLowerCase()}`;
  }
  if (hints.nameHint && (hints.companyHint || hints.domain)) {
    const comp = (hints.domain || hints.companyHint || "").toLowerCase().trim();
    return `person:${hints.nameHint.toLowerCase()}|${comp}`;
  }
  if (hints.domain) {
    return `domain:${hints.domain.toLowerCase()}`;
  }
  if (hints.redditHandle) {
    return `rd:${hints.redditHandle.toLowerCase()}`;
  }
  const fallbackSeed = (leadAuthor || hints.rawPrompt).toLowerCase().trim();
  const digest = crypto
    .createHash("sha256")
    .update(fallbackSeed)
    .digest("hex")
    .slice(0, 16);
  return `q:${digest}`;
}

function addCitation(
  citations: ResearchSourceCitation[],
  citation: ResearchSourceCitation
): void {
  const cleanUrl = citation.url.trim();
  if (!cleanUrl || citations.some((c) => c.url === cleanUrl)) return;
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
  const cleanSummary =
    typeof llmSynthesis?.bioSummary === "string" &&
    stripEmojis(llmSynthesis.bioSummary).length >= 20
      ? stripEmojis(llmSynthesis.bioSummary).slice(0, 520)
      : verifiedDossier.bioSummary;

  const hooks = Array.isArray(llmSynthesis?.outreachHooks)
    ? llmSynthesis.outreachHooks
        .filter((item): item is string => typeof item === "string")
        .map((item) => stripEmojis(item).slice(0, 180))
        .filter((item) => item.length >= 12)
        .slice(0, 3)
    : verifiedDossier.outreachHooks;

  return {
    ...verifiedDossier,
    bioSummary: cleanSummary,
    outreachHooks: hooks.length > 0 ? hooks : verifiedDossier.outreachHooks,
    emails: verifiedDossier.emails,
    bestEmail: verifiedDossier.bestEmail,
    phone: verifiedDossier.phone,
    whatsappUrl: verifiedDossier.whatsappUrl,
    socials: verifiedDossier.socials,
    sources: verifiedDossier.sources,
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
  const rolePart = dossier.headline
    ? ` works as ${dossier.headline}`
    : dossier.companyName
      ? ` is associated with ${dossier.companyName}`
      : "";
  const domainPart = dossier.companyDomain ? ` (${dossier.companyDomain})` : "";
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

function buildDeterministicHooks(params: {
  fullName: string | null;
  companyName: string | null;
  recentSignals: LeadDossier["recentSignals"];
  leadContext?: ResearchInput["leadContext"];
}): string[] {
  const hooks: string[] = [];
  if (params.leadContext?.title) {
    hooks.push(
      `Reference their active discussion "${params.leadContext.title.slice(0, 95)}" rather than opening with a cold template.`
    );
  }
  if (params.recentSignals[0]) {
    hooks.push(
      `Acknowledge their recent post ("${params.recentSignals[0].text.slice(0, 90)}") before introducing a concrete solution.`
    );
  }
  if (params.companyName) {
    hooks.push(
      `Keep the ask specific to ${params.companyName}'s current workflow and offer a direct 2-minute benchmark or teardown.`
    );
  } else {
    hooks.push(
      "Lead with a practical peer observation first and ask one low-friction diagnostic question."
    );
  }
  return hooks.slice(0, 3);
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
  steps: ResearchTraceStep[];
}> {
  const { input, onStep, trace } = params;
  const startedAt = Date.now();
  const hints = parseEntityHints(input.prompt, input.leadContext);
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
  let externalDiscoveryCalls = 0;

  let fullName: string | null = hints.nameHint;
  let headline: string | null = input.leadContext?.authorHeadline ?? null;
  let companyName: string | null = hints.companyHint;
  let companyDomain: string | null = hints.domain;
  let location: string | null = null;
  let avatarUrl: string | null = null;
  let phone: string | null = null;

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
  if (input.leadContext?.title) {
    recentSignals.push({
      text: input.leadContext.title.slice(0, 180),
      url: input.leadContext.url ?? null,
      source: input.leadContext.community || "Buyer discussion",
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

  // ── Step 1: Resolve public social profiles & cross-web identity ──────────
  emitStep({
    id: "profiles",
    label: "Checking public profiles",
    status: "running",
  });

  const serperQuery1 = (() => {
    if (hints.nameHint && (hints.companyHint || hints.domain)) {
      return `"${hints.nameHint}" "${hints.companyHint || hints.domain}" (site:linkedin.com/in OR site:x.com OR site:github.com OR founder OR ceo)`;
    }
    if (hints.linkedinUrl) {
      const slug = hints.linkedinUrl.split("/in/")[1]?.replace(/\/+$/, "") ?? "";
      return slug ? `"linkedin.com/in/${slug}" OR "${slug.replace(/-/g, " ")}"` : "";
    }
    if (hints.xHandle) {
      return `"@${hints.xHandle}" OR "x.com/${hints.xHandle}" (founder OR ceo OR linkedin OR email)`;
    }
    if (hints.redditHandle) {
      return `"u/${hints.redditHandle}" OR "${hints.redditHandle}" (site:github.com OR site:x.com OR site:linkedin.com/in)`;
    }
    if (hints.nameHint) {
      return `"${hints.nameHint}" (site:linkedin.com/in OR site:x.com OR site:github.com)`;
    }
    if (hints.domain) {
      return `site:${hints.domain} (founder OR ceo OR team OR contact OR about)`;
    }
    return cleanQueryForSearch(hints.rawPrompt);
  })();

  const exaQuery =
    hints.nameHint || hints.companyHint || hints.xHandle || hints.domain
      ? [
          hints.nameHint,
          hints.companyHint || hints.domain,
          hints.xHandle ? `@${hints.xHandle}` : "",
        ]
          .filter(Boolean)
          .join(" ")
      : hints.rawPrompt;

  const discoveryTasks: {
    li?: Promise<Awaited<ReturnType<typeof fetchLinkedInProfile>>>;
    x?: Promise<Awaited<ReturnType<typeof fetchXUserProfile>>>;
    gh?: Promise<Awaited<ReturnType<typeof fetchGitHubProfile>>>;
    exa?: Promise<Awaited<ReturnType<typeof searchPeopleExa>>>;
    serper?: Promise<Awaited<ReturnType<typeof searchPersonSerperXRay>>>;
  } = {};

  if (hints.linkedinUrl && externalDiscoveryCalls < 5) {
    externalDiscoveryCalls += 1;
    discoveryTasks.li = fetchLinkedInProfile(hints.linkedinUrl);
  }
  if (hints.xHandle && externalDiscoveryCalls < 5) {
    externalDiscoveryCalls += 1;
    discoveryTasks.x = fetchXUserProfile(hints.xHandle);
  }
  if (hints.githubUsername && externalDiscoveryCalls < 5) {
    externalDiscoveryCalls += 1;
    discoveryTasks.gh = fetchGitHubProfile(hints.githubUsername);
  }
  if (process.env.EXA_API_KEY?.trim() && externalDiscoveryCalls < 5) {
    externalDiscoveryCalls += 1;
    discoveryTasks.exa = searchPeopleExa(exaQuery);
  }
  if (serperQuery1 && externalDiscoveryCalls < 5) {
    externalDiscoveryCalls += 1;
    discoveryTasks.serper = searchPersonSerperXRay(serperQuery1);
  }

  const [liRes, xRes, ghRes, exaRes, serper1Res] = await Promise.all([
    discoveryTasks.li ?? Promise.resolve(null),
    discoveryTasks.x ?? Promise.resolve(null),
    discoveryTasks.gh ?? Promise.resolve(null),
    discoveryTasks.exa ?? Promise.resolve(null),
    discoveryTasks.serper ?? Promise.resolve(null),
  ]);

  if (liRes) {
    fullName = fullName || liRes.fullName;
    headline = liRes.headline || headline;
    companyName = companyName || liRes.companyName;
    companyDomain = companyDomain || liRes.companyDomain;
    location = location || liRes.location;
    avatarUrl = avatarUrl || liRes.avatarUrl;
    socials = mergeLeadSocials(socials, liRes.socials);
    collectedEmails.push(...liRes.emails);
    recentSignals.push(...liRes.recentSignals);
    addCitation(citations, {
      title: `${liRes.fullName || "LinkedIn"} profile`,
      url: liRes.sourceUrl,
      kind: "linkedin",
    });
  }

  if (xRes) {
    if (!fullName && xRes.fullName && isPlausiblePersonName(xRes.fullName)) {
      fullName = xRes.fullName;
    }
    if (!headline && xRes.bio) headline = xRes.bio.slice(0, 140);
    location = location || xRes.location;
    companyDomain = companyDomain || xRes.companyDomain;
    avatarUrl = avatarUrl || xRes.avatarUrl;
    socials = mergeLeadSocials(socials, {
      x: xRes.profileUrl,
      ...(xRes.websiteUrl ? { website: xRes.websiteUrl } : {}),
    });
    collectedEmails.push(...xRes.emails);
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
    if (!headline && ghRes.bio) headline = ghRes.bio.slice(0, 140);
    companyName = companyName || ghRes.companyName;
    companyDomain = companyDomain || ghRes.companyDomain;
    location = location || ghRes.location;
    avatarUrl = avatarUrl || ghRes.avatarUrl;
    socials = mergeLeadSocials(socials, {
      github: ghRes.profileUrl,
      ...(ghRes.xHandle ? { x: `https://x.com/${ghRes.xHandle}` } : {}),
      ...(ghRes.websiteUrl ? { website: ghRes.websiteUrl } : {}),
    });
    collectedEmails.push(...ghRes.emails);
    addCitation(citations, {
      title: `${ghRes.username} on GitHub`,
      url: ghRes.profileUrl,
      kind: "github",
    });
  }

  if (exaRes) {
    socials = mergeLeadSocials(socials, exaRes.socials);
    collectedEmails.push(...exaRes.emails);
    for (const c of exaRes.citations.slice(0, 3)) {
      addCitation(citations, c);
    }
    if (!fullName && exaRes.matches[0]?.title) {
      const candidateName = exaRes.matches[0].title.split(/[|\-–(]/)[0]?.trim() ?? "";
      if (isPlausiblePersonName(candidateName)) {
        fullName = candidateName;
      }
    }
  }

  if (serper1Res) {
    socials = mergeLeadSocials(socials, serper1Res.socials);
    collectedEmails.push(...serper1Res.emails);
    if (!companyDomain && serper1Res.candidateDomains[0]) {
      companyDomain = serper1Res.candidateDomains[0];
      socials = mergeLeadSocials(socials, {
        website: `https://${companyDomain}`,
      });
    }
    for (const c of serper1Res.citations.slice(0, 4)) {
      addCitation(citations, c);
    }
    if (!fullName && serper1Res.hits[0]?.title) {
      const titleName =
        serper1Res.hits[0].title.split(/[|\-–(]/)[0]?.trim() ?? "";
      if (isPlausiblePersonName(titleName)) {
        fullName = titleName;
      }
    }
  }

  // Opportunistic enrichment if cross-web search discovered a LinkedIn URL we haven't fetched yet
  if (
    !liRes &&
    socials.linkedin &&
    externalDiscoveryCalls < 5 &&
    Date.now() - startedAt < RESEARCH_DEADLINE_MS - 8_000
  ) {
    externalDiscoveryCalls += 1;
    const discoveredLi = await fetchLinkedInProfile(socials.linkedin);
    if (discoveredLi) {
      fullName = fullName || discoveredLi.fullName;
      headline = headline || discoveredLi.headline;
      companyName = companyName || discoveredLi.companyName;
      companyDomain = companyDomain || discoveredLi.companyDomain;
      location = location || discoveredLi.location;
      avatarUrl = avatarUrl || discoveredLi.avatarUrl;
      socials = mergeLeadSocials(socials, discoveredLi.socials);
      collectedEmails.push(...discoveredLi.emails);
      recentSignals.push(...discoveredLi.recentSignals);
      addCitation(citations, {
        title: `${discoveredLi.fullName || "LinkedIn"} profile`,
        url: discoveredLi.sourceUrl,
        kind: "linkedin",
      });
    }
  }

  const profileCountFound = Object.values(socials).filter(Boolean).length;
  emitStep({
    id: "profiles",
    label: "Checking public profiles",
    status: "done",
    detail:
      profileCountFound > 0
        ? `Matched ${profileCountFound} public ${profileCountFound === 1 ? "profile" : "profiles"}`
        : "Completed public profile pass",
  });

  // ── Step 2: Crawl company domain, subpages & RDAP ────────────────────────
  emitStep({
    id: "company",
    label: "Scanning company domain and contact pages",
    status: companyDomain ? "running" : "skipped",
    detail: companyDomain ?? "No company domain resolved yet",
  });

  const extraSubpageUrls: string[] = [];
  if (
    companyDomain &&
    Date.now() - startedAt < RESEARCH_DEADLINE_MS - 5_500
  ) {
    const siteUrl = `https://${companyDomain}`;
    const [homepageRes, rdapRes] = await Promise.all([
      safeFetchPublicUrl(siteUrl, {
        timeoutMs: 4_500,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; FindLeadsResearch/1.0)",
          Accept: "text/html",
        },
      }).catch(() => null),
      lookupDomainRdap(siteUrl),
    ]);

    if (homepageRes && homepageRes.status >= 200 && homepageRes.status < 400) {
      addCitation(citations, {
        title: companyDomain,
        url: homepageRes.url,
        kind: "website",
      });

      const pageSocials = extractCanonicalSocialProfiles(
        homepageRes.bodyText,
        homepageRes.url
      );
      socials = mergeLeadSocials(socials, pageSocials);

      phone = phone || extractPublicPhone(homepageRes.bodyText);

      const jsonLdPeople = extractJsonLdPeople(homepageRes.bodyText);
      for (const person of jsonLdPeople) {
        if (!fullName && isPlausiblePersonName(person.name)) {
          fullName = person.name;
        }
        if (!headline && person.jobTitle) {
          headline = person.jobTitle;
        }
        if (!companyName && person.companyName) {
          companyName = person.companyName;
        }
        if (person.email && !isPlaceholderOrJunkEmail(person.email)) {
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
    }

    if (rdapRes) {
      addCitation(citations, {
        title: `Domain registry (${rdapRes.ageYears}y)`,
        url: rdapRes.rdapUrl,
        kind: "rdap",
      });
    }

    emitStep({
      id: "company",
      label: "Scanning company domain and contact pages",
      status: "done",
      detail: `Scanned ${companyDomain}`,
    });
  }

  // Optional targeted Serper query 2 if email & company domain are still missing
  if (
    collectedEmails.length === 0 &&
    (fullName || hints.xHandle) &&
    (companyDomain || companyName) &&
    externalDiscoveryCalls < 5 &&
    Date.now() - startedAt < RESEARCH_DEADLINE_MS - 5_000
  ) {
    externalDiscoveryCalls += 1;
    const contactQuery = `"${fullName || hints.xHandle}" "${companyDomain || companyName}" email OR contact OR substack OR podcast`;
    const serper2 = await searchPersonSerperXRay(contactQuery);
    if (serper2) {
      collectedEmails.push(...serper2.emails);
      socials = mergeLeadSocials(socials, serper2.socials);
      for (const c of serper2.citations.slice(0, 2)) {
        addCitation(citations, c);
      }
    }
  }

  // ── Step 3: Run Email Waterfall + Verification ───────────────────────────
  emitStep({
    id: "email",
    label: "Verifying work email",
    status: "running",
  });

  const waterfallResult =
    Date.now() - startedAt < RESEARCH_DEADLINE_MS - 2_000
      ? await runEmailDiscoveryWaterfall({
          companyDomain,
          fullName,
          initialEmails: collectedEmails,
          extraPageUrls: extraSubpageUrls,
        })
      : {
          emails: rankDiscoveredEmails(collectedEmails),
          bestEmail: rankDiscoveredEmails(collectedEmails)[0] ?? null,
          pagesScanned: 0,
          hasMx: false,
        };

  const emailDetail = waterfallResult.bestEmail
    ? `${waterfallResult.bestEmail.email} (${waterfallResult.bestEmail.status.replace("_", " ")})`
    : "No verified work email found";

  emitStep({
    id: "email",
    label: "Verifying work email",
    status: "done",
    detail: emailDetail,
  });

  // ── Step 4: Synthesize grounded bio & hooks (zero hallucinated facts) ────
  emitStep({
    id: "synthesize",
    label: "Synthesizing contact dossier",
    status: "running",
  });

  const baseDossier: LeadDossier = {
    cacheKey,
    fullName,
    headline,
    companyName,
    companyDomain,
    location,
    bioSummary: buildDeterministicSummary({
      fullName,
      headline,
      companyName,
      companyDomain,
      bestEmail: waterfallResult.bestEmail,
      socials,
    }),
    avatarUrl,
    emails: waterfallResult.emails,
    bestEmail: waterfallResult.bestEmail,
    phone,
    whatsappUrl: buildWhatsAppUrl(phone),
    socials,
    recentSignals: recentSignals.slice(0, 4),
    outreachHooks: buildDeterministicHooks({
      fullName,
      companyName,
      recentSignals,
      leadContext: input.leadContext,
    }),
    sources: citations.slice(0, 8),
    updatedAt: new Date().toISOString(),
  };

  let llmSynthesis: { bioSummary?: string; outreachHooks?: string[] } | null =
    null;

  if (Date.now() - startedAt < RESEARCH_DEADLINE_MS - 3_000) {
    const systemPrompt = [
      "You are an executive B2B lead researcher summarizing verified dossier findings.",
      "CRITICAL RULE: NEVER invent or guess any email address, phone number, job title, or URL that is not in the provided verified JSON.",
      "Keep bioSummary concise (2 sentences max, <= 280 chars), grounded strictly in the provided facts, and zero emojis.",
      "Return 2 to 3 specific outreachHooks (<= 150 chars each) based only on the verified signals/headline/company — ZERO buzzwords ('synergy', 'synergies', 'revolutionize', 'game-changer', 'delve into').",
      'Return valid JSON only: {"bioSummary":"...","outreachHooks":["...","..."]}',
    ].join("\n");

    const userPrompt = JSON.stringify({
      fullName: baseDossier.fullName,
      headline: baseDossier.headline,
      companyName: baseDossier.companyName,
      companyDomain: baseDossier.companyDomain,
      location: baseDossier.location,
      bestEmail: baseDossier.bestEmail
        ? {
            email: baseDossier.bestEmail.email,
            status: baseDossier.bestEmail.status,
          }
        : null,
      socials: Object.keys(baseDossier.socials).filter(
        (key) => Boolean(baseDossier.socials[key as keyof LeadSocials])
      ),
      recentSignals: baseDossier.recentSignals,
      leadThread: input.leadContext?.title ?? null,
    });

    const llmRes = await callStructuredJson<{
      bioSummary?: string;
      outreachHooks?: string[];
    }>(
      systemPrompt,
      userPrompt,
      Math.min(7_000, Math.max(2_500, RESEARCH_DEADLINE_MS - (Date.now() - startedAt))),
      trace && { ...trace, name: "synthesize_lead_dossier" },
      { tier: "reply" }
    );
    if (llmRes?.data) {
      llmSynthesis = llmRes.data;
    }
  }

  const finalDossier = sanitizeSynthesizedDossier({
    verifiedDossier: baseDossier,
    llmSynthesis,
  });

  emitStep({
    id: "synthesize",
    label: "Synthesizing contact dossier",
    status: "done",
    detail: finalDossier.fullName ?? finalDossier.companyDomain ?? "Ready",
  });

  return {
    ambiguous: false,
    clarifyingQuestion: null,
    dossier: finalDossier,
    assistantMessage: finalDossier.bioSummary,
    steps,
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
  trace?: LlmTraceContext;
}): Promise<{
  switchToNewResearch: boolean;
  reply: string;
  steps: ResearchTraceStep[];
}> {
  const { prompt, dossier, brandVoice, history, trace } = params;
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
  const wantsColdEmail = /\b(cold\s*email|email|draft|rewrite|shorter)\b/i.test(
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
    },
    ...(websiteContext ? { liveWebsiteExcerpt: websiteContext } : {}),
    recentHistory: history.slice(-6),
  });

  const llmRes = await callStructuredJson<{ reply?: string }>(
    systemPrompt,
    userPrompt,
    9_500,
    trace && { ...trace, name: "lead_research_followup" },
    { tier: "reply" }
  );

  let reply =
    typeof llmRes?.data?.reply === "string" && llmRes.data.reply.trim()
      ? stripEmojis(llmRes.data.reply)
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

  if (wantsLinkedInNote && reply.length > 280) {
    reply = `${reply.slice(0, 276).trimEnd()}...`;
  }

  return {
    switchToNewResearch: false,
    reply,
    steps,
  };
}
