import { resolveMx, resolveTxt } from "node:dns/promises";
import {
  isFreeEmailDomain,
  isMarketplaceOrPlatformDomain,
} from "./utils.ts";

const DNS_TIMEOUT_MS = 2_000;

const CONSUMER_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "yahoo.com",
  "ymail.com",
  "icloud.com",
  "me.com",
  "mac.com",
  "proton.me",
  "protonmail.com",
  "aol.com",
  "gmx.com",
  "zoho.com",
]);

export interface TechStackDnsResult {
  domain: string;
  emailProvider: string | null;
  dmarcPolicy: string | null;
  tools: string[];
}

export interface TechStackResult {
  domain: string;
  emailProvider: string | null;
  dmarcPolicy: string | null;
  tools: string[];
}

export interface DnsStackDeps {
  resolveMxFn?: typeof resolveMx;
  resolveTxtFn?: typeof resolveTxt;
}

interface ToolRule {
  label: string;
  patterns: RegExp[];
}

const SAAS_TOOL_RULES: ToolRule[] = [
  {
    label: "HubSpot",
    patterns: [/hubspot-developer-verification/i, /include:hubspotemail\.net/i],
  },
  {
    label: "Stripe",
    patterns: [/stripe-verification/i],
  },
  {
    label: "Atlassian",
    patterns: [/atlassian-domain-verification/i],
  },
  {
    label: "Notion",
    patterns: [/notion-domain-verification/i],
  },
  {
    label: "Slack",
    patterns: [/slack-domain-verification/i],
  },
  {
    label: "Intercom",
    patterns: [/intercom-domain-verification/i],
  },
  {
    label: "Shopify",
    patterns: [/shopify-verification/i],
  },
  {
    label: "Linear",
    patterns: [/linear-domain-verification/i],
  },
  {
    label: "Figma",
    patterns: [/figma-domain-verification/i],
  },
  {
    label: "Miro",
    patterns: [/miro-verification/i],
  },
  {
    label: "Vercel",
    patterns: [/vercel-domain-verification/i],
  },
  {
    label: "PostHog",
    patterns: [/posthog/i],
  },
  {
    label: "SendGrid",
    patterns: [/include:sendgrid\.net/i],
  },
  {
    label: "Postmark",
    patterns: [/include:postmarkapp\.com/i],
  },
  {
    label: "Resend",
    patterns: [/include:resend\.com/i],
  },
  {
    label: "Mailchimp",
    patterns: [/include:servers\.mcsv\.net/i],
  },
  {
    label: "AWS SES",
    patterns: [/include:amazonses\.com/i],
  },
  {
    label: "Klaviyo",
    patterns: [/include:klaviyo\.com/i],
  },
  {
    label: "Zendesk",
    patterns: [/include:mail\.zendesk\.com/i],
  },
  {
    label: "Help Scout",
    patterns: [/include:helpscoutemail\.com/i],
  },
];

