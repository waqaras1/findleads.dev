import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGroundedDeterministicHooks,
  generateResearchTextWithModelChoice,
  runLeadResearchWaterfall,
  sanitizeSynthesizedDossier,
} from "./agent.ts";
import {
  callAnthropicText,
  getResearchModelProviderOrder,
  resolveAnthropicChatModel,
} from "../radar/llm-models.ts";
import {
  areNameTokensFuzzyMatch,
  buildDeterministicBriefMarkdown,
  buildStructuredOutreachDraft,
  categorizeResearchError,
  cleanAndDeduplicateDossiers,
  deduplicateSources,
  detectResearchInputPreview,
  extractExecutiveBriefOnly,
  formatContactCardSubtitle,
  formatEmailStatusLabel,
  formatSafeDossierTitle,
  hasVerifiedSubstance,
  humanizeEmailStatusText,
  canonicalEmailDedupeKey,
  isFreeEmailDomain,
  isLegacyGreetingContactRow,
  isSameEmailIdentity,
  looksLikePromotionalHeadline,
  pickConcreteHeadline,
  truncateHeadlineWords,
  extractRoleAndEmployerFromText,
  extractEmbeddedDomainFromUrl,
  isBlockedDirectoryBrandName,
  isDirectorySubdomainHost,
  isLikelyDirectoryOrListingUrl,
  isLikelyPlatformOrGenericEmail,
  isMarketplaceOrPlatformDomain,
  isPersonalWebsiteHostForPerson,
  matchesTargetPersonName,
  pickPreferredPersonName,
  sanitizeDirectoryBrandMentions,
  shouldKeepEmailForExplicitOrgContext,
  isNewPersonInExistingThread,
  isThirdPartyLinkedInPostTitle,
  normalizeEmployerDomain,
  shouldRetryWithNameOnlySearch,
  looksLikeNewResearchTarget,
  normalizePersonSearchName,
  promoteVerifiedSocialsFromCitations,
  sanitizeCompanyNameForEmployer,
  sanitizeEmailHonestyInBrief,
  sanitizeLeadHeadline,
  shouldAllowCorporateEmailGuessing,
  isEmailAlignedWithPerson,
  sanitizeDossierEmailAttribution,
  validateDossierCacheCandidate,
  isDossierIdentityCompatible,
  isDossierRecordIdentityConsistent,
  isBioAlignedWithPerson,
  evaluateDossierVerification,
  scopeTechStackToVerifiedDomain,
  isTechStackScopedToVerifiedDomain,
  resolveTechStackProbeDomain,
  extractDisambiguationCandidatesFromHits,
} from "./utils.ts";
import {
  canResearchLeadAuthor,
  extractAuthorFromLeadContext,
} from "./handoff.ts";
import {
  buildPriorityOwnerPatterns,
  decodeCloudflareEmail,
  extractEmailsFromText,
  findEmailWithIcypeas,
  GENERIC_ROLE_LOCAL_PARTS,
  generateCorporateEmailPatterns,
  filterPublicEmailsByMx,
  isGenericRoleEmail,
  isValidEmailSyntax,
  mapMillionVerifierResult,
  rankDiscoveredEmails,
  runEmailDiscoveryWaterfall,
  verifyEmailWithMailsSo,
  verifyEmailsBatchWithApify,
} from "./email-waterfall.ts";
import {
  isBlockedIp,
  UnsafeUrlError,
  validatePublicUrlSyntax,
} from "./safe-fetch.ts";
import {
  type AnchorIdentity,
  isCandidateSourceConsistentWithAnchor,
  isLikelyPersonalPortfolioHit,
  isPersonalHandleForPerson,
  matchesExactLinkedInSlug,
} from "./disambiguate.ts";
import {
  buildExaPeopleRequestBody,
  buildNameCompanySerperQueries,
  buildSerperXRayResultFromHits,
  expandFirstNameVariants,
  extractCompanyFromHeadline,
  extractCorporateIntelFromSnippets,
  extractEmailFromGitHubEvents,
  extractLinkedInAnchorFromSerperResult,
  filterAndValidateCandidateOptions,
  isConversationalGreetingOrHelp,
  parseEntityHints,
  parseGoogleGroundingPayload,
  parsePodcastRssFeed,
  rescueEmployerDomainViaExa,
  resolveCompanyIntelViaSerper,
} from "./tools.ts";
import {
  extractCanonicalSocialProfiles,
  extractDirectoryProfileOutboundLinks,
  extractNextDataArtifacts,
  fetchPagesWithJinaAndTavily,
  isLinkInBioUrl,
} from "./web-enrichment.ts";
import {
  analyzeDomainDnsStack,
  fingerprintHttpStack,
  mergeTechStackSignals,
} from "./tech-stack.ts";
import {
  hashEmailSha256,
  isGravatarMatchForLead,
} from "./gravatar.ts";
import {
  discoverNpmMaintainerInfo,
  extractPypiPackageNamesFromUrls,
  extractVerifiedNpmMaintainerInfo,
  fetchHackerNewsProfile,
  fetchPypiPackageOwner,
  isHackerNewsProfileVerified,
  parseHackerNewsProfileAbout,
  parseRfc5322Email,
} from "./deep-osint.ts";
import {
  ensureRouterCompanyGroundedInPrompt,
  fallbackRouteTurn,
} from "./router.ts";
import type { DossierHistoryRecord, LeadDossier } from "./types.ts";

test("parseEntityHints extracts LinkedIn, X, GitHub, Reddit, domains, and detects ambiguous single-word prompts", () => {
  const li = parseEntityHints(
    "https://www.linkedin.com/in/peer-richelsen-cal/?utm_source=share"
  );
  assert.equal(li.linkedinUrl, "https://www.linkedin.com/in/peer-richelsen-cal");
  assert.equal(li.ambiguousPrompt, false);

  const x = parseEntityHints("@rauchg vercel.com");
  assert.equal(x.xHandle, "rauchg");
  assert.equal(x.domain, "vercel.com");
  assert.equal(x.ambiguousPrompt, false);

  const gh = parseEntityHints("Check github.com/karri-linear");
  assert.equal(gh.githubUsername, "karri-linear");
  assert.equal(gh.ambiguousPrompt, false);

  const rd = parseEntityHints("Research u/founder_bob from r/SaaS", {
    platform: "reddit",
    author: "u/founder_bob",
    authorHeadline: "Founder at MetricFlow",
    community: "r/SaaS",
  });
  assert.equal(rd.redditHandle, "founder_bob");
  assert.equal(rd.companyHint, "MetricFlow");
  assert.equal(rd.ambiguousPrompt, false);

  const named = parseEntityHints("Karri Saarinen at Linear");
  assert.equal(named.nameHint, "Karri Saarinen");
  assert.equal(named.companyHint, "Linear");
  assert.equal(named.ambiguousPrompt, false);

  const ambiguous = parseEntityHints("alex");
  assert.equal(ambiguous.ambiguousPrompt, true);
  assert.ok(ambiguous.clarifyingQuestion);
});

test("safe-fetch SSRF guard blocks loopback, metadata, private ranges, IPv6 ::1, and non-HTTP protocols", () => {
  assert.equal(isBlockedIp("127.0.0.1"), true);
  assert.equal(isBlockedIp("169.254.169.254"), true);
  assert.equal(isBlockedIp("10.0.0.1"), true);
  assert.equal(isBlockedIp("192.168.1.5"), true);
  assert.equal(isBlockedIp("::1"), true);
  assert.equal(isBlockedIp("fe80::1"), true);
  assert.equal(isBlockedIp("8.8.8.8"), false);

  assert.throws(
    () => validatePublicUrlSyntax("file:///etc/passwd"),
    UnsafeUrlError
  );
  assert.throws(
    () => validatePublicUrlSyntax("http://localhost:3000/api"),
    UnsafeUrlError
  );
  assert.equal(
    validatePublicUrlSyntax("https://cal.com/pricing").hostname,
    "cal.com"
  );
});

test("email-waterfall decodes Cloudflare obfuscation, builds corporate patterns, and maps verifier statuses", async () => {
  // CF hex encoding for "jane@acme.io" with key 0x2a: 2a 40 4b 44 4f 6a 4b 49 47 4f 04 43 45
  const sampleEmail = "jane@acme.io";
  const key = 0x2a;
  const encodedHex =
    key.toString(16).padStart(2, "0") +
    Array.from(sampleEmail)
      .map((ch) => (ch.charCodeAt(0) ^ key).toString(16).padStart(2, "0"))
      .join("");

  assert.equal(decodeCloudflareEmail(encodedHex), "jane@acme.io");

  const extracted = extractEmailsFromText(
    `<p>Reach us via <span data-cfemail="${encodedHex}">[email protected]</span> or support [at] acme [dot] io</p>`,
    "https://acme.io/contact"
  );
  assert.ok(extracted.some((e) => e.email === "jane@acme.io" && !e.isGeneric));
  assert.ok(
    extracted.some((e) => e.email === "support@acme.io" && e.isGeneric)
  );

  assert.equal(GENERIC_ROLE_LOCAL_PARTS.has("support"), true);
  assert.equal(isGenericRoleEmail("info@acme.io"), true);
  assert.equal(isGenericRoleEmail("jane@acme.io"), false);

  const patterns = generateCorporateEmailPatterns("Jane", "Doe", "acme.io");
  assert.deepEqual(patterns, [
    "jane@acme.io",
    "jane.doe@acme.io",
    "jdoe@acme.io",
    "jane_doe@acme.io",
    "doe@acme.io",
  ]);
  const ownerPatterns = buildPriorityOwnerPatterns(["Jane Doe"], "acme.io");
  assert.equal(ownerPatterns[0], "jane@acme.io");

  const rankedPatterns = rankDiscoveredEmails(
    patterns.map((email) => ({
      email,
      status: "pattern" as const,
      source: "Domain pattern (MX active)",
      sourceUrl: "https://acme.io",
      isGeneric: false,
    }))
  );
  assert.equal(rankedPatterns[0].email, "jane@acme.io");

  assert.equal(mapMillionVerifierResult("ok"), "verified");
  assert.equal(mapMillionVerifierResult("catch_all"), "catch_all");
  assert.equal(mapMillionVerifierResult("invalid"), "invalid");
  assert.equal(mapMillionVerifierResult("disposable"), "invalid");
  assert.equal(mapMillionVerifierResult("unknown", "pattern"), "pattern");

  // Verify Icypeas passes raw Authorization header WITHOUT "Bearer " prefix
  const seenHeaders: Array<Record<string, string>> = [];
  let callIndex = 0;
  const mockFetch = (async (_url: unknown, init?: RequestInit) => {
    seenHeaders.push((init?.headers ?? {}) as Record<string, string>);
    callIndex += 1;
    if (callIndex === 1) {
      return new Response(JSON.stringify({ item: { _id: "search-123" } }), {
        status: 200,
      });
    }
    return new Response(
      JSON.stringify({
        items: [
          {
            status: "DEBITED",
            results: {
              emails: [{ email: "jane@acme.io", certainty: "ultra_sure" }],
            },
          },
        ],
      }),
      { status: 200 }
    );
  }) as typeof fetch;

  const icypeasHit = await findEmailWithIcypeas("Jane", "Doe", "acme.io", {
    apiKey: "icypeas_raw_secret",
    fetchFn: mockFetch,
    pollIntervalMs: 5,
  });

  assert.equal(icypeasHit?.email, "jane@acme.io");
  assert.equal(icypeasHit?.status, "verified");
  assert.equal(seenHeaders[0]?.Authorization, "icypeas_raw_secret");
  assert.equal(seenHeaders[0]?.Authorization.startsWith("Bearer "), false);
});

test("buildExaPeopleRequestBody strictly omits date and domain exclusion filters on people category", () => {
  const body = buildExaPeopleRequestBody("Karri Saarinen Linear");
  assert.equal(body.category, "people");
  assert.equal("startPublishedDate" in body, false);
  assert.equal("endPublishedDate" in body, false);
  assert.equal("excludeDomains" in body, false);
});

test("sanitizeSynthesizedDossier enforces zero-hallucination contact provenance", () => {
  const verifiedDossier: LeadDossier = {
    cacheKey: "li:jane-doe",
    fullName: "Jane Doe",
    headline: "VP Engineering at Acme",
    companyName: "Acme",
    companyDomain: "acme.io",
    location: "San Francisco",
    bioSummary: "Deterministic summary",
    emails: [
      {
        email: "jane@acme.io",
        status: "verified",
        source: "Company website",
        sourceUrl: "https://acme.io/team",
        isGeneric: false,
      },
    ],
    bestEmail: {
      email: "jane@acme.io",
      status: "verified",
      source: "Company website",
      sourceUrl: "https://acme.io/team",
      isGeneric: false,
    },
    phone: null,
    whatsappUrl: null,
    socials: { linkedin: "https://www.linkedin.com/in/jane-doe" },
    recentSignals: [],
    outreachHooks: ["Verified initial hook"],
    sources: [
      { title: "Acme Team", url: "https://acme.io/team", kind: "website" },
    ],
    updatedAt: "2026-12-18T00:00:00.000Z",
  };

  // Even if LLM synthesis attempts to smuggle extra/hallucinated fields, only bioSummary & outreachHooks are accepted
  const maliciousSynthesis = {
    bioSummary: "Jane leads engineering at Acme in San Francisco.",
    outreachHooks: ["Reference her engineering leadership at Acme."],
    emails: [{ email: "hallucinated@evil.com", status: "verified" }],
    bestEmail: { email: "hallucinated@evil.com", status: "verified" },
    phone: "+1-555-000-0000",
    socials: { x: "https://x.com/fake" },
  } as unknown as { bioSummary?: unknown; outreachHooks?: unknown };

  const sanitized = sanitizeSynthesizedDossier({
    verifiedDossier,
    llmSynthesis: maliciousSynthesis,
  });

  assert.equal(sanitized.emails.length, 1);
  assert.equal(sanitized.emails[0].email, "jane@acme.io");
  assert.equal(sanitized.bestEmail?.email, "jane@acme.io");
  assert.equal(sanitized.phone, null);
  assert.equal(sanitized.socials.x, undefined);
  assert.equal(sanitized.bioSummary, "Jane leads engineering at Acme in San Francisco.");
  assert.deepEqual(sanitized.outreachHooks, [
    "Reference her engineering leadership at Acme.",
  ]);
});

test("verifyEmailWithMailsSo maps deliverable, invalid, catch_all, unknown, and 401 safely", async () => {
  const prevKey = process.env.MAILS_SO_API_KEY;
  process.env.MAILS_SO_API_KEY = "ms_test_secret_123";

  try {
    const capturedHeaders: Array<Record<string, string>> = [];
    const responses = [
      {
        status: 200,
        body: { data: { result: "deliverable", reason: "accepted_email", isv_nocatchall: true } },
      },
      {
        status: 200,
        body: { data: { result: "undeliverable", reason: "rejected_email" } },
      },
      {
        status: 200,
        body: { data: { result: "unknown", reason: "disposable" } },
      },
      {
        status: 200,
        body: { data: { result: "risky", reason: "catch_all", isv_nocatchall: false } },
      },
      {
        status: 200,
        body: { data: { result: "unknown", reason: "timeout" } },
      },
      {
        status: 401,
        body: { error: "Unauthorized" },
      },
    ];
    let idx = 0;

    const mockFetch = (async (_url: unknown, init?: RequestInit) => {
      capturedHeaders.push((init?.headers ?? {}) as Record<string, string>);
      const next = responses[idx++];
      return new Response(JSON.stringify(next.body), { status: next.status });
    }) as typeof fetch;

    assert.equal(await verifyEmailWithMailsSo("jane@acme.io", mockFetch), "verified");
    assert.equal(await verifyEmailWithMailsSo("bad@acme.io", mockFetch), "invalid");
    assert.equal(await verifyEmailWithMailsSo("temp@mailinator.com", mockFetch), "invalid");
    assert.equal(await verifyEmailWithMailsSo("catch@acme.io", mockFetch), "catch_all");
    assert.equal(await verifyEmailWithMailsSo("slow@acme.io", mockFetch), "unknown");
    assert.equal(await verifyEmailWithMailsSo("err@acme.io", mockFetch), null);

    assert.equal(capturedHeaders[0]?.["x-mails-api-key"], "ms_test_secret_123");
  } finally {
    if (prevKey === undefined) {
      delete process.env.MAILS_SO_API_KEY;
    } else {
      process.env.MAILS_SO_API_KEY = prevKey;
    }
  }
});

test("email waterfall short-circuits on first catch_all pattern to conserve credits", async () => {
  const verifiedCalls: string[] = [];
  const res = await runEmailDiscoveryWaterfall({
    companyDomain: null,
    fullName: "Jane Doe",
    initialEmails: [
      {
        email: "jane@acme.io",
        status: "pattern",
        source: "Domain pattern (MX active)",
        sourceUrl: "https://acme.io",
        isGeneric: false,
      },
      {
        email: "jane.doe@acme.io",
        status: "pattern",
        source: "Domain pattern (MX active)",
        sourceUrl: "https://acme.io",
        isGeneric: false,
      },
      {
        email: "jdoe@acme.io",
        status: "pattern",
        source: "Domain pattern (MX active)",
        sourceUrl: "https://acme.io",
        isGeneric: false,
      },
    ],
    verifyEmailFn: async (email) => {
      verifiedCalls.push(email);
      return "catch_all";
    },
    icypeasFn: async () => null,
  });

  assert.equal(verifiedCalls.length, 1);
  assert.equal(verifiedCalls[0], "jane@acme.io");
  assert.equal(res.bestEmail?.email, "jane@acme.io");
  assert.equal(res.bestEmail?.status, "catch_all");
});

