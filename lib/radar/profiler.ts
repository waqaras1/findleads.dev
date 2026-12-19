import {
  getDisplayCompetitors,
  getBrandKeys,
  isSelfBrandCompetitor,
  sanitizeCompetitorsForProduct,
  truncateAtWord,
} from "./domain.ts";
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

const CATEGORY_VERB_PREFIXES = new Set([
  "learns",
  "learn",
  "helps",
  "help",
  "turns",
  "turn",
  "answers",
  "answer",
  "lets",
  "make",
  "makes",
  "gives",
  "powers",
  "builds",
  "creates",
  "automates",
  "connects",
  "finds",
  "tracks",
  "sends",
  "manages",
  "handles",
  "generates",
  "writes",
  "reads",
  "finds",
  "get",
  "gets",
  "use",
  "uses",
  "try",
  "trying",
  "stop",
  "start",
  "grow",
  "scale",
  "ship",
  "run",
  "running",
  "meet",
  "easy",
  "fast",
  "simple",
  "smart",
  "better",
  "best",
]);

const CATEGORY_STOP_WORDS = new Set([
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
  "website",
  "websites",
  "visitors",
  "visitor",
  "questions",
  "question",
  "24/7",
  "24",
  "hours",
  "anytime",
  "customers",
  "customer",
  "users",
  "user",
]);

interface CategoryInference {
  category: string;
  competitors: string[];
  painKeywords: string[];
}

const CATEGORY_RULES: Array<{
  pattern: RegExp;
  category: string;
  competitors: string[];
  painKeywords: string[];
}> = [
  {
    pattern:
      /(?:ai\s+)?(?:customer\s+)?(?:support|help\s?desk|chat(?:bot)?|live\s+chat|website\s+chat|answers?\s+(?:customer|visitor)\s+questions)/i,
    category: "AI Customer Support Chatbot",
    competitors: ["Intercom", "Chatbase", "Crisp", "Tidio", "Zendesk"],
    painKeywords: [
      "AI chatbot for website",
      "customer support chatbot",
      "Intercom alternative",
    ],
  },
  {
    pattern: /(?:issue\s+track|project\s+management|sprint\s+planning|roadmap)/i,
    category: "Issue Tracking",
    competitors: ["Jira", "Asana", "Linear", "Shortcut"],
    painKeywords: ["issue tracker", "project management", "Jira alternative"],
  },
  {
    pattern: /(?:scheduling|calendar\s+booking|round[- ]robin|appointment)/i,
    category: "Scheduling Software",
    competitors: ["Calendly", "SavvyCal", "Chili Piper", "Cal.com"],
    painKeywords: ["scheduling tool", "Calendly alternative", "team scheduling"],
  },
  {
    pattern: /(?:product\s+analytics|session\s+replay|feature\s+flags?|funnel\s+analytics)/i,
    category: "Product Analytics",
    competitors: ["Mixpanel", "Amplitude", "Hotjar", "PostHog"],
    painKeywords: ["product analytics", "session replay", "Mixpanel alternative"],
  },
  {
    pattern: /(?:transactional\s+email|email\s+api|email\s+deliverability|bulk\s+email)/i,
    category: "Transactional Email",
    competitors: ["SendGrid", "Postmark", "Mailgun", "Resend"],
    painKeywords: ["transactional email", "email API", "SendGrid alternative"],
  },
  {
    pattern: /(?:crm|sales\s+pipeline|lead\s+management|contact\s+management)/i,
    category: "CRM Software",
    competitors: ["HubSpot", "Salesforce", "Pipedrive", "Close"],
    painKeywords: ["CRM software", "sales pipeline tool", "HubSpot alternative"],
  },
  {
    pattern: /(?:email\s+marketing|newsletter|drip\s+campaign|email\s+automation)/i,
    category: "Email Marketing",
    competitors: ["Mailchimp", "ConvertKit", "Brevo", "Klaviyo"],
    painKeywords: ["email marketing tool", "newsletter platform", "Mailchimp alternative"],
  },
  {
    pattern: /(?:website\s+builder|landing\s+page|no[- ]code\s+site|web\s+design)/i,
    category: "Website Builder",
    competitors: ["Webflow", "Framer", "Wix", "Squarespace"],
    painKeywords: ["website builder", "landing page builder", "Webflow alternative"],
  },
  {
    pattern: /(?:video\s+(?:editing|repurpos)|clip\s+generation|podcast\s+clip)/i,
    category: "Video Repurposing Tool",
    competitors: ["OpusClip", "Descript", "CapCut", "Veed"],
    painKeywords: ["AI video editor", "video repurposing tool", "OpusClip alternative"],
  },
  {
    pattern: /(?:seo|keyword\s+research|backlink|content\s+optimization)/i,
    category: "SEO Software",
    competitors: ["Ahrefs", "Semrush", "Surfer SEO", "Moz"],
    painKeywords: ["SEO tool", "keyword research tool", "Ahrefs alternative"],
  },
  {
    pattern: /(?:support\s+ticket|help\s+desk|ticketing\s+system)/i,
    category: "Help Desk Software",
    competitors: ["Zendesk", "Freshdesk", "Help Scout", "Intercom"],
    painKeywords: ["help desk software", "support ticket tool", "Zendesk alternative"],
  },
  {
    pattern: /(?:onboarding|user\s+guide|walkthrough|product\s+tour|knowledge\s+base)/i,
    category: "Customer Onboarding",
    competitors: ["Userpilot", "Appcues", "Pendo", "WalkMe"],
    painKeywords: ["user onboarding tool", "product tour software", "Appcues alternative"],
  },
  {
    pattern: /(?:invoic|billing|subscription\s+management|payment)/i,
    category: "Billing Software",
    competitors: ["Stripe", "Chargebee", "Paddle", "Lemon Squeezy"],
    painKeywords: ["billing software", "subscription billing tool", "Stripe alternative"],
  },
  {
    pattern: /(?:monitor|alerting|uptime|incident|observability|logging)/i,
    category: "Monitoring Software",
    competitors: ["Datadog", "Sentry", "Better Stack", "New Relic"],
    painKeywords: ["monitoring tool", "uptime monitoring", "Datadog alternative"],
  },
];