const HTTP_TOOL_RULES: ToolRule[] = [
  {
    label: "Next.js",
    patterns: [/__NEXT_DATA__/, /\/_next\//i],
  },
  {
    label: "Shopify",
    patterns: [/cdn\.shopify\.com/i],
  },
  {
    label: "HubSpot",
    patterns: [/js\.hs-scripts\.com/i],
  },
  {
    label: "Intercom",
    patterns: [/widget\.intercom\.io/i],
  },
  {
    label: "Stripe",
    patterns: [/js\.stripe\.com/i],
  },
  {
    label: "PostHog",
    patterns: [/posthog/i],
  },
  {
    label: "Segment",
    patterns: [/cdn\.segment\.com/i],
  },
  {
    label: "Plausible",
    patterns: [/plausible\.io/i],
  },
  {
    label: "Crisp",
    patterns: [/client\.crisp\.chat/i],
  },
  {
    label: "Zendesk",
    patterns: [/static\.zdassets\.com/i],
  },
  {
    label: "Webflow",
    patterns: [/webflow/i],
  },
  {
    label: "Framer",
    patterns: [/framerusercontent\.com/i],
  },
  {
    label: "WordPress",
    patterns: [/wp-content\//i],
  },
  {
    label: "Klaviyo",
    patterns: [/static\.klaviyo\.com/i],
  },
  {
    label: "Google Tag Manager",
    patterns: [/googletagmanager\.com/i],
  },
];

const TOOL_PRIORITY = [
  "HubSpot",
  "Intercom",
  "Zendesk",
  "Help Scout",
  "Crisp",
  "Stripe",
  "Shopify",
  "Klaviyo",
  "Mailchimp",
  "SendGrid",
  "Postmark",
  "Resend",
  "AWS SES",
  "Google Tag Manager",
  "Segment",
  "PostHog",
  "Plausible",
  "Slack",
  "Atlassian",
  "Notion",
  "Linear",
  "Figma",
  "Miro",
  "Vercel",
  "Next.js",
  "Webflow",
  "Framer",
  "WordPress",
  "Cloudflare",
  "Express",
  "PHP",
];

function normalizeDomainInput(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#]/)[0]
    ?.trim() ?? "";
}

function isBlockedDomainForDns(domain: string): boolean {
  if (!domain || !domain.includes(".")) return true;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(domain)) return true;
  if (CONSUMER_EMAIL_DOMAINS.has(domain)) return true;
  if (isFreeEmailDomain(`probe@${domain}`)) return true;
  if (isMarketplaceOrPlatformDomain(domain)) return true;
  return false;
}

function withDnsTimeout<T>(promise: Promise<T>): Promise<T | null> {
  return new Promise<T | null>((resolve) => {
    let settled = false;
    const finish = (value: T | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), DNS_TIMEOUT_MS);
    promise.then(
      (value) => finish(value),
      () => finish(null)
    );
  });
}

function detectEmailProvider(mxRecords: Array<{ exchange?: string }>): string | null {
  const exchanges = mxRecords
    .map((record) => (record?.exchange ?? "").toLowerCase().replace(/\.$/, ""))
    .filter(Boolean);
  if (exchanges.length === 0) return null;
  const joined = exchanges.join(" ");

  if (/google\.com|googlemail\.com/.test(joined)) return "Google Workspace";
  if (/protection\.outlook\.com|outlook\.com/.test(joined)) return "Microsoft 365";
  if (/protonmail\.ch|proton\.me/.test(joined)) return "Proton Mail";
  if (/messagingengine\.com/.test(joined)) return "Fastmail";
  if (/zoho\.com|zoho\.eu|zoho\.in/.test(joined)) return "Zoho Mail";
  if (/mimecast\.com|mimecast\.net/.test(joined)) return "Mimecast";
  if (/pphosted\.com|proofpoint\.com/.test(joined)) return "Proofpoint";
  if (/cloudflare\.net/.test(joined)) return "Cloudflare Email";
  return null;
}

function flattenTxtRecords(records: string[][] | null): string[] {
  if (!Array.isArray(records)) return [];
  return records
    .map((chunks) => (Array.isArray(chunks) ? chunks.join("") : ""))
    .map((value) => value.trim())
    .filter(Boolean);
}

function detectDmarcPolicy(dmarcTxtRecords: string[]): string | null {
  for (const record of dmarcTxtRecords) {
    if (!/v\s*=\s*DMARC1/i.test(record)) continue;
    const match = record.match(/\bp\s*=\s*(reject|quarantine|none)\b/i);
    if (match?.[1]) return match[1].toLowerCase();
  }
  return null;
}

function detectDnsTools(txtRecords: string[]): string[] {
  const combined = txtRecords.join(" ").toLowerCase();
  if (!combined) return [];
  const found: string[] = [];
  for (const rule of SAAS_TOOL_RULES) {
    if (rule.patterns.some((pattern) => pattern.test(combined))) {
      found.push(rule.label);
    }
  }
  return found;
}

