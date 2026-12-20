import { resolveMx } from "node:dns/promises";
import { isPlausiblePersonName, splitFullName } from "./person-name.ts";
import { safeFetchPublicUrl, validatePublicUrlSyntax } from "./safe-fetch.ts";
import type { DiscoveredEmail } from "./types.ts";
import {
  canonicalEmailDedupeKey,
  isLikelyPlatformOrGenericEmail,
  isMarketplaceOrPlatformDomain,
  shouldAllowCorporateEmailGuessing,
} from "./utils.ts";

const FETCH_TIMEOUT_MS = 5_500;
const MAX_BYTES = 256 * 1024;
const USER_AGENT = "Mozilla/5.0 (compatible; FindLeadsResearch/1.0)";

const CONTACT_PATHS = [
  "/contact",
  "/contact-us",
  "/about",
  "/about-us",
  "/team",
  "/our-team",
  "/imprint",
  "/privacy",
];

export const GENERIC_ROLE_LOCAL_PARTS = new Set([
  "info",
  "contact",
  "hello",
  "office",
  "admin",
  "support",
  "sales",
  "service",
  "services",
  "team",
  "help",
  "billing",
  "enquiries",
  "enquiry",
  "mail",
  "leads",
  "marketing",
  "hr",
  "jobs",
  "careers",
  "accounting",
  "accounts",
  "webmaster",
  "press",
  "media",
  "security",
  "privacy",
  "legal",
  "start",
  "hi",
  "hey",
  "founders",
  "growth",
  "partners",
]);

const DUMMY_EMAIL_DOMAINS = new Set([
  "email.com",
  "example.com",
  "example.org",
  "example.net",
  "domain.com",
  "yourdomain.com",
  "yoursite.com",
  "website.com",
  "company.com",
  "business.com",
  "test.com",
  "sample.com",
  "yoursite.org",
  "sentry.io",
  "wixpress.com",
  "squarespace.com",
  "wordpress.org",
  "w3.org",
  "schema.org",
  "googleapis.com",
  "mysite.com",
  "name.com",
  "users.noreply.github.com",
]);

const DUMMY_EMAIL_LOCAL_PARTS = new Set([
  "you",
  "your",
  "yourname",
  "name",
  "user",
  "username",
  "test",
  "example",
  "sample",
  "email",
  "johndoe",
  "janedoe",
  "someone",
  "noreply",
  "no-reply",
  "donotreply",
  "filler",
  "demo",
]);

const EMAIL_ASSET_NOISE = /(\.png|\.jpg|\.jpeg|\.gif|\.webp|\.svg)$/i;

export function isGenericRoleEmail(email: string): boolean {
  const atIndex = email.indexOf("@");
  if (atIndex <= 0) return false;
  const local = email.slice(0, atIndex).trim().toLowerCase();
  return GENERIC_ROLE_LOCAL_PARTS.has(local);
}

export function isPlaceholderOrJunkEmail(rawEmail: string): boolean {
  const email = rawEmail.trim().toLowerCase();
  if (!email || email.length <= 5 || email.length >= 80) return true;
  if (EMAIL_ASSET_NOISE.test(email)) return true;

  const atIndex = email.indexOf("@");
  if (atIndex <= 0 || atIndex === email.length - 1) return true;
  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);
  if (!domain.includes(".")) return true;

  if (DUMMY_EMAIL_LOCAL_PARTS.has(local)) return true;
  if (/^(?:logo|icon|img|image|brand)(?:hi|hello|info|contact|mail|email|support|team|admin)$/i.test(local)) {
    return true;
  }
  if (DUMMY_EMAIL_DOMAINS.has(domain)) return true;
  for (const blockedDomain of DUMMY_EMAIL_DOMAINS) {
    if (domain.endsWith(`.${blockedDomain}`)) return true;
  }
  if (/sentry|wixpress|noreply/i.test(email)) return true;

  return false;
}

export function decodeCloudflareEmail(hex: string): string | null {
  try {
    const cleanHex = hex.trim();
    if (cleanHex.length < 4 || cleanHex.length % 2 !== 0) return null;
    const key = parseInt(cleanHex.slice(0, 2), 16);
    if (Number.isNaN(key)) return null;
    let out = "";
    for (let i = 2; i < cleanHex.length; i += 2) {
      const code = parseInt(cleanHex.slice(i, i + 2), 16);
      if (Number.isNaN(code)) return null;
      out += String.fromCharCode(code ^ key);
    }
    return out.includes("@") ? out.toLowerCase().trim() : null;
  } catch {
    return null;
  }
}

