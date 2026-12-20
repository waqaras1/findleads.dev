import { isPlausiblePersonName } from "./person-name.ts";
import { safeFetchPublicUrl, validatePublicUrlSyntax } from "./safe-fetch.ts";
import type { DiscoveredEmail, LeadSocials } from "./types.ts";
import {
  extractEmailsFromText,
  isPlaceholderOrJunkEmail,
} from "./email-waterfall.ts";
import {
  isDirectorySubdomainHost,
  isLikelyDirectoryOrListingUrl,
  isLikelyPlatformOrGenericEmail,
  isMarketplaceOrPlatformDomain,
} from "./utils.ts";

const NOISE_HOSTS = [
  "wix.com",
  "wixsite.com",
  "wixstatic.com",
  "squarespace.com",
  "wordpress.org",
  "wordpress.com",
  "elementor.com",
  "godaddy.com",
  "fontawesome.com",
  "w3.org",
  "schema.org",
  "googleapis.com",
  "gstatic.com",
  "googletagmanager.com",
  "doubleclick.net",
];

const NOISE_PATH_RE =
  /\/(sharer(?:\.php)?|share|sharearticle|intent\/tweet|dialog|plugins|tr|hashtag|explore|login|signup|accounts|search|watch|embed|privacy|terms|home)\b/i;

const STRIP_QUERY_PARAMS = new Set([
  "fbclid",
  "gclid",
  "igshid",
  "ref",
  "ref_src",
  "ref_url",
  "s",
  "t",
]);

const HIGH_SIGNAL_PATH_WEIGHTS: Array<{ re: RegExp; weight: number }> = [
  { re: /^\/(about-us|about|our-story|who-we-are)(?:\/|$)/i, weight: 100 },
  {
    re: /^\/(team|our-team|meet-the-team|leadership|founders|staff|management)(?:\/|$)/i,
    weight: 95,
  },
  { re: /(about|team|story|leader|founder|staff|who-we-are)/i, weight: 75 },
  { re: /^\/(contact|contact-us)(?:\/|$)/i, weight: 65 },
  { re: /^\/(imprint|privacy)(?:\/|$)/i, weight: 40 },
];

export interface JsonLdPersonRecord {
  name: string;
  jobTitle?: string | null;
  email?: string | null;
  companyName?: string | null;
  sameAs: string[];
}

function decodeBasicEntities(text: string): string {
  return text
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ");
}

function hostMatches(hostname: string, target: string): boolean {
  return hostname === target || hostname.endsWith(`.${target}`);
}

function stripTrackingParams(url: URL): string {
  const keysToDelete: string[] = [];
  url.searchParams.forEach((_, key) => {
    const lower = key.toLowerCase();
    if (lower.startsWith("utm_") || STRIP_QUERY_PARAMS.has(lower)) {
      keysToDelete.push(key);
    }
  });
  for (const key of keysToDelete) {
    url.searchParams.delete(key);
  }
  return url.toString().replace(/\/+$/, "");
}

