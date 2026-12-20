import type { LeadSocials } from "./types.ts";
import {
  extractEmailsFromText,
  isPlaceholderOrJunkEmail,
} from "./email-waterfall.ts";
import {
  isLikelyPlatformOrGenericEmail,
  isMarketplaceOrPlatformDomain,
} from "./utils.ts";
import { classifySocialUrl, mergeLeadSocials } from "./web-enrichment.ts";

const HN_TIMEOUT_MS = 2_500;
const NPM_TIMEOUT_MS = 3_000;
const PYPI_TIMEOUT_MS = 3_000;

export interface DeepOsintLeadContext {
  cleanFullName?: string | null;
  personalDomain?: string | null;
  employerName?: string | null;
  githubHandle?: string | null;
  knownSocialUrls?: string[];
  explicitHackerNews?: boolean;
  isDeveloperLead?: boolean;
}

export interface HackerNewsProfile {
  handle: string;
  karma: number;
  aboutText: string;
  emails: string[];
  websiteUrl: string | null;
  socials: LeadSocials;
}

export interface OssPackage {
  registry: "npm" | "pypi";
  name: string;
  description?: string;
  url: string;
}

function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#x2F;/gi, "/")
    .replace(/&#x3A;/gi, ":")
    .replace(/&#x40;/gi, "@")
    .replace(/&mdash;/gi, "-")
    .replace(/&ndash;/gi, "-");
}

function cleanHtmlToText(raw: string): string {
  return decodeHtmlEntities(
    raw
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(?:p|div|li|h[1-6])>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractUrlsFromText(text: string): string[] {
  const urls = new Set<string>();
  for (const match of text.matchAll(/https?:\/\/[^\s<>"')\]]+/gi)) {
    const cleaned = match[0].replace(/[.,;:]+$/, "");
    if (cleaned) urls.add(cleaned);
  }
  return [...urls];
}

function extractWebsiteFromText(text: string, socials: LeadSocials): string | null {
  for (const url of extractUrlsFromText(text)) {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      continue;
    }
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (
      !host ||
      isMarketplaceOrPlatformDomain(host) ||
      /(?:ycombinator\.com|hn\.algolia\.com)$/i.test(host)
    ) {
      continue;
    }
    const classified = classifySocialUrl(url);
    if (classified) continue;
    if (
      socials.website &&
      socials.website.toLowerCase() === url.toLowerCase()
    ) {
      continue;
    }
    return url;
  }
  return null;
}

export function parseHackerNewsProfileAbout(about: string): {
  aboutText: string;
  emails: string[];
  websiteUrl: string | null;
  socials: LeadSocials;
} {
  const raw = typeof about === "string" ? about : "";
  const aboutText = cleanHtmlToText(raw);
  let socials: LeadSocials = {};
  for (const url of extractUrlsFromText(raw)) {
    const classified = classifySocialUrl(url);
    if (classified) {
      socials = mergeLeadSocials(socials, { [classified.key]: classified.url });
    }
  }
  const websiteUrl =
    extractWebsiteFromText(aboutText, socials) ??
    extractWebsiteFromText(raw, socials);
  if (websiteUrl) {
    socials = mergeLeadSocials(socials, { website: websiteUrl });
  }
  const emails = new Set<string>();
  const isAcceptableEmail = (email: string): boolean => {
    if (isPlaceholderOrJunkEmail(email)) return false;
    const domain = email.split("@")[1] ?? "";
    if (isMarketplaceOrPlatformDomain(domain)) return false;
    return true;
  };
  for (const found of extractEmailsFromText(
    `${aboutText} ${raw}`,
    "https://news.ycombinator.com/",
    "Hacker News profile"
  )) {
    if (isAcceptableEmail(found.email)) emails.add(found.email);
  }
  for (const match of `${aboutText} ${raw}`.matchAll(
    /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi
  )) {
    const candidate = match[0].toLowerCase();
    if (isAcceptableEmail(candidate)) emails.add(candidate);
  }
  return { aboutText, emails: [...emails], websiteUrl, socials };
}

function extractHandlesFromKnownUrls(urls: string[]): string[] {
  const handles = new Set<string>();
  for (const raw of urls) {
    try {
      const parsed = new URL(raw);
      const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
      const parts = parsed.pathname.split("/").filter(Boolean);
      if (host === "github.com" && parts[0]) handles.add(parts[0].toLowerCase());
      if ((host === "x.com" || host === "twitter.com") && parts[0]) {
        handles.add(parts[0].replace(/^@/, "").toLowerCase());
      }
      if (host === "linkedin.com" && parts[0] === "in" && parts[1]) {
        handles.add(parts[1].toLowerCase());
      }
    } catch {
      // ignore invalid URL
    }
  }
  return [...handles].filter((h) => h.length >= 3);
}

export function isHackerNewsProfileVerified(
  aboutText: string,
  handle: string,
  context: DeepOsintLeadContext = {}
): boolean {
  if (context.explicitHackerNews) return true;
  const hay = (aboutText ?? "").toLowerCase();
  if (!hay.trim()) return false;

  const nameTokens = (context.cleanFullName ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 3);
  if (
    nameTokens.length >= 2 &&
    nameTokens.every((tok) => hay.includes(tok))
  ) {
    return true;
  }

  const domain = (context.personalDomain ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/?#]/)[0];
  if (domain && domain.includes(".") && hay.includes(domain)) return true;

  const employerTokens = (context.employerName ?? "")
    .toLowerCase()
    .replace(/\b(?:inc|llc|ltd|corp|corporation|co|company|the|of|and)\b/g, " ")
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 3);
  if (
    employerTokens.length > 0 &&
    (hay.includes(employerTokens.join(" ")) ||
      (employerTokens[0] && employerTokens[0].length >= 4 && hay.includes(employerTokens[0])))
  ) {
    return true;
  }

  const handles = new Set(extractHandlesFromKnownUrls(context.knownSocialUrls ?? []));
  if (context.githubHandle && context.githubHandle.trim().length >= 3) {
    handles.add(context.githubHandle.trim().toLowerCase());
  }
  for (const candidate of handles) {
    if (candidate.length >= 3 && hay.includes(candidate)) return true;
  }

  return false;
}

export async function fetchHackerNewsProfile(
  rawHandle: string,
  context: DeepOsintLeadContext = {}
): Promise<HackerNewsProfile | null> {
  const handle = rawHandle.trim().replace(/^@/, "");
  if (!handle || !/^[A-Za-z0-9_-]{1,40}$/.test(handle)) return null;

  try {
    const response = await fetch(
      `https://hacker-news.firebaseio.com/v0/user/${encodeURIComponent(handle)}.json`,
      {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(HN_TIMEOUT_MS),
      }
    );
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      id?: string;
      about?: string | null;
      karma?: number;
    } | null;
    if (!payload || typeof payload !== "object") return null;

    const aboutRaw = typeof payload.about === "string" ? payload.about : "";
    if (!isHackerNewsProfileVerified(aboutRaw, handle, context)) return null;
    const parsed = parseHackerNewsProfileAbout(aboutRaw);

    return {
      handle: typeof payload.id === "string" && payload.id.trim() ? payload.id.trim() : handle,
      karma:
        typeof payload.karma === "number" && Number.isFinite(payload.karma)
          ? Math.round(payload.karma)
          : 0,
      aboutText: parsed.aboutText,
      emails: parsed.emails,
      websiteUrl: parsed.websiteUrl,
      socials: parsed.socials,
    };
  } catch {
    return null;
  }
}

function normalizeNameCompact(raw: string | null | undefined): string {
  return (raw ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function namesMatch(
  candidate: string | null | undefined,
  target: string | null | undefined
): boolean {
  const candTokens = normalizeNameCompact(candidate)
    .length
    ? (candidate ?? "")
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((t) => t.length >= 2)
    : [];
  const targetTokens = (target ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  if (candTokens.length === 0 || targetTokens.length === 0) return false;
  const candSet = new Set(candTokens);
  const matched = targetTokens.filter((tok) => candSet.has(tok)).length;
  return matched === targetTokens.length || (targetTokens.length >= 2 && matched >= 2);
}

function isNoreplyEmail(email: string): boolean {
  return /(?:^|@)(?:noreply|no-reply|donotreply|do-not-reply)/i.test(email) ||
    /\.noreply\./i.test(email);
}

export function extractVerifiedNpmMaintainerInfo(
  payload: unknown,
  githubHandle: string,
  leadContext: DeepOsintLeadContext = {}
): { emails: string[]; packages: OssPackage[] } {
  const handle = githubHandle.trim().replace(/^@/, "").toLowerCase();
  const empty = { emails: [] as string[], packages: [] as OssPackage[] };
  if (!handle) return empty;

  const objects =
    payload && typeof payload === "object"
      ? (payload as { objects?: unknown }).objects
      : null;
  if (!Array.isArray(objects)) return empty;

  const emails = new Set<string>();
  const packages: OssPackage[] = [];

  for (const entry of objects) {
    if (!entry || typeof entry !== "object") continue;
    const root = entry as Record<string, unknown>;
    const pkg =
      root.package && typeof root.package === "object"
        ? (root.package as Record<string, unknown>)
        : root;
    const name = typeof pkg.name === "string" ? pkg.name.trim() : "";
    if (!name) continue;

    const maintainersRaw = Array.isArray(pkg.maintainers) ? pkg.maintainers : [];
    const publisher =
      pkg.publisher && typeof pkg.publisher === "object"
        ? (pkg.publisher as Record<string, unknown>)
        : null;
    const candidates: Array<{ username?: string; email?: string }> = [];
    for (const m of maintainersRaw) {
      if (!m || typeof m !== "object") continue;
      const item = m as Record<string, unknown>;
      candidates.push({
        username: typeof item.username === "string" ? item.username : undefined,
        email: typeof item.email === "string" ? item.email : undefined,
      });
    }
    if (publisher) {
      const pubUsername =
        typeof publisher.username === "string" ? publisher.username : undefined;
      const pubEmail =
        typeof publisher.email === "string" ? publisher.email : undefined;
      if (
        !candidates.some(
          (c) =>
            c.username &&
            pubUsername &&
            c.username.toLowerCase() === pubUsername.toLowerCase()
        )
      ) {
        candidates.push({ username: pubUsername, email: pubEmail });
      }
    }

    const matchingMaintainers = candidates.filter(
      (candidate) => candidate.username?.trim().toLowerCase() === handle
    );
    if (matchingMaintainers.length === 0) continue;

    const links =
      pkg.links && typeof pkg.links === "object"
        ? (pkg.links as Record<string, unknown>)
        : {};
    const repository =
      typeof links.repository === "string" ? links.repository.toLowerCase() : "";
    const repoMatches = repository.includes(`github.com/${handle}/`) ||
      repository.replace(/\.git$/, "").endsWith(`github.com/${handle}`);
    const author =
      pkg.author && typeof pkg.author === "object"
        ? (pkg.author as Record<string, unknown>)
        : null;
    const authorName =
      typeof author?.name === "string" ? author.name : null;
    const authorMatches = namesMatch(authorName, leadContext.cleanFullName);

    if (!repoMatches && !authorMatches) continue;

    for (const maintainer of matchingMaintainers) {
      const email = maintainer.email?.trim().toLowerCase() ?? "";
      if (
        email &&
        email.includes("@") &&
        !isPlaceholderOrJunkEmail(email) &&
        !isNoreplyEmail(email)
      ) {
        emails.add(email);
      }
    }
    if (authorMatches && typeof author?.email === "string") {
      const email = author.email.trim().toLowerCase();
      if (
        email.includes("@") &&
        !isPlaceholderOrJunkEmail(email) &&
        !isNoreplyEmail(email)
      ) {
        emails.add(email);
      }
    }

    const npmUrl =
      typeof links.npm === "string" && links.npm.trim()
        ? links.npm.trim()
        : `https://www.npmjs.com/package/${encodeURIComponent(name)}`;
    if (!packages.some((p) => p.name === name)) {
      packages.push({
        registry: "npm",
        name,
        ...(typeof pkg.description === "string" && pkg.description.trim()
          ? { description: pkg.description.trim().slice(0, 140) }
          : {}),
        url: npmUrl,
      });
    }
    if (packages.length >= 3) break;
  }

  return { emails: [...emails], packages: packages.slice(0, 3) };
}

export async function discoverNpmMaintainerInfo(
  githubHandle: string,
  leadContext: DeepOsintLeadContext = {}
): Promise<{ emails: string[]; packages: OssPackage[] }> {
  const handle = githubHandle.trim().replace(/^@/, "");
  if (!handle || !leadContext.isDeveloperLead) {
    return { emails: [], packages: [] };
  }
  try {
    const response = await fetch(
      `https://registry.npmjs.org/-/v1/search?text=maintainer:${encodeURIComponent(
        handle
      )}&size=5`,
      {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(NPM_TIMEOUT_MS),
      }
    );
    if (!response.ok) return { emails: [], packages: [] };
    const payload = (await response.json()) as unknown;
    return extractVerifiedNpmMaintainerInfo(payload, handle, leadContext);
  } catch {
    return { emails: [], packages: [] };
  }
}

export function parseRfc5322Email(raw: string): {
  name: string | null;
  email: string | null;
} {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return { name: null, email: null };

  const angleMatch = trimmed.match(/^(.*?)\s*<\s*([^<>\s@]+@[^<>\s]+)\s*>$/);
  if (angleMatch) {
    const name = angleMatch[1]
      .trim()
      .replace(/^["']|["']$/g, "")
      .trim();
    return {
      name: name || null,
      email: angleMatch[2].trim().toLowerCase(),
    };
  }
  const plainMatch = trimmed.match(/^([^<>\s@]+@[^<>\s]+)$/);
  if (plainMatch) {
    return { name: null, email: plainMatch[1].trim().toLowerCase() };
  }
  return { name: null, email: null };
}

export function extractPypiPackageNamesFromUrls(urls: string[]): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const raw of urls) {
    if (!raw) continue;
    for (const match of raw.matchAll(/pypi\.org\/project\/([a-zA-Z0-9._-]+)/gi)) {
      let name = match[1];
      try {
        name = decodeURIComponent(name);
      } catch {
        // keep raw segment
      }
      const clean = name.trim();
      const key = clean.toLowerCase();
      if (!clean || seen.has(key)) continue;
      seen.add(key);
      names.push(clean);
    }
  }
  return names;
}

export async function fetchPypiPackageOwner(
  packageName: string,
  context: DeepOsintLeadContext = {}
): Promise<{ emails: string[]; package: OssPackage } | null> {
  const name = packageName.trim();
  if (!name || !/^[a-zA-Z0-9._-]{1,120}$/.test(name)) return null;

  try {
    const response = await fetch(
      `https://pypi.org/pypi/${encodeURIComponent(name)}/json`,
      {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(PYPI_TIMEOUT_MS),
      }
    );
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      info?: {
        name?: string;
        summary?: string;
        author?: string;
        author_email?: string;
        maintainer?: string;
        maintainer_email?: string;
        home_page?: string;
        project_urls?: Record<string, string>;
      };
    };
    const info = payload.info;
    if (!info) return null;

    const projectUrls = Object.values(info.project_urls ?? {}).filter(
      (value): value is string => typeof value === "string"
    );
    const allUrls = [...projectUrls, info.home_page ?? ""].filter(Boolean);
    const githubHandle = context.githubHandle?.trim().toLowerCase() ?? "";
    const repoMatches =
      Boolean(githubHandle) &&
      allUrls.some((url) => {
        const lower = url.toLowerCase();
        return (
          lower.includes(`github.com/${githubHandle}/`) ||
          lower.replace(/\.git$/, "").endsWith(`github.com/${githubHandle}`)
        );
      });
    const emailCandidates: Array<{ raw: string; name: string | null }> = [];
    for (const rawField of [info.author_email, info.maintainer_email]) {
      if (typeof rawField !== "string" || !rawField.trim()) continue;
      const segments = rawField.includes(">")
        ? rawField.split(/,(?![^<]*>)/)
        : [rawField];
      for (const segment of segments) {
        const parsed = parseRfc5322Email(segment);
        if (parsed.email) {
          emailCandidates.push({ raw: parsed.email, name: parsed.name });
        }
      }
    }
    const authorNameMatches =
      namesMatch(info.author, context.cleanFullName) ||
      namesMatch(info.maintainer, context.cleanFullName) ||
      emailCandidates.some((candidate) =>
        namesMatch(candidate.name, context.cleanFullName)
      );
    if (!repoMatches && !authorNameMatches) return null;

    const verifiedEmails: string[] = [];
    for (const candidate of emailCandidates) {
      if (
        isPlaceholderOrJunkEmail(candidate.raw) ||
        isNoreplyEmail(candidate.raw) ||
        isLikelyPlatformOrGenericEmail(candidate.raw, {
          employerName: context.employerName ?? null,
        })
      ) {
        continue;
      }
      const domain = candidate.raw.split("@")[1] ?? "";
      if (isMarketplaceOrPlatformDomain(domain)) continue;
      if (!verifiedEmails.includes(candidate.raw)) verifiedEmails.push(candidate.raw);
    }

    if (verifiedEmails.length === 0) return null;

    const resolvedName =
      typeof info.name === "string" && info.name.trim() ? info.name.trim() : name;
    return {
      emails: verifiedEmails,
      package: {
        registry: "pypi",
        name: resolvedName,
        ...(typeof info.summary === "string" && info.summary.trim()
          ? { description: info.summary.trim().slice(0, 140) }
          : {}),
        url: `https://pypi.org/project/${encodeURIComponent(resolvedName)}/`,
      },
    };
  } catch {
    return null;
  }
}