test("sanitizeSynthesizedDossier strips banned generic boilerplate hooks and buildGroundedDeterministicHooks uses site & GitHub proof", () => {
  const baseDossier: LeadDossier = {
    cacheKey: "gh:janedev",
    fullName: "Jane Dev",
    headline: "Creator of FastQueue",
    companyName: "FastQueue",
    companyDomain: "fastqueue.dev",
    location: null,
    bioSummary: "Deterministic summary",
    emails: [],
    bestEmail: null,
    socials: {
      github: "https://github.com/janedev",
      website: "https://fastqueue.dev",
    },
    recentSignals: [
      {
        text: "GitHub fastqueue/worker-pool: lightweight job runner",
        url: "https://github.com/janedev/worker-pool",
        source: "GitHub",
      },
    ],
    outreachHooks: buildGroundedDeterministicHooks({
      fullName: "Jane Dev",
      companyName: "FastQueue",
      companyDomain: "fastqueue.dev",
      websiteSnapshot:
        "Title: FastQueue - Sub-10ms background jobs for TypeScript\nSummary: Zero-config TypeScript worker queues without Redis.",
      githubRepos: [
        { name: "worker-pool", description: "lightweight TypeScript runner" },
      ],
      recentSignals: [
        {
          text: "GitHub fastqueue/worker-pool: lightweight job runner",
          url: "https://github.com/janedev/worker-pool",
          source: "GitHub",
        },
      ],
    }),
    sources: [],
    updatedAt: "2026-12-19T00:00:00.000Z",
  };

  assert.ok(baseDossier.outreachHooks.length >= 1);
  assert.ok(
    baseDossier.outreachHooks.some(
      (hook) =>
        hook.includes("FastQueue") ||
        hook.includes("worker-pool") ||
        hook.includes("Sub-10ms")
    )
  );

  const sanitized = sanitizeSynthesizedDossier({
    verifiedDossier: baseDossier,
    llmSynthesis: {
      bioSummary: "Jane builds FastQueue and maintains worker-pool.",
      outreachHooks: [
        "Ask one low-friction diagnostic question about their roadmap.",
        "Offer to explore potential synergies across teams.",
        "Ask how FastQueue handles retry backpressure on bursty workloads.",
      ],
    },
  });

  assert.deepEqual(sanitized.outreachHooks, [
    "Ask how FastQueue handles retry backpressure on bursty workloads.",
  ]);
});

test("isFreeEmailDomain distinguishes direct consumer providers from company work domains", () => {
  assert.equal(isFreeEmailDomain("founder@gmail.com"), true);
  assert.equal(isFreeEmailDomain("hello@proton.me"), true);
  assert.equal(isFreeEmailDomain("peer@cal.com"), false);
  assert.equal(isFreeEmailDomain(null), false);
});

test("buildStructuredOutreachDraft extracts Subject, body, counts and looksLikeNewResearchTarget distinguishes follow-ups", () => {
  const coldDraft = buildStructuredOutreachDraft(
    "cold_email",
    "Subject: Quick note on FastQueue\n\nSaw worker-pool crossed 140 stars. Curious how you benchmark queue throughput?\n\nBest,\nAlex"
  );
  assert.equal(coldDraft.channel, "cold_email");
  assert.equal(coldDraft.subject, "Quick note on FastQueue");
  assert.match(coldDraft.body, /^Saw worker-pool/);
  assert.ok(coldDraft.wordCount >= 10);
  assert.equal(coldDraft.charCount, coldDraft.body.length);

  assert.equal(looksLikeNewResearchTarget("https://linkedin.com/in/peer-richelsen"), true);
  assert.equal(looksLikeNewResearchTarget("@levelsio"), true);
  assert.equal(looksLikeNewResearchTarget("Guillermo Rauch at Vercel"), true);
  assert.equal(looksLikeNewResearchTarget("Make the last email shorter"), false);
});

test("sanitizeLeadHeadline rejects prompt URLs and extracts clean role from siteTitle", () => {
  const rejected = sanitizeLeadHeadline(
    "tell me about https://www.linkedin.com/in/jordanmazer/",
    "tell me about https://www.linkedin.com/in/jordanmazer/",
    "Jordan Mazer: Graphic Designer | Web Designer | Branding Designer",
    "Jordan Mazer"
  );
  assert.equal(
    rejected,
    "Graphic Designer · Web Designer · Branding Designer"
  );

  assert.equal(
    sanitizeLeadHeadline(
      "Research https://x.com/levelsio",
      "Research https://x.com/levelsio",
      null,
      "Pieter Levels"
    ),
    null
  );

  assert.equal(
    sanitizeLeadHeadline(
      "Founder & CEO at Cal.com",
      "Peer Richelsen at cal.com",
      "Cal.com | Open Scheduling Infrastructure",
      "Peer Richelsen"
    ),
    "Founder & CEO at Cal.com"
  );
});

test("buildDeterministicBriefMarkdown produces concise natural prose without rigid Key Findings bullets", () => {
  const brief = buildDeterministicBriefMarkdown({
    fullName: "Jordan Mazer",
    headline: "Graphic Designer | Web Designer | Branding Designer",
    companyName: null,
    companyDomain: "jordanmazer.com",
    bestEmail: {
      email: "jordanmgraphics@gmail.com",
      status: "public",
      source: "Website footer",
      sourceUrl: "https://jordanmazer.com",
      isGeneric: false,
    },
    emailCount: 1,
    socials: {
      linkedin: "https://www.linkedin.com/in/jordanmazer",
      instagram: "https://www.instagram.com/jordanmazer",
      website: "https://jordanmazer.com",
    },
    websiteSnapshot:
      "Title: Jordan Mazer: Graphic Designer | Web Designer | Branding Designer\nDescription: Independent designer helping startups sharpen brand identity and web presence.",
  });

  assert.match(brief, /\*\*Jordan Mazer\*\*/);
  assert.match(brief, /`jordanmgraphics@gmail\.com` \(public email\)/);
  assert.equal(/\*\*Key Findings\*\*/i.test(brief), false);
  assert.equal(/\*\*Active presence:\*\*/i.test(brief), false);
  assert.equal(/\(\s*pattern\s*\)/i.test(brief), false);
});

test("extractLinkedInAnchorFromSerperResult locks exact slug and rejects homonym slugs", () => {
  const exact = extractLinkedInAnchorFromSerperResult(
    {
      title: "Jordan Mazer - Partner @ a16z | LinkedIn",
      link: "https://www.linkedin.com/in/jordanmazer",
      snippet:
        "Jordan Mazer is an influencer Partner @ a16z Andreessen Horowitz Los Angeles, California, United States 186K followers",
    },
    "jordanmazer"
  );
  assert.ok(exact);
  assert.equal(exact.fullName, "Jordan Mazer");
  assert.equal(exact.headline, "Partner @ a16z");
  assert.equal(exact.companyName, "Andreessen Horowitz");
  assert.ok(exact.companyAliases.includes("a16z"));
  assert.ok(exact.companyAliases.includes("andreessen horowitz"));
  assert.match(exact.location ?? "", /Los Angeles/);

  const wrongSlug = extractLinkedInAnchorFromSerperResult(
    {
      title: "Jordan Mazer - Graphic Designer | LinkedIn",
      link: "https://www.linkedin.com/in/jordanmazer-design",
      snippet: "Philadelphia-based graphic designer and branding specialist.",
    },
    "jordanmazer"
  );
  assert.equal(wrongSlug, null);
  assert.equal(
    matchesExactLinkedInSlug("https://www.linkedin.com/in/jordanmazer-design", "jordanmazer"),
    false
  );
  assert.equal(
    matchesExactLinkedInSlug("https://www.linkedin.com/in/jordanmazer/", "jordanmazer"),
    true
  );
});

test("isCandidateSourceConsistentWithAnchor rejects Philadelphia graphic designer homonyms and accepts a16z sources", () => {
  const anchor: AnchorIdentity = {
    linkedinUrl: "https://www.linkedin.com/in/jordanmazer",
    linkedinSlug: "jordanmazer",
    xHandle: null,
    githubUsername: null,
    fullName: "Jordan Mazer",
    headline: "Partner @ a16z",
    companyName: "Andreessen Horowitz",
    companyAliases: ["a16z", "andreessen horowitz", "speedrun"],
    companyDomain: "a16z.com",
    location: "Los Angeles, California, United States",
    isLocked: true,
  };

  assert.equal(
    isCandidateSourceConsistentWithAnchor(
      {
        url: "https://jordanmazer.com",
        title: "Jordan Mazer: Graphic Designer | Web Designer | Branding Designer",
        snippet:
          "Portfolio of Jordan Mazer, a Philadelphia-based graphic designer specializing in branding and packaging design.",
      },
      anchor
    ),
    false
  );

  assert.equal(
    isCandidateSourceConsistentWithAnchor(
      {
        url: "https://www.instagram.com/jordanmazerart/",
        title: "Jordan Mazer Art (@jordanmazerart)",
        snippet: "Graphic designer and illustrator in Philadelphia.",
      },
      anchor
    ),
    false
  );

  assert.equal(
    isCandidateSourceConsistentWithAnchor(
      {
        url: "https://www.linkedin.com/in/jordanmazer-design",
        title: "Jordan Mazer - Graphic Designer",
      },
      anchor
    ),
    false
  );

  assert.equal(
    isCandidateSourceConsistentWithAnchor(
      {
        url: "https://a16z.com/author/jordan-mazer/",
        title: "Jordan Mazer, Author at Andreessen Horowitz",
        snippet: "Partner at a16z focusing on games and speedrun.",
      },
      anchor
    ),
    true
  );

  assert.equal(
    isCandidateSourceConsistentWithAnchor(
      {
        url: "https://x.com/jordanmazer",
        title: "Jordan Mazer (@jordanmazer) / X",
        snippet: "Partner @a16z Andreessen Horowitz. Los Angeles.",
      },
      anchor
    ),
    true
  );

  assert.equal(
    sanitizeLeadHeadline(
      anchor.headline,
      "tell me about https://www.linkedin.com/in/jordanmazer/",
      "Jordan Mazer: Graphic Designer | Web Designer | Branding Designer",
      anchor.fullName
    ),
    "Partner @ a16z"
  );
});

test("detectResearchInputPreview detects LinkedIn in prose, X handles, GitHub, websites, and emails", () => {
  assert.deepEqual(
    detectResearchInputPreview("tell me about https://www.linkedin.com/in/jordanmazer/"),
    {
      kind: "linkedin",
      label: "in/jordanmazer",
      domain: "linkedin.com",
      handle: "jordanmazer",
    }
  );
  assert.deepEqual(detectResearchInputPreview("@levelsio"), {
    kind: "x",
    label: "@levelsio",
    domain: "x.com",
    handle: "levelsio",
  });
  assert.deepEqual(detectResearchInputPreview("https://github.com/rauchg"), {
    kind: "github",
    label: "github/rauchg",
    domain: "github.com",
    handle: "rauchg",
  });
  assert.deepEqual(detectResearchInputPreview("linear.app"), {
    kind: "website",
    label: "linear.app",
    domain: "linear.app",
    handle: null,
  });
  assert.deepEqual(detectResearchInputPreview("peer@cal.com"), {
    kind: "email",
    label: "cal.com",
    domain: "cal.com",
    handle: null,
  });
});

test("isPersonalHandleForPerson separates personal handles from employer brand accounts", () => {
  const aliases = ["a16z", "andreessen horowitz", "speedrun"];
  assert.equal(
    isPersonalHandleForPerson("https://x.com/a16z", "Jordan Mazer", aliases),
    false
  );
  assert.equal(
    isPersonalHandleForPerson(
      "https://www.facebook.com/andreessenhorowitz",
      "Jordan Mazer",
      aliases
    ),
    false
  );
  assert.equal(
    isPersonalHandleForPerson("https://x.com/jordanmazer", "Jordan Mazer", aliases),
    true
  );
  assert.equal(
    isPersonalHandleForPerson("https://x.com/jmazer", "Jordan Mazer", aliases),
    true
  );
});

test("buildDeterministicBriefMarkdown never truncates with dangling stopwords like 'innovators, and.'", () => {
  const brief = buildDeterministicBriefMarkdown({
    fullName: "Jordan Mazer",
    headline: "Partner @ a16z",
    companyName: "Andreessen Horowitz",
    companyDomain: "a16z.com",
    bestEmail: null,
    emailCount: 0,
    socials: { linkedin: "https://www.linkedin.com/in/jordanmazer" },
    websiteSnapshot:
      "Title: Andreessen Horowitz\nDescription: Andreessen Horowitz (a16z) is a venture capital firm in Silicon Valley, California, investing in bold founders, innovators, and builders across software and AI.",
  });

  assert.equal(/\b(?:and|or|the|with|in|of|for)\.\s*$/im.test(brief.split("\n")[0] ?? ""), false);
  assert.equal(brief.includes("innovators, and."), false);
});

test("isConversationalGreetingOrHelp and parseEntityHints handle greetings and flexible Name+Company formats", () => {
  for (const greet of ["Hi", "Hello", "Hey!", "Help", "what can you do"]) {
    assert.equal(isConversationalGreetingOrHelp(greet), true);
    const parsed = parseEntityHints(greet);
    assert.equal(parsed.ambiguousPrompt, true);
    assert.equal(parsed.isGreetingOrHelp, true);
    assert.equal(parsed.displayLabel, "New Research");
  }

  assert.equal(isConversationalGreetingOrHelp("Waqar Ahmed, BotraAI"), false);
  assert.equal(
    isConversationalGreetingOrHelp("https://www.linkedin.com/in/jordanmazer/"),
    false
  );

  for (const input of [
    "Waqar Ahmed, BotraAI",
    "Waqar Ahmed - BotraAI",
    "Waqar Ahmed (BotraAI)",
    "Waqar Ahmed at BotraAI",
    "Waqar Ahmed | BotraAI",
  ]) {
    const hints = parseEntityHints(input);
    assert.equal(hints.nameHint, "Waqar Ahmed", `failed nameHint for: ${input}`);
    assert.equal(hints.companyHint, "BotraAI", `failed companyHint for: ${input}`);
    assert.equal(hints.ambiguousPrompt, false, `unexpected ambiguous for: ${input}`);
    assert.equal(hints.displayLabel, "Waqar Ahmed · BotraAI");
  }
});

test("formatSafeDossierTitle and hasVerifiedSubstance block cache-key leaks and empty dossiers", () => {
  assert.equal(
    formatSafeDossierTitle({
      cacheKey: "v3:q:084515acc50656b5",
      fullName: null,
      companyName: null,
      companyDomain: null,
    }),
    "Unresolved Contact"
  );
  assert.equal(
    formatSafeDossierTitle({
      cacheKey: "v3:q:084515acc50656b5",
      fullName: "Unknown",
      companyName: "Unknown Company",
      companyDomain: null,
    }),
    "Unresolved Contact"
  );

  const emptyDossier: LeadDossier = {
    cacheKey: "v3:q:084515acc50656b5",
    fullName: null,
    headline: null,
    companyName: null,
    companyDomain: null,
    location: null,
    bioSummary: "",
    emails: [],
    bestEmail: null,
    socials: {},
    recentSignals: [],
    outreachHooks: [],
    sources: [],
    updatedAt: "2026-12-19T00:00:00.000Z",
  };
  assert.equal(hasVerifiedSubstance(emptyDossier), false);

  const waqarAnchor: AnchorIdentity = {
    linkedinUrl: null,
    linkedinSlug: null,
    xHandle: null,
    githubUsername: null,
    fullName: "Waqar Ahmed",
    headline: null,
    companyName: "BotraAI",
    companyAliases: ["botraai"],
    companyDomain: null,
    location: null,
    isLocked: true,
  };
  assert.equal(
    isCandidateSourceConsistentWithAnchor(
      {
        url: "https://waqaras.vercel.app",
        title: "Waqar Ahmed — Founder & Developer",
        snippet: "Building BotraAI and developer automation tools.",
      },
      waqarAnchor
    ),
    true
  );
  assert.equal(
    isCandidateSourceConsistentWithAnchor(
      {
        url: "https://naano.com/creators/waqar-ahmed",
        title: "Waqar Ahmed | BotraAI",
        snippet: "Founder of BotraAI.",
      },
      waqarAnchor
    ),
    true
  );
});

test("sanitizeLeadHeadline rejects company homepage slogans and preserves LinkedIn role", () => {
  assert.equal(
    sanitizeLeadHeadline(
      "8x Social · Real people. Real reach.",
      "Despina Tsitsibeou, 8x Social",
      "8x Social · Real people. Real reach.",
      "Despina Tsitsibeou",
      "8x Social",
      "8x Social · Real people. Real reach."
    ),
    null
  );

  const liExtract = extractLinkedInAnchorFromSerperResult(
    {
      title: "Despina Tsitsibeou - Head of Campaigns @ 8x social | LinkedIn",
      link: "https://nl.linkedin.com/in/despina-tsitsibeou-102938",
      snippet: "Head of Campaigns @ 8x social. Utrecht, Netherlands.",
    },
    "despina-tsitsibeou-102938"
  );
  assert.equal(liExtract?.headline, "Head of Campaigns @ 8x social");
  assert.equal(formatEmailStatusLabel("pattern"), "Best Match (MX OK)");
  assert.equal(formatEmailStatusLabel("public"), "Public Email");

  const proseOnly = extractExecutiveBriefOnly(
    "**Despina Tsitsibeou** leads campaigns at **8x Social**.\n\n**Key Findings**\n- **Primary contact:** `despina@8x.social` (pattern)\n- **Active presence:** LinkedIn"
  );
  assert.equal(proseOnly, "**Despina Tsitsibeou** leads campaigns at **8x Social**.");
});