function stripPlaceholdersAndScripts(html: string): string {
  return html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<header\b[\s\S]*?<\/header>/gi, " ")
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, " ")
    .replace(/<nav\b[\s\S]*?<\/nav>/gi, " ")
    .replace(/\b(?:aria-)?placeholder\s*=\s*(?:"[^"]*"|'[^']*')/gi, " ")
    .replace(/\balt\s*=\s*(?:"[^"]*"|'[^']*')/gi, " ");
}

function stripTagsToSpaces(input: string): string {
  return input.replace(/<[^>]+>/g, " ");
}

export function extractEmailsFromText(
  textOrHtml: string,
  sourceUrl: string | null,
  sourceLabel = "Public webpage"
): DiscoveredEmail[] {
  const found = new Map<string, DiscoveredEmail>();
  const sanitized = stripPlaceholdersAndScripts(textOrHtml);

  const add = (raw: string) => {
    const email = raw
      .toLowerCase()
      .trim()
      .replace(/^['"\\]+/, "")
      .replace(/[.,;:)>\\'"]+$/, "");
    if (isPlaceholderOrJunkEmail(email) || found.has(email)) return;
    const emailDomain = email.split("@")[1] ?? "";
    // Never attribute a directory/platform's own site footer address to a listed person.
    if (isMarketplaceOrPlatformDomain(emailDomain)) return;
    if (isLikelyPlatformOrGenericEmail(email, { sourceUrl })) return;
    found.set(email, {
      email,
      status: "public",
      source: sourceLabel,
      sourceUrl,
      isGeneric: isGenericRoleEmail(email),
    });
  };

  for (const m of sanitized.matchAll(/mailto:([^"'?\s>]+)/gi)) {
    add(m[1]);
  }

  for (const m of sanitized.matchAll(/data-cfemail=["']([0-9a-f]+)["']/gi)) {
    const decoded = decodeCloudflareEmail(m[1]);
    if (decoded) add(decoded);
  }

  const plain = stripTagsToSpaces(sanitized)
    .replace(/\s*\[\s*at\s*\]\s*/gi, "@")
    .replace(/\s*\(\s*at\s*\)\s*/gi, "@")
    .replace(/\s*\[\s*dot\s*\]\s*/gi, ".")
    .replace(/\s*\(\s*dot\s*\)\s*/gi, ".");

  for (const m of plain.matchAll(/[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}/gi)) {
    add(m[0]);
  }

  return [...found.values()];
}

function sanitizeNameToken(token: string): string {
  return token
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z]/g, "")
    .toLowerCase();
}

export function generateCorporateEmailPatterns(
  firstName: string,
  lastName: string,
  domain: string
): string[] {
  const f = sanitizeNameToken(firstName);
  const l = sanitizeNameToken(lastName);
  const cleanDomain = domain.trim().toLowerCase().replace(/^www\./, "");
  if (!f || !l || !cleanDomain || !cleanDomain.includes(".")) return [];
  const fi = f[0] ?? "";
  return [
    `${f}@${cleanDomain}`,
    `${f}.${l}@${cleanDomain}`,
    `${fi}${l}@${cleanDomain}`,
    `${f}_${l}@${cleanDomain}`,
    `${l}@${cleanDomain}`,
  ].filter(
    (email) =>
      email.length > 5 &&
      email.length < 80 &&
      !isPlaceholderOrJunkEmail(email)
  );
}

export function buildPriorityOwnerPatterns(
  priorityNames: string[],
  domain: string
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const rawName of priorityNames) {
    if (!isPlausiblePersonName(rawName)) continue;
    const split = splitFullName(rawName);
    if (!split) continue;
    for (const pattern of generateCorporateEmailPatterns(
      split.firstName,
      split.lastName,
      domain
    )) {
      if (!seen.has(pattern)) {
        seen.add(pattern);
        out.push(pattern);
      }
    }
  }
  return out;
}

export async function checkDomainMx(
  domain: string,
  resolveMxFn: typeof resolveMx = resolveMx
): Promise<boolean> {
  const cleanDomain = domain.trim().toLowerCase().replace(/^www\./, "");
  if (!cleanDomain || !cleanDomain.includes(".")) return false;

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const records = await Promise.race([
      resolveMxFn(cleanDomain),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("MX_TIMEOUT")), 3_000);
      }),
    ]);
    return Array.isArray(records) && records.length > 0;
  } catch {
    return false;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function mapMillionVerifierResult(
  rawResult: string | undefined,
  fallbackStatus: DiscoveredEmail["status"] = "pattern"
): DiscoveredEmail["status"] {
  const result = (rawResult ?? "").trim().toLowerCase();
  if (result === "ok") return "verified";
  if (result === "catch_all") return "catch_all";
  if (result === "invalid" || result === "disposable") return "invalid";
  return fallbackStatus;
}

export type MailsSoVerificationStatus =
  | "verified"
  | "catch_all"
  | "invalid"
  | "unknown";

export async function verifyEmailWithMailsSo(
  email: string,
  fetchImpl: typeof fetch = fetch
): Promise<MailsSoVerificationStatus | null> {
  const apiKey = process.env.MAILS_SO_API_KEY?.trim();
  if (!apiKey) return null;

  try {
    const url = `https://api.mails.so/v1/validate?email=${encodeURIComponent(
      email
    )}`;
    const res = await fetchImpl(url, {
      method: "GET",
      signal: AbortSignal.timeout(8_000),
      headers: {
        "x-mails-api-key": apiKey,
        Accept: "application/json",
      },
    });
    if (!res.ok) return null;

    const payload = (await res.json()) as {
      error?: unknown;
      data?: Record<string, unknown>;
    } & Record<string, unknown>;
    if (payload.error) return null;

    const data =
      payload.data && typeof payload.data === "object"
        ? payload.data
        : payload;
    const result =
      typeof data.result === "string" ? data.result.trim().toLowerCase() : "";
    const reason =
      typeof data.reason === "string" ? data.reason.trim().toLowerCase() : "";
    const isvNoCatchAll = data.isv_nocatchall;

    if (result === "deliverable" || result === "valid") {
      return "verified";
    }
    if (
      result === "undeliverable" ||
      result === "invalid" ||
      reason === "disposable" ||
      reason === "invalid_format" ||
      reason === "invalid_domain" ||
      reason === "rejected_email" ||
      reason === "invalid_smtp"
    ) {
      return "invalid";
    }
    if (reason === "catch_all" || isvNoCatchAll === false) {
      return "catch_all";
    }
    return "unknown";
  } catch {
    return null;
  }
}

export async function verifyEmailWithMillionVerifier(
  email: string,
  options?: {
    apiKey?: string;
    fetchFn?: typeof fetch;
    fallbackStatus?: DiscoveredEmail["status"];
  }
): Promise<DiscoveredEmail["status"]> {
  const apiKey = (
    options?.apiKey ?? process.env.MILLIONVERIFIER_API_KEY
  )?.trim();
  const fallback = options?.fallbackStatus ?? "pattern";
  if (!apiKey) return fallback;

  const fetchFn = options?.fetchFn ?? fetch;
  try {
    const url = `https://api.millionverifier.com/api/v3/?api=${encodeURIComponent(
      apiKey
    )}&email=${encodeURIComponent(email)}&timeout=8`;
    const res = await fetchFn(url, {
      method: "GET",
      signal: AbortSignal.timeout(8_500),
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return fallback;
    const data = (await res.json()) as { result?: string };
    return mapMillionVerifierResult(data.result, fallback);
  } catch {
    return fallback;
  }
}

export async function findEmailWithIcypeas(
  firstName: string,
  lastName: string,
  domain: string,
  options?: {
    apiKey?: string;
    fetchFn?: typeof fetch;
    pollIntervalMs?: number;
  }
): Promise<DiscoveredEmail | null> {
  const apiKey = (options?.apiKey ?? process.env.ICYPEAS_API_KEY)?.trim();
  if (!apiKey) return null;

  const fetchFn = options?.fetchFn ?? fetch;
  const pollIntervalMs = options?.pollIntervalMs ?? 1_500;
  const deadlineAt = Date.now() + 7_000;

  try {
    const startRes = await fetchFn("https://app.icypeas.com/api/email-search", {
      method: "POST",
      signal: AbortSignal.timeout(3_500),
      headers: {
        Authorization: apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        firstname: firstName,
        lastname: lastName,
        domainOrCompany: domain,
      }),
    });
    if (!startRes.ok) return null;

    const startData = (await startRes.json()) as {
      item?: { _id?: string };
      _id?: string;
    };
    const searchId = startData.item?._id ?? startData._id;
    if (!searchId) return null;

    for (let attempt = 0; attempt < 4; attempt++) {
      const remaining = deadlineAt - Date.now();
      if (remaining <= 400) break;

      await new Promise((resolve) =>
        setTimeout(resolve, Math.min(pollIntervalMs, Math.max(0, remaining - 400)))
      );

      const pollRes = await fetchFn(
        "https://app.icypeas.com/api/bulk-single-searchs/read",
        {
          method: "POST",
          signal: AbortSignal.timeout(Math.min(2_500, Math.max(500, deadlineAt - Date.now()))),
          headers: {
            Authorization: apiKey,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ id: searchId }),
        }
      );
      if (!pollRes.ok) continue;

      const pollJson = (await pollRes.json()) as {
        items?: Array<{
          status?: string;
          results?: {
            emails?: Array<{
              email?: string;
              certainty?: string;
            }>;
          };
        }>;
      };

      const firstItem = pollJson.items?.[0];
      const emails = firstItem?.results?.emails;
      if (Array.isArray(emails) && emails.length > 0) {
        const best = emails.find(
          (entry) =>
            typeof entry.email === "string" &&
            !isPlaceholderOrJunkEmail(entry.email)
        );
        if (best?.email) {
          const certainty = (best.certainty ?? "").toLowerCase();
          const status: DiscoveredEmail["status"] =
            certainty === "ultra_sure" || certainty === "very_sure"
              ? "verified"
              : "catch_all";
          return {
            email: best.email.toLowerCase().trim(),
            status,
            source: "Domain email search",
            sourceUrl: `https://${domain}`,
            isGeneric: isGenericRoleEmail(best.email),
          };
        }
      }

      if (firstItem?.status === "DEBITED" || firstItem?.status === "NOT_FOUND") {
        break;
      }
    }

    return null;
  } catch {
    return null;
  }
}

async function fetchWebsiteHtml(url: string): Promise<string | null> {
  try {
    const res = await safeFetchPublicUrl(url, {
      timeoutMs: FETCH_TIMEOUT_MS,
      maxBytes: MAX_BYTES,
      headers: { "User-Agent": USER_AGENT, Accept: "text/html" },
    });
    if (res.status < 200 || res.status >= 400 || !res.bodyText) return null;
    return res.bodyText;
  } catch {
    return null;
  }
}

function scoreEmailRank(entry: DiscoveredEmail): number {
  if (entry.status === "verified" && !entry.isGeneric) return 0;
  if (entry.status === "public" && !entry.isGeneric) return 1;
  if (entry.status === "verified" && entry.isGeneric) return 2;
  if (entry.status === "catch_all" && !entry.isGeneric) return 3;
  if (entry.status === "pattern" && !entry.isGeneric) return 4;
  if (entry.status === "public" && entry.isGeneric) return 5;
  return 6;
}

export function rankDiscoveredEmails(
  emails: DiscoveredEmail[]
): DiscoveredEmail[] {
  const deduped = new Map<string, DiscoveredEmail>();
  for (const item of emails) {
    if (item.status === "invalid") continue;
    const address = item.email.trim().toLowerCase();
    if (!address || isPlaceholderOrJunkEmail(address)) continue;
    const key = canonicalEmailDedupeKey(address);

    const existing = deduped.get(key);
    const itemRank = scoreEmailRank(item);
    if (
      !existing ||
      itemRank < scoreEmailRank(existing) ||
      // Preserve the canonical dotted/word address when both are equally ranked.
      (itemRank === scoreEmailRank(existing) && address.length > existing.email.length)
    ) {
      deduped.set(key, { ...item, email: address });
    }
  }

  const orderMap = new Map<string, number>();
  [...deduped.keys()].forEach((key, idx) => orderMap.set(key, idx));

  return [...deduped.values()].sort((a, b) => {
    const diff = scoreEmailRank(a) - scoreEmailRank(b);
    if (diff !== 0) return diff;
    return (
      (orderMap.get(canonicalEmailDedupeKey(a.email)) ?? 0) -
      (orderMap.get(canonicalEmailDedupeKey(b.email)) ?? 0)
    );
  });
}

export async function runEmailDiscoveryWaterfall(params: {
  companyDomain: string | null;
  companyName?: string | null;
  headline?: string | null;
  relationshipType?: string | null;
  knownUrls?: string[];
  allowPatternGuessing?: boolean;
  fullName: string | null;
  firstNameVariants?: string[];
  initialEmails?: DiscoveredEmail[];
  extraPageUrls?: string[];
  resolveMxFn?: typeof checkDomainMx;
  verifyEmailFn?: typeof verifyEmailWithMillionVerifier;
  icypeasFn?: typeof findEmailWithIcypeas;
}): Promise<{
  emails: DiscoveredEmail[];
  bestEmail: DiscoveredEmail | null;
  pagesScanned: number;
  hasMx: boolean;
}> {
  const collected: DiscoveredEmail[] = [...(params.initialEmails ?? [])];
  let pagesScanned = 0;

  const cleanDomain = params.companyDomain
    ?.trim()
    .toLowerCase()
    .replace(/^www\./, "") || null;

  const nameParts = splitFullName(params.fullName);
  const canGuessCorporate =
    params.allowPatternGuessing !== false &&
    Boolean(
      cleanDomain &&
        shouldAllowCorporateEmailGuessing({
          companyDomain: cleanDomain,
          companyName: params.companyName,
          headline: params.headline,
          relationshipType: params.relationshipType,
          knownUrls: params.knownUrls,
        })
    );

  const pageUrls: string[] = [];
  if (cleanDomain && canGuessCorporate && !isMarketplaceOrPlatformDomain(cleanDomain)) {
    try {
      const origin = validatePublicUrlSyntax(`https://${cleanDomain}`).origin;
      pageUrls.push(origin);
      for (const path of CONTACT_PATHS.slice(0, 4)) {
        pageUrls.push(`${origin}${path}`);
      }
      for (const extra of params.extraPageUrls ?? []) {
        if (!pageUrls.includes(extra)) pageUrls.push(extra);
      }
    } catch {
      // Invalid domain URL
    }
  } else {
    for (const extra of params.extraPageUrls ?? []) {
      if (!pageUrls.includes(extra)) pageUrls.push(extra);
    }
  }

  const checkMxFn = params.resolveMxFn ?? checkDomainMx;
  const [fetchedPages, hasMx] = await Promise.all([
    Promise.all(
      pageUrls.slice(0, 3).map(async (url) => ({
        url,
        html: await fetchWebsiteHtml(url),
      }))
    ),
    cleanDomain && canGuessCorporate ? checkMxFn(cleanDomain) : Promise.resolve(false),
  ]);

  for (const page of fetchedPages) {
    if (!page.html) continue;
    pagesScanned += 1;
    collected.push(
      ...extractEmailsFromText(page.html, page.url, "Company website")
    );
  }

  // Generate corporate patterns strictly when domain is a verified owned/employer domain + plausible person name + valid MX
  const generatedPatterns: string[] = [];
  const seenPatternSet = new Set<string>();
  if (cleanDomain && canGuessCorporate && hasMx && nameParts) {
    const primaryPatterns = generateCorporateEmailPatterns(
      nameParts.firstName,
      nameParts.lastName,
      cleanDomain
    ).filter(
      (candidate) =>
        !isLikelyPlatformOrGenericEmail(candidate, {
          employerDomain: cleanDomain,
          employerName: params.companyName ?? null,
          sourceUrl: cleanDomain ? `https://${cleanDomain}` : null,
          personName: params.fullName,
        })
    );
    const variantFirsts = (params.firstNameVariants ?? [])
      .map((v) => sanitizeNameToken(v))
      .filter((v) => v && v !== sanitizeNameToken(nameParts.firstName));

    // Order top 3 patterns cleanly so nickname variants (e.g. nicolas@domain) get tested within the 3-credit cap
    const prioritized: string[] = [];
    if (primaryPatterns[0]) prioritized.push(primaryPatterns[0]); // first@domain
    const flPattern = primaryPatterns[2]; // flast@domain
    if (variantFirsts.length > 0 && flPattern) {
      prioritized.push(flPattern);
      prioritized.push(`${variantFirsts[0]}@${cleanDomain}`);
    }
    for (const p of primaryPatterns) prioritized.push(p);
    for (const vf of variantFirsts) {
      prioritized.push(`${vf}@${cleanDomain}`);
    }
    for (const p of prioritized) {
      if (
        p.length > 5 &&
        p.length < 80 &&
        !isPlaceholderOrJunkEmail(p) &&
        !seenPatternSet.has(p)
      ) {
        seenPatternSet.add(p);
        generatedPatterns.push(p);
      }
    }
  }

  for (const pattern of generatedPatterns) {
    collected.push({
      email: pattern,
      status: "pattern",
      source: "Domain pattern (MX active)",
      sourceUrl: cleanDomain ? `https://${cleanDomain}` : null,
      isGeneric: false,
    });
  }

  let ranked = rankDiscoveredEmails(collected);
  const hasMailsSo = Boolean(process.env.MAILS_SO_API_KEY?.trim());
  const hasMillionVerifier = Boolean(
    process.env.MILLIONVERIFIER_API_KEY?.trim()
  );
  const hasVerifier = Boolean(
    params.verifyEmailFn || hasMailsSo || hasMillionVerifier
  );

  const verifySingleCandidate = async (
    email: string,
    fallbackStatus: DiscoveredEmail["status"]
  ): Promise<DiscoveredEmail["status"]> => {
    if (params.verifyEmailFn) {
      return params.verifyEmailFn(email, { fallbackStatus });
    }
    if (hasMailsSo) {
      const status = await verifyEmailWithMailsSo(email);
      if (!status || status === "unknown") return fallbackStatus;
      return status;
    }
    if (hasMillionVerifier) {
      return verifyEmailWithMillionVerifier(email, { fallbackStatus });
    }
    return fallbackStatus;
  };

  const verifyDeadlineAt = Date.now() + 6_500;

  if (hasVerifier) {
    // Optionally verify 1 publicly scraped personal email so bounced addresses get filtered out
    const personalScraped = ranked
      .filter((e) => e.status === "public" && !e.isGeneric)
      .slice(0, 1);

    for (const candidate of personalScraped) {
      if (Date.now() >= verifyDeadlineAt) break;
      candidate.status = await verifySingleCandidate(candidate.email, "public");
    }

    const alreadyVerifiedPersonal = ranked.some(
      (e) => e.status === "verified" && !e.isGeneric
    );

    if (!alreadyVerifiedPersonal) {
      const patternCandidates = ranked
        .filter((e) => e.status === "pattern" && !e.isGeneric)
        .slice(0, 3);

      for (const candidate of patternCandidates) {
        if (Date.now() >= verifyDeadlineAt) break;
        const nextStatus = await verifySingleCandidate(
          candidate.email,
          "pattern"
        );
        candidate.status = nextStatus;
        if (nextStatus === "verified" || nextStatus === "catch_all") {
          break;
        }
      }
    }

    ranked = rankDiscoveredEmails(ranked);
  }

  // Fallback to Icypeas ONLY if no verified or public personal email exists yet
  const hasPersonalHit = ranked.some(
    (e) =>
      (e.status === "verified" || e.status === "public") && !e.isGeneric
  );
  if (
    !hasPersonalHit &&
    cleanDomain &&
    hasMx &&
    nameParts &&
    Date.now() < verifyDeadlineAt - 1_000
  ) {
    const icypeasFn = params.icypeasFn ?? findEmailWithIcypeas;
    const found = await icypeasFn(
      nameParts.firstName,
      nameParts.lastName,
      cleanDomain
    );
    if (found) {
      ranked = rankDiscoveredEmails([found, ...ranked]);
    }
  }

  const bestEmail = ranked[0] ?? null;

  return {
    emails: ranked.slice(0, 12),
    bestEmail,
    pagesScanned,
    hasMx,
  };
}