function inferCategoryContext(text: string): CategoryInference | null {
  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(text)) {
      return {
        category: rule.category,
        competitors: rule.competitors,
        painKeywords: rule.painKeywords,
      };
    }
  }
  return null;
}

export function buildBroaderCategoryProfile(
  profile: ProductProfile
): ProductProfile {
  const category = profile.category + " tool";
  const competitors = getDisplayCompetitors(profile);
  const competitorClause = competitors
    .slice(0, 3)
    .map((comp) => `"${comp} alternative"`)
    .join(" OR ");
  const compOr = competitorClause || `"${profile.category}"`;
  return {
    ...profile,
    competitors,
    painKeywords: Array.from(
      new Set([
        profile.category,
        ...profile.painKeywords,
        "looking for",
      ])
    ).slice(0, 5),
    queries: {
      reddit: [
        `(${compOr} OR "${category}") ("recommend" OR "looking for" OR "anyone using")`,
        `"${profile.category}" ("alternative" OR "recommend" OR "suggestions" OR "what do you use")`,
      ],
      x: [
        `(${compOr}) ("recommend" OR "looking for" OR "anyone using")`,
        `"${profile.category}" ("alternative" OR "switch" OR "recommend")`,
      ],
      linkedin: [`("looking for" OR "recommendations") ("${profile.category}" OR ${compOr})`],
      hn: [profile.category, competitors[0] ? `${competitors[0]} alternative` : `"${profile.category}"`],
      bluesky: [`"${profile.category}" OR ${compOr}`],
      github: [`"${profile.category}" ("alternative" OR "looking for")`],
      indiehackers: [`"${profile.category}" ("recommend" OR "alternative")`],
      stackoverflow: profile.isTechnical
        ? [`${profile.category} alternative`]
        : [],
    },
  };
}

