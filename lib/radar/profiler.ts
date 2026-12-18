import { callStructuredJson, type LlmTraceContext } from "./llm.ts";
import type { ScrapedPage } from "./scrape.ts";
import type { ProductProfile } from "./types.ts";

interface LlmProfilePayload {
  productName?: string;
  oneLiner?: string;
  category?: string;
  isTechnical?: boolean;
  targetIcp?: string | null;
  pricingSignal?: string | null;
  differentiators?: string[];
  competitors?: string[];
  painKeywords?: string[];
  queries?: {
    reddit?: string[];
    x?: string[];
    linkedin?: string[];
    hn?: string[];
    bluesky?: string[];
    github?: string[];
    indiehackers?: string[];
    stackoverflow?: string[];
  };
}

const KNOWN_PROFILES: Record<
  string,
  Omit<ProductProfile, "url" | "host">
> = {
  "linear.app": {
    productName: "Linear",
    oneLiner:
      "Fast issue tracking and project planning built for modern software teams.",
    category: "Issue Tracking",
    isTechnical: true,
    scanMode: "url",
    targetIcp: "Engineering teams and product leads shipping software",
    pricingSignal: "Free tier + paid seats from $10/mo",
    differentiators: [
      "Sub-50ms keyboard-first issue workflows",
      "Cycles, roadmaps, and GitHub/GitLab sync",
      "Built-in triage and SLA automation",
    ],
    competitors: ["Jira", "Asana", "Shortcut"],
    painKeywords: ["slow jira", "issue tracker", "sprint planning"],
    queries: {
      reddit: [
        '("Jira alternative" OR "switching from Jira") ("recommend" OR "looking for")',
        '("project management" OR "issue tracker") ("engineering team" OR "developers") "looking for"',
      ],
      x: [
        '("Jira alternative" OR "hate Jira") ("looking for" OR "anyone recommend")',
        '"issue tracker" ("alternative to" OR "switching to")',
      ],
      linkedin: [
        '("looking for" OR "recommendations for") ("Jira alternative" OR "engineering project management")',
      ],
      hn: ["Jira alternative", "issue tracker"],
      bluesky: ['"Jira alternative" OR "issue tracker"'],
      github: ['"Jira alternative" OR "project management" "looking for"'],
      indiehackers: ['"Jira alternative" OR "project management"'],
      stackoverflow: ["jira issue tracker alternative api"],
    },
  },
  "cal.com": {
    productName: "Cal.com",
    oneLiner:
      "Open-source scheduling infrastructure with team round-robin and custom workflows.",
    category: "Scheduling Infrastructure",
    isTechnical: true,
    scanMode: "url",
    targetIcp: "SaaS teams, founders, and platforms embedding booking flows",
    pricingSignal: "Free individual + Teams from $12/user/mo",
    differentiators: [
      "Open-source core and API-first embeddable widgets",
      "Team round-robin and routing forms",
      "Self-hostable or managed cloud",
    ],
    competitors: ["Calendly", "SavvyCal", "Chili Piper"],
    painKeywords: ["calendly", "scheduling", "booking", "calendar"],
    queries: {
      reddit: [
        '("Calendly alternative" OR "replace Calendly") ("recommend" OR "looking for")',
        '("scheduling tool" OR "round robin") ("sales" OR "team") "looking for"',
      ],
      x: [
        '("Calendly alternative" OR "switching from Calendly") ("recommend" OR "looking for")',
        '"scheduling tool" ("anyone recommend" OR "alternative to")',
      ],
      linkedin: [
        '("looking for" OR "recommendations for") ("Calendly alternative" OR "team scheduling tool")',
      ],
      hn: ["Calendly alternative", "scheduling tool"],
      bluesky: ['"Calendly alternative" OR "scheduling tool"'],
      github: ['"Calendly alternative" OR "scheduling" "open source"'],
      indiehackers: ['"Calendly alternative" OR "scheduling tool"'],
      stackoverflow: ["calendly booking webhook api scheduling"],
    },
  },
  "posthog.com": {
    productName: "PostHog",
    oneLiner:
      "All-in-one product analytics, session replay, feature flags, and A/B testing.",
    category: "Product Analytics",
    isTechnical: true,
    scanMode: "url",
    targetIcp: "Product engineers and growth teams tracking user behavior",
    pricingSignal: "Generous free tier + usage-based pricing",
    differentiators: [
      "Analytics, session replay, and feature flags in one SDK",
      "Built-in warehouse and SQL insights",
      "Developer-transparent usage billing",
    ],
    competitors: ["Mixpanel", "Amplitude", "Hotjar"],
    painKeywords: ["product analytics", "session replay", "feature flags"],
    queries: {
      reddit: [
        '("Mixpanel alternative" OR "Amplitude alternative") ("recommend" OR "looking for")',
        '("product analytics" OR "session replay") "looking for"',
      ],
      x: [
        '("Mixpanel alternative" OR "Amplitude alternative") ("anyone recommend" OR "looking for")',
        '"product analytics" ("alternative to" OR "switching from")',
      ],
      linkedin: [
        '("looking for" OR "recommendations for") ("product analytics" OR "session replay")',
      ],
      hn: ["Mixpanel alternative", "product analytics"],
      bluesky: ['"Mixpanel alternative" OR "product analytics"'],
      github: ['"product analytics" OR "feature flags" "alternative"'],
      indiehackers: ['"product analytics" OR "Mixpanel alternative"'],
      stackoverflow: ["product analytics session replay sdk"],
    },
  },
  "resend.com": {
    productName: "Resend",
    oneLiner:
      "Developer-first email API for reliable transactional and product emails.",
    category: "Transactional Email",
    isTechnical: true,
    scanMode: "url",
    targetIcp: "Developers and SaaS teams sending transactional product emails",
    pricingSignal: "Free tier + plans starting at $20/mo",
    differentiators: [
      "React Email support and clean REST/SDK DX",
      "Built-in deliverability insights and webhooks",
      "Zero legacy SMTP configuration clutter",
    ],
    competitors: ["SendGrid", "Postmark", "Mailgun"],
    painKeywords: [
      "sendgrid alternative",
      "transactional email",
      "email deliverability",
    ],
    queries: {
      reddit: [
        '("SendGrid alternative" OR "Postmark alternative") ("recommend" OR "looking for")',
        '"transactional email" ("API" OR "deliverability") "looking for"',
      ],
      x: [
        '("SendGrid alternative" OR "switching from SendGrid") ("recommend" OR "looking for")',
        '"transactional email" ("anyone recommend" OR "alternative to")',
      ],
      linkedin: [
        '("looking for" OR "recommendations for") ("SendGrid alternative" OR "transactional email")',
      ],
      hn: ["SendGrid alternative", "transactional email"],
      bluesky: ['"SendGrid alternative" OR "transactional email"'],
      github: ['"SendGrid alternative" OR "transactional email"'],
      indiehackers: ['"SendGrid alternative" OR "transactional email"'],
      stackoverflow: ["transactional email api sendgrid alternative"],
    },
  },
};