test("fallbackRouteTurn routes casual chat, research requests, and outreach edits cleanly", () => {
  for (const chatPrompt of [
    "hi",
    "whats up",
    "how are you?",
    "what does catch-all mean?",
    "thanks!",
    "ok cool",
  ]) {
    const decision = fallbackRouteTurn({ prompt: chatPrompt });
    assert.equal(decision.action, "chat", `expected chat for: ${chatPrompt}`);
  }

  const liDecision = fallbackRouteTurn({
    prompt: "https://www.linkedin.com/in/jordanmazer/",
  });
  assert.equal(liDecision.action, "research_lead");

  const nameCompanyDecision = fallbackRouteTurn({
    prompt: "Despina Tsitsibeou, 8x Social",
  });
  assert.equal(nameCompanyDecision.action, "research_lead");
  if (nameCompanyDecision.action === "research_lead") {
    assert.equal(nameCompanyDecision.fullName, "Despina Tsitsibeou");
    assert.equal(nameCompanyDecision.companyName, "8x Social");
  }

  const researchVerbDecision = fallbackRouteTurn({
    prompt: "research Despina Tsitsibeou at 8x Social",
  });
  assert.equal(researchVerbDecision.action, "research_lead");

  const activeDossier: LeadDossier = {
    cacheKey: "v5:li:despina",
    fullName: "Despina Tsitsibeou",
    headline: "Head of Campaigns @ 8x Social",
    companyName: "8x Social",
    companyDomain: "8x.social",
    location: "Utrecht, Netherlands",
    bioSummary: "Leads campaigns at 8x Social.",
    emails: [],
    bestEmail: null,
    socials: {},
    recentSignals: [],
    outreachHooks: [],
    sources: [],
    updatedAt: "2026-12-19T00:00:00.000Z",
  };

  const draftDecision = fallbackRouteTurn({
    prompt: "make that email shorter",
    activeDossier,
  });
  assert.equal(draftDecision.action, "draft_outreach");
  if (draftDecision.action === "draft_outreach") {
    assert.equal(draftDecision.channel, "cold_email");
  }

  const linkedinDraft = fallbackRouteTurn({
    prompt: "write a linkedin note for her",
    activeDossier,
  });
  assert.equal(linkedinDraft.action, "draft_outreach");
  if (linkedinDraft.action === "draft_outreach") {
    assert.equal(linkedinDraft.channel, "linkedin_note");
  }

  const singleLineEmail = buildStructuredOutreachDraft(
    "cold_email",
    "Subject: 8x Social operations Hi Despina, loved your work at 8x Social. Worth a quick chat?"
  );
  assert.equal(singleLineEmail.subject, "8x Social operations");
  assert.equal(
    singleLineEmail.body,
    "Hi Despina, loved your work at 8x Social. Worth a quick chat?"
  );
});

test("expandFirstNameVariants and buildNameCompanySerperQueries expand common nicknames cleanly", () => {
  const nickVariants = expandFirstNameVariants("Nick");
  assert.equal(nickVariants[0], "nick");
  assert.ok(nickVariants.includes("nicolas"));
  assert.ok(nickVariants.includes("nicholas"));

  const queries = buildNameCompanySerperQueries("Nick Zarzycki", "OneUpAI");
  assert.equal(queries.naturalQuery, "Nick Zarzycki OneUpAI");
  assert.match(queries.variantQuery, /\(Nick OR Nicolas OR Nicholas\) Zarzycki OneUpAI/);
});

test("extractCorporateIntelFromSnippets extracts domain, corporate email, and rejects unrelated domains", () => {
  const intel = extractCorporateIntelFromSnippets(
    [
      {
        title: "OneUpAI: AI Video Agents for Business",
        link: "https://oneupai.com/",
        snippet: "Video agents for business. Call 1-833-ONEUPAI.",
      },
      {
        title: "Free OneUp Review",
        link: "https://oneupai.com/intake",
        snippet: "Questions? start@oneupai.com. Orlando, Florida.",
      },
      {
        title: "Escaped Mailto Snippet",
        link: "https://oneupai.com/contact",
        snippet: "mailto:start@oneupai.com\\",
      },
    ],
    "OneUpAI"
  );
  assert.equal(intel.domain, "oneupai.com");
  assert.equal(intel.emails.length, 1);
  assert.ok(intel.emails.some((e) => e.email === "start@oneupai.com" && e.isGeneric));
  assert.ok(intel.phones.includes("1-833-ONEUPAI"));

  const fakeIntel = extractCorporateIntelFromSnippets(
    [
      {
        title: "Random Unrelated Tech Blog",
        link: "https://unrelated-blog.example/",
        snippet: "Nothing about that fake company here.",
      },
    ],
    "FakeCorp999"
  );
  assert.equal(fakeIntel.domain, null);
  assert.equal(fakeIntel.emails.length, 0);

  const subdomainIntel = extractCorporateIntelFromSnippets(
    [
      {
        title: "Account — OneUpVideo API",
        link: "https://staging-api.oneupai.com/docs/reference/account",
        snippet: "OneUpAI API reference.",
      },
    ],
    "OneUpAI"
  );
  assert.equal(subdomainIntel.domain, "oneupai.com");
});

test("disambiguation accepts corroborated OneUpAI citations and rejects Toronto writer homonyms", () => {
  const nickAnchor: AnchorIdentity = {
    linkedinUrl: null,
    linkedinSlug: null,
    xHandle: null,
    githubUsername: null,
    fullName: "Nick Zarzycki",
    headline: null,
    companyName: "OneUpAI",
    companyAliases: ["oneupai"],
    companyDomain: null,
    location: null,
    isLocked: true,
  };

  assert.equal(
    isCandidateSourceConsistentWithAnchor(
      {
        url: "https://waqaras.vercel.app",
        title: "Waqar Ahmed Portfolio",
        snippet: "Testimonial from Nick Zarzycki, CEO @ ONEUPAI SOLUTIONS INC.",
      },
      nickAnchor
    ),
    true
  );
  assert.equal(
    isCandidateSourceConsistentWithAnchor(
      {
        url: "https://www.linkedin.com/in/nick-zarzycki",
        title: "Nicolas Zarzycki - Founder, OneUpAI | LinkedIn",
        snippet: "OneUpAI Founder helping brands scale video.",
      },
      nickAnchor
    ),
    true
  );

  for (const homonym of [
    {
      url: "https://nickz.ca",
      title: "Nick Zarzycki — Freelance Writer",
      snippet: "Nick Zarzycki is a writer based in Toronto, Canada.",
    },
    {
      url: "https://ambrook.com/research/author/nick-zarzycki",
      title: "Nick Zarzycki, Author at Ambrook",
      snippet: "Covers agriculture and economics from Toronto, Canada.",
    },
    {
      url: "https://torontolife.com/author/nick-zarzycki",
      title: "Nick Zarzycki | Toronto Life",
      snippet: "Toronto freelance journalist and editor.",
    },
  ]) {
    assert.equal(
      isCandidateSourceConsistentWithAnchor(homonym, nickAnchor),
      false,
      `should reject homonym: ${homonym.url}`
    );
  }
});

test("extractAuthorFromLeadContext extracts Christine Joy Valencia cleanly from generic LinkedIn Post lead", () => {
  const result = extractAuthorFromLeadContext({
    platform: "linkedin",
    author: "LinkedIn Post",
    title: "Christine Joy Valencia posted on the topic",
    url: "https://www.linkedin.com/posts/christine-joy-valencia_repurposing-podcasts-activity-7290000000000000000-abcd",
    community: "LinkedIn",
  });
  assert.equal(result.fullName, "Christine Joy Valencia");
  assert.equal(
    result.derivedProfileUrl,
    "https://www.linkedin.com/in/christine-joy-valencia"
  );
  assert.ok(result.displayPrompt.includes("Christine Joy Valencia"));
  assert.equal(result.displayPrompt.includes("LinkedIn Post"), false);
  assert.equal(result.cleanTopic, null);

  const parsedHandoff = parseEntityHints(result.displayPrompt, {
    platform: "linkedin",
    author: "LinkedIn Post",
    title: "Christine Joy Valencia posted on the topic",
    url: "https://www.linkedin.com/posts/christine-joy-valencia_repurposing-podcasts-activity-7290000000000000000-abcd",
    extractedFullName: result.fullName,
    derivedProfileUrl: result.derivedProfileUrl,
  });
  assert.equal(parsedHandoff.nameHint, "Christine Joy Valencia");
  assert.equal(parsedHandoff.companyHint, null);
  assert.equal(parsedHandoff.displayLabel, "Christine Joy Valencia");
});

test("sanitizeCompanyNameForEmployer rejects social platforms unless explicitly in headline", () => {
  assert.equal(sanitizeCompanyNameForEmployer("LinkedIn", "Content Strategist"), null);
  assert.equal(sanitizeCompanyNameForEmployer("Reddit", "Founder"), null);
  assert.equal(sanitizeCompanyNameForEmployer("X", "Marketing Lead"), null);
  assert.equal(
    sanitizeCompanyNameForEmployer("LinkedIn", "Staff Engineer @ LinkedIn"),
    "LinkedIn"
  );
  assert.equal(sanitizeCompanyNameForEmployer("OneUpAI", "Founder"), "OneUpAI");
});

test("deduplicateSources collapses duplicate LinkedIn post URLs and hasVerifiedSubstance blocks Unresolved Contact", () => {
  const deduped = deduplicateSources([
    {
      title: "Christine Joy Valencia posted on the topic",
      url: "https://www.linkedin.com/posts/christine-joy-valencia_abc/?utm_source=share",
      kind: "linkedin",
    },
    {
      title: "Christine Joy Valencia posted on the topic",
      url: "https://linkedin.com/posts/christine-joy-valencia_abc/",
      kind: "linkedin",
    },
  ]);
  assert.equal(deduped.length, 1);

  assert.equal(
    hasVerifiedSubstance({
      cacheKey: "v5:q:deadbeef12345678",
      fullName: null,
      headline: null,
      companyName: null,
      companyDomain: null,
      location: null,
      bioSummary: "",
      emails: [],
      bestEmail: null,
      socials: {},
      recentSignals: [],
      outreachHooks: [],
      sources: deduped,
      updatedAt: "2026-12-19T00:00:00.000Z",
    }),
    false
  );
});

test("canResearchLeadAuthor gates anonymous Reddit/HN handles while allowing identifiable founders", () => {
  assert.equal(
    canResearchLeadAuthor({
      platform: "linkedin",
      author: "LinkedIn Post",
      url: "https://www.linkedin.com/posts/christine_123",
    }),
    true
  );
  assert.equal(
    canResearchLeadAuthor({
      platform: "x",
      author: "@levelsio",
      url: "https://x.com/levelsio/status/1",
    }),
    true
  );
  assert.equal(
    canResearchLeadAuthor({
      platform: "github",
      author: "rauchg",
      url: "https://github.com/vercel/next.js/issues/1",
    }),
    true
  );
  assert.equal(
    canResearchLeadAuthor({
      platform: "bluesky",
      author: "@alice.bsky.social",
      url: "https://bsky.app/profile/alice.bsky.social/post/abc",
    }),
    true
  );
  assert.equal(
    canResearchLeadAuthor({
      platform: "indiehackers",
      author: "mark",
      url: "https://www.indiehackers.com/post/abc",
    }),
    true
  );

  // Anonymous Reddit handles -> false!
  assert.equal(
    canResearchLeadAuthor({
      platform: "reddit",
      author: "u/Opposite_Account_796",
      title: "Looking for a cheaper OpusClip alternative",
      snippet: "Any suggestions for turning podcasts into clips?",
      url: "https://www.reddit.com/r/podcasting/comments/abc/opus/",
    }),
    false
  );
  assert.equal(
    canResearchLeadAuthor({
      platform: "reddit",
      author: "u/TheVinlow",
      title: "Best AI video clipper?",
      snippet: "Tired of manual editing hours.",
      url: "https://www.reddit.com/r/videoediting/comments/def/clip/",
    }),
    false
  );

  // Reddit founder explicitly naming domain/company -> true!
  assert.equal(
    canResearchLeadAuthor({
      platform: "reddit",
      author: "u/Opposite_Account_796",
      title: "Comparison of clipping tools",
      snippet: "Disclosure: I run saasspecs.com and tested 5 clippers.",
      url: "https://www.reddit.com/r/SaaS/comments/ghi/compare/",
    }),
    true
  );
});

test("formatContactCardSubtitle strips leaked marketing taglines while preserving real headlines", () => {
  assert.equal(
    formatContactCardSubtitle({
      fullName: "Despina Tsitsibeou",
      headline: "8x Social · Real people. Real reach.",
      companyName: "8x Social",
      companyDomain: "8x.social",
    }),
    "8x Social"
  );
  assert.equal(
    formatContactCardSubtitle({
      fullName: "Despina Tsitsibeou",
      headline: "8x Social · Real people. Real reach.",
      companyName: null,
      companyDomain: "8x.social",
    }),
    "8x.social"
  );
  assert.equal(
    formatContactCardSubtitle({
      fullName: "Jordan Mazer",
      headline: "Partner @ a16z",
      companyName: "a16z",
      companyDomain: "a16z.com",
    }),
    "Partner @ a16z"
  );
  assert.equal(
    formatContactCardSubtitle({
      fullName: "Peer Richelsen",
      headline: null,
      companyName: null,
      companyDomain: "cal.com",
    }),
    "cal.com"
  );
});

test("isLegacyGreetingContactRow filters legacy greeting rows while keeping real contacts", () => {
  assert.equal(
    isLegacyGreetingContactRow({
      fullName: "whats up",
      companyDomain: "google.com",
    }),
    true
  );
  assert.equal(
    isLegacyGreetingContactRow({
      inputQuery: "hi",
      companyDomain: "google.com",
    }),
    true
  );
  assert.equal(
    isLegacyGreetingContactRow({
      fullName: "Jordan Mazer",
      companyDomain: "a16z.com",
      inputQuery: "https://www.linkedin.com/in/jordanmazer/",
    }),
    false
  );
  assert.equal(
    isLegacyGreetingContactRow({
      fullName: "Despina Tsitsibeou",
      companyDomain: "8x.social",
      inputQuery: "Despina Tsitsibeou, 8x Social",
    }),
    false
  );
});

test("areNameTokensFuzzyMatch matches phonetic spelling variants and rejects unrelated names", () => {
  assert.equal(areNameTokensFuzzyMatch("shuaib", "shoaib"), true);
  assert.equal(areNameTokensFuzzyMatch("muhammad", "mohammad"), true);
  assert.equal(areNameTokensFuzzyMatch("jordan", "jordon"), true);
  assert.equal(areNameTokensFuzzyMatch("shuaib", "smith"), false);
  assert.equal(areNameTokensFuzzyMatch("mairaj", "michael"), false);
});

test("filterAndValidateCandidateOptions removes historical Wikipedia articles and keeps grounded professionals", () => {
  const allowedHits = [
    {
      title: "Shuaib - Wikipedia",
      link: "https://en.wikipedia.org/wiki/Shuaib",
      snippet: "Shuaib is a prophet in Islam mentioned in the Quran.",
    },
    {
      title: "Mairaj Shoaib - Outsource Origin LLC",
      link: "https://outsourceorigin.com/about",
      snippet: "Mairaj Shoaib is the Founder and CEO of Outsource Origin LLC.",
    },
    {
      title: "Mairaj Shoaib | LinkedIn",
      link: "https://www.linkedin.com/in/mairaj-shoaib/",
      snippet: "Founder & CEO at Outsource Origin LLC · Lahore, Pakistan",
    },
  ];
  const candidates = filterAndValidateCandidateOptions(
    [
      {
        fullName: "Shuaib",
        headline: "Islamic Prophet",
        companyName: "Wikipedia",
        profileUrl: "https://en.wikipedia.org/wiki/Shuaib",
      },
      {
        fullName: "Mairaj Shoaib",
        headline: "Founder & CEO",
        companyName: "Outsource Origin LLC",
        companyDomain: "outsourceorigin.com",
        location: "Lahore, Pakistan",
        bioSnippet: "Leads Outsource Origin LLC.",
        profileUrl: "https://www.linkedin.com/in/mairaj-shoaib/",
      },
      {
        fullName: "Hallucinated Person",
        headline: "CEO",
        companyName: "Fake Corp",
        profileUrl: "https://linkedin.com/in/not-in-serp",
      },
    ],
    "Mairaj Shuaib",
    allowedHits
  );

  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].fullName, "Mairaj Shoaib");
  assert.equal(candidates[0].companyDomain, "outsourceorigin.com");
  assert.equal(candidates[0].profileUrl, "https://www.linkedin.com/in/mairaj-shoaib");
  assert.equal(candidates[0].companyName, "Outsource Origin LLC");
  assert.match(candidates[0].selectPrompt, /Mairaj Shoaib/);
  assert.match(candidates[0].selectPrompt, /Outsource Origin LLC/);
  assert.equal(/^https?:\/\//.test(candidates[0].selectPrompt), false);
});

test("extractCompanyFromHeadline parses comma, pipe, dash, and preposition employer styles", () => {
  assert.equal(
    extractCompanyFromHeadline("Founder, OneUpAI | Concierge Video"),
    "OneUpAI"
  );
  assert.equal(
    extractCompanyFromHeadline("CEO, Outsource Origin LLC"),
    "Outsource Origin LLC"
  );
  assert.equal(
    extractCompanyFromHeadline("Co-Founder & CTO, Cal.com"),
    "Cal.com"
  );
  assert.equal(
    extractCompanyFromHeadline("Partner @ a16z"),
    "a16z"
  );
  assert.equal(
    extractCompanyFromHeadline("Founder | OneUpAI"),
    "OneUpAI"
  );
  assert.equal(
    extractCompanyFromHeadline("CEO - BotraAI"),
    "BotraAI"
  );
  assert.equal(extractCompanyFromHeadline("Marketing Copywriter"), null);
  assert.equal(extractCompanyFromHeadline("Creator at LinkedIn"), null);
  assert.equal(
    extractCompanyFromHeadline("Founder | Helping B2B teams scale revenue"),
    null
  );

  // Confirm LinkedIn SERP anchor extraction keeps comma-style company + slug together
  const nickAnchor = extractLinkedInAnchorFromSerperResult(
    {
      title: "Nick Zarzycki - Founder, OneUpAI | Concierge Video | LinkedIn",
      link: "https://www.linkedin.com/in/nick-zarzycki/",
      snippet: "Founder, OneUpAI · Helping small businesses automate bookings.",
    },
    "nick-zarzycki"
  );
  assert.ok(nickAnchor);
  assert.equal(nickAnchor.fullName, "Nick Zarzycki");
  assert.equal(nickAnchor.companyName, "OneUpAI");
});

test("deterministic brief and brief sanitizer never print raw (pattern) jargon", () => {
  const brief = buildDeterministicBriefMarkdown({
    fullName: "Mairaj Shoaib",
    headline: "Founder & CEO",
    companyName: "Outsource Origin LLC",
    companyDomain: "outsourceorigin.com",
    bestEmail: {
      email: "mairaj@outsourceorigin.com",
      status: "pattern",
      source: "pattern",
      isGeneric: false,
    },
    emailCount: 1,
    socials: { linkedin: "https://www.linkedin.com/in/mairaj-shoaib" },
  });
  assert.equal(/\(\s*pattern\s*\)/i.test(brief), false);
  assert.ok(brief.includes("(best match (mx ok))"));
  assert.equal(
    humanizeEmailStatusText("Best route: `a@b.com` (pattern)"),
    "Best route: `a@b.com` (Best Match (MX OK))"
  );
  assert.equal(
    humanizeEmailStatusText("Best route: `a@b.com` (catch_all)"),
    "Best route: `a@b.com` (catch-all)"
  );
});

