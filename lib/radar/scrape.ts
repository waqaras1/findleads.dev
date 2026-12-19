import { lookup } from "node:dns/promises";
import net from "node:net";

const MAX_BYTES = 450_000;
const MAX_JINA_BYTES = 60_000;
const SUBPAGE_MAX_BYTES = 80_000;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 3_500;
const SUBPAGE_TIMEOUT_MS = 2_500;
const JINA_TIMEOUT_MS = 3_000;
const SPA_FALLBACK_TIMEOUT_MS = 5_500;
const MAX_BODY_EXCERPT_CHARS = 2_400;
const MAX_SUBPAGE_EXCERPT_CHARS = 1_200;

export interface ScrapedPage {
  ok: boolean;
  url: string;
  host: string;
  title: string;
  description: string;
  headings: string[];
  bodyExcerpt: string;
  pricingExcerpt?: string;
  featuresExcerpt?: string;
  pagesAnalyzed: string[];
  usedJinaFallback: boolean;
}

export type TargetUrlValidation =
  | {
      ok: true;
      url: string;
      host: string;
      parsed: URL;
    }
  | {
      ok: false;
      message: string;
    };

const BLOCKED_HOSTNAME_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".arpa",
] as const;

const BLOCKED_EXACT_HOSTNAMES = new Set([
  "localhost",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata",
]);

function stripIpv6Brackets(hostname: string): string {
  return hostname.startsWith("[") && hostname.endsWith("]")
    ? hostname.slice(1, -1)
    : hostname;
}

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (!Number.isInteger(n) || n < 0 || n > 255) return null;
    nums.push(n);
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = stripIpv6Brackets(rawIp.trim().toLowerCase());
  const ipVersion = net.isIP(ip);
  if (ipVersion === 4) {
    const octets = parseIpv4Octets(ip);
    if (!octets) return true;
    const [a, b] = octets;

    // 0.0.0.0/8 (this network)
    if (a === 0) return true;
    // 10.0.0.0/8 (RFC1918)
    if (a === 10) return true;
    // 100.64.0.0/10 (CGNAT)
    if (a === 100 && b >= 64 && b <= 127) return true;
    // 127.0.0.0/8 (loopback)
    if (a === 127) return true;
    // 169.254.0.0/16 (link-local & cloud metadata 169.254.169.254)
    if (a === 169 && b === 254) return true;
    // 172.16.0.0/12 (RFC1918)
    if (a === 172 && b >= 16 && b <= 31) return true;
    // 192.0.0.0/24 & 192.0.2.0/24
    if (a === 192 && b === 0) return true;
    // 192.168.0.0/16 (RFC1918)
    if (a === 192 && b === 168) return true;
    // 198.18.0.0/15 (benchmarking)
    if (a === 198 && (b === 18 || b === 19)) return true;
    // 224.0.0.0/4 multicast and 240.0.0.0/4 reserved
    if (a >= 224) return true;

    return false;
  }

  if (ipVersion === 6) {
    if (ip === "::" || ip === "::1") return true;

    // Handle IPv4-mapped IPv6 like ::ffff:127.0.0.1 or ::ffff:7f00:1
    if (ip.startsWith("::ffff:")) {
      const mapped = ip.slice("::ffff:".length);
      if (net.isIPv4(mapped)) {
        return isPrivateOrReservedIp(mapped);
      }
      const hexParts = mapped.split(":");
      if (hexParts.length === 2) {
        const hi = parseInt(hexParts[0], 16);
        const lo = parseInt(hexParts[1], 16);
        if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
          const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
          return isPrivateOrReservedIp(ipv4);
        }
      }
    }

    const firstHextet = ip.split(":")[0] || "0";
    const firstVal = parseInt(firstHextet, 16);
    if (!Number.isNaN(firstVal)) {
      // fc00::/7 (Unique Local Addresses)
      if ((firstVal & 0xfe00) === 0xfc00) return true;
      // fe80::/10 (Link-Local)
      if ((firstVal & 0xffc0) === 0xfe80) return true;
      // ff00::/8 (Multicast)
      if ((firstVal & 0xff00) === 0xff00) return true;
    }

    return false;
  }

  return false;
}

export function isBlockedSsrfHost(rawHostname: string): boolean {
  const host = stripIpv6Brackets(rawHostname.trim().toLowerCase()).replace(/\.+$/, "");
  if (!host) return true;
  if (BLOCKED_EXACT_HOSTNAMES.has(host)) return true;
  if (BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
    return true;
  }

  if (net.isIP(host) !== 0) {
    return isPrivateOrReservedIp(host);
  }

  // Reject single-label hostnames or numeric/hex/octal IP encodings
  if (!host.includes(".")) return true;
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return true;

  const tld = host.split(".").pop() ?? "";
  if (!/^[a-z]{2,}$/i.test(tld)) return true;

  return false;
}

