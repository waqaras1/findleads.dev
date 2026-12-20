import crypto from "node:crypto";
import type { LeadSocials } from "./types.ts";
import { isPlaceholderOrJunkEmail } from "./email-waterfall.ts";
import { classifySocialUrl, mergeLeadSocials } from "./web-enrichment.ts";

const GRAVATAR_TIMEOUT_MS = 2_500;
const GRAVATAR_MAX_EMAILS_PER_RUN = 2;

export interface GravatarVerifiedAccount {
  service?: string;
  url?: string;
  username?: string;
  rel?: string;
}

export interface GravatarProfile {
  hash: string;
  displayName: string;
  avatarUrl: string | null;
  profileUrl: string | null;
  jobTitle: string | null;
  company: string | null;
  location: string | null;
  bio: string | null;
  verifiedAccounts: GravatarVerifiedAccount[];
  links: string[];
}

export interface GravatarEnrichmentResult {
  email: string;
  avatarUrl: string | null;
  displayName: string | null;
  jobTitle: string | null;
  company: string | null;
  location: string | null;
  bio: string | null;
  verifiedSocials: LeadSocials;
  websiteUrl: string | null;
}

export function hashEmailSha256(email: string): string {
  return crypto
    .createHash("sha256")
    .update(email.trim().toLowerCase())
    .digest("hex");
}

function cleanString(value: unknown): string | null {
  return typeof value === "string" && value.trim()
    ? value.replace(/\s+/g, " ").trim()
    : null;
}

function normalizeHeadersFromLinks(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const urls: string[] = [];
  for (const entry of raw) {
    if (typeof entry === "string" && entry.trim()) {
      urls.push(entry.trim());
    } else if (entry && typeof entry === "object") {
      const url = (entry as { url?: unknown }).url;
      if (typeof url === "string" && url.trim()) urls.push(url.trim());
    }
  }
  return urls;
}

function normalizeVerifiedAccounts(raw: unknown): GravatarVerifiedAccount[] {
  if (!Array.isArray(raw)) return [];
  const out: GravatarVerifiedAccount[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    out.push({
      service: cleanString(item.service) ?? undefined,
      url: cleanString(item.url) ?? undefined,
      username: cleanString(item.username) ?? undefined,
      rel: cleanString(item.rel) ?? undefined,
    });
  }
  return out;
}

