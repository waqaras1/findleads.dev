import { lookup } from "node:dns/promises";
import net from "node:net";

const MAX_BYTES = 450_000;
const MAX_JINA_BYTES = 60_000;
const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 3_500;
const JINA_TIMEOUT_MS = 3_000;
const MAX_BODY_EXCERPT_CHARS = 2_400;

export interface ScrapedPage {
  ok: boolean;
  url: string;
  host: string;
  title: string;
  description: string;
  headings: string[];
  bodyExcerpt: string;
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

async function scrapeDirectHtml(
  validated: Extract<TargetUrlValidation, { ok: true }>
): Promise<ScrapedPage> {
  const emptyResult: ScrapedPage = {
    ok: false,
    url: validated.url,
    host: validated.host,
    title: validated.host,
    description: "",
    headings: [],
    bodyExcerpt: "",
    usedJinaFallback: false,
  };

  let currentUrl = validated.url;
  let currentParsed = validated.parsed;

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      if (await hasBlockedDnsResolution(currentParsed.hostname)) {
        return emptyResult;
      }

      const response = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; FindLeadsBot/1.0; +https://findleads.dev)",
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location || hop === MAX_REDIRECTS) {
          return emptyResult;
        }
        const nextResolved = new URL(location, currentUrl);
        const nextCheck = validateTargetUrl(nextResolved.toString());
        if (!nextCheck.ok) {
          return emptyResult;
        }
        currentUrl = nextCheck.url;
        currentParsed = nextCheck.parsed;
        continue;
      }

      if (!response.ok) {
        return emptyResult;
      }

      const contentType = response.headers.get("content-type") ?? "";
      if (
        contentType &&
        !contentType.includes("text/html") &&
        !contentType.includes("application/xhtml+xml") &&
        !contentType.includes("text/plain")
      ) {
        return emptyResult;
      }

      const html = await readBoundedText(response, MAX_BYTES);
      if (!html.trim()) {
        return emptyResult;
      }

      const extracted = extractHtmlSummary(html, validated.host);
      return {
        ok: true,
        url: currentUrl,
        host: validated.host,
        ...extracted,
        usedJinaFallback: false,
      };
    }
  } catch {
    return emptyResult;
  }

  return emptyResult;
}

export async function scrapeProductPage(rawUrl: string): Promise<ScrapedPage> {
  const validated = validateTargetUrl(rawUrl);
  if (!validated.ok) {
    throw new Error(validated.message);
  }

  const directResult = await scrapeDirectHtml(validated);
  if (directResult.ok && directResult.bodyExcerpt.length >= 300) {
    return directResult;
  }

  const jina = await fetchJinaReaderFallback(directResult.url);
  if (!jina || jina.bodyExcerpt.length <= directResult.bodyExcerpt.length) {
    return directResult;
  }

  const betterTitle =
    directResult.title && directResult.title !== validated.host
      ? directResult.title
      : jina.title || directResult.title;

  return {
    ok: true,
    url: directResult.url,
    host: directResult.host,
    title: betterTitle,
    description: directResult.description || jina.bodyExcerpt.slice(0, 240),
    headings: directResult.headings,
    bodyExcerpt: jina.bodyExcerpt,
    usedJinaFallback: true,
  };
}