test("isMarketplaceOrPlatformDomain classifies marketplaces/creator hosts vs real corporate domains", () => {
  for (const host of [
    "fiverr.com",
    "upwork.com",
    "youtube.com",
    "etsy.com",
    "behance.net",
    "substack.com",
    "www.fiverr.com",
  ]) {
    assert.equal(isMarketplaceOrPlatformDomain(host), true, `Expected true for ${host}`);
  }
  for (const host of [
    "a16z.com",
    "8x.social",
    "oneupai.com",
    "outsourceorigin.com",
    "cal.com",
  ]) {
    assert.equal(isMarketplaceOrPlatformDomain(host), false, `Expected false for ${host}`);
  }
});

test("shouldAllowCorporateEmailGuessing blocks freelancers on marketplaces and allows real corporate roles", () => {
  assert.equal(
    shouldAllowCorporateEmailGuessing({
      companyDomain: "fiverr.com",
      relationshipType: "freelancer",
      knownUrls: ["https://www.fiverr.com/gulfamjokhio"],
    }),
    false
  );
  assert.equal(
    shouldAllowCorporateEmailGuessing({
      companyDomain: "fiverr.com",
      relationshipType: "employee",
      headline: "Senior Software Engineer at Fiverr",
      knownUrls: ["https://www.linkedin.com/in/example-fiverr-eng"],
    }),
    true
  );
  assert.equal(
    shouldAllowCorporateEmailGuessing({
      companyDomain: "oneupai.com",
      relationshipType: "founder",
      headline: "Founder, OneUpAI",
    }),
    true
  );
});