function extractTopicPhrase(scraped: ScrapedPage, brandName: string): string {
  const combined = [
    scraped.description,
    scraped.headings.join(" "),
    scraped.title,
    scraped.bodyExcerpt,
  ].join(" ");

  const inferred = inferCategoryContext(combined);
  if (inferred) {
    return inferred.category;
  }

  const candidates = [scraped.description, scraped.headings[0] ?? "", scraped.title]
    .join(" ")
    .replace(new RegExp(`\\b${brandName}\\b`, "gi"), " ")
    .replace(/[^a-zA-Z0-9\s-]/g, " ");

  const tokens = candidates
    .toLowerCase()
    .split(/\s+/)
    .filter(
      (token) =>
        token.length >= 3 &&
        !CATEGORY_STOP_WORDS.has(token) &&
        !CATEGORY_VERB_PREFIXES.has(token)
    );

  const picked = tokens.slice(0, 2);
  return picked.length > 0
    ? picked.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(" ")
    : "Business Software";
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
    truncateAtWord(scraped.description, 120) ||
    truncateAtWord(scraped.headings[0] ?? "", 120) ||
    `${productName} (${scraped.host}) software solution.`;

  const isTechnical = inferTechnicalProduct(combinedSource);
  const topicPhrase = extractTopicPhrase(scraped, productName);
  const inferred = inferCategoryContext(combinedSource);
  const category = inferred?.category ?? topicPhrase;
  const competitors =
    inferred?.competitors.slice(0, 3) ?? [];
  const painKeywords =
    inferred?.painKeywords.slice(0, 3) ?? [
      category,
      `${category} alternative`,
    ];
  const differentiators = scraped.headings
    .map((h) => truncateAtWord(h, 55))
    .filter((h) => h.length >= 6 && h.toLowerCase() !== productName.toLowerCase())
    .slice(0, 3);

  const primaryComp = competitors[0];
  const compClause = competitors
    .slice(0, 3)
    .map((comp) => `"${comp} alternative"`)
    .join(" OR ");
  const compOrCategory = compClause
    ? `${compClause} OR "${category}"`
    : `"${category}"`;

  return {
    url: scraped.url,
    host: scraped.host,
    productName,
    oneLiner,
    category,
    isTechnical,
    scanMode: "url",
    targetIcp: isTechnical
      ? `Software engineers and technical teams adopting ${category}`
      : `Teams and founders evaluating ${category}`,
    pricingSignal: extractPricingSignal(
      `${scraped.pricingExcerpt ?? ""} ${scraped.bodyExcerpt}`
    ),
    differentiators:
      differentiators.length > 0 ? differentiators : [truncateAtWord(oneLiner, 55)],
    pagesAnalyzed: scraped.pagesAnalyzed,
    competitors,
    painKeywords,
    queries: {
      reddit: [
        `(${compOrCategory}) ("recommend" OR "looking for")`,
        `"${category}" ("switching from" OR "what do you use" OR "alternative")`,
      ],
      x: [
        `(${compOrCategory}) ("looking for" OR "anyone recommend")`,
        `"${category}" ("alternative to" OR "recommend")`,
      ],
      linkedin: [`("looking for" OR "recommendations for") (${compOrCategory})`],
      hn: primaryComp ? [`${primaryComp} alternative`, category] : [category, `${category} alternative`],
      bluesky: [`${compOrCategory}`],
      github: [`"${category}" ("alternative" OR "looking for")`],
      indiehackers: [`"${category}" ("alternative" OR "recommend")`],
      stackoverflow: isTechnical ? [`${category} alternative api`] : [],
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
  const cleaned = sanitizeCustomCompetitors(customCompetitors).filter(
    (comp) =>
      profile.scanMode !== "url" ||
      !isSelfBrandCompetitor(comp, profile.host, profile.productName)
  );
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

function resolveCompetitors(
  rawCompetitors: unknown,
  scraped: ScrapedPage,
  fallback: ProductProfile
): string[] {
  const candidateList = sanitizeStringArray(rawCompetitors, [], 5);
  const external = sanitizeCompetitorsForProduct(
    candidateList,
    scraped.host,
    fallback.productName
  );
  if (external.length > 0) {
    return external;
  }
  const combined = [
    scraped.title,
    scraped.description,
    scraped.headings.join(" "),
    scraped.bodyExcerpt,
  ].join(" ");
  const inferred = inferCategoryContext(combined);
  return (inferred?.competitors ?? fallback.competitors).slice(0, 3);
}

function stripSelfBrandQueries(
  queries: string[],
  scraped: ScrapedPage,
  fallback: ProductProfile
): string[] {
  const brandKeys = getBrandKeys(scraped.host, fallback.productName);
  const cleaned = queries.filter((query) => {
    const lower = query.toLowerCase().replace(/[^a-z0-9\s]/g, " ");
    return !brandKeys.some((key) => {
      const compact = key.replace(/[^a-z0-9]/g, "");
      if (compact.length < 3) return false;
      return lower.replace(/\s+/g, "").includes(compact);
    });
  });
  return cleaned.length > 0 ? cleaned : [`"${fallback.category}"`];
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
    "- category: clean 2 to 4 word product category (Title Case). Never copy raw verb phrases like 'learns website' or the brand name.",
    "- competitors: 3 to 5 real mainstream market competitors in this category (never the scanned product itself or '<ownBrand> alternatives'). Infer them if the site does not name any.",
    "- painKeywords: 2 to 3 short problem/category phrases.",
    "- ALL queries must omit any site: operator.",
    "- NEVER use '<ownBrand> alternatives' or the scanned product name in any query. Target buyers asking about the PROBLEM/CATEGORY or mainstream competitors (e.g. 'AI chatbot for website', 'customer support chatbot', 'Intercom alternative').",
    "- queries.reddit: exactly 2 buyer-intent queries.",
    "- queries.x: 1 to 2 buyer-intent queries.",
    "- queries.linkedin: exactly 1 buyer-intent query.",
    "- queries.hn: exactly 2 concise 2-3 word phrases ideal for HN search.",
    "- queries.bluesky: 1 concise buyer phrase.",
    "- queries.github: 1 concise tool-evaluation phrase.",
    "- queries.indiehackers: 1 concise founder/tool query.",
    "- queries.stackoverflow: 1 concise technical phrase if isTechnical is true, else [].",
  ].join("\n");

  const brief = [
    `Title: ${scraped.title}`,
    `Meta description: ${scraped.description}`,
    scraped.headings.length > 0
      ? `Headings: ${scraped.headings.join(" | ")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const userPrompt = JSON.stringify({
    url: scraped.url,
    host: scraped.host,
    title: scraped.title,
    description: scraped.description,
    headings: scraped.headings,
    brief,
    inferredCategoryHint:
      inferCategoryContext(
        [scraped.title, scraped.description, scraped.headings.join(" "), scraped.bodyExcerpt].join(" ")
      )?.category ?? null,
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
    category: (() => {
      const rawCategory =
        typeof raw.category === "string" ? raw.category.trim() : "";
      if (rawCategory) {
        const tokens = rawCategory.toLowerCase().split(/\s+/);
        const startsWithVerb = CATEGORY_VERB_PREFIXES.has(tokens[0] ?? "");
        const isBrandOnly = getBrandKeys(scraped.host, fallback.productName).some(
          (key) => rawCategory.toLowerCase().replace(/[^a-z0-9]/g, "") === key.replace(/[^a-z0-9]/g, "")
        );
        if (!startsWithVerb && !isBrandOnly && rawCategory.split(/\s+/).length <= 4) {
          return rawCategory.slice(0, 60);
        }
      }
      return fallback.category;
    })(),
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
    competitors: resolveCompetitors(raw.competitors, scraped, fallback),
    painKeywords: sanitizeStringArray(raw.painKeywords, fallback.painKeywords, 3),
    queries: {
      reddit: stripSelfBrandQueries(
        sanitizeStringArray(raw.queries?.reddit, fallback.queries.reddit, 2, true),
        scraped,
        fallback
      ),
      x: stripSelfBrandQueries(
        sanitizeStringArray(raw.queries?.x, fallback.queries.x, 2, true),
        scraped,
        fallback
      ),
      linkedin: stripSelfBrandQueries(
        sanitizeStringArray(raw.queries?.linkedin, fallback.queries.linkedin, 1, true),
        scraped,
        fallback
      ),
      hn: stripSelfBrandQueries(
        sanitizeStringArray(raw.queries?.hn, fallback.queries.hn, 2, true),
        scraped,
        fallback
      ),
      bluesky: stripSelfBrandQueries(
        sanitizeStringArray(raw.queries?.bluesky, fallback.queries.bluesky, 1, true),
        scraped,
        fallback
      ),
      github: stripSelfBrandQueries(
        sanitizeStringArray(raw.queries?.github, fallback.queries.github, 1, true),
        scraped,
        fallback
      ),
      indiehackers: stripSelfBrandQueries(
        sanitizeStringArray(raw.queries?.indiehackers, fallback.queries.indiehackers, 1, true),
        scraped,
        fallback
      ),
      stackoverflow: isTechnical
        ? stripSelfBrandQueries(
            sanitizeStringArray(raw.queries?.stackoverflow, fallbackSoQueries, 1, true),
            scraped,
            fallback
          )
        : [],
    },
  };

  return {
    profile: applyCustomCompetitors(profile, customCompetitors),
    llm: llmResult.provider,
  };
}

export {
  truncateAtWord,
  getBrandKeys,
  isSelfBrandCompetitor,
  sanitizeCompetitorsForProduct,
  getDisplayCompetitors,
};