export function validateTargetUrl(rawUrl: string): TargetUrlValidation {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, message: "Enter a product URL or domain to scan." };
  }

  if (/\s/.test(trimmed)) {
    return { ok: false, message: "Product URL cannot contain spaces." };
  }

  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, message: "Invalid product URL." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      ok: false,
      message: "Only http:// and https:// URLs are supported.",
    };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, message: "URLs with embedded credentials are not allowed." };
  }

  if (isBlockedSsrfHost(parsed.hostname)) {
    return {
      ok: false,
      message: "Local, private, and internal addresses cannot be scanned.",
    };
  }

  const cleanHost = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const cleanPath =
    parsed.pathname === "/" && !parsed.search
      ? ""
      : `${parsed.pathname}${parsed.search}`;

  return {
    ok: true,
    url: `${parsed.protocol}//${parsed.hostname.toLowerCase()}${cleanPath}`,
    host: cleanHost,
    parsed,
  };
}

async function hasBlockedDnsResolution(hostname: string): Promise<boolean> {
  const stripped = stripIpv6Brackets(hostname);
  if (net.isIP(stripped) !== 0) {
    return isPrivateOrReservedIp(stripped);
  }

  try {
    const records = await lookup(stripped, { all: true });
    return records.some((record) => isPrivateOrReservedIp(record.address));
  } catch {
    return false;
  }
}

export function decodeHtmlEntities(input: string): string {
  const named: Record<string, string> = {
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
    "&apos;": "'",
    "&nbsp;": " ",
    "&ndash;": "-",
    "&mdash;": "-",
    "&rsquo;": "'",
    "&lsquo;": "'",
    "&rdquo;": '"',
    "&ldquo;": '"',
  };

  return input
    .replace(
      /&(amp|lt|gt|quot|#39|apos|nbsp|ndash|mdash|rsquo|lsquo|rdquo|ldquo);/gi,
      (match) => named[match.toLowerCase()] ?? match
    )
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    });
}

function collapseWhitespace(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

function stripTags(html: string): string {
  return collapseWhitespace(decodeHtmlEntities(html.replace(/<[^>]+>/g, " ")));
}

function extractMetaContent(html: string, attrName: string, attrVal: string): string {
  const escapedVal = attrVal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patternA = new RegExp(
    `<meta[^>]*\\b${attrName}\\s*=\\s*["']${escapedVal}["'][^>]*\\bcontent\\s*=\\s*["']([^"']*)["'][^>]*>`,
    "i"
  );
  const patternB = new RegExp(
    `<meta[^>]*\\bcontent\\s*=\\s*["']([^"']*)["'][^>]*\\b${attrName}\\s*=\\s*["']${escapedVal}["'][^>]*>`,
    "i"
  );
  const match = html.match(patternA) ?? html.match(patternB);
  return match?.[1] ? collapseWhitespace(decodeHtmlEntities(match[1])) : "";
}

function extractHtmlSummary(
  html: string,
  fallbackTitle: string
): Pick<ScrapedPage, "title" | "description" | "headings" | "bodyExcerpt"> {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const ogTitle = extractMetaContent(html, "property", "og:title");
  const rawTitle = titleMatch?.[1] ? stripTags(titleMatch[1]) : "";
  const title = (rawTitle || ogTitle || fallbackTitle).slice(0, 180);

  const metaDescription =
    extractMetaContent(html, "name", "description") ||
    extractMetaContent(html, "property", "og:description");

  const headings: string[] = [];
  const headingRe = /<h[12][^>]*>([\s\S]*?)<\/h[12]>/gi;
  let headingMatch: RegExpExecArray | null;
  while ((headingMatch = headingRe.exec(html)) !== null && headings.length < 6) {
    const clean = stripTags(headingMatch[1]);
    if (clean && !headings.includes(clean)) {
      headings.push(clean.slice(0, 140));
    }
  }

  const withoutNoise = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, " ");

  const bodyExcerpt = stripTags(withoutNoise).slice(0, MAX_BODY_EXCERPT_CHARS);

  return {
    title,
    description: metaDescription.slice(0, 320),
    headings,
    bodyExcerpt,
  };
}