const TECHNICAL_SIGNALS = [
  /\bapi\b/i,
  /\bsdk\b/i,
  /\bcli\b/i,
  /\bopen[- ]?source\b/i,
  /\bdeveloper(s)?\b/i,
  /\bengineering\b/i,
  /\bpostgres\b/i,
  /\bwebhook(s)?\b/i,
  /\bdeployment\b/i,
  /\binfrastructure\b/i,
  /\bobservability\b/i,
  /\bdevops\b/i,
  /\bkubernetes\b/i,
  /\btypescript\b/i,
  /\bself[- ]?host(ed|ing)?\b/i,
];

function inferTechnicalProduct(text: string): boolean {
  let matches = 0;
  for (const pattern of TECHNICAL_SIGNALS) {
    if (pattern.test(text)) matches += 1;
  }
  return matches >= 2;
}

function sanitizeSiteOperators(query: string): string {
  return query.replace(/\bsite:\S+/gi, "").replace(/\s+/g, " ").trim();
}

function titleCaseBrand(host: string): string {
  const root = host.split(".")[0] ?? host;
  if (!root) return host;
  return root.charAt(0).toUpperCase() + root.slice(1);
}

function extractTopicPhrase(scraped: ScrapedPage, brandName: string): string {
  const candidates = [scraped.description, scraped.headings[0] ?? "", scraped.title]
    .join(" ")
    .replace(new RegExp(`\\b${brandName}\\b`, "gi"), " ")
    .replace(/[^a-zA-Z0-9\s-]/g, " ");

  const stopWords = new Set([
    "the",
    "and",
    "for",
    "with",
    "your",
    "that",
    "this",
    "from",
    "into",
    "more",
    "most",
    "best",
    "build",
    "modern",
    "platform",
    "software",
    "tool",
    "tools",
    "app",
    "home",
    "welcome",
  ]);

  const tokens = candidates
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !stopWords.has(token));

  const picked = tokens.slice(0, 2);
  return picked.length > 0 ? picked.join(" ") : "SaaS tool";
}