export async function analyzeDomainDnsStack(
  rawDomain: string,
  deps: DnsStackDeps = {}
): Promise<TechStackDnsResult | null> {
  const domain = normalizeDomainInput(rawDomain);
  if (isBlockedDomainForDns(domain)) return null;

  const resolveMxFn = deps.resolveMxFn ?? resolveMx;
  const resolveTxtFn = deps.resolveTxtFn ?? resolveTxt;

  const [mxSettled, txtSettled, dmarcSettled] = await Promise.allSettled([
    withDnsTimeout(resolveMxFn(domain)),
    withDnsTimeout(resolveTxtFn(domain)),
    withDnsTimeout(resolveTxtFn(`_dmarc.${domain}`)),
  ]);

  const mxRecords =
    mxSettled.status === "fulfilled" ? mxSettled.value : null;
  const txtRecords =
    txtSettled.status === "fulfilled" ? flattenTxtRecords(txtSettled.value) : [];
  const dmarcRecords =
    dmarcSettled.status === "fulfilled"
      ? flattenTxtRecords(dmarcSettled.value)
      : [];

  const emailProvider = mxRecords
    ? detectEmailProvider(mxRecords as Array<{ exchange?: string }>)
    : null;
  const dmarcPolicy = detectDmarcPolicy(dmarcRecords);
  const tools = detectDnsTools([...txtRecords, ...dmarcRecords]);

  return { domain, emailProvider, dmarcPolicy, tools };
}

export function fingerprintHttpStack(
  html: string,
  headers: Record<string, string> = {}
): string[] {
  const tools: string[] = [];
  const add = (label: string) => {
    if (!tools.includes(label)) tools.push(label);
  };

  const normalizedHeaders: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers ?? {})) {
    if (typeof value === "string") {
      normalizedHeaders[key.toLowerCase()] = value.toLowerCase();
    }
  }

  const headerBlob = Object.entries(normalizedHeaders)
    .map(([key, value]) => `${key}:${value}`)
    .join(" ");

  if (
    normalizedHeaders["cf-ray"] ||
    /cloudflare/i.test(normalizedHeaders["server"] ?? "")
  ) {
    add("Cloudflare");
  }
  if (
    normalizedHeaders["x-vercel-id"] ||
    /vercel/i.test(normalizedHeaders["server"] ?? "")
  ) {
    add("Vercel");
  }
  if (
    normalizedHeaders["x-shopify-stage"] ||
    /shopify/i.test(headerBlob)
  ) {
    add("Shopify");
  }
  if (normalizedHeaders["x-wix-request-id"] || /wix/i.test(headerBlob)) {
    add("Wix");
  }
  if (/next\.js/i.test(normalizedHeaders["x-powered-by"] ?? "")) {
    add("Next.js");
  }
  if (/express/i.test(normalizedHeaders["x-powered-by"] ?? "")) {
    add("Express");
  }
  if (/php/i.test(normalizedHeaders["x-powered-by"] ?? "")) {
    add("PHP");
  }

  const source = typeof html === "string" ? html.slice(0, 400_000) : "";
  if (source) {
    for (const rule of HTTP_TOOL_RULES) {
      if (rule.patterns.some((pattern) => pattern.test(source))) {
        add(rule.label);
      }
    }
  }

  return tools;
}

function prioritizeTools(tools: string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const tool of tools) {
    const clean = tool.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(clean);
  }
  const priorityIndex = new Map(
    TOOL_PRIORITY.map((label, index) => [label.toLowerCase(), index])
  );
  return unique
    .map((label, order) => ({
      label,
      order,
      priority: priorityIndex.get(label.toLowerCase()) ?? TOOL_PRIORITY.length + order,
    }))
    .sort((a, b) => a.priority - b.priority || a.order - b.order)
    .map((entry) => entry.label)
    .slice(0, 8);
}

export function mergeTechStackSignals(
  rawDomain: string,
  dnsResult: TechStackDnsResult | null,
  httpTools: string[]
): TechStackResult {
  const domain = normalizeDomainInput(rawDomain) || dnsResult?.domain || "";
  return {
    domain,
    emailProvider: dnsResult?.emailProvider ?? null,
    dmarcPolicy: dnsResult?.dmarcPolicy ?? null,
    tools: prioritizeTools([...(dnsResult?.tools ?? []), ...(httpTools ?? [])]),
  };
}