async function readBoundedText(
  response: Response,
  maxBytes = MAX_BYTES
): Promise<string> {
  if (!response.body) {
    return (await response.text()).slice(0, maxBytes);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        await reader.cancel();
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } catch {
    // Return what was read before stream interruption
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder("utf-8", { fatal: false }).decode(combined);
}

function extractJinaSummary(rawText: string): {
  title: string;
  bodyExcerpt: string;
} {
  const titleMatch = rawText.match(/^Title:\s*(.+)$/im);
  const title = titleMatch?.[1] ? collapseWhitespace(titleMatch[1]).slice(0, 180) : "";

  const markdownIdx = rawText.search(/Markdown Content:/i);
  const contentSection =
    markdownIdx !== -1
      ? rawText.slice(markdownIdx + "Markdown Content:".length)
      : rawText;

  const cleaned = collapseWhitespace(
    contentSection
      .replace(/^Title:.*$/gim, " ")
      .replace(/^URL Source:.*$/gim, " ")
      .replace(/^Published Time:.*$/gim, " ")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[#*_`>|~]+/g, " ")
  ).slice(0, MAX_BODY_EXCERPT_CHARS);

  return { title, bodyExcerpt: cleaned };
}

async function fetchJinaReaderFallback(
  targetUrl: string
): Promise<{ title: string; bodyExcerpt: string } | null> {
  const jinaKey = process.env.JINA_API_KEY?.trim();
  const headers: Record<string, string> = {
    Accept: "text/plain",
  };
  if (jinaKey) {
    headers.Authorization = `Bearer ${jinaKey}`;
  }

  try {
    const response = await fetch(`https://r.jina.ai/${targetUrl}`, {
      method: "GET",
      signal: AbortSignal.timeout(JINA_TIMEOUT_MS),
      headers,
    });
    if (!response.ok) return null;

    const rawText = await readBoundedText(response, MAX_JINA_BYTES);
    if (!rawText.trim()) return null;

    const summary = extractJinaSummary(rawText);
    if (summary.bodyExcerpt.length < 120) return null;
    return summary;
  } catch {
    return null;
  }
}

async function fetchTavilyExtractFallback(
  targetUrl: string
): Promise<{ title: string; bodyExcerpt: string } | null> {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey) return null;

  try {
    const response = await fetch("https://api.tavily.com/extract", {
      method: "POST",
      signal: AbortSignal.timeout(SPA_FALLBACK_TIMEOUT_MS),
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        urls: [targetUrl],
        extract_depth: "basic",
        format: "markdown",
      }),
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      results?: Array<{
        title?: string;
        raw_content?: string;
        content?: string;
      }>;
    };
    const first = payload.results?.[0];
    if (!first) return null;

    const rawText =
      typeof first.raw_content === "string"
        ? first.raw_content
        : typeof first.content === "string"
          ? first.content
          : "";
    if (!rawText.trim()) return null;

    const summary = extractJinaSummary(rawText);
    const title =
      typeof first.title === "string" && first.title.trim()
        ? collapseWhitespace(first.title).slice(0, 180)
        : summary.title;

    if (summary.bodyExcerpt.length < 120) return null;
    return { title, bodyExcerpt: summary.bodyExcerpt };
  } catch {
    return null;
  }
}

async function fetchExaContentsFallback(
  targetUrl: string
): Promise<{ title: string; bodyExcerpt: string } | null> {
  const apiKey = process.env.EXA_API_KEY?.trim();
  if (!apiKey) return null;

  try {
    const response = await fetch("https://api.exa.ai/contents", {
      method: "POST",
      signal: AbortSignal.timeout(SPA_FALLBACK_TIMEOUT_MS),
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        urls: [targetUrl],
        text: { maxCharacters: 4000 },
      }),
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      results?: Array<{
        title?: string;
        text?: string;
      }>;
    };
    const first = payload.results?.[0];
    if (!first || typeof first.text !== "string") return null;

    const cleaned = collapseWhitespace(first.text).slice(0, MAX_BODY_EXCERPT_CHARS);
    if (cleaned.length < 120) return null;

    const title =
      typeof first.title === "string" && first.title.trim()
        ? collapseWhitespace(first.title).slice(0, 180)
        : "";
    return { title, bodyExcerpt: cleaned };
  } catch {
    return null;
  }
}

interface FetchedHtmlPage {
  ok: boolean;
  url: string;
  html: string;
}

const HIGH_SIGNAL_PATH_PATTERNS: Array<{ kind: "pricing" | "features"; re: RegExp; priority: number }> = [
  { kind: "pricing", re: /^\/(?:pricing|plans?)(?:\/|$)/i, priority: 1 },
  { kind: "features", re: /^\/(?:features?|product)(?:\/|$)/i, priority: 2 },
  { kind: "features", re: /^\/about(?:\/|$)/i, priority: 3 },
];