function extractPricingSignal(text: string): string | null {
  const priceMatch = text.match(
    /\$\d{1,4}(?:\.\d{1,2})?(?:\s*\/\s*(?:mo|month|yr|year|seat|user))?/i
  );
  if (priceMatch && /free/i.test(text)) {
    return `Free tier + from ${priceMatch[0].replace(/\s+/g, "")}`;
  }
  if (priceMatch) {
    return `Plans from ${priceMatch[0].replace(/\s+/g, "")}`;
  }
  if (/\bfree\s+(?:tier|plan|forever)\b/i.test(text)) {
    return "Free tier available";
  }
  return null;
}

function buildFallbackProfile(scraped: ScrapedPage): ProductProfile {
  const known = KNOWN_PROFILES[scraped.host];
  if (known) {
    return {
      url: scraped.url,
      host: scraped.host,
      ...known,
      pagesAnalyzed: scraped.pagesAnalyzed,
    };
  }

  const combinedSource = [
    scraped.title,
    scraped.description,
    scraped.headings.join(" "),
    scraped.bodyExcerpt,
    scraped.pricingExcerpt ?? "",
    scraped.featuresExcerpt ?? "",
  ].join(" ");

  const brandName = titleCaseBrand(scraped.host);
  const cleanTitle = scraped.title
    .split(/\s*[|\-:]\s*/)[0]
    ?.trim()
    .slice(0, 48);
  const productName =
    cleanTitle && cleanTitle !== scraped.host && cleanTitle.length <= 28
      ? cleanTitle
      : brandName;

  const oneLiner =
    scraped.description.slice(0, 120) ||
    scraped.headings[0]?.slice(0, 120) ||
    `${productName} (${scraped.host}) software solution.`;

  const isTechnical = inferTechnicalProduct(combinedSource);
  const topicPhrase = extractTopicPhrase(scraped, productName);
  const differentiators = scraped.headings
    .map((h) => h.trim().slice(0, 55))
    .filter((h) => h.length >= 6 && h.toLowerCase() !== productName.toLowerCase())
    .slice(0, 3);

  return {
    url: scraped.url,
    host: scraped.host,
    productName,
    oneLiner,
    category: topicPhrase,
    isTechnical,
    scanMode: "url",
    targetIcp: isTechnical
      ? `Software engineers and technical teams adopting ${topicPhrase}`
      : `Teams and founders evaluating ${topicPhrase}`,
    pricingSignal: extractPricingSignal(
      `${scraped.pricingExcerpt ?? ""} ${scraped.bodyExcerpt}`
    ),
    differentiators:
      differentiators.length > 0 ? differentiators : [oneLiner.slice(0, 55)],
    pagesAnalyzed: scraped.pagesAnalyzed,
    competitors: [`${productName} alternatives`],
    painKeywords: [topicPhrase, `${productName} alternative`],
    queries: {
      reddit: [
        `("${productName} alternative" OR "${topicPhrase}") ("recommend" OR "looking for")`,
        `"${topicPhrase}" ("switching from" OR "what do you use")`,
      ],
      x: [
        `("${productName} alternative" OR "${topicPhrase}") ("looking for" OR "anyone recommend")`,
        `"${topicPhrase}" ("alternative to" OR "recommend")`,
      ],
      linkedin: [`("looking for" OR "recommendations for") "${topicPhrase}"`],
      hn: [`${topicPhrase} alternative`, topicPhrase],
      bluesky: [`"${productName} alternative" OR "${topicPhrase}"`],
      github: [`"${topicPhrase}" ("alternative" OR "looking for")`],
      indiehackers: [`"${topicPhrase}" ("alternative" OR "recommend")`],
      stackoverflow: isTechnical ? [`${topicPhrase} alternative api`] : [],
    },
  };
}

