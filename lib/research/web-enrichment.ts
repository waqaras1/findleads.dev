import { isPlausiblePersonName } from "./person-name.ts";
import type { LeadSocials } from "./types.ts";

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
  ];
  for (const key of keys) {
    const val = primary?.[key] || fallback?.[key];
    if (val) merged[key] = val;
  }
  return merged;
}
