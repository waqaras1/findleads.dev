import type {
  DiscoveredEmail,
  LeadSocials,
  OutreachDraftPayload,
} from "./types.ts";

const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "yahoo.com",
  "icloud.com",
  "me.com",
  "proton.me",
  "protonmail.com",
  "hey.com",
  "fastmail.com",
]);

export function isFreeEmailDomain(email: string | null | undefined): boolean {
  if (!email) return false;
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  return FREE_EMAIL_DOMAINS.has(domain);
}

export function buildStructuredOutreachDraft(
  channel: OutreachDraftPayload["channel"],
  rawText: string
): OutreachDraftPayload {
  const clean = rawText.replace(/\r\n/g, "\n").trim();
  let subject: string | null = null;
  let body = clean;

  if (channel === "cold_email") {
    const lines = clean.split("\n");
    const firstLine = lines[0]?.trim() ?? "";
    const subjectMatch = firstLine.match(/^Subject:\s*(.+)$/i);
    if (subjectMatch?.[1]) {
      subject = subjectMatch[1].trim();
      body = lines.slice(1).join("\n").trim();
    }
  }

  const wordSource = body || clean;
  const words = wordSource.split(/\s+/).filter(Boolean);

  return {
    channel,
    subject,
    body: body || clean,
    wordCount: words.length,
    charCount: (body || clean).length,
  };
}

export function looksLikeNewResearchTarget(rawInput: string): boolean {
  const trimmed = rawInput.trim();
  if (!trimmed) return false;
  if (/https?:\/\/|linkedin\.com\/in\/|github\.com\/|(?:x|twitter)\.com\//i.test(trimmed)) {
    return true;
  }
  if (/(?:^|\s)@[a-zA-Z0-9_]{2,30}\b/.test(trimmed)) {
    return true;
  }
  if (/^(?:research|find|lookup|look up|enrich)\s+/i.test(trimmed)) {
    return true;
  }
  if (/^[A-Za-z][A-Za-z.'-]+(?:\s+[A-Za-z][A-Za-z.'-]+){1,3}\s+at\s+[A-Za-z0-9][A-Za-z0-9.-]+/i.test(trimmed)) {
    return true;
  }
  return false;
}

const PROMPT_PREFIX_RE =
  /^(?:tell me about|find\s+|research\s+|who is\s+|look up\s+|lookup\s+|get email|check\s+)/i;

const URL_IN_HEADLINE_RE =
  /(?:https?:\/\/|www\.|linkedin\.com\/|x\.com\/|twitter\.com\/)/i;

function normalizeCompare(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, " ").trim();
}

export function extractTitleFromSiteSnapshot(
  snapshot: string | null | undefined
): string | null {
  if (!snapshot) return null;
  const line = snapshot
    .split("\n")
    .find((entry) => entry.startsWith("Title:"));
  if (!line) return null;
  const value = line.replace(/^Title:\s*/i, "").trim();
  return value || null;
}

export function sanitizeLeadHeadline(
  raw?: string | null,
  originalPrompt?: string | null,
  siteTitle?: string | null,
  fullName?: string | null
): string | null {
  const promptNorm = originalPrompt ? normalizeCompare(originalPrompt) : "";

  const isRejected = (value: string): boolean => {
    const clean = value.replace(/\s+/g, " ").trim();
    if (clean.length < 3) return true;
    if (URL_IN_HEADLINE_RE.test(clean)) return true;
    if (PROMPT_PREFIX_RE.test(clean)) return true;
    if (promptNorm && normalizeCompare(clean) === promptNorm) return true;
    return false;
  };

  if (raw && !isRejected(raw)) {
    return raw.replace(/\s+/g, " ").trim().slice(0, 96);
  }

  if (siteTitle) {
    let parsed = siteTitle.replace(/\s+/g, " ").trim();
    if (fullName && fullName.trim().length >= 2) {
      const escapedName = fullName
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      parsed = parsed.replace(
        new RegExp(`^${escapedName}\\s*[:|–—\\s-]+`, "i"),
        ""
      );
      parsed = parsed.replace(
        new RegExp(`\\s*[:|–—-]+\\s*${escapedName}$`, "i"),
        ""
      );
    }
    parsed = parsed.replace(/^[:|–—\s-]+|[:|–—\s-]+$/g, "").trim();
    if (parsed && !isRejected(parsed)) {
      return parsed.slice(0, 96);
    }
  }

  return null;
}