function sanitizeCustomCompetitors(values?: string[]): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const item of values) {
    if (typeof item !== "string") continue;
    const normalized = item.replace(/\s+/g, " ").trim().slice(0, 40);
    if (!normalized || normalized.length < 2) continue;
    const key = normalized.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(normalized);
    if (cleaned.length >= 5) break;
  }

  return cleaned;
}

function applyCustomCompetitors(
  profile: ProductProfile,
  customCompetitors?: string[]
): ProductProfile {
  const cleaned = sanitizeCustomCompetitors(customCompetitors);
  if (cleaned.length === 0) {
    return profile;
  }

  const altClause = cleaned
    .slice(0, 3)
    .map((comp) => `"${comp} alternative" OR "switching from ${comp}"`)
    .join(" OR ");
  const shortCompClause = cleaned
    .slice(0, 3)
    .map((comp) => `"${comp} alternative"`)
    .join(" OR ");
  const primaryComp = cleaned[0];
  const secondaryComp = cleaned[1] ?? profile.category;

  return {
    ...profile,
    competitors: cleaned,
    queries: {
      reddit: [
        `(${altClause}) ("recommend" OR "looking for")`,
        `("${primaryComp} alternative" OR "${profile.category}") ("switching from" OR "too expensive" OR "looking for")`,
      ],
      x: [
        `(${shortCompClause}) ("looking for" OR "anyone recommend")`,
        `"${primaryComp}" ("alternative to" OR "switching from" OR "moving off")`,
      ],
      linkedin: [
        `("looking for" OR "recommendations for") (${shortCompClause} OR "${profile.category}")`,
      ],
      hn: [`${primaryComp} alternative`, `${secondaryComp} alternative`],
      bluesky: [`${shortCompClause} OR "${profile.category}"`],
      github: [`(${shortCompClause}) ("alternative" OR "looking for")`],
      indiehackers: [`(${shortCompClause}) ("recommend" OR "switching")`],
      stackoverflow: profile.isTechnical
        ? [`${primaryComp} ${profile.category} alternative`]
        : [],
    },
  };
}