const ASSET_EXTENSION_RE =
  /\.(?:png|jpe?g|gif|svg|webp|ico|pdf|zip|css|js|mjs|xml|json|txt|woff2?)$/i;

interface DiscoveredSubpage {
  kind: "pricing" | "features";
  path: string;
  validated: Extract<TargetUrlValidation, { ok: true }>;
}

function discoverCandidateSubpages(
  html: string,
  baseUrl: string,
  baseHost: string
): DiscoveredSubpage[] {
  const candidates: Array<DiscoveredSubpage & { priority: number }> = [];
  const seenPaths = new Set<string>();
  const hrefRe = /<a\b[^>]*\bhref\s*=\s*["']([^"'#]+)(?:#[^"']*)?["']/gi;
  let match: RegExpExecArray | null;

  while ((match = hrefRe.exec(html)) !== null) {
    const rawHref = match[1]?.trim();
    if (!rawHref || /^(?:mailto:|tel:|javascript:)/i.test(rawHref)) continue;

    let resolved: URL;
    try {
      resolved = new URL(rawHref, baseUrl);
    } catch {
      continue;
    }

    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") continue;
    const normalizedHost = resolved.hostname.toLowerCase().replace(/^www\./, "");
    if (normalizedHost !== baseHost) continue;

    const pathname = resolved.pathname.replace(/\/+$/, "") || "/";
    if (pathname === "/" || ASSET_EXTENSION_RE.test(pathname)) continue;
    if (seenPaths.has(pathname)) continue;

    const signal = HIGH_SIGNAL_PATH_PATTERNS.find((entry) =>
      entry.re.test(pathname)
    );
    if (!signal) continue;

    const check = validateTargetUrl(resolved.toString());
    if (!check.ok) continue;

    seenPaths.add(pathname);
    candidates.push({
      kind: signal.kind,
      path: pathname,
      validated: check,
      priority: signal.priority,
    });
  }

  candidates.sort((a, b) => a.priority - b.priority);
  return candidates.slice(0, 2).map(({ kind, path, validated }) => ({
    kind,
    path,
    validated,
  }));
}

async function fetchValidatedHtml(
  validated: Extract<TargetUrlValidation, { ok: true }>,
  options: { maxBytes: number; timeoutMs: number; maxRedirects: number }
): Promise<FetchedHtmlPage> {
  let currentUrl = validated.url;
  let currentParsed = validated.parsed;

  try {
    for (let hop = 0; hop <= options.maxRedirects; hop += 1) {
      if (await hasBlockedDnsResolution(currentParsed.hostname)) {
        return { ok: false, url: currentUrl, html: "" };
      }

      const response = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(options.timeoutMs),
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; FindLeadsBot/1.0; +https://findleads.dev)",
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location || hop === options.maxRedirects) {
          return { ok: false, url: currentUrl, html: "" };
        }
        const nextResolved = new URL(location, currentUrl);
        const nextCheck = validateTargetUrl(nextResolved.toString());
        if (!nextCheck.ok) {
          return { ok: false, url: currentUrl, html: "" };
        }
        currentUrl = nextCheck.url;
        currentParsed = nextCheck.parsed;
        continue;
      }

      if (!response.ok) {
        return { ok: false, url: currentUrl, html: "" };
      }

      const contentType = response.headers.get("content-type") ?? "";
      if (
        contentType &&
        !contentType.includes("text/html") &&
        !contentType.includes("application/xhtml+xml") &&
        !contentType.includes("text/plain")
      ) {
        return { ok: false, url: currentUrl, html: "" };
      }

      const html = await readBoundedText(response, options.maxBytes);
      if (!html.trim()) {
        return { ok: false, url: currentUrl, html: "" };
      }

      return { ok: true, url: currentUrl, html };
    }
  } catch {
    return { ok: false, url: currentUrl, html: "" };
  }

  return { ok: false, url: currentUrl, html: "" };
}

async function scrapeDirectHtml(
  validated: Extract<TargetUrlValidation, { ok: true }>
): Promise<{ page: ScrapedPage; rawHtml: string }> {
  const emptyResult: ScrapedPage = {
    ok: false,
    url: validated.url,
    host: validated.host,
    title: validated.host,
    description: "",
    headings: [],
    bodyExcerpt: "",
    pagesAnalyzed: ["/"],
    usedJinaFallback: false,
  };

  const fetched = await fetchValidatedHtml(validated, {
    maxBytes: MAX_BYTES,
    timeoutMs: FETCH_TIMEOUT_MS,
    maxRedirects: MAX_REDIRECTS,
  });

  if (!fetched.ok) {
    return { page: emptyResult, rawHtml: "" };
  }

  const extracted = extractHtmlSummary(fetched.html, validated.host);
  return {
    page: {
      ok: true,
      url: fetched.url,
      host: validated.host,
      ...extracted,
      pagesAnalyzed: ["/"],
      usedJinaFallback: false,
    },
    rawHtml: fetched.html,
  };
}