export function classifySocialUrl(
  rawHref: string,
  baseUrl?: string
): { key: keyof LeadSocials; url: string } | null {
  const trimmed = decodeBasicEntities(rawHref).trim();
  if (!trimmed || /^(mailto:|tel:|javascript:|data:|#)/i.test(trimmed)) {
    return null;
  }

  let candidate = trimmed;
  if (candidate.startsWith("//")) {
    candidate = `https:${candidate}`;
  }

  let parsed: URL;
  try {
    parsed = baseUrl ? new URL(candidate, baseUrl) : new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  if (NOISE_HOSTS.some((blocked) => hostMatches(host, blocked))) {
    return null;
  }

  const path = parsed.pathname.replace(/\/+$/, "");
  if (NOISE_PATH_RE.test(path)) return null;
  if (/wix|squarespace|wordpress|elementor|godaddy/i.test(path)) return null;

  if (hostMatches(host, "linkedin.com")) {
    const personal = path.match(/^\/in\/([a-zA-Z0-9\-_%]+)(?:\/|$)/i);
    if (personal?.[1]) {
      return {
        key: "linkedin",
        url: `https://www.linkedin.com/in/${personal[1]}`,
      };
    }
    return null;
  }

  if (host === "x.com" || hostMatches(host, "twitter.com")) {
    if (!path || path === "/" || /^\/(?:i|tos|privacy|share)\b/i.test(path)) {
      return null;
    }
    const handle = path.match(/^\/([a-zA-Z0-9_]{1,30})(?:\/|$)/);
    if (!handle?.[1]) return null;
    return {
      key: "x",
      url: `https://x.com/${handle[1]}`,
    };
  }

  if (hostMatches(host, "github.com")) {
    const userMatch = path.match(/^\/([a-zA-Z0-9-]{1,39})(?:\/|$)/);
    const slug = userMatch?.[1];
    if (
      !slug ||
      /^(features|pricing|enterprise|login|signup|about|orgs|topics|explore|settings)$/i.test(
        slug
      )
    ) {
      return null;
    }
    return {
      key: "github",
      url: `https://github.com/${slug}`,
    };
  }

  if (hostMatches(host, "bsky.app")) {
    const profileMatch = path.match(/^\/profile\/([^/]+)(?:\/|$)/i);
    if (profileMatch?.[1]) {
      return {
        key: "bluesky",
        url: `https://bsky.app/profile/${profileMatch[1]}`,
      };
    }
    return null;
  }

  if (hostMatches(host, "reddit.com")) {
    const userMatch = path.match(/^\/(?:u|user)\/([a-zA-Z0-9_-]{2,32})(?:\/|$)/i);
    if (userMatch?.[1]) {
      return {
        key: "reddit",
        url: `https://www.reddit.com/user/${userMatch[1]}`,
      };
    }
    return null;
  }

  if (hostMatches(host, "fiverr.com")) {
    const seg = path.match(/^\/([a-zA-Z0-9_.-]{2,48})(?:\/|$)/)?.[1];
    if (
      seg &&
      !/^(?:categories|search|cp|support|jobs|careers|about|investors|business|pro|stores|sellers|gigs|resources|blog|community|terms|privacy)$/i.test(
        seg
      )
    ) {
      return {
        key: "fiverr",
        url: `https://www.fiverr.com/${seg}`,
      };
    }
    return null;
  }

  if (hostMatches(host, "upwork.com")) {
    const match = path.match(/^\/(?:freelancers|agencies)\/([^/]+)(?:\/|$)/i);
    if (match?.[1]) {
      return {
        key: "upwork",
        url: `https://www.upwork.com${path}`,
      };
    }
    return null;
  }

  if (hostMatches(host, "behance.net")) {
    const seg = path.match(/^\/([a-zA-Z0-9_.-]{2,48})(?:\/|$)/)?.[1];
    if (seg && !/^(?:galleries|search|assets|joblist|hire|about)$/i.test(seg)) {
      return {
        key: "behance",
        url: `https://www.behance.net/${seg}`,
      };
    }
    return null;
  }

  if (hostMatches(host, "dribbble.com")) {
    const seg = path.match(/^\/([a-zA-Z0-9_.-]{2,48})(?:\/|$)/)?.[1];
    if (seg && !/^(?:shots|designers|jobs|pro|about|search|tags)$/i.test(seg)) {
      return {
        key: "dribbble",
        url: `https://dribbble.com/${seg}`,
      };
    }
    return null;
  }

  if (hostMatches(host, "youtube.com")) {
    const match = path.match(/^\/(@[a-zA-Z0-9_.-]+|channel\/[^/]+|c\/[^/]+)(?:\/|$)/i);
    if (match?.[1]) {
      return {
        key: "youtube",
        url: `https://www.youtube.com/${match[1]}`,
      };
    }
    return null;
  }

  if (hostMatches(host, "tiktok.com")) {
    const match = path.match(/^\/(@[a-zA-Z0-9_.-]+)(?:\/|$)/i);
    if (match?.[1]) {
      return {
        key: "tiktok",
        url: `https://www.tiktok.com/${match[1]}`,
      };
    }
    return null;
  }

  if (hostMatches(host, "skool.com")) {
    const seg = path.match(/^\/([a-zA-Z0-9_.-]{2,64})(?:\/|$)/)?.[1];
    if (seg && !/^(?:about|pricing|login|signup|discovery)$/i.test(seg)) {
      return {
        key: "skool",
        url: `https://www.skool.com/${seg}`,
      };
    }
    return null;
  }

  if (
    (hostMatches(host, "podcasts.apple.com") && /\/podcast\//i.test(path)) ||
    (hostMatches(host, "open.spotify.com") && /\/show\//i.test(path))
  ) {
    return {
      key: "podcast",
      url: stripTrackingParams(parsed),
    };
  }

  if (hostMatches(host, "facebook.com") || host === "fb.com") {
    if (
      !path ||
      path === "/" ||
      /^\/(?:tr|groups\/?$|events\/?$)/i.test(path)
    ) {
      return null;
    }
    if (path === "/profile.php" && !parsed.searchParams.get("id")) {
      return null;
    }
    parsed.protocol = "https:";
    parsed.hostname = "www.facebook.com";
    return { key: "facebook", url: stripTrackingParams(parsed) };
  }

  if (hostMatches(host, "instagram.com")) {
    if (
      !path ||
      path === "/" ||
      /^\/(?:p|reel|reels|stories|tv)\b/i.test(path)
    ) {
      return null;
    }
    const handle = path.match(/^\/([a-zA-Z0-9._]{2,40})(?:\/|$)/);
    if (!handle?.[1]) return null;
    return {
      key: "instagram",
      url: `https://www.instagram.com/${handle[1]}`,
    };
  }

  return null;
}

export function extractCanonicalSocialProfiles(
  html: string,
  baseUrl?: string
): LeadSocials {
  const result: LeadSocials = {};
  const record = (
    candidate: { key: keyof LeadSocials; url: string } | null
  ) => {
    if (!candidate) return;
    if (!result[candidate.key]) {
      result[candidate.key] = candidate.url;
    }
  };

  for (const m of html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  )) {
    try {
      const parsed = JSON.parse(m[1]) as unknown;
      const stack: unknown[] = [parsed];
      while (stack.length > 0) {
        const node = stack.pop();
        if (!node || typeof node !== "object") continue;
        if (Array.isArray(node)) {
          stack.push(...node);
          continue;
        }
        const obj = node as Record<string, unknown>;
        if (Array.isArray(obj["@graph"])) {
          stack.push(...obj["@graph"]);
        }
        const sameAs = obj.sameAs;
        if (typeof sameAs === "string") {
          record(classifySocialUrl(sameAs, baseUrl));
        } else if (Array.isArray(sameAs)) {
          for (const entry of sameAs) {
            if (typeof entry === "string") {
              record(classifySocialUrl(entry, baseUrl));
            }
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD
    }
  }

  for (const m of html.matchAll(/href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const href = m[1] ?? m[2] ?? "";
    if (!href) continue;
    record(classifySocialUrl(href, baseUrl));
  }

  for (const m of html.matchAll(/\]\((https?:\/\/[^)\s]+)\)/gi)) {
    record(classifySocialUrl(m[1], baseUrl));
  }
  for (const m of html.matchAll(/(?:^|[\s(])(https?:\/\/[^\s<>"')\]]+)/gi)) {
    record(classifySocialUrl(m[1], baseUrl));
  }

  return result;
}

export function extractJsonLdPeople(html: string): JsonLdPersonRecord[] {
  const people: JsonLdPersonRecord[] = [];

  for (const m of html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  )) {
    try {
      const parsed = JSON.parse(m[1]) as unknown;
      const stack: unknown[] = [parsed];
      while (stack.length > 0) {
        const node = stack.pop();
        if (!node || typeof node !== "object") continue;
        if (Array.isArray(node)) {
          stack.push(...node);
          continue;
        }
        const obj = node as Record<string, unknown>;
        if (Array.isArray(obj["@graph"])) {
          stack.push(...obj["@graph"]);
        }
        if (obj.founder) stack.push(obj.founder);
        if (obj.author) stack.push(obj.author);

        const typeVal = obj["@type"];
        const isPerson =
          typeVal === "Person" ||
          (Array.isArray(typeVal) && typeVal.includes("Person"));

        if (isPerson && typeof obj.name === "string") {
          const cleanName = decodeBasicEntities(obj.name).trim();
          if (!isPlausiblePersonName(cleanName)) continue;

          const worksFor =
            obj.worksFor && typeof obj.worksFor === "object"
              ? (obj.worksFor as Record<string, unknown>)
              : null;
          const sameAsRaw = Array.isArray(obj.sameAs)
            ? obj.sameAs.filter((v): v is string => typeof v === "string")
            : typeof obj.sameAs === "string"
              ? [obj.sameAs]
              : [];

          people.push({
            name: cleanName,
            jobTitle:
              typeof obj.jobTitle === "string"
                ? decodeBasicEntities(obj.jobTitle).trim()
                : null,
            email:
              typeof obj.email === "string"
                ? obj.email.replace(/^mailto:/i, "").trim().toLowerCase()
                : null,
            companyName:
              typeof worksFor?.name === "string"
                ? decodeBasicEntities(worksFor.name).trim()
                : null,
            sameAs: sameAsRaw,
          });
        }
      }
    } catch {
      // Ignore malformed JSON-LD
    }
  }

  return people;
}

export function selectHighSignalInternalPages(
  homepageHtml: string,
  originUrl: string
): string[] {
  let base: URL;
  try {
    base = new URL(originUrl);
  } catch {
    return [];
  }

  const candidates = new Map<string, { url: string; weight: number }>();
  for (const m of homepageHtml.matchAll(
    /href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi
  )) {
    const raw = decodeBasicEntities(m[1] ?? m[2] ?? "").trim();
    if (!raw || /^(mailto:|tel:|javascript:|#)/i.test(raw)) continue;

    let resolved: URL;
    try {
      resolved = new URL(raw, base.origin);
    } catch {
      continue;
    }

    if (resolved.origin !== base.origin) continue;
    if (resolved.protocol !== "https:" && resolved.protocol !== "http:") continue;

    const path = resolved.pathname.replace(/\/+$/, "") || "/";
    if (path === "/") continue;
    if (/\.(pdf|jpe?g|png|gif|webp|svg|css|js|xml|json)$/i.test(path)) {
      continue;
    }

    let bestWeight = 0;
    for (const rule of HIGH_SIGNAL_PATH_WEIGHTS) {
      if (rule.re.test(path)) {
        bestWeight = Math.max(bestWeight, rule.weight);
      }
    }
    if (bestWeight === 0) continue;

    const cleanUrl = `${resolved.origin}${path}`;
    const existing = candidates.get(path.toLowerCase());
    if (!existing || bestWeight > existing.weight) {
      candidates.set(path.toLowerCase(), { url: cleanUrl, weight: bestWeight });
    }
  }

  return [...candidates.values()]
    .sort((a, b) => b.weight - a.weight || a.url.length - b.url.length)
    .slice(0, 4)
    .map((entry) => entry.url);
}

export function extractPublicPhone(html: string): string | null {
  for (const m of html.matchAll(/href\s*=\s*["']tel:([^"']+)["']/gi)) {
    const candidate = decodeBasicEntities(m[1]).trim();
    const digits = candidate.replace(/\D/g, "");
    if (digits.length >= 10 && digits.length <= 15) {
      return candidate;
    }
  }
  return null;
}

export function mergeLeadSocials(
  primary?: LeadSocials | null,
  fallback?: LeadSocials | null
): LeadSocials {
  const merged: LeadSocials = {};
  const keys: Array<keyof LeadSocials> = [
    "linkedin",
    "x",
    "github",
    "website",
    "reddit",
    "bluesky",
    "facebook",
    "instagram",
    "youtube",
    "tiktok",
    "fiverr",
    "upwork",
    "behance",
    "dribbble",
    "podcast",
    "skool",
  ];
  for (const key of keys) {
    const val = primary?.[key] || fallback?.[key];
    if (val) merged[key] = val;
  }
  return merged;
}

export const LINK_IN_BIO_HOSTS = new Set([
  "bio.link",
  "linktr.ee",
  "beacons.ai",
  "bento.me",
  "carrd.co",
  "stan.store",
  "taplink.cc",
  "zaap.bio",
  "campsite.bio",
  "hoo.be",
  "lnk.bio",
  "msha.ke",
]);

export function isLinkInBioUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    for (const hub of LINK_IN_BIO_HOSTS) {
      if (host === hub || host.endsWith(`.${hub}`)) {
        return parsed.pathname.replace(/\/+$/, "").length >= 1;
      }
    }
    return false;
  } catch {
    return false;
  }
}

const BOOKING_URL_RE =
  /https?:\/\/(?:www\.)?(?:cal\.com|calendly\.com|tidycal\.com|savvycal\.com|acuityscheduling\.com|koalendar\.com|oncehub\.com|book\.cal\.com)\/[a-zA-Z0-9_.\-/]{2,80}/i;

export function extractBookingUrl(text: string): string | null {
  const match = text.match(BOOKING_URL_RE);
  if (!match?.[0]) return null;
  return match[0].replace(/[).,;'"\]>]+$/, "");
}

export function stripHtmlToVisibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/\balt\s*=\s*(?:"[^"]*"|'[^']*')/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface PageEnrichmentDeps {
  fetchDirect?: (url: string) => Promise<{
    status: number;
    bodyText: string;
    url?: string;
    headers?: Headers | Record<string, string>;
  }>;
  fetchImpl?: typeof fetch;
}

export interface FetchedEnrichmentPage {
  text: string;
  isMarkdown: boolean;
  url: string;
  headers?: Record<string, string>;
}

const TAVILY_EXTRACT_ENDPOINT = "https://api.tavily.com/extract";
const TAVILY_EXTRACT_TIMEOUT_MS = 5_500;
const TAVILY_MAX_BATCH_URLS = 5;

function isEligibleForTavilyFallback(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (!host) return false;
    if (isMarketplaceOrPlatformDomain(host)) return false;
    if (LINK_IN_BIO_HOSTS.has(host)) return false;
    if (isLikelyDirectoryOrListingUrl(parsed.toString())) return false;
    return true;
  } catch {
    return false;
  }
}

export function parseTavilyExtractPayload(
  payload: unknown,
  requestedUrls: readonly string[] = []
): Map<string, string> {
  const out = new Map<string, string>();
  const results =
    payload && typeof payload === "object"
      ? (payload as { results?: unknown }).results
      : null;
  if (!Array.isArray(results)) return out;

  results.forEach((entry, index) => {
    if (!entry || typeof entry !== "object") return;
    const item = entry as {
      url?: unknown;
      raw_content?: unknown;
      content?: unknown;
      markdown?: unknown;
    };
    const rawText =
      typeof item.raw_content === "string"
        ? item.raw_content
        : typeof item.content === "string"
          ? item.content
          : typeof item.markdown === "string"
            ? item.markdown
            : "";
    const text = rawText.trim();
    if (!text) return;

    if (typeof item.url === "string" && item.url.trim()) {
      const returnedUrl = item.url.trim();
      if (!out.has(returnedUrl)) out.set(returnedUrl, text);
    } else {
      const requested = requestedUrls[index];
      if (requested && !out.has(requested)) out.set(requested, text);
    }
  });

  return out;
}

export async function fetchTavilyExtractBatch(
  targetUrls: string[],
  fetchImpl: typeof fetch = fetch
): Promise<Map<string, string>> {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey) return new Map();

  const urls = targetUrls
    .map((u) => u.trim())
    .filter(Boolean)
    .slice(0, TAVILY_MAX_BATCH_URLS);
  if (urls.length === 0) return new Map();

  try {
    const response = await fetchImpl(TAVILY_EXTRACT_ENDPOINT, {
      method: "POST",
      signal: AbortSignal.timeout(TAVILY_EXTRACT_TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        urls,
        extract_depth: "basic",
      }),
    });
    if (!response.ok) return new Map();
    const payload = (await response.json()) as unknown;
    return parseTavilyExtractPayload(payload, urls);
  } catch {
    return new Map();
  }
}

interface PendingPageEnrichment {
  index: number;
  finalUrl: string;
  directHtml: string;
  jinaMarkdown: string;
  settled: FetchedEnrichmentPage | null;
}

export async function fetchPagesWithJinaAndTavily(
  rawUrls: string[],
  deps: PageEnrichmentDeps = {}
): Promise<Array<FetchedEnrichmentPage | null>> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const fetchDirect = deps.fetchDirect ?? safeFetchPublicUrl;

  const pending: PendingPageEnrichment[] = await Promise.all(
    rawUrls.map(async (rawUrl, index) => {
      let safeTarget: URL;
      try {
        safeTarget = validatePublicUrlSyntax(rawUrl);
      } catch {
        return {
          index,
          finalUrl: rawUrl,
          directHtml: "",
          jinaMarkdown: "",
          settled: null,
        };
      }

      let directHtml = "";
      let finalUrl = safeTarget.toString();
      let settled: FetchedEnrichmentPage | null = null;

      let directHeaders: Record<string, string> = {};
      try {
        const res = await fetchDirect(safeTarget.toString());
        if (res.headers) {
          const headerEntries =
            typeof (res.headers as Headers).forEach === "function"
              ? (() => {
                  const obj: Record<string, string> = {};
                  (res.headers as Headers).forEach((value, key) => {
                    obj[key.toLowerCase()] = value;
                  });
                  return obj;
                })()
              : Object.fromEntries(
                  Object.entries(res.headers as Record<string, string>).map(
                    ([key, value]) => [key.toLowerCase(), String(value)]
                  )
                );
          directHeaders = headerEntries;
        }
        if (res.status < 400 && res.bodyText) {
          directHtml = res.bodyText;
          finalUrl = res.url || finalUrl;
          const visible = stripHtmlToVisibleText(directHtml);
          if (visible.length >= 450) {
            settled = {
              text: directHtml,
              isMarkdown: false,
              url: finalUrl,
              headers: directHeaders,
            };
          }
        }
      } catch {
        // Fall through to Jina Reader JS-SPA fallback
      }

      let jinaMarkdown = "";
      if (!settled) {
        // Free JS-SPA markdown fallback via Jina Reader (works keyless at 20 RPM; optional JINA_API_KEY)
        try {
          const jinaHeaders: Record<string, string> = {
            Accept: "text/plain",
            "X-Return-Format": "markdown",
          };
          const jinaKey = process.env.JINA_API_KEY?.trim();
          if (jinaKey) {
            jinaHeaders.Authorization = `Bearer ${jinaKey}`;
          }
          const jinaRes = await fetchImpl(`https://r.jina.ai/${finalUrl}`, {
            method: "GET",
            signal: AbortSignal.timeout(4_800),
            headers: jinaHeaders,
          });
          if (jinaRes.ok) {
            const md = (await jinaRes.text()).slice(0, 120_000);
            if (md.trim().length >= 400) {
              settled = { text: md, isMarkdown: true, url: finalUrl };
            } else if (md.trim().length >= 80) {
              jinaMarkdown = md;
            }
          }
        } catch {
          // Continue to Tavily tier-3 fallback / direct HTML fallback
        }
      }

      return { index, finalUrl, directHtml, jinaMarkdown, settled };
    })
  );

  const unresolved = pending.filter(
    (page) =>
      !page.settled &&
      isEligibleForTavilyFallback(page.finalUrl) &&
      Boolean(process.env.TAVILY_API_KEY?.trim())
  );
  if (unresolved.length > 0) {
    const targetUrls = [
      ...new Set(
        unresolved
          .map((page) => page.finalUrl)
          .filter(Boolean)
          .slice(0, TAVILY_MAX_BATCH_URLS)
      ),
    ];
    const extracted = await fetchTavilyExtractBatch(targetUrls, fetchImpl);
    if (extracted.size > 0) {
      for (const page of unresolved) {
        let text = extracted.get(page.finalUrl) ?? "";
        if (!text) {
          const normalizedFinal = page.finalUrl.replace(/\/+$/, "");
          for (const [key, value] of extracted) {
            if (key.replace(/\/+$/, "") === normalizedFinal) {
              text = value;
              break;
            }
          }
        }
        if (text.trim()) {
          page.settled = {
            text,
            isMarkdown: true,
            url: page.finalUrl,
          };
        }
      }
    }
  }

  const results: Array<FetchedEnrichmentPage | null> = new Array(rawUrls.length).fill(null);
  for (const page of pending) {
    if (page.settled) {
      results[page.index] = page.settled;
    } else if (page.jinaMarkdown.trim().length >= 80) {
      results[page.index] = {
        text: page.jinaMarkdown,
        isMarkdown: true,
        url: page.finalUrl,
      };
    } else if (page.directHtml) {
      results[page.index] = {
        text: page.directHtml,
        isMarkdown: false,
        url: page.finalUrl,
      };
    }
  }
  return results;
}

export async function fetchPageWithJinaFallback(
  rawUrl: string,
  deps?: PageEnrichmentDeps
): Promise<FetchedEnrichmentPage | null> {
  const results = await fetchPagesWithJinaAndTavily([rawUrl], deps);
  return results[0] ?? null;
}

const HUB_SKIP_OUTBOUND_HOSTS = new Set([
  "w3.org",
  "schema.org",
  "googleapis.com",
  "gstatic.com",
  "fonts.googleapis.com",
  "cloudflare.com",
  "cdn.jsdelivr.net",
  "policies.google.com",
  "privacy.google.com",
]);

export async function expandLinkInBioHub(hubUrl: string): Promise<{
  socials: LeadSocials;
  websites: string[];
  emails: string[];
  bookingUrl: string | null;
  summaryText: string;
} | null> {
  if (!isLinkInBioUrl(hubUrl)) return null;
  const page = await fetchPageWithJinaFallback(hubUrl);
  if (!page || !page.text) return null;

  let hubHost = "";
  try {
    hubHost = new URL(hubUrl).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }

  const urls = new Set<string>();
  for (const m of page.text.matchAll(/href\s*=\s*["'](https?:\/\/[^"']+)["']/gi)) {
    urls.add(decodeBasicEntities(m[1]));
  }
  for (const m of page.text.matchAll(/https?:\/\/[a-zA-Z0-9._~:/?#[\]@!$&'*+,;=-]+/g)) {
    urls.add(m[0].replace(/[).,;'"\]>]+$/, ""));
  }

  let socials: LeadSocials = {};
  const websites: string[] = [];
  const seenHosts = new Set<string>();
  for (const candidate of urls) {
    const classified = classifySocialUrl(candidate);
    if (classified) {
      if (!socials[classified.key]) {
        socials = mergeLeadSocials(socials, { [classified.key]: classified.url });
      }
      continue;
    }
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") continue;
      const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
      if (
        !host ||
        host === hubHost ||
        host.endsWith(`.${hubHost}`) ||
        LINK_IN_BIO_HOSTS.has(host) ||
        HUB_SKIP_OUTBOUND_HOSTS.has(host) ||
        /(?:cdn|static|assets|img|images|fonts)\./i.test(host) ||
        /\.(?:png|jpe?g|webp|gif|svg|css|js|woff2?|ico)$/i.test(parsed.pathname)
      ) {
        continue;
      }
      if (!seenHosts.has(host)) {
        seenHosts.add(host);
        websites.push(`${parsed.origin}`);
      }
    } catch {
      // skip invalid URL
    }
  }

  const emailSet = new Set<string>();
  const addHubEmail = (raw: string) => {
    const em = raw.toLowerCase().trim();
    if (/^(?:logo|icon|img|image|brand|site)(?:hi|hello|info|contact|mail|email|support|team|admin)$/i.test(em.split("@")[0] ?? "")) {
      return;
    }
    emailSet.add(em);
  };
  for (const m of page.text.matchAll(/mailto:([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/gi)) {
    addHubEmail(m[1]);
  }
  for (const m of page.text.matchAll(/\b[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}\b/g)) {
    const em = m[0].toLowerCase();
    if (!/\.(?:png|jpg|jpeg|webp|svg|gif)$/i.test(em) && !/sentry\.io|wixpress|example\.com/i.test(em)) {
      addHubEmail(em);
    }
  }

  const bookingUrl = extractBookingUrl(page.text);
  const summaryText = page.isMarkdown
    ? page.text.replace(/\s+/g, " ").trim().slice(0, 600)
    : stripHtmlToVisibleText(page.text).slice(0, 600);

  return {
    socials,
    websites: websites.slice(0, 6),
    emails: [...emailSet].slice(0, 6),
    bookingUrl,
    summaryText,
  };
}


const NEXT_DATA_MAX_CHARS = 400_000;

export function extractNextDataArtifacts(html: string): {
  socials: LeadSocials;
  emails: string[];
  bookingUrl: string | null;
} {
  const empty = {
    socials: {} as LeadSocials,
    emails: [] as string[],
    bookingUrl: null as string | null,
  };
  if (typeof html !== "string" || !html.includes("__NEXT_DATA__")) return empty;
  const scriptMatch = html.match(
    /<script[^>]+id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (!scriptMatch?.[1]) return empty;
  const rawJson = scriptMatch[1].slice(0, NEXT_DATA_MAX_CHARS);
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return empty;
  }

  const urlSet = new Set<string>();
  const textChunks: string[] = [];
  const visited = new Set<unknown>();
  let budget = 6_000;

  const walk = (node: unknown, depth: number) => {
    if (budget <= 0 || depth > 18 || node == null) return;
    if (typeof node === "string") {
      budget -= 1;
      const trimmed = node.trim();
      if (!trimmed) return;
      if (/^https?:\/\//i.test(trimmed)) {
        urlSet.add(trimmed);
      } else {
        for (const match of trimmed.matchAll(/https?:\/\/[^\s"'<>]+/gi)) {
          urlSet.add(match[0].replace(/[.,;:)\]]+$/, ""));
        }
        if (trimmed.includes("@") && trimmed.length <= 400) {
          textChunks.push(trimmed.slice(0, 400));
        }
      }
      return;
    }
    if (typeof node !== "object") return;
    if (visited.has(node)) return;
    visited.add(node);
    if (Array.isArray(node)) {
      for (const item of node.slice(0, 200)) walk(item, depth + 1);
      return;
    }
    for (const value of Object.values(node as Record<string, unknown>)) {
      walk(value, depth + 1);
      if (budget <= 0) break;
    }
  };

  walk(parsed, 0);

  let socials: LeadSocials = {};
  let bookingUrl: string | null = null;
  for (const rawUrl of urlSet) {
    const classified = classifySocialUrl(rawUrl);
    if (classified) {
      socials = mergeLeadSocials(socials, { [classified.key]: classified.url });
      continue;
    }
    if (!bookingUrl && /cal\.com\//i.test(rawUrl)) {
      const extractedBooking = extractBookingUrl(rawUrl);
      if (extractedBooking) bookingUrl = extractedBooking;
    }
  }

  const emails = new Set<string>();
  const addEmails = (text: string) => {
    for (const found of extractEmailsFromText(text, null, "Next.js data")) {
      const email = found.email.toLowerCase();
      if (isPlaceholderOrJunkEmail(email)) continue;
      const domain = email.split("@")[1] ?? "";
      if (isMarketplaceOrPlatformDomain(domain)) continue;
      if (isLikelyPlatformOrGenericEmail(email, { sourceUrl: null })) continue;
      emails.add(email);
    }
  };
  for (const chunk of textChunks) addEmails(chunk);
  return { socials, emails: [...emails].slice(0, 6), bookingUrl };
}

export interface SiteSupplementalDocs {
  llmsTxtSummary: string | null;
  emails: DiscoveredEmail[];
  socials: LeadSocials;
  imprintUrls: string[];
}

function normalizeBaseOrigin(rawBaseUrl: string): string | null {
  try {
    const parsed = validatePublicUrlSyntax(rawBaseUrl);
    return parsed.origin;
  } catch {
    return null;
  }
}

export async function fetchSiteSupplementalDocs(
  baseUrl: string,
  options: { hasDirectEmail?: boolean; timeoutMs?: number } = {}
): Promise<SiteSupplementalDocs> {
  const origin = normalizeBaseOrigin(baseUrl);
  const empty: SiteSupplementalDocs = {
    llmsTxtSummary: null,
    emails: [],
    socials: {},
    imprintUrls: [],
  };
  if (!origin) return empty;

  const timeoutMs = Math.min(Math.max(options.timeoutMs ?? 3_000, 1_000), 3_500);
  const fetchDoc = async (
    path: string,
    accept: string
  ): Promise<{ text: string; contentType: string } | null> => {
    try {
      const res = await safeFetchPublicUrl(`${origin}${path}`, {
        timeoutMs,
        maxBytes: 96 * 1024,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; FindLeadsResearch/1.0)",
          Accept: accept,
        },
      });
      if (res.status !== 200) return null;
      const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
      if (!res.bodyText) return null;
      return { text: res.bodyText, contentType };
    } catch {
      return null;
    }
  };

  const imprintPaths = ["/imprint", "/impressum"];
  const needImprint = options.hasDirectEmail !== true;
  const [llmsDoc, imprintDocsRaw] = await Promise.all([
    fetchDoc("/llms.txt", "text/plain, text/markdown;q=0.9, */*;q=0.1"),
    needImprint
      ? Promise.all(
          imprintPaths.map(async (path) => {
            const doc = await fetchDoc(
              path,
              "text/html, text/plain;q=0.8, */*;q=0.1"
            );
            return doc ? { path, ...doc } : null;
          })
        )
      : Promise.resolve([]),
  ]);

  let llmsTxtSummary: string | null = null;
  if (
    llmsDoc &&
    (llmsDoc.contentType === "" ||
      /text\/plain|text\/markdown|text\/x-markdown/.test(llmsDoc.contentType))
  ) {
    const cleaned = llmsDoc.text
      .replace(/[#>*_`]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (cleaned.length >= 40) {
      llmsTxtSummary = cleaned.slice(0, 800);
    }
  }

  if (!needImprint) {
    return { ...empty, llmsTxtSummary };
  }

  const imprintDocs = imprintDocsRaw;

  let socials: LeadSocials = {};
  const emails = new Map<string, DiscoveredEmail>();
  const imprintUrls: string[] = [];

  for (const doc of imprintDocs) {
    if (!doc) continue;
    const docUrl = `${origin}${doc.path}`;
    imprintUrls.push(docUrl);
    const text = doc.text.slice(0, 80_000);
    socials = mergeLeadSocials(
      socials,
      extractCanonicalSocialProfiles(text, docUrl)
    );
    for (const found of extractEmailsFromText(text, docUrl, "Legal imprint")) {
      const email = found.email.toLowerCase();
      if (isPlaceholderOrJunkEmail(email)) continue;
      const domain = email.split("@")[1] ?? "";
      if (isMarketplaceOrPlatformDomain(domain)) continue;
      if (
        isLikelyPlatformOrGenericEmail(email, {
          sourceUrl: docUrl,
        })
      ) {
        continue;
      }
      if (!emails.has(email)) {
        emails.set(email, { ...found, email });
      }
    }
  }

  return {
    llmsTxtSummary,
    emails: [...emails.values()].slice(0, 4),
    socials,
    imprintUrls,
  };
}


const SHARE_OR_TRACKING_URL_RE =
  /(?:facebook\.com\/sharer(?:\/sharer)?\.php|facebook\.com\/share\.php|twitter\.com\/intent\/tweet|x\.com\/intent\/tweet|linkedin\.com\/(?:shareArticle|sharing|share)|api\.whatsapp\.com\/send|wa\.me\/|t\.me\/share|reddit\.com\/submit|pinterest\.com\/pin\/create|mailto:\?subject=|mailto:.*[?&]subject=)/i;

function stripChromeBlocks(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<aside[\s\S]*?<\/aside>/gi, " ");
}

export interface DirectoryProfileOutbound {
  socials: LeadSocials;
  websites: string[];
  emails: string[];
  bookingUrl: string | null;
  cleanedText: string;
}

export function extractDirectoryProfileOutboundLinks(
  pageContent: string,
  pageUrl: string
): DirectoryProfileOutbound {
  const empty: DirectoryProfileOutbound = {
    socials: {},
    websites: [],
    emails: [],
    bookingUrl: null,
    cleanedText: "",
  };
  if (!pageContent) return empty;

  let pageHost = "";
  try {
    pageHost = new URL(pageUrl).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return empty;
  }
  const hostParts = pageHost.split(".");
  // For subdomain directories (people.connectedpakistan.pk), brand token is the root label
  const brandToken = (hostParts.length > 2 ? hostParts[hostParts.length - 2] : hostParts[0] ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const rootBase =
    hostParts.length > 2 ? hostParts.slice(-2).join(".") : pageHost;

  const cleanedWithShareAnchors = stripChromeBlocks(pageContent).replace(
    /<a\b[^>]*href\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>[\s\S]*?<\/a>/gi,
    (match, dq: string | undefined, sq: string | undefined) => {
      const href = dq ?? sq ?? "";
      return SHARE_OR_TRACKING_URL_RE.test(href) ? " " : match;
    }
  );
  const cleaned = cleanedWithShareAnchors;
  const rawUrls = new Set<string>();
  for (const m of cleaned.matchAll(/href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
    const raw = decodeBasicEntities(m[1] ?? m[2] ?? "").trim();
    if (!raw || /^(?:javascript:|#|tel:|mailto:)/i.test(raw)) continue;
    try {
      const resolved = new URL(raw, pageUrl);
      if (resolved.protocol === "https:" || resolved.protocol === "http:") {
        rawUrls.add(resolved.toString());
      }
    } catch {
      // ignore
    }
  }
  for (const m of cleaned.matchAll(/\]\((https?:\/\/[^)\s]+)\)/gi)) {
    rawUrls.add(m[1].replace(/[.,;:]+$/, ""));
  }
  for (const m of cleaned.matchAll(/(?:^|[\s(])(https?:\/\/[^\s<>"')\]]+)/gi)) {
    rawUrls.add(m[1].replace(/[.,;:)\]]+$/, ""));
  }
  for (const m of cleaned.matchAll(/rel\s*=\s*["'](?:me|nofollow|noopener)["'][^>]*href\s*=\s*["'](https?:\/\/[^"']+)["']/gi)) {
    rawUrls.add(decodeBasicEntities(m[1]));
  }

  let socials: LeadSocials = {};
  const websites: string[] = [];
  const websiteHosts = new Set<string>();

  for (const rawUrl of rawUrls) {
    if (SHARE_OR_TRACKING_URL_RE.test(rawUrl)) continue;
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      continue;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (!host) continue;
    if (host === pageHost || host === rootBase || host.endsWith(`.${rootBase}`)) {
      continue;
    }
    // Ignore directory's own brand social handles (e.g. connectedpakistan on X/LinkedIn)
    const classified = classifySocialUrl(rawUrl);
    if (classified) {
      const handle = classified.url
        .toLowerCase()
        .replace(/^https?:\/\/(?:www\.)?/, "")
        .split("/")
        .filter(Boolean)
        .pop() ?? "";
      const handleCompact = handle.replace(/[^a-z0-9]/g, "");
      if (
        brandToken.length >= 4 &&
        (handleCompact === brandToken || handleCompact.endsWith(brandToken) || handleCompact.startsWith(brandToken))
      ) {
        continue;
      }
      if (!socials[classified.key]) {
        socials = mergeLeadSocials(socials, { [classified.key]: classified.url });
      }
      continue;
    }
    if (
      isMarketplaceOrPlatformDomain(host) ||
      isDirectorySubdomainHost(host) ||
      isLikelyDirectoryOrListingUrl(parsed.toString()) ||
      HUB_SKIP_OUTBOUND_HOSTS.has(host) ||
      /(?:cdn|static|assets|img|images|fonts)\./i.test(host) ||
      /\.(?:png|jpe?g|webp|gif|svg|css|js|woff2?|ico)$/i.test(parsed.pathname)
    ) {
      continue;
    }
    // Skip common generic directories that are not person socials
    if (/^(?:google|apple|microsoft|wikipedia|youtube|facebook|linkedin|x|twitter|instagram|tiktok)\./i.test(host)) {
      continue;
    }
    if (!websiteHosts.has(host)) {
      websiteHosts.add(host);
      websites.push(parsed.origin);
    }
  }

  const emailSet = new Set<string>();
  for (const found of extractEmailsFromText(cleaned, pageUrl, "Directory profile")) {
    const email = found.email.toLowerCase();
    if (isPlaceholderOrJunkEmail(email)) continue;
    const domain = email.split("@")[1] ?? "";
    if (isMarketplaceOrPlatformDomain(domain)) continue;
    emailSet.add(email);
  }
  for (const m of cleaned.matchAll(/mailto:([a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,})/gi)) {
    const email = m[1].toLowerCase();
    if (isPlaceholderOrJunkEmail(email)) continue;
    const domain = email.split("@")[1] ?? "";
    if (isMarketplaceOrPlatformDomain(domain)) continue;
    emailSet.add(email);
  }

  const cleanedText = stripHtmlToVisibleText(cleaned).slice(0, 2000);
  return {
    socials,
    websites: websites.slice(0, 4),
    emails: [...emailSet].slice(0, 4),
    bookingUrl: extractBookingUrl(cleaned),
    cleanedText,
  };
}