export function buildCompetitorProfile(
  rawQuery: string,
  productName?: string,
  customCompetitors?: string[]
): ProductProfile {
  const cleanCompetitor = rawQuery.trim().replace(/\s+/g, " ").slice(0, 60);
  const slug = cleanCompetitor
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  const isTechnical =
    inferTechnicalProduct(cleanCompetitor) ||
    /\b(jira|linear|vercel|supabase|postgres|github|gitlab|sentry|datadog|postman|auth0|clerk|stripe|twilio|sendgrid|mixpanel|posthog)\b/i.test(
      cleanCompetitor
    );

  const label = productName?.trim() || `${cleanCompetitor} alternative`;

  return applyCustomCompetitors(
    {
      url: `https://competitor/${encodeURIComponent(slug || "search")}`,
      host: slug || "competitor",
      productName: label,
      oneLiner: `Buyers looking for alternatives to ${cleanCompetitor} or migrating off it.`,
      category: `${cleanCompetitor} Alternatives`,
      isTechnical,
      scanMode: "competitor",
      targetIcp: `Buyers actively comparing or migrating off ${cleanCompetitor}`,
      pricingSignal: null,
      differentiators: [
        `Direct ${cleanCompetitor} replacement workflows`,
        "Lower seat or usage overhead",
      ],
      pagesAnalyzed: [],
      competitors: [cleanCompetitor],
      painKeywords: [
        `${cleanCompetitor} alternative`,
        `switching from ${cleanCompetitor}`,
        `${cleanCompetitor} too expensive`,
      ],
      queries: {
        reddit: [
          `("alternative to ${cleanCompetitor}" OR "${cleanCompetitor} alternative") ("recommend" OR "looking for")`,
          `("switching from ${cleanCompetitor}" OR "migrating off ${cleanCompetitor}" OR "${cleanCompetitor} too expensive")`,
        ],
        x: [
          `("alternative to ${cleanCompetitor}" OR "switching from ${cleanCompetitor}") ("looking for" OR "recommend")`,
          `"${cleanCompetitor} too expensive" OR "${cleanCompetitor} alternative"`,
        ],
        linkedin: [
          `("alternative to ${cleanCompetitor}" OR "switching from ${cleanCompetitor}") ("recommend" OR "looking for")`,
        ],
        hn: [`${cleanCompetitor} alternative`, `migrating off ${cleanCompetitor}`],
        bluesky: [
          `"alternative to ${cleanCompetitor}" OR "switching from ${cleanCompetitor}"`,
        ],
        github: [
          `"${cleanCompetitor} alternative" OR "migrating from ${cleanCompetitor}"`,
        ],
        indiehackers: [
          `"${cleanCompetitor} alternative" OR "switching from ${cleanCompetitor}"`,
        ],
        stackoverflow: isTechnical ? [`${cleanCompetitor} alternative`] : [],
      },
    },
    customCompetitors
  );
}

function sanitizeStringArray(
  values: unknown,
  fallback: string[],
  maxItems: number,
  stripSite = false
): string[] {
  if (!Array.isArray(values)) return fallback;
  const cleaned = values
    .filter((item): item is string => typeof item === "string")
    .map((item) => (stripSite ? sanitizeSiteOperators(item) : item.trim()))
    .filter((item) => item.length >= 2)
    .slice(0, maxItems);

  return cleaned.length > 0 ? cleaned : fallback;
}