test("parseGoogleGroundingPayload extracts text + groundingChunks and handles missing metadata safely", () => {
  const parsed = parseGoogleGroundingPayload(
    {
      candidates: [
        {
          content: {
            parts: [
              { text: "Gulfam Jokhio is a freelance video editor on Fiverr." },
              { text: "He runs Gulfam's Production." },
            ],
          },
          groundingMetadata: {
            groundingChunks: [
              { web: { uri: "https://www.fiverr.com/gulfamjokhio", title: "Fiverr — Gulfam Jokhio" } },
            ],
            webSearchQueries: ["Gulfam Jokhio Fiverr"],
          },
        },
      ],
    },
    "gemini-3.5-flash-lite"
  );
  assert.ok(parsed);
  assert.match(parsed.summaryText, /Gulfam's Production/);
  assert.equal(parsed.chunks.length, 1);
  assert.equal(parsed.chunks[0].uri, "https://www.fiverr.com/gulfamjokhio");
  assert.deepEqual(parsed.webSearchQueries, ["Gulfam Jokhio Fiverr"]);

  const noMeta = parseGoogleGroundingPayload({
    candidates: [
      { content: { parts: [{ text: "No grounding metadata present." }] } },
    ],
  });
  assert.ok(noMeta);
  assert.deepEqual(noMeta.chunks, []);
  assert.deepEqual(noMeta.webSearchQueries, []);

  assert.equal(parseGoogleGroundingPayload({}), null);
});

test("sanitizeLeadHeadline normalizes || pipes and title-cases lowercase job titles", () => {
  assert.equal(
    sanitizeLeadHeadline("Video Editor || Graphics Designer || Freelancer"),
    "Video Editor · Graphics Designer · Freelancer"
  );
  assert.equal(
    sanitizeLeadHeadline("computer scientist || video editor"),
    "Computer Scientist · Video Editor"
  );
});

test("parseEntityHints formats marketplace displayLabel with middot instead of 'at'", () => {
  const hints = parseEntityHints("Gulfam Jokhio, Fiverr");
  assert.equal(hints.displayLabel, "Gulfam Jokhio · Fiverr");
  assert.equal(/at fiverr/i.test(hints.displayLabel), false);
});

test("promoteVerifiedSocialsFromCitations promotes Fiverr and corroborated YouTube channels", () => {
  const promoted = promoteVerifiedSocialsFromCitations({
    socials: { linkedin: "https://www.linkedin.com/in/gulfam-jokhio" },
    fullName: "Gulfam Jokhio",
    citations: [
      {
        title: "Gulfam Jokhio — Video Editing Gig",
        url: "https://www.fiverr.com/gulfamjokhio/edit-your-video",
        kind: "web",
      },
      {
        title: "Gulfam Jokhio - YouTube",
        url: "https://www.youtube.com/@gulfamjokhio3282",
        kind: "web",
      },
      {
        title: "Fiverr Categories",
        url: "https://www.fiverr.com/categories/video-animation",
        kind: "web",
      },
      {
        title: "Random Unrelated Channel",
        url: "https://www.youtube.com/@randomotheruser",
        kind: "web",
      },
    ],
  });
  assert.equal(promoted.fiverr, "https://www.fiverr.com/gulfamjokhio");
  assert.equal(promoted.youtube, "https://www.youtube.com/@gulfamjokhio3282");
});

test("buildStructuredOutreachDraft sets maxChars to 300 for LinkedIn notes and 280 for X DMs", () => {
  const li = buildStructuredOutreachDraft("linkedin_note", "Hi Gulfam, loved your editing work.");
  assert.equal(li.maxChars, 300);

  const x = buildStructuredOutreachDraft("x_dm", "Hey Gulfam, quick question about your video editing.");
  assert.equal(x.maxChars, 280);
});

test("normalizePersonSearchName strips parenthetical nicknames, pronouns, hiring tags, and credentials", () => {
  const roy = normalizePersonSearchName("Roy (The PodFather) Coughlan PMP DTM");
  assert.equal(roy.cleanFullName, "Roy Coughlan");
  assert.equal(roy.nickname, "The PodFather");
  assert.deepEqual(roy.credentials, ["PMP", "DTM"]);

  const sarah = normalizePersonSearchName("Dr. Sarah Lee, PhD, MBA (Hiring!)");
  assert.equal(sarah.cleanFullName, "Sarah Lee");
  assert.equal(sarah.nickname, null);
  assert.deepEqual(sarah.credentials, ["PhD", "MBA"]);

  const pronouns = normalizePersonSearchName("Alex Rivera (She/Her) CPA");
  assert.equal(pronouns.cleanFullName, "Alex Rivera");
  assert.equal(pronouns.nickname, null);
  assert.deepEqual(pronouns.credentials, ["CPA"]);
});

test("parsePodcastRssFeed extracts owner email and link while rejecting generic host support emails", () => {
  const validRss = `
    <rss><channel>
      <title>Awakening Podcast</title>
      <link>https://roycoughlan.com/podcast</link>
      <itunes:owner>
        <itunes:name>Roy Coughlan</itunes:name>
        <itunes:email>roy@podfather.me</itunes:email>
      </itunes:owner>
    </channel></rss>`;
  const parsed = parsePodcastRssFeed(validRss);
  assert.equal(parsed.ownerEmail, "roy@podfather.me");
  assert.equal(parsed.channelLink, "https://roycoughlan.com/podcast");
  assert.equal(parsed.title, "Awakening Podcast");

  const genericHostRss = `
    <rss><channel>
      <title>Generic Show</title>
      <itunes:owner><itunes:email>support@podbean.com</itunes:email></itunes:owner>
    </channel></rss>`;
  assert.equal(parsePodcastRssFeed(genericHostRss).ownerEmail, null);

  const anchorRss = `
    <rss><channel>
      <itunes:owner><itunes:email>noreply@anchor.fm</itunes:email></itunes:owner>
    </channel></rss>`;
  assert.equal(parsePodcastRssFeed(anchorRss).ownerEmail, null);
});

test("extractEmailFromGitHubEvents finds real author commit email and skips noreply/bots", () => {
  const events = [
    {
      type: "PushEvent",
      payload: {
        commits: [
          { author: { name: "dependabot[bot]", email: "49699333+dependabot[bot]@users.noreply.github.com" } },
          { author: { name: "Jane Doe", email: "janedoe@users.noreply.github.com" } },
          { author: { name: "Jane Doe", email: "jane@acme.dev" } },
        ],
      },
    },
  ];
  assert.equal(
    extractEmailFromGitHubEvents(events, "janedoe", "Jane Doe"),
    "jane@acme.dev"
  );
  assert.equal(
    extractEmailFromGitHubEvents(
      [
        {
          type: "PushEvent",
          payload: {
            commits: [{ author: { name: "Jane Doe", email: "12345+janedoe@users.noreply.github.com" } }],
          },
        },
      ],
      "janedoe",
      "Jane Doe"
    ),
    null
  );
});

test("isLinkInBioUrl and isThirdPartyLinkedInPostTitle classify hubs and third-party posts", () => {
  assert.equal(isLinkInBioUrl("https://bio.link/podcaster"), true);
  assert.equal(isLinkInBioUrl("https://linktr.ee/someone"), true);
  assert.equal(isLinkInBioUrl("https://beacons.ai/creator"), true);
  assert.equal(isLinkInBioUrl("https://roycoughlan.com"), false);
  assert.equal(isLinkInBioUrl("https://bio.link/"), false);

  assert.equal(
    isThirdPartyLinkedInPostTitle(
      "Roy Coughlan PMP DTM - The Authority Alliance | LinkedIn | Stephen P.",
      "Roy Coughlan"
    ),
    true
  );
  assert.equal(
    isThirdPartyLinkedInPostTitle(
      "Roy Coughlan - Podcast Coach | LinkedIn",
      "Roy Coughlan"
    ),
    false
  );
});

test("filterAndValidateCandidateOptions merges same-person Roy Coughlan entries while keeping distinct Jordan Mazer homonyms", () => {
  const royHits = [
    {
      title: "Roy Coughlan - The Authority Alliance | LinkedIn",
      link: "https://www.linkedin.com/in/roycoughlan/",
      snippet: "Podcast coach & founder of The Authority Alliance.",
    },
    {
      title: "Roy Coughlan - The PodFather | PodFather",
      link: "https://roycoughlan.com/",
      snippet: "International Entrepreneurs Club & podcast coaching.",
    },
  ];
  const royMerged = filterAndValidateCandidateOptions(
    [
      {
        fullName: "Roy Coughlan",
        headline: "Podcast Coach",
        companyName: "The Authority Alliance",
        bioSnippet: "Podcasting coach helping founders launch top shows.",
        profileUrl: "https://www.linkedin.com/in/roycoughlan/",
      },
      {
        fullName: "Roy Coughlan",
        headline: "The PodFather · International Entrepreneurs Club",
        companyName: "International Entrepreneurs Club",
        companyDomain: "roycoughlan.com",
        bioSnippet: "Host of PodFather podcast and founder of The Authority Alliance.",
        profileUrl: "https://roycoughlan.com/",
      },
    ],
    "Roy Coughlan",
    royHits
  );
  assert.equal(royMerged.length, 1);
  assert.equal(royMerged[0].profileUrl, "https://www.linkedin.com/in/roycoughlan");
  assert.equal(royMerged[0].companyDomain, "roycoughlan.com");

  const jordanHits = [
    {
      title: "Jordan Mazer - Partner @ a16z | LinkedIn",
      link: "https://www.linkedin.com/in/jordanmazer/",
      snippet: "Partner at Andreessen Horowitz in Los Angeles.",
    },
    {
      title: "Jordan Mazer - Graphic Designer",
      link: "https://jordanmazer.com/",
      snippet: "Brand and web designer in Philadelphia, PA.",
    },
  ];
  const jordanDistinct = filterAndValidateCandidateOptions(
    [
      {
        fullName: "Jordan Mazer",
        headline: "Partner @ a16z",
        companyName: "Andreessen Horowitz",
        location: "Los Angeles, CA",
        bioSnippet: "Consumer & AI investor at a16z.",
        profileUrl: "https://www.linkedin.com/in/jordanmazer/",
      },
      {
        fullName: "Jordan Mazer",
        headline: "Graphic Designer",
        companyName: "Jordan Mazer Design",
        companyDomain: "jordanmazer.com",
        location: "Philadelphia, PA",
        bioSnippet: "Branding and packaging designer.",
        profileUrl: "https://jordanmazer.com/",
      },
    ],
    "Jordan Mazer",
    jordanHits
  );
  assert.equal(jordanDistinct.length, 2);
});

test("sanitizeEmailHonestyInBrief prevents calling pattern/catch_all emails 'verified'", () => {
  const patternEmail = {
    email: "roy@theauthorityalliance.com",
    status: "pattern" as const,
    source: "Domain pattern",
    isGeneric: false,
  };
  const rewritten = sanitizeEmailHonestyInBrief(
    "Best route is `roy@theauthorityalliance.com` along with verified backups like `roy.coughlan@theauthorityalliance.com`.",
    patternEmail
  );
  assert.equal(/\bverified\b/i.test(rewritten), false);
  assert.match(rewritten, /likely alternate patterns/i);

  const verifiedEmail = {
    email: "despina@8x.social",
    status: "verified" as const,
    source: "SMTP",
    isGeneric: false,
  };
  const preserved = sanitizeEmailHonestyInBrief(
    "Best route is `despina@8x.social` (verified email) with verified backup on file.",
    verifiedEmail
  );
  assert.match(preserved, /verified email/i);
});

test("ensureRouterCompanyGroundedInPrompt rejects unprompted company hallucinations", () => {
  assert.equal(
    ensureRouterCompanyGroundedInPrompt(
      "The Authority Alliance",
      "Roy (The PodFather) Coughlan PMP DTM"
    ),
    null
  );
  assert.equal(
    ensureRouterCompanyGroundedInPrompt("OneUpAI", "Nick Zarzycki, OneUpAI"),
    "OneUpAI"
  );
  assert.equal(
    ensureRouterCompanyGroundedInPrompt("8x Social", "Despina Tsitsibeou at 8x Social"),
    "8x Social"
  );
});

test("categorizeResearchError maps runtime failures to safe user-facing copy", () => {
  const timeoutErr = Object.assign(new Error("Serper request timed out"), {
    name: "TimeoutError",
  });
  const timeoutInfo = categorizeResearchError(timeoutErr);
  assert.equal(timeoutInfo.code, "timeout");
  assert.equal(/serper|stack/i.test(timeoutInfo.message), false);

  const netInfo = categorizeResearchError(new Error("TypeError: fetch failed ECONNRESET"));
  assert.equal(netInfo.code, "network");
  assert.equal(/econnreset|typeerror/i.test(netInfo.message), false);

  const upstreamInfo = categorizeResearchError(new Error("503 Service Unavailable"));
  assert.equal(upstreamInfo.code, "upstream");
  assert.equal(/503|supabase|gemini|openai/i.test(upstreamInfo.message), false);

  const unknownInfo = categorizeResearchError("weird internal failure in mails.so");
  assert.equal(unknownInfo.code, "unknown");
  assert.equal(/mails\.so|weird/i.test(unknownInfo.message), false);
});

test("buildSerperXRayResultFromHits deduplicates URLs and extracts socials, domains, and snippet emails", () => {
  const bundle = buildSerperXRayResultFromHits([
    {
      title: "Roy Coughlan - LinkedIn",
      link: "https://www.linkedin.com/in/roy-coughlan/",
      snippet: "Host of The Awakening Podcast.",
    },
    {
      title: "Roy Coughlan duplicate",
      link: "https://www.linkedin.com/in/roy-coughlan",
      snippet: "Duplicate trailing slash entry.",
    },
    {
      title: "Redirect wrapper",
      link: "https://www.google.com/url?q=https://example.com",
      snippet: "Should be skipped.",
    },
    {
      title: "Roy Coughlan Official Site",
      link: "https://roycoughlan.com/contact",
      snippet: "Reach Roy directly at roy@roycoughlan.com for podcast booking.",
    },
  ]);

  assert.equal(bundle.hits.length, 2);
  assert.equal(bundle.socials.linkedin, "https://www.linkedin.com/in/roy-coughlan");
  assert.deepEqual(bundle.candidateDomains, ["roycoughlan.com"]);
  assert.equal(bundle.emails.some((e) => e.email === "roy@roycoughlan.com"), true);
  assert.equal(bundle.citations.length, 2);
});

test("resolveAnthropicChatModel and callAnthropicText handle payload parsing and missing/error states", async () => {
  const prevKey = process.env.ANTHROPIC_API_KEY;
  const prevModel = process.env.ANTHROPIC_CHAT_MODEL;
  try {
    delete process.env.ANTHROPIC_CHAT_MODEL;
    assert.equal(resolveAnthropicChatModel(), "claude-sonnet-5-5");
    process.env.ANTHROPIC_CHAT_MODEL = "claude-opus-4-6";
    assert.equal(resolveAnthropicChatModel(), "claude-opus-4-6");

    delete process.env.ANTHROPIC_API_KEY;
    const missing = await callAnthropicText({
      system: "sys",
      userPrompt: "hi",
    });
    assert.equal(missing, null);

    process.env.ANTHROPIC_API_KEY = "sk-ant-test";
    const ok = await callAnthropicText({
      system: "You are concise.",
      userPrompt: "Say hi",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            content: [
              { type: "text", text: "Hello from Claude." },
              { type: "other", text: "ignored" },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )) as typeof fetch,
    });
    assert.equal(ok, "Hello from Claude.");

    const failed = await callAnthropicText({
      system: "sys",
      userPrompt: "hi",
      fetchImpl: (async () =>
        new Response("unauthorized", { status: 401 })) as typeof fetch,
    });
    assert.equal(failed, null);
  } finally {
    if (prevKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = prevKey;
    if (prevModel === undefined) delete process.env.ANTHROPIC_CHAT_MODEL;
    else process.env.ANTHROPIC_CHAT_MODEL = prevModel;
  }
});

test("model preference routing follows fallback ordering cleanly", async () => {
  assert.deepEqual(getResearchModelProviderOrder("claude"), [
    "claude",
    "gemini",
    "openai",
  ]);
  assert.deepEqual(getResearchModelProviderOrder("openai"), [
    "openai",
    "gemini",
    "claude",
  ]);
  assert.deepEqual(getResearchModelProviderOrder("auto"), [
    "gemini",
    "openai",
    "claude",
  ]);

  const prevAnt = process.env.ANTHROPIC_API_KEY;
  const prevGem = process.env.GEMINI_API_KEY;
  const prevOai = process.env.OPENAI_API_KEY;
  try {
    process.env.ANTHROPIC_API_KEY = "sk-ant-test";
    process.env.GEMINI_API_KEY = "gem-test";
    process.env.OPENAI_API_KEY = "oai-test";

    const calledUrls: string[] = [];
    const fallbackFromClaude = await generateResearchTextWithModelChoice({
      modelChoice: "claude",
      system: "sys",
      userPrompt: "hi",
      jsonMode: false,
      fetchImpl: (async (url) => {
        const u = String(url);
        calledUrls.push(u);
        if (u.includes("api.anthropic.com")) {
          return new Response("boom", { status: 503 });
        }
        if (u.includes("generativelanguage.googleapis.com")) {
          return new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: "Gemini fallback ok" }] } }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response("unexpected", { status: 500 });
      }) as typeof fetch,
    });
    assert.equal(fallbackFromClaude.providerUsed, "gemini");
    assert.equal(fallbackFromClaude.modelLabel, "Gemini 4");
    assert.equal(fallbackFromClaude.text, "Gemini fallback ok");
    assert.equal(calledUrls[0].includes("api.anthropic.com"), true);
    assert.equal(calledUrls[1].includes("generativelanguage.googleapis.com"), true);

    const openaiDirect = await generateResearchTextWithModelChoice({
      modelChoice: "openai",
      system: "sys",
      userPrompt: "hi",
      jsonMode: false,
      googleGrounded: true,
      fetchImpl: (async (url) => {
        if (String(url).includes("api.openai.com")) {
          return new Response(
            JSON.stringify({
              choices: [{ message: { content: "OpenAI direct ok" } }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response("unexpected", { status: 500 });
      }) as typeof fetch,
    });
    assert.equal(openaiDirect.providerUsed, "openai");
    assert.equal(openaiDirect.modelLabel, "GPT-6.2 · Google Search");
  } finally {
    if (prevAnt === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = prevAnt;
    if (prevGem === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGem;
    if (prevOai === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prevOai;
  }
});

test("cleanAndDeduplicateDossiers collapses credential duplicates and strips fabricated marketplace emails", () => {
  const makeRec = (overrides: Partial<DossierHistoryRecord>): DossierHistoryRecord => ({
    id: overrides.id ?? "1",
    cacheKey: overrides.cacheKey ?? "v7:1",
    inputQuery: overrides.inputQuery ?? "Roy Coughlan",
    fullName: overrides.fullName ?? "Roy Coughlan",
    headline: overrides.headline ?? "Podcast Coach",
    companyName: overrides.companyName ?? null,
    companyDomain: overrides.companyDomain ?? "roycoughlan.com",
    location: null,
    summary: "Host of 10 shows.",
    bestEmail:
      overrides.bestEmail !== undefined
        ? overrides.bestEmail
        : "roy@roycoughlan.com",
    bestEmailStatus: overrides.bestEmailStatus ?? "pattern",
    dossier: {
      cacheKey: overrides.cacheKey ?? "v7:1",
      fullName: overrides.fullName ?? "Roy Coughlan",
      headline: overrides.headline ?? "Podcast Coach",
      companyName: overrides.companyName ?? null,
      companyDomain: overrides.companyDomain ?? "roycoughlan.com",
      location: null,
      bioSummary: "Host of 10 shows.",
      relationshipType: overrides.dossier?.relationshipType ?? "founder",
      emails: overrides.dossier?.emails ?? [
        {
          email: "roy@roycoughlan.com",
          status: "pattern",
          source: "Domain pattern",
          isGeneric: false,
        },
      ],
      bestEmail:
        overrides.dossier?.bestEmail !== undefined
          ? overrides.dossier.bestEmail
          : {
              email: "roy@roycoughlan.com",
              status: "pattern",
              source: "Domain pattern",
              isGeneric: false,
            },
      socials: overrides.dossier?.socials ?? {
        linkedin: "https://www.linkedin.com/in/roy-coughlan",
      },
      recentSignals: [],
      outreachHooks: [],
      sources: [
        {
          title: "Roy Coughlan Official",
          url: "https://roycoughlan.com",
          kind: "website",
        },
      ],
      updatedAt: overrides.updatedAt ?? "2026-12-19T12:00:00.000Z",
    },
    messages: [],
    createdAt: overrides.createdAt ?? "2026-12-19T12:00:00.000Z",
    updatedAt: overrides.updatedAt ?? "2026-12-19T12:00:00.000Z",
  });

  const royNew = makeRec({
    id: "roy-new",
    cacheKey: "v7:roy-new",
    fullName: "Roy Coughlan",
    updatedAt: "2026-12-19T15:00:00.000Z",
  });
  const royOld = makeRec({
    id: "roy-old",
    cacheKey: "v6:roy-old",
    fullName: "Roy Coughlan PMP DTM",
    updatedAt: "2026-12-18T10:00:00.000Z",
  });
  const gulfamLegacy = makeRec({
    id: "gulfam-legacy",
    cacheKey: "v5:gulfam",
    fullName: "Gulfam Jokhio",
    companyName: "Fiverr",
    companyDomain: "fiverr.com",
    bestEmail: "gulfam@fiverr.com",
    bestEmailStatus: "catch_all",
    updatedAt: "2026-12-17T10:00:00.000Z",
    dossier: {
      relationshipType: "freelancer",
      emails: [
        {
          email: "gulfam@fiverr.com",
          status: "catch_all",
          source: "Domain pattern",
          isGeneric: false,
        },
      ],
      bestEmail: {
        email: "gulfam@fiverr.com",
        status: "catch_all",
        source: "Domain pattern",
        isGeneric: false,
      },
    } as LeadDossier,
  });
  const gulfamClean = makeRec({
    id: "gulfam-clean",
    cacheKey: "v7:gulfam",
    fullName: "Gulfam Jokhio",
    companyName: null,
    companyDomain: null,
    bestEmail: null,
    bestEmailStatus: "not_found",
    updatedAt: "2026-12-19T14:00:00.000Z",
    dossier: {
      relationshipType: "freelancer",
      emails: [],
      bestEmail: null,
    } as unknown as LeadDossier,
  });
  const jordanA16z = makeRec({
    id: "jordan-a16z",
    cacheKey: "v7:jordan-a16z",
    fullName: "Jordan Mazer",
    companyDomain: "a16z.com",
    updatedAt: "2026-12-19T11:00:00.000Z",
  });
  const jordanDesign = makeRec({
    id: "jordan-design",
    cacheKey: "v7:jordan-design",
    fullName: "Jordan Mazer",
    companyDomain: "jordanmazer.com",
    updatedAt: "2026-12-19T10:00:00.000Z",
  });

  const cleaned = cleanAndDeduplicateDossiers([
    royOld,
    royNew,
    gulfamLegacy,
    gulfamClean,
    jordanA16z,
    jordanDesign,
  ]);

  assert.deepEqual(
    cleaned.map((r) => r.id),
    ["roy-new", "gulfam-clean", "jordan-a16z", "jordan-design"]
  );
  const gulfam = cleaned.find((r) => r.id === "gulfam-clean")!;
  assert.equal(gulfam.bestEmail, null);
  assert.equal(gulfam.bestEmailStatus, "not_found");
  assert.equal(gulfam.dossier.bestEmail, null);
  assert.equal(gulfam.dossier.emails.length, 0);

  // Also verify single legacy marketplace row still has fabricated email stripped
  const singleCleaned = cleanAndDeduplicateDossiers([gulfamLegacy]);
  assert.equal(singleCleaned.length, 1);
  assert.equal(singleCleaned[0].bestEmail, null);
  assert.equal(singleCleaned[0].dossier.emails.length, 0);
});


test("himalayas.app and theorg.com are blocked as employer domains unless the employer is that platform", () => {
  assert.equal(isMarketplaceOrPlatformDomain("himalayas.app"), true);
  assert.equal(isMarketplaceOrPlatformDomain("theorg.com"), true);
  assert.equal(isMarketplaceOrPlatformDomain("btabcorp.com"), false);

  // Directory hosts are never the employer domain for BTAB Group or ISCA.
  assert.equal(normalizeEmployerDomain("himalayas.app", "BTAB Group"), null);
  assert.equal(normalizeEmployerDomain("theorg.com", "BTAB Group"), null);
  assert.equal(normalizeEmployerDomain("himalayas.app", "ISCA"), null);
  assert.equal(normalizeEmployerDomain("theorg.com", "ISCA"), null);
  assert.equal(normalizeEmployerDomain("btabcorp.com", "BTAB Group"), "btabcorp.com");

  // Confirmed employee exception still works: someone who actually works at Himalayas.
  assert.equal(
    normalizeEmployerDomain("himalayas.app", "Himalayas", { confirmedEmployee: true }),
    "himalayas.app"
  );
  assert.equal(normalizeEmployerDomain("himalayas.app", "Himalayas"), "himalayas.app");
  assert.equal(normalizeEmployerDomain("theorg.com", "The Org"), "theorg.com");

  // No corporate guessing on directory domains for non-employees.
  assert.equal(
    shouldAllowCorporateEmailGuessing({
      companyDomain: "himalayas.app",
      relationshipType: "founder",
      companyName: "BTAB Group",
      headline: "Founder at BTAB Group",
      knownUrls: ["https://himalayas.app/talent/asim-nizam"],
    }),
    false
  );
  assert.equal(
    shouldAllowCorporateEmailGuessing({
      companyDomain: "theorg.com",
      relationshipType: "employee",
      companyName: "ISCA",
      headline: "Member at ISCA",
      knownUrls: ["https://theorg.com/org/isca/org-chart/asim-nizam"],
    }),
    false
  );
});

test("footer stripping and tag-to-space normalization prevent logohi@himalayas.app artifacts", () => {
  const html = `
    <html><body>
      <header><a href="mailto:hi@himalayas.app">Contact</a></header>
      <main>
        <h1>Asim Nizam</h1>
        <p>Founder at BTAB Group</p>
      </main>
      <footer>
        <img alt="Himalayas logo" src="/logo.png"><a href="mailto:hi@himalayas.app">hi@himalayas.app</a>
      </footer>
    </body></html>
  `;
  const emails = extractEmailsFromText(html, "https://himalayas.app/talent/asim-nizam", "Directory profile");
  assert.equal(emails.some((e) => e.email === "logohi@himalayas.app"), false);
  assert.equal(emails.some((e) => e.email === "hi@himalayas.app"), false);
  assert.equal(emails.length, 0);

  // Inline image alt text next to a mailto link must never merge into an address.
  const adjacency = `<img alt="Himalayas logo"><a href="mailto:hi@himalayas.app">hi@himalayas.app</a>`;
  const adjacencyEmails = extractEmailsFromText(adjacency, "https://himalayas.app/talent/asim-nizam");
  assert.equal(adjacencyEmails.some((e) => e.email.includes("logohi")), false);

  // Platform/generic email filter rejects footer role addresses and concatenation artifacts.
  assert.equal(
    isLikelyPlatformOrGenericEmail("hi@himalayas.app", {
      employerDomain: "btabcorp.com",
      employerName: "BTAB Group",
      sourceUrl: "https://himalayas.app/talent/asim-nizam",
      personName: "Asim Nizam",
    }),
    true
  );
  assert.equal(
    isLikelyPlatformOrGenericEmail("logohi@himalayas.app", {
      sourceUrl: "https://himalayas.app/talent/asim-nizam",
    }),
    true
  );
  assert.equal(
    isLikelyPlatformOrGenericEmail("asim@btabcorp.com", {
      employerDomain: "btabcorp.com",
      employerName: "BTAB Group",
      sourceUrl: "https://btabcorp.com/about",
      personName: "Asim Nizam",
    }),
    false
  );
});

test("unknown directory and listing paths are rejected as employer domains", () => {
  assert.equal(
    isLikelyDirectoryOrListingUrl("https://himalayas.app/talent/asim-nizam"),
    true
  );
  assert.equal(
    isLikelyDirectoryOrListingUrl("https://theorg.com/org/btab-group/org-chart/asim-nizam"),
    true
  );
  assert.equal(
    isLikelyDirectoryOrListingUrl("https://newdirectory.example/people/asim-nizam"),
    true
  );
  assert.equal(
    isLikelyDirectoryOrListingUrl("https://btabcorp.com/about"),
    false
  );

  // Directory URL host that doesn't match employer name cannot become companyDomain.
  assert.equal(
    normalizeEmployerDomain("newdirectory.example", "BTAB Group", {
      sourceUrl: "https://newdirectory.example/people/asim-nizam",
    }),
    null
  );
  // Same directory host is allowed only when the employer name matches the host token.
  assert.equal(
    normalizeEmployerDomain("himalayas.app", "Himalayas", {
      confirmedEmployee: true,
      sourceUrl: "https://himalayas.app/talent/asim-nizam",
    }),
    "himalayas.app"
  );
});


test("Arslan Jan Soomro keeps directory/personal sources while blocking directory employer domains", async () => {
  const anchor: AnchorIdentity = {
    linkedinUrl: null,
    linkedinSlug: null,
    xHandle: null,
    githubUsername: null,
    fullName: "Arslan Jan Soomro",
    headline: null,
    companyName: "Revonix",
    companyAliases: ["revonix"],
    companyDomain: "revonix.com",
    location: null,
    isLocked: true,
  };

  // Directory profile hits explicitly naming the person are valid identity sources.
  for (const hit of [
    {
      url: "https://theorg.com/org/revonix-1/person/arslan-jan-soomro",
      title: "Arslan Jan Soomro - Revonix | The Org",
      snippet: "Arslan Jan Soomro at Revonix.",
    },
    {
      url: "https://himalayas.app/@arslanjansoomro",
      title: "Arslan Jan Soomro — Himalayas",
      snippet: "Product engineer at Revonix.",
    },
  ]) {
    assert.equal(
      isCandidateSourceConsistentWithAnchor(hit, anchor),
      true,
      `should keep matching profile source: ${hit.url}`
    );
  }

  // Personal portfolio is recognized even when employer domain differs.
  assert.equal(
    isLikelyPersonalPortfolioHit(
      {
        url: "https://arslanjs.dev",
        title: "Arslan Jan Soomro — Software Engineer",
        snippet: "Personal portfolio of Arslan Jan Soomro.",
      },
      "Arslan Jan Soomro"
    ),
    true
  );
  assert.equal(
    isCandidateSourceConsistentWithAnchor(
      {
        url: "https://arslanjs.dev",
        title: "Arslan Jan Soomro — Software Engineer",
        snippet: "Personal portfolio and projects.",
      },
      anchor
    ),
    true
  );

  // Directory hosts remain blocked from companyDomain and corporate email guessing.
  assert.equal(normalizeEmployerDomain("theorg.com", "Revonix"), null);
  assert.equal(normalizeEmployerDomain("himalayas.app", "Revonix"), null);
  assert.equal(normalizeEmployerDomain("contactout.com", "Revonix"), null);
  assert.equal(normalizeEmployerDomain("revonix.com", "Revonix"), "revonix.com");
  assert.equal(
    shouldAllowCorporateEmailGuessing({
      companyDomain: "theorg.com",
      relationshipType: "founder",
      companyName: "Revonix",
      knownUrls: ["https://theorg.com/org/revonix-1/person/arslan-jan-soomro"],
    }),
    false
  );

  // End-to-end waterfall (no API keys): profile hits survive as verified sources.
  const hitSet = [
    {
      title: "Arslan Jan Soomro — Portfolio",
      link: "https://arslanjs.dev",
      snippet: "Arslan Jan Soomro is a software engineer. Email: arslanjs.dev@gmail.com",
    },
    {
      title: "Arslan Jan Soomro - Revonix | The Org",
      link: "https://theorg.com/org/revonix-1/person/arslan-jan-soomro",
      snippet: "Arslan Jan Soomro at Revonix.",
    },
    {
      title: "Arslan Jan Soomro — Himalayas",
      link: "https://himalayas.app/@arslanjansoomro",
      snippet: "Arslan Jan Soomro on Himalayas.",
    },
  ];
  const prevSerper = process.env.SERPER_API_KEY;
  delete process.env.SERPER_API_KEY;
  try {
    const res = await runLeadResearchWaterfall({
      input: {
        prompt: "Arslan Jan Soomro, Revonix",
        prefetchedSerpHits: hitSet,
      },
    });
    assert.ok(res.dossier);
    assert.ok((res.dossier?.sources.length ?? 0) >= 2, "should keep matching profile sources");
    assert.equal(res.dossier?.companyDomain, null);
    assert.ok(
      res.dossier?.sources.every((s) => !/theorg\.com|himalayas\.app/.test(s.url) || s.kind !== "website")
    );
  } finally {
    if (prevSerper === undefined) delete process.env.SERPER_API_KEY;
    else process.env.SERPER_API_KEY = prevSerper;
  }
});

test("inferred company with zero sources triggers unconstrained name-only fallback", () => {
  assert.equal(
    shouldRetryWithNameOnlySearch({
      prompt: "Arslan Jan Soomro",
      inferredCompany: "Revonix",
      verifiedSourceCount: 0,
    }),
    true
  );
  assert.equal(
    shouldRetryWithNameOnlySearch({
      prompt: "Arslan Jan Soomro",
      inferredCompany: "Revonix",
      verifiedSourceCount: 2,
    }),
    false
  );
  // If user explicitly typed the company, do not silently strip it.
  assert.equal(
    shouldRetryWithNameOnlySearch({
      prompt: "Arslan Jan Soomro, Revonix",
      inferredCompany: "Revonix",
      verifiedSourceCount: 0,
    }),
    false
  );
});

test("multi-turn switch from Asim Nizam to Arslan Jan Soomro is detected as a new person", () => {
  assert.equal(
    isNewPersonInExistingThread("Asim Nizam", "Arslan Jan Soomro"),
    true
  );
  assert.equal(
    isNewPersonInExistingThread("Asim Nizam", "Asim Nizam"),
    false
  );
  assert.equal(
    isNewPersonInExistingThread("Asim Nizam", null),
    false
  );
});


test("Gmail dot-variant addresses are deduped as the same identity", () => {
  assert.equal(
    canonicalEmailDedupeKey("arslanjs.dev@gmail.com"),
    canonicalEmailDedupeKey("arslanjsdev@gmail.com")
  );
  assert.equal(
    canonicalEmailDedupeKey("Arslan.JS.Dev@GoogleMail.com"),
    canonicalEmailDedupeKey("arslanjsdev@gmail.com")
  );
  assert.equal(isSameEmailIdentity("arslanjs.dev@gmail.com", "arslanjsdev@gmail.com"), true);
  assert.equal(
    isSameEmailIdentity("arslanjs.dev@gmail.com", "other.person@gmail.com"),
    false
  );

  const ranked = rankDiscoveredEmails([
    {
      email: "arslanjs.dev@gmail.com",
      status: "verified",
      source: "Personal website",
      sourceUrl: "https://arslanjs.dev",
      isGeneric: false,
    },
    {
      email: "arslanjsdev@gmail.com",
      status: "public",
      source: "Public listing",
      sourceUrl: "https://arslanjs.dev/contact",
      isGeneric: false,
    },
    {
      email: "arslan.js.dev@gmail.com",
      status: "public",
      source: "Public listing",
      sourceUrl: "https://arslanjs.dev/contact",
      isGeneric: false,
    },
  ]);
  assert.equal(ranked.filter((e) => /gmail\.com$/.test(e.email)).length, 1);
  assert.equal(ranked[0]?.email, "arslanjs.dev@gmail.com");
  assert.equal(ranked[0]?.status, "verified");
});

test("concrete job title beats promotional LinkedIn tagline, and truncation never cuts shouldn't", () => {
  assert.equal(
    looksLikePromotionalHeadline("Automate the work. Scale your business with AI"),
    true
  );
  assert.equal(looksLikePromotionalHeadline("Senior Full-Stack AI Engineer"), false);
  assert.equal(
    pickConcreteHeadline([
      "Automate the work. Scale your business with AI",
      "Senior Full-Stack AI Engineer",
    ]),
    "Senior Full-Stack AI Engineer"
  );

  const raw = "Senior Full-Stack AI Engineer who builds reliable systems and shouldn't ever break";
  const cut = truncateHeadlineWords(raw, raw.indexOf("shouldn't") + 8);
  assert.equal(cut.includes("shouldn'"), false);
  assert.ok(!cut.endsWith("shouldn"));
  assert.ok(cut.endsWith("and") || cut.endsWith("shouldn't"));
  assert.ok(cut.length <= raw.indexOf("shouldn't") + 8);
});


test("Tavily /extract batch fallback parses thin direct/Jina pages safely", async () => {
  const prevJina = process.env.JINA_API_KEY;
  const prevTavily = process.env.TAVILY_API_KEY;
  process.env.JINA_API_KEY = "jina-test-key";
  process.env.TAVILY_API_KEY = "tavily-test-key";

  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    calls.push({ url, init });
    if (url.startsWith("https://r.jina.ai/")) {
      return new Response("Loading...", {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }
    if (url === "https://api.tavily.com/extract") {
      return new Response(
        JSON.stringify({
          results: [
            {
              url: "https://btabcorp.com",
              raw_content:
                "BTAB Group builds operational software. Contact hello@btabcorp.com.\n" +
                "<header><a href=\"mailto:hi@himalayas.app\">Directory</a></header>\n" +
                "<footer><a href=\"mailto:logohi@himalayas.app\">Footer</a></footer>\n" +
                "[LinkedIn](https://www.linkedin.com/in/asim-nizam) and [X](https://x.com/btabgroup)\n" +
                "Placeholder noreply@example.com should never be used.",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    throw new Error(`Unexpected fetch: ${url}`);
  }) as typeof fetch;

  try {
    const pages = await fetchPagesWithJinaAndTavily(
      ["https://btabcorp.com", "https://btabcorp.com/about"],
      {
        fetchDirect: async () => ({
          status: 200,
          bodyText: "<html><body><main>Loading</main></body></html>",
        }),
        fetchImpl,
      }
    );

    const tavilyCall = calls.find((c) => c.url === "https://api.tavily.com/extract");
    assert.ok(tavilyCall);
    const tavilyHeaders = new Headers(tavilyCall?.init?.headers);
    assert.equal(tavilyHeaders.get("Authorization"), "Bearer tavily-test-key");
    const tavilyBody = JSON.parse(String(tavilyCall?.init?.body ?? "{}")) as {
      urls?: string[];
      extract_depth?: string;
    };
    assert.deepEqual(tavilyBody.urls, ["https://btabcorp.com/", "https://btabcorp.com/about"]);
    assert.equal(tavilyBody.extract_depth, "basic");

    const homepage = pages[0];
    assert.ok(homepage);
    assert.equal(homepage?.isMarkdown, true);
    assert.match(homepage?.text ?? "", /hello@btabcorp\.com/);

    const emails = extractEmailsFromText(homepage!.text, homepage!.url, "Tavily extract");
    assert.deepEqual(
      emails.map((e) => e.email),
      ["hello@btabcorp.com"]
    );
    assert.equal(emails.some((e) => e.email.includes("himalayas.app")), false);
    assert.equal(emails.some((e) => e.email.includes("noreply") || e.email.includes("logohi")), false);

    const socials = extractCanonicalSocialProfiles(homepage!.text, homepage!.url);
    assert.equal(socials.linkedin, "https://www.linkedin.com/in/asim-nizam");
    assert.equal(socials.x, "https://x.com/btabgroup");
  } finally {
    if (prevJina === undefined) delete process.env.JINA_API_KEY;
    else process.env.JINA_API_KEY = prevJina;
    if (prevTavily === undefined) delete process.env.TAVILY_API_KEY;
    else process.env.TAVILY_API_KEY = prevTavily;
  }
});

test("Exa category company rescue accepts a valid employer domain and rejects directories", async () => {
  const originalFetch = globalThis.fetch;
  const prevExa = process.env.EXA_API_KEY;
  const prevSerper = process.env.SERPER_API_KEY;
  process.env.EXA_API_KEY = "exa-test-key";
  process.env.SERPER_API_KEY = "serper-test-key";

  const captured: {
    exaRequest: { url: string; body: Record<string, unknown>; auth: string | null } | null;
  } = { exaRequest: null };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url === "https://google.serper.dev/search") {
      return new Response(
        JSON.stringify({
          organic: [
            {
              title: "Asim Nizam - Himalayas",
              link: "https://himalayas.app/talent/asim-nizam",
              snippet: "Asim Nizam at BTAB Group.",
            },
            {
              title: "Asim Nizam - The Org",
              link: "https://theorg.com/org/btab-group/org-chart/asim-nizam",
              snippet: "Asim Nizam at BTAB Group.",
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url === "https://api.exa.ai/search") {
      const headers = new Headers(init?.headers);
      captured.exaRequest = {
        url,
        body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
        auth: headers.get("x-api-key"),
      };
      return new Response(
        JSON.stringify({
          results: [
            { url: "https://himalayas.app/talent/asim-nizam", title: "Himalayas" },
            { url: "https://theorg.com/org/btab-group/org-chart/asim-nizam", title: "The Org" },
            { url: "https://btabcorp.com/about", title: "BTAB Group" },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    throw new Error(`Unexpected fetch: ${url}`);
  }) as typeof fetch;

  try {
    const rescued = await rescueEmployerDomainViaExa("BTAB Group");
    assert.equal(rescued, "btabcorp.com");
    const exaRequest = captured.exaRequest;
    assert.ok(exaRequest);
    assert.equal(exaRequest?.auth, "exa-test-key");
    assert.equal(exaRequest?.body.type, "lite");
    assert.equal(exaRequest?.body.category, "company");
    assert.equal(exaRequest?.body.numResults, 3);
    assert.deepEqual(exaRequest?.body.contents, { highlights: { maxCharacters: 400 } });

    const intel = await resolveCompanyIntelViaSerper("BTAB Group");
    assert.equal(intel.domain, "btabcorp.com");
    assert.ok(intel.hits.some((h) => h.link === "https://btabcorp.com"));

    captured.exaRequest = null;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "https://api.exa.ai/search") {
        return new Response(
          JSON.stringify({
            results: [
              { url: "https://himalayas.app/talent/asim-nizam", title: "Himalayas" },
              { url: "https://theorg.com/org/btab-group/org-chart/asim-nizam", title: "The Org" },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;
    assert.equal(await rescueEmployerDomainViaExa("BTAB Group"), null);
  } finally {
    globalThis.fetch = originalFetch;
    if (prevExa === undefined) delete process.env.EXA_API_KEY;
    else process.env.EXA_API_KEY = prevExa;
    if (prevSerper === undefined) delete process.env.SERPER_API_KEY;
    else process.env.SERPER_API_KEY = prevSerper;
  }
});


test("analyzeDomainDnsStack detects providers, DMARC, and SaaS tools while skipping blocked domains", async () => {
  const dnsResult = await analyzeDomainDnsStack("btabcorp.com", {
    resolveMxFn: (async () => [
      { exchange: "aspmx.l.google.com", priority: 1 },
      { exchange: "alt1.aspmx.l.google.com", priority: 5 },
    ]) as unknown as typeof import("node:dns/promises").resolveMx,
    resolveTxtFn: (async (host: string) => {
      if (host === "_dmarc.btabcorp.com") {
        return [["v=DMARC1; p=reject; rua=mailto:dmarc@btabcorp.com"]];
      }
      return [
        ["v=spf1 include:sendgrid.net include:_spf.google.com include:hubspotemail.net ~all"],
        ["hubspot-developer-verification=abc123"],
        ["stripe-verification=xyz"],
      ];
    }) as unknown as typeof import("node:dns/promises").resolveTxt,
  });
  assert.ok(dnsResult);
  assert.equal(dnsResult?.emailProvider, "Google Workspace");
  assert.equal(dnsResult?.dmarcPolicy, "reject");
  assert.ok(dnsResult?.tools.includes("HubSpot"));
  assert.ok(dnsResult?.tools.includes("Stripe"));
  assert.ok(dnsResult?.tools.includes("SendGrid"));

  const m365 = await analyzeDomainDnsStack("contoso.com", {
    resolveMxFn: (async () => [
      { exchange: "contoso-com.mail.protection.outlook.com", priority: 0 },
    ]) as unknown as typeof import("node:dns/promises").resolveMx,
    resolveTxtFn: (async () => [["v=spf1 include:spf.protection.outlook.com -all"]]) as unknown as typeof import("node:dns/promises").resolveTxt,
  });
  assert.equal(m365?.emailProvider, "Microsoft 365");

  // Blocked directories and consumer domains are skipped with zero DNS work.
  let called = 0;
  const blockedDeps = {
    resolveMxFn: (async () => {
      called += 1;
      return [];
    }) as unknown as typeof import("node:dns/promises").resolveMx,
    resolveTxtFn: (async () => {
      called += 1;
      return [];
    }) as unknown as typeof import("node:dns/promises").resolveTxt,
  };
  for (const blocked of ["himalayas.app", "theorg.com", "linkedin.com", "gmail.com", "yahoo.com"]) {
    assert.equal(await analyzeDomainDnsStack(blocked, blockedDeps), null);
  }
  assert.equal(called, 0);

  const httpTools = fingerprintHttpStack(
    '<html><head><script src="https://js.hs-scripts.com/123.js"></script>' +
      '<script>window.__NEXT_DATA__={}</script>' +
      '<script src="https://cdn.shopify.com/app.js"></script>' +
      '<script src="https://widget.intercom.io/widget/abc"></script></head></html>',
    { server: "cloudflare", "x-vercel-id": "iad1::abc" }
  );
  assert.ok(httpTools.includes("Next.js"));
  assert.ok(httpTools.includes("HubSpot"));
  assert.ok(httpTools.includes("Intercom"));
  assert.ok(httpTools.includes("Cloudflare"));
  assert.ok(httpTools.includes("Vercel"));

  const merged = mergeTechStackSignals("btabcorp.com", dnsResult, httpTools);
  assert.equal(merged.domain, "btabcorp.com");
  assert.equal(merged.emailProvider, "Google Workspace");
  assert.ok(merged.tools.includes("HubSpot"));
  assert.ok(merged.tools.includes("Intercom"));
  assert.ok(merged.tools.includes("Stripe"));
  assert.ok(merged.tools.length <= 8);
  assert.equal(merged.tools.filter((t) => t === "HubSpot").length, 1);
});

test("Gravatar v3 helpers hash emails, match only verified identities, and ignore unrelated profiles", async () => {
  assert.equal(
    hashEmailSha256("  Asim.Nizam@BTABCorp.com "),
    hashEmailSha256("asim.nizam@btabcorp.com")
  );
  assert.match(hashEmailSha256("Asim.Nizam@BTABCorp.com"), /^[a-f0-9]{64}$/);

  const profile = {
    displayName: "Asim Nizam",
    verifiedAccounts: [
      { service: "github", url: "https://github.com/asim-gh" },
    ],
  };
  assert.equal(isGravatarMatchForLead(profile, "Asim Nizam", []), true);
  assert.equal(
    isGravatarMatchForLead(profile, "Asim Nizam", ["https://github.com/asim-gh"])
      ,
    true
  );
  assert.equal(isGravatarMatchForLead(profile, "Jordan Mazer", []), false);
  assert.equal(
    isGravatarMatchForLead(profile, "Jordan Mazer", [
      "https://github.com/jordan-gh",
      "https://www.linkedin.com/in/jordan-mazer",
    ]),
    false
  );

  const originalFetch = globalThis.fetch;
  const prevKey = process.env.GRAVATAR_API_KEY;
  delete process.env.GRAVATAR_API_KEY;
  const { fetchGravatarProfile } = await import("./gravatar.ts");
  try {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: "not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;
    assert.equal(await fetchGravatarProfile("asim@btabcorp.com"), null);

    let seenAuth: string | null = null;
    process.env.GRAVATAR_API_KEY = "grav-key";
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      seenAuth = headers.get("Authorization");
      return new Response(
        JSON.stringify({
          display_name: "Asim Nizam",
          avatar_url: "https://secure.gravatar.com/avatar/x",
          job_title: "Founder",
          company: "BTAB Group",
          location: "Lahore",
          about_me: "Operator",
          verified_accounts: [
            { service: "github", url: "https://github.com/asim-gh" },
          ],
          links: [{ url: "https://btabcorp.com" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;
    const found = await fetchGravatarProfile("asim@btabcorp.com");
    assert.equal(seenAuth, "Bearer grav-key");
    assert.equal(found?.displayName, "Asim Nizam");
    assert.equal(found?.avatarUrl, "https://secure.gravatar.com/avatar/x");
  } finally {
    globalThis.fetch = originalFetch;
    if (prevKey === undefined) delete process.env.GRAVATAR_API_KEY;
    else process.env.GRAVATAR_API_KEY = prevKey;
  }
});

test("extractNextDataArtifacts safely recovers same-person socials and emails from __NEXT_DATA__", () => {
  const html = `
    <html><body>
      <script id="__NEXT_DATA__" type="application/json">
        {"props":{"pageProps":{"author":{"github":"https://github.com/asim-gh","linkedin":"https://www.linkedin.com/in/asim-nizam","x":"https://x.com/asim_ops"},"contact":{"email":"Asim@BTABCorp.com","footer":"hi@himalayas.app","junk":"noreply@example.com","cal":"https://cal.com/asim/30min"}}}}
      </script>
    </body></html>
  `;
  const artifacts = extractNextDataArtifacts(html);
  assert.equal(artifacts.socials.github, "https://github.com/asim-gh");
  assert.equal(artifacts.socials.linkedin, "https://www.linkedin.com/in/asim-nizam");
  assert.equal(artifacts.socials.x, "https://x.com/asim_ops");
  assert.deepEqual(artifacts.emails, ["asim@btabcorp.com"]);
  assert.equal(artifacts.bookingUrl, "https://cal.com/asim/30min");

  assert.deepEqual(extractNextDataArtifacts("<html>no data</html>"), {
    socials: {},
    emails: [],
    bookingUrl: null,
  });
  assert.deepEqual(
    extractNextDataArtifacts(
      '<script id="__NEXT_DATA__">{not valid json</script>'
    ),
    { socials: {}, emails: [], bookingUrl: null }
  );
});

test("Hacker News profile parsing and anti-false-positive gate reject unverified handles", async () => {
  const parsed = parseHackerNewsProfileAbout(
    'Founder at BTAB Group. Personal site <a href="https://btabcorp.com">btabcorp.com</a> ' +
      'and <a href="https://github.com/asim-gh">github</a>. Email: <a href="mailto:asim@btabcorp.com">asim@btabcorp.com</a> ' +
      'Footer <a href="mailto:hi@himalayas.app">hi@himalayas.app</a>'
  );
  assert.match(parsed.aboutText, /BTAB Group/);
  assert.equal(parsed.websiteUrl, "https://btabcorp.com");
  assert.equal(parsed.socials.github, "https://github.com/asim-gh");
  assert.deepEqual(parsed.emails, ["asim@btabcorp.com"]);

  assert.equal(
    isHackerNewsProfileVerified(parsed.aboutText, "asim_hn", {
      cleanFullName: "Asim Nizam",
      employerName: "BTAB Group",
    }),
    true
  );
  assert.equal(
    isHackerNewsProfileVerified(parsed.aboutText, "asim_hn", {
      cleanFullName: "Asim Nizam",
    }),
    false
  );
  assert.equal(
    isHackerNewsProfileVerified("Founder at BTAB Group, builds tools.", "asim_hn", {
      cleanFullName: "Asim Nizam",
    }),
    false
  );
  assert.equal(
    isHackerNewsProfileVerified("Asim Nizam — founder at BTAB Group.", "asim_hn", {
      cleanFullName: "Asim Nizam",
    }),
    true
  );
  assert.equal(
    isHackerNewsProfileVerified("I build developer tools at https://btabcorp.com.", "asim_hn", {
      personalDomain: "btabcorp.com",
    }),
    true
  );
  assert.equal(
    isHackerNewsProfileVerified("github.com/asim-gh", "asim_hn", {
      knownSocialUrls: ["https://github.com/asim-gh"],
    }),
    true
  );
  assert.equal(
    isHackerNewsProfileVerified("", "asim_hn", { explicitHackerNews: true }),
    true
  );

  const prevHandle = process.env.HN_TEST_TOKEN;
  void prevHandle;
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          id: "asim_hn",
          karma: 42,
          about: "Asim Nizam, founder at BTAB Group. asim@btabcorp.com",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )) as typeof fetch;
    const ok = await fetchHackerNewsProfile("asim_hn", {
      cleanFullName: "Asim Nizam",
    });
    assert.equal(ok?.karma, 42);
    assert.deepEqual(ok?.emails, ["asim@btabcorp.com"]);

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          id: "random_hn",
          karma: 3,
          about: "Just some unrelated account writing about keyboards.",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )) as typeof fetch;
    assert.equal(
      await fetchHackerNewsProfile("random_hn", { cleanFullName: "Asim Nizam" }),
      null
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("npm maintainer miner requires matching handle plus repo or author name; PyPI parses RFC 5322 emails", async () => {
  const npmPayload = {
    objects: [
      {
        package: {
          name: "verified-pkg",
          description: "Verified package",
          links: {
            npm: "https://www.npmjs.com/package/verified-pkg",
            repository: "https://github.com/asim-gh/verified-pkg",
          },
          maintainers: [
            { username: "asim-gh", email: "asim@btabcorp.com" },
            { username: "other", email: "other@example.org" },
          ],
        },
      },
      {
        package: {
          name: "wrong-repo",
          links: { repository: "https://github.com/someone-else/wrong-repo" },
          maintainers: [{ username: "asim-gh", email: "leak@other.com" }],
        },
      },
      {
        package: {
          name: "spoofed-user",
          links: {
            repository: "https://github.com/random/whatever",
          },
          maintainers: [{ username: "not-asim", email: "spoof@random.com" }],
        },
      },
      {
        package: {
          name: "author-name-matched",
          description: "Maintained by real name",
          links: { repository: "https://github.com/org/author-name-matched" },
          author: { name: "Asim Nizam", email: "author@btabcorp.com" },
          maintainers: [{ username: "asim-gh", email: "asim@btabcorp.com" }],
        },
      },
    ],
  };
  const npm = extractVerifiedNpmMaintainerInfo(npmPayload, "asim-gh", {
    cleanFullName: "Asim Nizam",
  });
  assert.deepEqual(npm.packages.map((p) => p.name), [
    "verified-pkg",
    "author-name-matched",
  ]);
  assert.deepEqual(npm.emails.sort(), [
    "asim@btabcorp.com",
    "author@btabcorp.com",
  ]);
  assert.equal(npm.emails.includes("leak@other.com"), false);
  assert.equal(npm.emails.includes("spoof@random.com"), false);

  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(npmPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;
    assert.deepEqual(
      await discoverNpmMaintainerInfo("asim-gh", {
        cleanFullName: "Asim Nizam",
        isDeveloperLead: false,
      }),
      { emails: [], packages: [] }
    );
    const fetched = await discoverNpmMaintainerInfo("asim-gh", {
      cleanFullName: "Asim Nizam",
      isDeveloperLead: true,
    });
    assert.equal(fetched.packages.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.deepEqual(parseRfc5322Email('"Asim Nizam" <Asim@BTABCorp.com>'), {
    name: "Asim Nizam",
    email: "asim@btabcorp.com",
  });
  assert.deepEqual(parseRfc5322Email("Asim Nizam <asim@btabcorp.com>"), {
    name: "Asim Nizam",
    email: "asim@btabcorp.com",
  });
  assert.deepEqual(parseRfc5322Email("plain@btabcorp.com"), {
    name: null,
    email: "plain@btabcorp.com",
  });
  assert.deepEqual(parseRfc5322Email("not an email"), { name: null, email: null });

  assert.deepEqual(
    extractPypiPackageNamesFromUrls([
      "https://pypi.org/project/btab-cli/",
      "https://pypi.org/project/btab-cli",
      "https://github.com/asim-gh/other",
    ]),
    ["btab-cli"]
  );

  const pypiPayload = {
    info: {
      name: "btab-cli",
      summary: "CLI for BTAB",
      author: "Asim Nizam",
      author_email: '"Asim Nizam" <Asim@BTABCorp.com>',
      maintainer_email: "Linux Maintainer <maintainer@btabcorp.com>",
      project_urls: { Source: "https://github.com/asim-gh/btab-cli" },
    },
  };
  try {
    globalThis.fetch = (async () =>
      new Response(JSON.stringify(pypiPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })) as typeof fetch;
    const pypi = await fetchPypiPackageOwner("btab-cli", {
      cleanFullName: "Asim Nizam",
      githubHandle: "asim-gh",
    });
    assert.deepEqual(pypi?.emails, [
      "asim@btabcorp.com",
      "maintainer@btabcorp.com",
    ]);
    assert.equal(pypi?.package.name, "btab-cli");
    assert.equal(pypi?.package.registry, "pypi");
    assert.equal(
      await fetchPypiPackageOwner("btab-cli", { cleanFullName: "Someone Else" }),
      null
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("matchesTargetPersonName accepts transliteration variants and rejects unrelated people/domains", () => {
  assert.equal(
    matchesTargetPersonName("Mairaj Shoaib — CEO, Outsource Origin LLC", [
      "Mairaj Shuaib",
    ]),
    true
  );
  assert.equal(
    matchesTargetPersonName(
      "https://people.connectedpakistan.pk/mairaj-shoaib",
      ["Mairaj Shuaib"]
    ),
    true
  );
  assert.equal(
    matchesTargetPersonName("Mairaj Shoaib | LinkedIn", ["Mairaj Shuaib"]),
    true
  );
  assert.equal(
    matchesTargetPersonName("Care Speech and Hearing Centre, Srinagar", [
      "Mairaj Shuaib",
    ]),
    false
  );
  assert.equal(
    matchesTargetPersonName(
      "Trophic analysis of a historical network: structure and dynamics",
      ["Mairaj Shuaib"]
    ),
    false
  );
  // Requires both first and last name tokens, not just a shared surname.
  assert.equal(
    matchesTargetPersonName("Ahmed Shoaib — Accountant", ["Mairaj Shuaib"]),
    false
  );
});

test("people.connectedpakistan.pk is treated as a profile directory, never companyDomain or personalSite", () => {
  const url = "https://people.connectedpakistan.pk/mairaj-shoaib";
  assert.equal(isDirectorySubdomainHost("people.connectedpakistan.pk"), true);
  assert.equal(isMarketplaceOrPlatformDomain("people.connectedpakistan.pk"), true);
  assert.equal(isLikelyDirectoryOrListingUrl(url), true);
  assert.equal(
    normalizeEmployerDomain("people.connectedpakistan.pk", "Outsource Origin LLC"),
    null
  );
  assert.equal(
    normalizeEmployerDomain("people.connectedpakistan.pk", "Outsource Origin LLC", {
      sourceUrl: url,
    }),
    null
  );
  assert.equal(
    isLikelyPersonalPortfolioHit(
      {
        url,
        title: "Mairaj Shoaib — CEO, Outsource Origin LLC",
        snippet: "Mairaj Shoaib profile on Connected Pakistan.",
      },
      "Mairaj Shoaib"
    ),
    false
  );
  // Directory subdomains across common prefixes are rejected automatically.
  for (const host of [
    "members.acme.org",
    "directory.acme.org",
    "profiles.acme.org",
    "alumni.acme.org",
    "talent.acme.org",
    "speakers.acme.org",
  ]) {
    assert.equal(isMarketplaceOrPlatformDomain(host), true, host);
  }
  // A genuine personal hostname still passes the strict host rule.
  assert.equal(
    isPersonalWebsiteHostForPerson("asimnizam.vercel.app", "Asim Nizam"),
    true
  );
  assert.equal(
    isPersonalWebsiteHostForPerson("arslanjs.dev", "Arslan Jan Soomro"),
    true
  );
  assert.equal(
    isPersonalWebsiteHostForPerson("people.connectedpakistan.pk", "Mairaj Shoaib"),
    false
  );
});

test("directory profile link extraction strips header/nav/share links and host-brand socials", () => {
  const html = `
    <html><body>
      <header>
        <a href="https://people.connectedpakistan.pk/people">People</a>
        <a href="https://x.com/connectedpakistan">Follow Connected Pakistan</a>
        <a href="https://www.linkedin.com/company/connectedpakistan">LinkedIn</a>
      </header>
      <nav>
        <a href="https://www.facebook.com/connectedpakistan">Facebook</a>
      </nav>
      <main>
        <h1>Mairaj Shoaib</h1>
        <p>CEO of Outsource Origin LLC</p>
        <a href="https://www.linkedin.com/in/mairaj-shoaib">LinkedIn</a>
        <a href="https://x.com/mairaj_shoaib">X</a>
        <a href="https://www.instagram.com/mairaj.shoaib">Instagram</a>
        <a href="https://outsourceorigin.com">Outsource Origin</a>
        <a href="https://www.facebook.com/sharer/sharer.php?u=https://people.connectedpakistan.pk/mairaj-shoaib">Share</a>
        <a href="https://twitter.com/intent/tweet?url=x">Tweet</a>
        <a href="https://www.linkedin.com/sharing/share-offsite/?url=x">Share</a>
        <a href="https://api.whatsapp.com/send?text=hi">WhatsApp</a>
        <a href="https://wa.me/123456789">WA</a>
        <a href="https://t.me/share/url?url=x">Telegram</a>
        <a href="https://www.reddit.com/submit?url=x">Reddit</a>
        <a href="mailto:?subject=Share">Mail</a>
      </main>
      <footer>
        <a href="https://www.youtube.com/@connectedpakistan">YouTube</a>
        <a href="https://www.linkedin.com/company/connectedpakistan">Footer LinkedIn</a>
        <p>Contact hello@connectedpakistan.pk</p>
      </footer>
    </body></html>
  `;
  const result = extractDirectoryProfileOutboundLinks(
    html,
    "https://people.connectedpakistan.pk/mairaj-shoaib"
  );
  assert.equal(result.socials.linkedin, "https://www.linkedin.com/in/mairaj-shoaib");
  assert.equal(result.socials.x, "https://x.com/mairaj_shoaib");
  assert.equal(result.socials.instagram, "https://www.instagram.com/mairaj.shoaib");
  assert.equal(result.socials.facebook, undefined);
  assert.equal(result.socials.youtube, undefined);
  assert.deepEqual(result.websites, ["https://outsourceorigin.com"]);
  assert.equal(
    result.emails.some((e) => e.includes("connectedpakistan")),
    false
  );
  assert.match(result.cleanedText, /CEO of Outsource Origin LLC/);
  assert.equal(result.cleanedText.includes("Share"), false);
  assert.equal(result.cleanedText.includes("Follow Connected Pakistan"), false);
});

test("CEO of Outsource Origin LLC survives synthesis and never degrades to Operator or directory domain", () => {
  const extracted = extractRoleAndEmployerFromText(
    "Mairaj Shoaib is CEO of Outsource Origin LLC. Based in Lahore."
  );
  assert.equal(extracted.employer, "Outsource Origin LLC");
  assert.equal(extracted.headline, "CEO of Outsource Origin LLC");

  const founderExtract = extractRoleAndEmployerFromText(
    "Mairaj Shoaib — Founder & CEO, Outsource Origin"
  );
  assert.equal(founderExtract.employer, "Outsource Origin");
  assert.match(founderExtract.headline ?? "", /^Founder & CEO, Outsource Origin/);

  const verifiedDossier: LeadDossier = {
    cacheKey: "v7:q:test",
    fullName: "Mairaj Shoaib",
    headline: "CEO of Outsource Origin LLC",
    companyName: "Outsource Origin LLC",
    companyDomain: "outsourceorigin.com",
    location: null,
    bioSummary:
      "Mairaj Shoaib is CEO of Outsource Origin LLC (outsourceorigin.com). Best contact route identified: contact@outsourceorigin.com (public).",
    avatarUrl: null,
    emails: [],
    bestEmail: null,
    phone: null,
    whatsappUrl: null,
    socials: { linkedin: "https://www.linkedin.com/in/mairaj-shoaib" },
    recentSignals: [],
    outreachHooks: ["Speak directly to their priorities as CEO of Outsource Origin LLC."],
    sources: [],
    updatedAt: new Date().toISOString(),
  };

  const synthesized = sanitizeSynthesizedDossier({
    verifiedDossier,
    llmSynthesis: {
      bioSummary:
        "Mairaj Shoaib is an Operator operating at people.connectedpakistan.pk.",
      outreachHooks: [
        "Reference their work operating at people.connectedpakistan.pk.",
      ],
    },
  });
  assert.equal(synthesized.headline, "CEO of Outsource Origin LLC");
  assert.equal(synthesized.companyName, "Outsource Origin LLC");
  assert.equal(synthesized.companyDomain, "outsourceorigin.com");
  assert.equal(
    synthesized.bioSummary,
    verifiedDossier.bioSummary
  );
  assert.equal(synthesized.bioSummary.includes("Operator"), false);
  assert.equal(synthesized.bioSummary.includes("operating at"), false);
  assert.equal(
    synthesized.outreachHooks.some((h) => /operator|operating at/i.test(h)),
    false
  );

  const brief = buildDeterministicBriefMarkdown({
    fullName: "Mairaj Shoaib",
    headline: "CEO of Outsource Origin LLC",
    companyName: "Outsource Origin LLC",
    companyDomain: "outsourceorigin.com",
    bestEmail: {
      email: "contact@outsourceorigin.com",
      status: "public",
      source: "Company website",
      sourceUrl: "https://outsourceorigin.com",
      isGeneric: true,
    },
    emailCount: 1,
    socials: { linkedin: "https://www.linkedin.com/in/mairaj-shoaib" },
  });
  assert.match(brief, /CEO of Outsource Origin LLC/);
  assert.match(brief, /Outsource Origin LLC/);
  assert.equal(brief.includes("Operator"), false);
  assert.equal(brief.includes("operating at"), false);
  assert.equal(brief.includes("people.connectedpakistan.pk"), false);

  const briefNoRole = buildDeterministicBriefMarkdown({
    fullName: "Mairaj Shoaib",
    headline: null,
    companyName: "Outsource Origin LLC",
    companyDomain: "outsourceorigin.com",
    bestEmail: null,
    emailCount: 0,
    socials: {},
  });
  assert.equal(briefNoRole.includes("Operator"), false);
  assert.equal(briefNoRole.includes("operating at"), false);
});


test("percent-encoded emails decode and dedupe, while truncated TLD addresses are rejected", () => {
  assert.equal(
    isValidEmailSyntax("wahmed1@ccny.cun%79.%65%64u"),
    false
  );
  assert.equal(isValidEmailSyntax("wahmed1@ccny.cuny.edu"), true);
  assert.equal(isValidEmailSyntax("wahmed1@ccny.cun"), false);

  const extracted = extractEmailsFromText(
    '<p>Email: wahmed1@ccny.cun%79.%65%64u or wahmed1@ccny.cuny.edu and broken wahmed1@ccny.cun</p>',
    "https://example.edu/profile",
    "Public search listing"
  );
  assert.equal(extracted.length, 1);
  assert.equal(extracted[0]?.email, "wahmed1@ccny.cuny.edu");

  const htmlEntities = extractEmailsFromText(
    "<p>jane&#64;acme&#x2e;io</p>",
    "https://acme.io/contact",
    "Company website"
  );
  assert.deepEqual(htmlEntities.map((e) => e.email), ["jane@acme.io"]);
});

test("inite.ai/en/atlas/botraai.com/visibility is rejected as a directory report while extracting botraai.com", () => {
  const url = "https://inite.ai/en/atlas/botraai.com/visibility";
  assert.equal(isLikelyDirectoryOrListingUrl(url), true);
  assert.equal(isMarketplaceOrPlatformDomain("inite.ai"), true);
  assert.equal(isBlockedDirectoryBrandName("INITE AI"), true);
  assert.equal(extractEmbeddedDomainFromUrl(url), "botraai.com");
  assert.equal(normalizeEmployerDomain("inite.ai", "BotraAI", { sourceUrl: url }), null);
  assert.equal(isLikelyPersonalPortfolioHit({ url, title: "BotraAI visibility report" }, "Waqar Ahmed"), false);

  const sanitized = sanitizeDirectoryBrandMentions(
    "Waqar is associated with INITE AI and listed on inite.ai."
  );
  assert.equal(/INITE\s*AI/i.test(sanitized), false);
  assert.equal(/inite\.ai/i.test(sanitized), false);
});

test("extractRoleAndEmployerFromText stops strictly before sentence terminators and prose continuations", () => {
  const parsed = extractRoleAndEmployerFromText(
    "I am the founder of BotraAI. Over the past few months we built a visibility platform for SaaS teams."
  );
  assert.equal(parsed.employer, "BotraAI");
  assert.equal(parsed.headline, "Founder of BotraAI");
  assert.equal(/Over the past/i.test(parsed.headline ?? ""), false);

  const whoClause = extractRoleAndEmployerFromText(
    "Waqar Ahmed is CEO of BotraAI who previously built developer tools."
  );
  assert.equal(whoClause.employer, "BotraAI");
  assert.equal(whoClause.headline, "CEO of BotraAI");

  const longClause = extractRoleAndEmployerFromText(
    "She is Founder of Very Long Company Name That Keeps Going On with over ten years of experience."
  );
  assert.ok(longClause.employer);
  assert.ok((longClause.employer?.split(/\s+/).length ?? 0) <= 5);
  assert.equal(/(?:with over|years)/i.test(longClause.employer ?? ""), false);
});

test("real name from company-matched LinkedIn source beats creator brand handle 'Waqar Builds'", () => {
  const preferred = pickPreferredPersonName({
    currentName: "Waqar Builds",
    userFirstName: "Waqar",
    orgTerms: ["BotraAI", "botraai.com"],
    candidateNames: [
      {
        name: "Waqar Builds",
        contextText: "Waqar Builds YouTube channel about BotraAI",
      },
      {
        name: "Waqar Ahmed",
        contextText: "Waqar Ahmed - Founder at BotraAI | LinkedIn",
      },
    ],
  });
  assert.equal(preferred, "Waqar Ahmed");

  const unrelated = pickPreferredPersonName({
    currentName: "Waqar Builds",
    userFirstName: "Waqar",
    orgTerms: ["BotraAI", "botraai.com"],
    candidateNames: [
      {
        name: "Waqar Ahmed",
        contextText: "Waqar Ahmed - Software Engineer at University of Toronto",
      },
    ],
  });
  assert.equal(unrelated, "Waqar Builds");
});

test("common-name context lock drops unrelated @ccny.cuny.edu email for 'Waqar Ahmed, BotraAI'", () => {
  assert.equal(
    shouldKeepEmailForExplicitOrgContext({
      email: "wahmed1@ccny.cuny.edu",
      source: "Public search listing",
      sourceUrl: "https://www.linkedin.com/in/waqar-ahmed",
      contextText: "Waqar Ahmed - Student at CCNY",
      orgTerms: ["botraai", "botraai.com"],
      ownedDomains: [],
    }),
    false
  );
  assert.equal(
    shouldKeepEmailForExplicitOrgContext({
      email: "waqar@botraai.com",
      source: "Company website",
      sourceUrl: "https://botraai.com",
      contextText: "BotraAI team",
      orgTerms: ["botraai", "botraai.com"],
      ownedDomains: ["botraai.com"],
    }),
    true
  );
  assert.equal(
    shouldKeepEmailForExplicitOrgContext({
      email: "waqar.ahmed@partner.io",
      source: "Public search listing",
      sourceUrl: "https://example.com/post",
      contextText: "Waqar Ahmed, founder of BotraAI, contact waqar.ahmed@partner.io",
      orgTerms: ["botraai", "botraai.com"],
      ownedDomains: [],
    }),
    true
  );
});

test("filterPublicEmailsByMx drops scraped public emails whose domain has zero MX records", async () => {
  const emails = [
    {
      email: "wahmed1@ccny.cuny.edu",
      status: "public" as const,
      source: "Public search listing",
      isGeneric: false,
    },
    {
      email: "waqar@botraai.com",
      status: "public" as const,
      source: "Company website",
      isGeneric: false,
    },
    {
      email: "waqar@botraai.com",
      status: "pattern" as const,
      source: "Domain pattern (MX active)",
      isGeneric: false,
    },
  ];
  const filtered = await filterPublicEmailsByMx(
    emails,
    (async (domain: string) => {
      if (domain === "ccny.cuny.edu") throw Object.assign(new Error("ENOTFOUND"), { code: "ENOTFOUND" });
      return [{ exchange: "mx.google.com", priority: 1 }];
    }) as unknown as typeof import("node:dns/promises").resolveMx
  );
  assert.equal(filtered.some((e) => e.email.includes("ccny")), false);
  assert.equal(filtered.filter((e) => e.email === "waqar@botraai.com").length, 2);
});

test("verifyEmailsBatchWithApify sends one bearer-authenticated batch request and maps all statuses", async () => {
  const prevToken = process.env.APIFY_API_TOKEN;
  const prevAlt = process.env.APIFY_TOKEN;
  process.env.APIFY_API_TOKEN = "apify-secret-token";
  delete process.env.APIFY_TOKEN;
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  try {
    const fetchImpl = (async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response(
        JSON.stringify([
          { email: "a@acme.io", result: "ok", resultcode: 1 },
          { email: "b@acme.io", result: "catch_all", resultcode: 2 },
          { email: "c@acme.io", result: "invalid", resultcode: 5 },
          { email: "d@acme.io", result: "disposable", resultcode: 6 },
          { email: "e@acme.io", result: "unknown", resultcode: 3 },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const results = await verifyEmailsBatchWithApify(
      ["A@Acme.io", "b@acme.io", "b@acme.io", "c@acme.io", "d@acme.io", "e@acme.io"],
      fetchImpl
    );
    assert.equal(calls.length, 1);
    assert.equal(
      calls[0]?.url,
      "https://api.apify.com/v2/actors/account56~email-verifier/run-sync-get-dataset-items?timeout=20&memory=256&format=json&clean=1"
    );
    assert.equal(calls[0]?.url.includes("token="), false);
    assert.equal(calls[0]?.url.includes("apify-secret-token"), false);
    assert.equal(
      new Headers(calls[0]?.init?.headers).get("Authorization"),
      "Bearer apify-secret-token"
    );
    const body = JSON.parse(String(calls[0]?.init?.body ?? "{}")) as {
      emails?: string[];
    };
    assert.deepEqual(body.emails, [
      "a@acme.io",
      "b@acme.io",
      "c@acme.io",
      "d@acme.io",
      "e@acme.io",
    ]);
    assert.equal(results?.["a@acme.io"], "verified");
    assert.equal(results?.["b@acme.io"], "catch_all");
    assert.equal(results?.["c@acme.io"], "invalid");
    assert.equal(results?.["d@acme.io"], "invalid");
    assert.equal(results?.["e@acme.io"], "unknown");

    const unavailable = await verifyEmailsBatchWithApify(["a@acme.io"], (async () =>
      new Response("out of credits", { status: 402 })) as typeof fetch);
    assert.equal(unavailable, null);
  } finally {
    if (prevToken === undefined) delete process.env.APIFY_API_TOKEN;
    else process.env.APIFY_API_TOKEN = prevToken;
    if (prevAlt === undefined) delete process.env.APIFY_TOKEN;
    else process.env.APIFY_TOKEN = prevAlt;
  }
});

test("waterfall keeps one top catch_all pattern, drops invalid emails, and preserves pattern on Apify failure", async () => {
  const batchCalls: string[][] = [];
  const res = await runEmailDiscoveryWaterfall({
    companyDomain: null,
    fullName: "Waqar Ahmed",
    initialEmails: [
      {
        email: "waqar@botraai.com",
        status: "pattern",
        source: "Domain pattern (MX active)",
        sourceUrl: "https://botraai.com",
        isGeneric: false,
      },
      {
        email: "waqar.ahmed@botraai.com",
        status: "pattern",
        source: "Domain pattern (MX active)",
        sourceUrl: "https://botraai.com",
        isGeneric: false,
      },
      {
        email: "wahmed1@ccny.cuny.edu",
        status: "public",
        source: "Public search listing",
        isGeneric: false,
      },
    ],
    verifyEmailsBatchFn: async (emails) => {
      batchCalls.push(emails);
      return {
        "waqar@botraai.com": "catch_all",
        "waqar.ahmed@botraai.com": "catch_all",
        "wahmed1@ccny.cuny.edu": "invalid",
      };
    },
    icypeasFn: async () => null,
  });
  assert.equal(batchCalls.length, 1);
  assert.equal(
    res.emails.filter((e) => e.status === "catch_all").length,
    1
  );
  assert.equal(res.bestEmail?.email, "waqar@botraai.com");
  assert.equal(res.bestEmail?.status, "catch_all");
  assert.equal(res.emails.some((e) => e.email.includes("ccny")), false);

  const failed = await runEmailDiscoveryWaterfall({
    companyDomain: null,
    fullName: "Waqar Ahmed",
    initialEmails: [
      {
        email: "waqar@botraai.com",
        status: "pattern",
        source: "Domain pattern (MX active)",
        sourceUrl: "https://botraai.com",
        isGeneric: false,
      },
    ],
    verifyEmailsBatchFn: async () => null,
    icypeasFn: async () => null,
  });
  assert.equal(failed.bestEmail?.email, "waqar@botraai.com");
  assert.equal(failed.bestEmail?.status, "pattern");
  assert.match(failed.bestEmail?.source ?? "", /MX/i);
});


const REGRESSION_SUPPORTED_SCHEMAS = new Set([9]);

function makeJakaDossier(overrides: Partial<LeadDossier> = {}): LeadDossier {
  return {
    cacheKey: "v7:person:jaka bavdek|8x.social",
    fullName: "Jaka Bavdek",
    headline: "Founder at 8x",
    companyName: "8x",
    companyDomain: "8x.social",
    location: null,
    bioSummary: "Jaka Bavdek is Founder at 8x.",
    emails: [],
    bestEmail: null,
    socials: { linkedin: "https://www.linkedin.com/in/jaka-bavdek" },
    recentSignals: [],
    outreachHooks: [],
    sources: [
      {
        title: "Jaka Bavdek - Founder at 8x | LinkedIn",
        url: "https://www.linkedin.com/in/jaka-bavdek",
        kind: "linkedin",
      },
    ],
    updatedAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

test("homonym/colleague email quarantine keeps another person's mailbox out of WORK EMAIL", async () => {
  const chirag = {
    email: "chirag.gupta@8xventures.co",
    status: "public" as const,
    source: "Company website",
    sourceUrl: "https://8x.social/team",
    isGeneric: false,
  };
  const jaka = {
    email: "jaka@8x.social",
    status: "public" as const,
    source: "Company website",
    sourceUrl: "https://8x.social/team",
    isGeneric: false,
  };

  assert.equal(
    isEmailAlignedWithPerson({
      email: chirag.email,
      fullName: "Jaka Bavdek",
      companyDomain: "8x.social",
    }).aligned,
    false
  );
  assert.equal(
    isEmailAlignedWithPerson({
      email: jaka.email,
      fullName: "Jaka Bavdek",
      companyDomain: "8x.social",
    }).aligned,
    true
  );

  const sanitized = sanitizeDossierEmailAttribution(
    makeJakaDossier({
      emails: [chirag, jaka],
      bestEmail: chirag,
    })
  );
  assert.equal(sanitized.bestEmail?.email, "jaka@8x.social");
  assert.equal(sanitized.emails.some((e) => e.email === chirag.email), false);

  const colleagueOnly = sanitizeDossierEmailAttribution(
    makeJakaDossier({
      emails: [chirag],
      bestEmail: chirag,
    })
  );
  assert.equal(colleagueOnly.bestEmail, null);
  assert.equal(colleagueOnly.emails.length, 0);

  const waterfallRes = await runEmailDiscoveryWaterfall({
    companyDomain: null,
    fullName: "Jaka Bavdek",
    initialEmails: [chirag, jaka],
    icypeasFn: async () => null,
  });
  assert.equal(waterfallRes.bestEmail?.email, "jaka@8x.social");
  assert.equal(
    waterfallRes.emails.some((e) => e.email === chirag.email),
    false
  );
});

test("cache mismatch rejection enforces schema, cache key, and subject identity", () => {
  const dossier = makeJakaDossier();
  const record: DossierHistoryRecord = {
    id: "d1",
    cacheKey: dossier.cacheKey,
    inputQuery: "Jaka Bavdek · 8x",
    fullName: "Jaka Bavdek",
    headline: dossier.headline,
    companyName: dossier.companyName,
    companyDomain: dossier.companyDomain,
    location: null,
    summary: dossier.bioSummary,
    bestEmail: null,
    bestEmailStatus: "not_found",
    dossier,
    messages: [],
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
  };

  assert.equal(isDossierRecordIdentityConsistent(record), true);
  assert.equal(
    isDossierIdentityCompatible({ record, targetName: "Jaka Bavdek" }),
    true
  );
  assert.equal(
    isDossierIdentityCompatible({ record, targetName: "Chirag Gupta" }),
    false
  );

  const accepted = validateDossierCacheCandidate({
    record,
    schemaVersion: 9,
    supportedSchemaVersions: REGRESSION_SUPPORTED_SCHEMAS,
    cacheKey: dossier.cacheKey,
    subjectName: "Jaka Bavdek",
    subjectQuery: "Jaka Bavdek, 8x",
  });
  assert.equal(accepted.accepted, true);

  const wrongSubject = validateDossierCacheCandidate({
    record,
    schemaVersion: 9,
    supportedSchemaVersions: REGRESSION_SUPPORTED_SCHEMAS,
    cacheKey: dossier.cacheKey,
    subjectName: "Chirag Gupta",
    subjectQuery: "Chirag Gupta, 8x",
  });
  assert.equal(wrongSubject.accepted, false);
  assert.equal(wrongSubject.reason, "subject_identity_mismatch");

  const oldSchema = validateDossierCacheCandidate({
    record,
    schemaVersion: 7,
    supportedSchemaVersions: REGRESSION_SUPPORTED_SCHEMAS,
    cacheKey: dossier.cacheKey,
    subjectName: "Jaka Bavdek",
  });
  assert.equal(oldSchema.accepted, false);
  assert.equal(oldSchema.reason, "schema_unsupported");

  const wrongKey = validateDossierCacheCandidate({
    record,
    schemaVersion: 9,
    supportedSchemaVersions: REGRESSION_SUPPORTED_SCHEMAS,
    cacheKey: "v7:person:chirag gupta|8x.social",
    subjectName: "Jaka Bavdek",
  });
  assert.equal(wrongKey.accepted, false);
  assert.equal(wrongKey.reason, "cache_key_mismatch");

  const crossPersonRecord = {
    ...record,
    fullName: "Chirag Gupta",
    dossier: makeJakaDossier({ fullName: "Chirag Gupta" }),
  };
  assert.equal(isDossierRecordIdentityConsistent(crossPersonRecord), false);
  assert.equal(
    isDossierIdentityCompatible({
      record: crossPersonRecord,
      targetQuery: "Jaka Bavdek · 8x",
    }),
    false
  );
});

test("bio and dossier verification warn on low name/source alignment", () => {
  assert.equal(
    isBioAlignedWithPerson({
      fullName: "Jaka Bavdek",
      bio: "Chirag Gupta leads partnerships at 8x Ventures.",
    }),
    false
  );
  assert.equal(
    isBioAlignedWithPerson({
      fullName: "Jaka Bavdek",
      bio: "Jaka Bavdek is Founder at 8x.",
    }),
    true
  );

  const mismatched = makeJakaDossier({
    bioSummary: "Chirag Gupta leads partnerships at 8x Ventures.",
    sources: [
      {
        title: "Chirag Gupta - Partner at 8x | LinkedIn",
        url: "https://www.linkedin.com/in/chirag-gupta",
        kind: "linkedin",
      },
    ],
    emails: [
      {
        email: "chirag.gupta@8xventures.co",
        status: "public",
        source: "Company website",
        isGeneric: false,
      },
    ],
    bestEmail: {
      email: "chirag.gupta@8xventures.co",
      status: "public",
      source: "Company website",
      isGeneric: false,
    },
  });
  const verification = evaluateDossierVerification(mismatched);
  assert.equal(verification.needsReview, true);
  assert.equal(verification.bioAligned, false);
  assert.equal(verification.sourceAligned, false);
  assert.equal(verification.quarantinedEmails.length, 1);

  const sanitized = sanitizeDossierEmailAttribution(mismatched);
  assert.equal(sanitized.bestEmail, null);
  assert.equal(sanitized.bioSummary.includes("Chirag"), false);
  assert.equal(sanitized.bioSummary.includes("Jaka Bavdek"), true);
});

test("tech stack is scoped strictly to the verified employer or personal domain", () => {
  const stackOnColleagueHost = {
    domain: "chirag-site.com",
    emailProvider: "Google Workspace",
    dmarcPolicy: "reject",
    tools: ["HubSpot", "Stripe"],
  };
  const stackOnEmployer = {
    domain: "8x.social",
    emailProvider: "Google Workspace",
    dmarcPolicy: "reject",
    tools: ["Next.js"],
  };

  assert.equal(
    isTechStackScopedToVerifiedDomain(stackOnColleagueHost, {
      companyDomain: "8x.social",
      fullName: "Jaka Bavdek",
    }),
    false
  );
  assert.equal(
    isTechStackScopedToVerifiedDomain(stackOnEmployer, {
      companyDomain: "8x.social",
      fullName: "Jaka Bavdek",
    }),
    true
  );

  assert.equal(
    scopeTechStackToVerifiedDomain(stackOnColleagueHost, {
      companyDomain: "8x.social",
      fullName: "Jaka Bavdek",
    }),
    null
  );
  assert.deepEqual(
    scopeTechStackToVerifiedDomain(stackOnEmployer, {
      companyDomain: "8x.social",
      fullName: "Jaka Bavdek",
    }),
    stackOnEmployer
  );

  const sanitized = sanitizeDossierEmailAttribution(
    makeJakaDossier({ techStack: stackOnColleagueHost })
  );
  assert.equal(sanitized.techStack, null);

  assert.equal(
    resolveTechStackProbeDomain({
      companyDomain: "8x.social",
      fullName: "Jaka Bavdek",
      candidateDomains: ["chirag-site.com"],
    }),
    "8x.social"
  );
  assert.equal(
    resolveTechStackProbeDomain({
      companyDomain: null,
      fullName: "Jaka Bavdek",
      candidateDomains: ["8x.social", "chirag-site.com"],
    }),
    ""
  );
  assert.equal(
    resolveTechStackProbeDomain({
      companyDomain: null,
      fullName: "Jaka Bavdek",
      candidateDomains: ["jakabavdek.com"],
    }),
    "jakabavdek.com"
  );
});

test("disambiguationCandidates fallback lists distinct people matching the same org", () => {
  const candidates = extractDisambiguationCandidatesFromHits({
    targetName: "Jaka Bavdek",
    orgHint: "8x",
    orgDomain: "8x.social",
    hits: [
      {
        title: "Jaka Bavdek - Founder at 8x | LinkedIn",
        link: "https://www.linkedin.com/in/jaka-bavdek",
        snippet: "Jaka Bavdek is Founder at 8x in Ljubljana.",
      },
      {
        title: "Chirag Gupta - Partner at 8x | LinkedIn",
        link: "https://www.linkedin.com/in/chirag-gupta-8x",
        snippet: "Chirag Gupta is Partner at 8x Ventures.",
      },
      {
        title: "Unrelated Person - Designer",
        link: "https://example.com/unrelated",
        snippet: "Works at some other studio.",
      },
    ],
  });
  assert.equal(candidates.length, 2);
  assert.equal(candidates[0]?.fullName, "Jaka Bavdek");
  assert.equal(candidates[1]?.fullName, "Chirag Gupta");
  assert.equal(candidates[1]?.companyDomain, "8x.social");
});