export async function fetchGravatarProfile(
  email: string
): Promise<GravatarProfile | null> {
  const trimmed = email.trim().toLowerCase();
  if (!trimmed || !trimmed.includes("@") || isPlaceholderOrJunkEmail(trimmed)) {
    return null;
  }
  const hash = hashEmailSha256(trimmed);
  const apiKey = process.env.GRAVATAR_API_KEY?.trim();
  const headers: Record<string, string> = {
    Accept: "application/json",
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  try {
    const response = await fetch(`https://api.gravatar.com/v3/profiles/${hash}`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(GRAVATAR_TIMEOUT_MS),
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as Record<string, unknown>;
    const displayName = cleanString(payload.display_name) ?? "";
    if (!displayName && !cleanString(payload.avatar_url)) return null;

    return {
      hash,
      displayName,
      avatarUrl: cleanString(payload.avatar_url),
      profileUrl: cleanString(payload.profile_url),
      jobTitle: cleanString(payload.job_title),
      company: cleanString(payload.company),
      location: cleanString(payload.location),
      bio: cleanString(payload.about_me),
      verifiedAccounts: normalizeVerifiedAccounts(payload.verified_accounts),
      links: normalizeHeadersFromLinks(payload.links),
    };
  } catch {
    return null;
  }
}

function normalizeNameTokens(name: string | null | undefined): string[] {
  return (name ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s'’-]/g, " ")
    .split(/[\s'’-]+/)
    .map((tok) => tok.trim())
    .filter((tok) => tok.length >= 2);
}

function normalizeComparableUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const path = parsed.pathname.replace(/\/+$/, "").toLowerCase();
    return `${host}${path}`;
  } catch {
    return null;
  }
}

function extractSocialHandle(normalizedUrl: string): string | null {
  const parts = normalizedUrl.split("/").filter(Boolean);
  if (parts.length < 2) return null;
  const host = parts[0];
  if (
    host === "github.com" ||
    host === "linkedin.com" ||
    host === "x.com" ||
    host === "twitter.com"
  ) {
    const last = parts[parts.length - 1];
    return last ? last.replace(/^@/, "") : null;
  }
  return null;
}

export function isGravatarMatchForLead(
  profile: Pick<GravatarProfile, "displayName" | "verifiedAccounts">,
  leadName: string | null | undefined,
  knownSocialUrls: string[] = []
): boolean {
  const leadTokens = normalizeNameTokens(leadName);
  const profileTokens = normalizeNameTokens(profile.displayName);

  if (leadTokens.length > 0 && profileTokens.length > 0) {
    const profileSet = new Set(profileTokens);
    const matched = leadTokens.filter((tok) => profileSet.has(tok)).length;
    if (matched === leadTokens.length) return true;
    if (leadTokens.length >= 2 && matched >= 2) return true;
  }

  const knownNormalized = new Set<string>();
  const knownHandles = new Set<string>();
  for (const url of knownSocialUrls) {
    const norm = normalizeComparableUrl(url);
    if (!norm) continue;
    knownNormalized.add(norm);
    const handle = extractSocialHandle(norm);
    if (handle && handle.length >= 3) knownHandles.add(handle);
  }

  for (const account of profile.verifiedAccounts ?? []) {
    if (!account.url) continue;
    const norm = normalizeComparableUrl(account.url);
    if (!norm) continue;
    if (knownNormalized.has(norm)) return true;
    const handle = extractSocialHandle(norm);
    if (handle && handle.length >= 3 && knownHandles.has(handle)) return true;
    if (
      account.username &&
      account.username.trim().length >= 3 &&
      knownHandles.has(account.username.trim().toLowerCase())
    ) {
      return true;
    }
  }

  return false;
}

function buildVerifiedSocials(
  profile: GravatarProfile
): { socials: LeadSocials; websiteUrl: string | null } {
  let socials: LeadSocials = {};
  for (const account of profile.verifiedAccounts) {
    if (!account.url) continue;
    const classified = classifySocialUrl(account.url);
    if (classified) {
      socials = mergeLeadSocials(socials, { [classified.key]: classified.url });
    }
  }
  const websiteCandidate =
    profile.links.find((url) => {
      if (!/^https?:\/\//i.test(url)) return false;
      const classified = classifySocialUrl(url);
      return !classified;
    }) ?? null;
  if (websiteCandidate) {
    socials = mergeLeadSocials(socials, { website: websiteCandidate });
  }
  return { socials, websiteUrl: websiteCandidate };
}

export async function enrichFromGravatar(
  candidateEmails: string[],
  leadName: string,
  knownSocialUrls: string[]
): Promise<GravatarEnrichmentResult | null> {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of candidateEmails) {
    const clean = raw.trim().toLowerCase();
    if (!clean || !clean.includes("@") || seen.has(clean)) continue;
    if (isPlaceholderOrJunkEmail(clean)) continue;
    seen.add(clean);
    unique.push(clean);
    if (unique.length >= GRAVATAR_MAX_EMAILS_PER_RUN) break;
  }
  if (unique.length === 0) return null;

  const profiles = await Promise.all(
    unique.map(async (email) => ({
      email,
      profile: await fetchGravatarProfile(email),
    }))
  );

  for (const { email, profile } of profiles) {
    if (!profile) continue;
    if (!isGravatarMatchForLead(profile, leadName, knownSocialUrls)) continue;
    const { socials, websiteUrl } = buildVerifiedSocials(profile);
    return {
      email,
      avatarUrl: profile.avatarUrl,
      displayName: profile.displayName || null,
      jobTitle: profile.jobTitle,
      company: profile.company,
      location: profile.location,
      bio: profile.bio,
      verifiedSocials: socials,
      websiteUrl,
    };
  }

  return null;
}