export async function extractProductProfile(
  scraped: ScrapedPage,
  trace?: Omit<LlmTraceContext, "name">,
  customCompetitors?: string[]
): Promise<{
  profile: ProductProfile;
  llm: "gemini" | "openai" | "heuristic";
}> {
  const known = KNOWN_PROFILES[scraped.host];
  if (known) {
    return {
      profile: applyCustomCompetitors(
        {
          url: scraped.url,
          host: scraped.host,
          ...known,
          pagesAnalyzed: scraped.pagesAnalyzed,
        },
        customCompetitors
      ),
      llm: "heuristic",
    };
  }

  const fallback = applyCustomCompetitors(
    buildFallbackProfile(scraped),
    customCompetitors
  );

  const systemPrompt = [
    "You extract concise B2B/SaaS product profiles and high-intent buyer search queries across 8 communities.",
    "Return valid JSON only with keys: productName, oneLiner, category, isTechnical, targetIcp, pricingSignal, differentiators, competitors, painKeywords, queries.",
    "Rules:",
    "- oneLiner must be <= 120 chars, factual, zero emojis.",
    "- isTechnical: boolean (true for developer tools, APIs, infra, open-source, engineering SaaS; false otherwise).",
    "- targetIcp: concise 1-line ideal buyer profile (<= 90 chars).",
    "- pricingSignal: concise pricing summary e.g. 'Free tier + $15/mo' or null if unknown (<= 50 chars).",
    "- differentiators: 2 to 3 concrete strengths (<= 55 chars each).",
    "- competitors: 2 to 3 direct named competitors.",
    "- painKeywords: 2 to 3 short problem phrases.",
    "- ALL queries must omit any site: operator.",
    "- queries.reddit: exactly 2 buyer-intent queries.",
    "- queries.x: 1 to 2 buyer-intent queries.",
    "- queries.linkedin: exactly 1 buyer-intent query.",
    "- queries.hn: exactly 2 concise 2-3 word phrases ideal for HN search.",
    "- queries.bluesky: 1 concise buyer phrase.",
    "- queries.github: 1 concise tool-evaluation phrase.",
    "- queries.indiehackers: 1 concise founder/tool query.",
    "- queries.stackoverflow: 1 concise technical phrase if isTechnical is true, else [].",
  ].join("\n");

  const userPrompt = JSON.stringify({
    url: scraped.url,
    host: scraped.host,
    title: scraped.title,
    description: scraped.description,
    headings: scraped.headings,
    bodyExcerpt: scraped.bodyExcerpt.slice(0, 1400),
    pricingExcerpt: scraped.pricingExcerpt?.slice(0, 800) ?? null,
    featuresExcerpt: scraped.featuresExcerpt?.slice(0, 800) ?? null,
    pagesAnalyzed: scraped.pagesAnalyzed,
  });

  const llmResult = await callStructuredJson<LlmProfilePayload>(
    systemPrompt,
    userPrompt,
    10_000,
    trace && { ...trace, name: "extract_product_profile" }
  );

  if (!llmResult) {
    return { profile: fallback, llm: "heuristic" };
  }

  const raw = llmResult.data;
  const isTechnical =
    typeof raw.isTechnical === "boolean"
      ? raw.isTechnical || fallback.isTechnical
      : fallback.isTechnical;

  const fallbackSoQueries =
    fallback.queries.stackoverflow.length > 0
      ? fallback.queries.stackoverflow
      : isTechnical
        ? [`${fallback.category} alternative`]
        : [];

  const profile: ProductProfile = {
    url: scraped.url,
    host: scraped.host,
    productName:
      typeof raw.productName === "string" && raw.productName.trim()
        ? raw.productName.trim().slice(0, 60)
        : fallback.productName,
    oneLiner:
      typeof raw.oneLiner === "string" && raw.oneLiner.trim()
        ? raw.oneLiner.trim().slice(0, 120)
        : fallback.oneLiner,
    category:
      typeof raw.category === "string" && raw.category.trim()
        ? raw.category.trim().slice(0, 60)
        : fallback.category,
    isTechnical,
    scanMode: "url",
    targetIcp:
      typeof raw.targetIcp === "string" && raw.targetIcp.trim()
        ? raw.targetIcp.trim().slice(0, 90)
        : fallback.targetIcp,
    pricingSignal:
      typeof raw.pricingSignal === "string" && raw.pricingSignal.trim()
        ? raw.pricingSignal.trim().slice(0, 50)
        : fallback.pricingSignal,
    differentiators: sanitizeStringArray(
      raw.differentiators,
      fallback.differentiators ?? [],
      3
    ).map((item) => item.slice(0, 55)),
    pagesAnalyzed: scraped.pagesAnalyzed,
    competitors: sanitizeStringArray(raw.competitors, fallback.competitors, 3),
    painKeywords: sanitizeStringArray(raw.painKeywords, fallback.painKeywords, 3),
    queries: {
      reddit: sanitizeStringArray(
        raw.queries?.reddit,
        fallback.queries.reddit,
        2,
        true
      ),
      x: sanitizeStringArray(raw.queries?.x, fallback.queries.x, 2, true),
      linkedin: sanitizeStringArray(
        raw.queries?.linkedin,
        fallback.queries.linkedin,
        1,
        true
      ),
      hn: sanitizeStringArray(raw.queries?.hn, fallback.queries.hn, 2, true),
      bluesky: sanitizeStringArray(
        raw.queries?.bluesky,
        fallback.queries.bluesky,
        1,
        true
      ),
      github: sanitizeStringArray(
        raw.queries?.github,
        fallback.queries.github,
        1,
        true
      ),
      indiehackers: sanitizeStringArray(
        raw.queries?.indiehackers,
        fallback.queries.indiehackers,
        1,
        true
      ),
      stackoverflow: isTechnical
        ? sanitizeStringArray(
            raw.queries?.stackoverflow,
            fallbackSoQueries,
            1,
            true
          )
        : [],
    },
  };

  return {
    profile: applyCustomCompetitors(profile, customCompetitors),
    llm: llmResult.provider,
  };
}