export function buildDeterministicBriefMarkdown(params: {
  fullName: string | null;
  headline: string | null;
  companyName: string | null;
  companyDomain: string | null;
  bestEmail: DiscoveredEmail | null;
  emailCount: number;
  socials: LeadSocials;
  websiteSnapshot?: string | null;
  githubRepos?: Array<{ name: string; description: string | null }>;
}): string {
  const subject = params.fullName || params.companyName || params.companyDomain || "This contact";
  const roleLabel = params.headline || "Operator";
  const orgLabel = params.companyDomain || params.companyName || null;

  const siteTitle = extractTitleFromSiteSnapshot(params.websiteSnapshot);
  const descLine = params.websiteSnapshot
    ?.split("\n")
    .find((entry) => entry.startsWith("Description:"))
    ?.replace(/^Description:\s*/i, "")
    .trim();

  const introCore = orgLabel
    ? `**${subject}** is a **${roleLabel}** operating at **${orgLabel}**.`
    : `**${subject}** is a **${roleLabel}**.`;

  const trimAtWordBoundary = (text: string, maxLen: number): string => {
    const clean = text.replace(/\s+/g, " ").trim();
    if (clean.length <= maxLen) return clean;
    const sliced = clean.slice(0, maxLen);
    const lastSpace = sliced.lastIndexOf(" ");
    return (lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced)
      .replace(/[,;:\s-]+$/, "")
      .trim();
  };

  let groundingSentence = "";
  if (descLine && descLine.length >= 24) {
    const cleanDesc = trimAtWordBoundary(descLine, 140);
    groundingSentence = ` ${cleanDesc}${cleanDesc.endsWith(".") ? "" : "."}`;
  } else if (siteTitle && siteTitle.length >= 16) {
    const cleanTitle = trimAtWordBoundary(siteTitle, 100);
    groundingSentence = ` Their site positions around ${cleanTitle}.`;
  } else if (params.githubRepos && params.githubRepos.length > 0) {
    const repo = params.githubRepos[0];
    groundingSentence = ` Active public code includes \`${repo.name}\`${repo.description ? ` (${trimAtWordBoundary(repo.description, 75)})` : ""}.`;
  }

  const alternateCount = Math.max(0, params.emailCount - 1);
  const socialLabels: string[] = [];
  if (params.socials.linkedin) socialLabels.push("LinkedIn");
  if (params.socials.x) socialLabels.push("X");
  if (params.socials.github) socialLabels.push("GitHub");
  if (params.socials.instagram) socialLabels.push("Instagram");
  if (params.socials.facebook) socialLabels.push("Facebook");
  if (params.socials.website) socialLabels.push("Website");

  const primaryContactLine = params.bestEmail
    ? `- **Primary contact:** \`${params.bestEmail.email}\` (${params.bestEmail.status.replace("_", " ")})${
        alternateCount > 0
          ? ` — ${alternateCount} alternate ${alternateCount === 1 ? "address" : "addresses"} found`
          : socialLabels.includes("LinkedIn")
            ? " — LinkedIn available as backup channel"
            : ""
      }`
    : `- **Primary contact:** No verified email surfaced yet — ${
        socialLabels.length > 0
          ? `reach out directly via ${socialLabels.slice(0, 2).join(" or ")}`
          : "verify domain contact routes before outbound"
      }`;

  const presenceLine =
    socialLabels.length > 0
      ? `- **Active presence:** ${socialLabels.join(", ")}${
          params.githubRepos && params.githubRepos.length > 0
            ? ` (notable repo: \`${params.githubRepos[0].name}\`)`
            : ""
        }`
      : "- **Active presence:** Limited public social footprint surfaced in this pass";

  const positioningLine = params.headline
    ? `- **Positioning angle:** Anchor your opener to their focus on ${params.headline.slice(0, 90)}${orgLabel ? ` at ${orgLabel}` : ""}`
    : orgLabel
      ? `- **Positioning angle:** Reference a concrete detail from ${orgLabel} rather than sending a generic intro`
      : "- **Positioning angle:** Lead with one specific observation tied to their recent public work";

  return [
    `${introCore}${groundingSentence}`,
    "",
    "**Key Findings**",
    primaryContactLine,
    presenceLine,
    positioningLine,
  ].join("\n");
}