function hasSubstantiveBodyText(page: ScrapedPage): boolean {
  const body = page.bodyExcerpt.trim();
  if (body.length < 400) return false;
  // Reject pages whose visible body is mostly a repeat of title/meta boilerplate.
  const metaOnly = `${page.title} ${page.description}`.trim().toLowerCase();
  const bodyLower = body.toLowerCase();
  if (metaOnly.length > 0 && bodyLower.startsWith(metaOnly)) {
    return body.length - metaOnly.length >= 400;
  }
  return true;
}

export async function scrapeProductPage(rawUrl: string): Promise<ScrapedPage> {
  const validated = validateTargetUrl(rawUrl);
  if (!validated.ok) {
    throw new Error(validated.message);
  }

  const { page: directResult, rawHtml } = await scrapeDirectHtml(validated);

  if (directResult.ok && hasSubstantiveBodyText(directResult)) {
    const subpages = rawHtml
      ? discoverCandidateSubpages(rawHtml, directResult.url, directResult.host)
      : [];

    if (subpages.length === 0) {
      return directResult;
    }

    const subResults = await Promise.allSettled(
      subpages.map(async (sub) => {
        const fetchedSub = await fetchValidatedHtml(sub.validated, {
          maxBytes: SUBPAGE_MAX_BYTES,
          timeoutMs: SUBPAGE_TIMEOUT_MS,
          maxRedirects: 2,
        });
        if (!fetchedSub.ok) return null;
        const summary = extractHtmlSummary(fetchedSub.html, directResult.host);
        const excerpt = summary.bodyExcerpt.slice(0, MAX_SUBPAGE_EXCERPT_CHARS);
        if (excerpt.length < 80) return null;
        return { kind: sub.kind, path: sub.path, excerpt };
      })
    );

    const pagesAnalyzed = ["/"];
    let pricingExcerpt: string | undefined;
    let featuresExcerpt: string | undefined;

    for (const outcome of subResults) {
      if (outcome.status !== "fulfilled" || !outcome.value) continue;
      pagesAnalyzed.push(outcome.value.path);
      if (outcome.value.kind === "pricing" && !pricingExcerpt) {
        pricingExcerpt = outcome.value.excerpt;
      } else if (!featuresExcerpt) {
        featuresExcerpt = outcome.value.excerpt;
      }
    }

    return {
      ...directResult,
      pricingExcerpt,
      featuresExcerpt,
      pagesAnalyzed,
    };
  }

  const jina = await fetchJinaReaderFallback(directResult.url);
  let bestPage: ScrapedPage = directResult;

  if (jina && jina.bodyExcerpt.length > directResult.bodyExcerpt.length) {
    const betterTitle =
      directResult.title && directResult.title !== validated.host
        ? directResult.title
        : jina.title || directResult.title;

    bestPage = {
      ok: true,
      url: directResult.url,
      host: directResult.host,
      title: betterTitle,
      description: directResult.description || jina.bodyExcerpt.slice(0, 240),
      headings:
        directResult.headings.length > 0
          ? directResult.headings
          : [jina.title].filter(Boolean),
      bodyExcerpt: jina.bodyExcerpt,
      pagesAnalyzed: ["/"],
      usedJinaFallback: true,
    };
  }

  if (bestPage.bodyExcerpt.length < 400) {
    const spaExtract = process.env.TAVILY_API_KEY?.trim()
      ? await fetchTavilyExtractFallback(bestPage.url)
      : process.env.EXA_API_KEY?.trim()
        ? await fetchExaContentsFallback(bestPage.url)
        : null;

    if (spaExtract && spaExtract.bodyExcerpt.length > bestPage.bodyExcerpt.length) {
      const betterTitle =
        bestPage.title && bestPage.title !== validated.host
          ? bestPage.title
          : spaExtract.title || bestPage.title;

      bestPage = {
        ok: true,
        url: bestPage.url,
        host: bestPage.host,
        title: betterTitle,
        description:
          bestPage.description || spaExtract.bodyExcerpt.slice(0, 240),
        headings: bestPage.headings,
        bodyExcerpt: spaExtract.bodyExcerpt,
        pagesAnalyzed: ["/"],
        usedJinaFallback: true,
      };
    }
  }

  return bestPage;
}
