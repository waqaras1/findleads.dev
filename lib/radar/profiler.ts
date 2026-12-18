import { callStructuredJson, type LlmTraceContext } from "@/lib/radar/llm";
import type { ScrapedPage } from "@/lib/radar/scrape";
import type { ProductProfile } from "@/lib/radar/types";

interface LlmProfilePayload {
  productName?: string;
  oneLiner?: string;
  category?: string;
  competitors?: string[];
  painKeywords?: string[];
  queries?: {
    reddit?: string[];
    x?: string[];
    linkedin?: string[];
    hn?: string[];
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
    },
  },
  "cal.com": {
    productName: "Cal.com",
    oneLiner:
      "Open-source scheduling infrastructure with team round-robin and custom workflows.",
    category: "Scheduling Infrastructure",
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
    },
  },
  "posthog.com": {
    productName: "PostHog",
    oneLiner:
      "All-in-one product analytics, session replay, feature flags, and A/B testing.",
    category: "Product Analytics",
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
    },
  },
  "resend.com": {
    productName: "Resend",
    oneLiner:
      "Developer-first email API for reliable transactional and product emails.",
    category: "Transactional Email",
    competitors: ["SendGrid", "Postmark", "Mailgun"],
    painKeywords: ["sendgrid alternative", "transactional email", "email deliverability"],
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
    },
  },
};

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

function buildFallbackProfile(scraped: ScrapedPage): ProductProfile {
  const known = KNOWN_PROFILES[scraped.host];
  if (known) {
    return {
      url: scraped.url,
      host: scraped.host,
      ...known,
    };
  }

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

  const topicPhrase = extractTopicPhrase(scraped, productName);

  return {
    url: scraped.url,
    host: scraped.host,
    productName,
    oneLiner,
    category: topicPhrase,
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
      linkedin: [
        `("looking for" OR "recommendations for") "${topicPhrase}"`,
      ],
      hn: [`${topicPhrase} alternative`, topicPhrase],
    },
  };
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
  trace?: Omit<LlmTraceContext, "name">
): Promise<{
  profile: ProductProfile;
  llm: "gemini" | "openai" | "heuristic";
}> {
  const fallback = buildFallbackProfile(scraped);

  const systemPrompt = [
    "You extract concise B2B/SaaS product profiles and high-intent buyer search queries.",
    "Return valid JSON only with keys: productName, oneLiner, category, competitors, painKeywords, queries.",
    "Rules:",
    "- oneLiner must be <= 120 chars, factual, no emojis.",
    "- competitors: 2 to 3 direct named competitors.",
    "- painKeywords: 2 to 3 short problem phrases.",
    "- queries.reddit: exactly 2 search strings WITHOUT site: operator, using buyer phrasing like '(\"Competitor alternative\" OR \"switching from Competitor\") (\"recommend\" OR \"looking for\")'.",
    "- queries.x: exactly 2 search strings WITHOUT site: operator, focusing on 'looking for', 'anyone recommend', or 'alternative to'.",
    "- queries.linkedin: exactly 1 search string WITHOUT site: operator, focusing on 'looking for' or 'recommendations for'.",
    "- queries.hn: exactly 2 concise 2-3 word phrases ideal for Hacker News Algolia search (e.g. 'Jira alternative', 'issue tracker').",
  ].join("\n");

  const userPrompt = JSON.stringify({
    url: scraped.url,
    host: scraped.host,
    title: scraped.title,
    description: scraped.description,
    headings: scraped.headings,
    bodyExcerpt: scraped.bodyExcerpt.slice(0, 1400),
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
    },
  };

  return { profile, llm: llmResult.provider };
}
