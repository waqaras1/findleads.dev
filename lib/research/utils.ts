import type {
  DiscoveredEmail,
  LeadDossier,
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
    const subjectIdx = lines.findIndex((line) =>
      /^(?:\*\*)?Subject(?:\*\*)?:\s*(.+)$/i.test(line.trim())
    );
    if (subjectIdx >= 0 && subjectIdx <= 2) {
      const subjectMatch = lines[subjectIdx]
        .trim()
        .match(/^(?:\*\*)?Subject(?:\*\*)?:\s*(.+)$/i);
      if (subjectMatch?.[1]) {
        const rawSubject = subjectMatch[1].replace(/^\*\*|\*\*$/g, "").trim();
        const remainingBody = lines
          .filter((_, idx) => idx !== subjectIdx)
          .join("\n")
          .replace(/^\s+/, "")
          .trim();
        if (remainingBody) {
          subject = rawSubject;
          body = remainingBody;
        } else {
          // Handle single-line LLM output like "Subject: Quick question Hi Despina, ..."
          const greetingSplit = rawSubject.match(
            /^(.{3,90}?)\s+((?:Hi|Hey|Hello|Dear)\s+[A-Z][\s\S]+)$/
          );
          if (greetingSplit?.[1] && greetingSplit?.[2]) {
            subject = greetingSplit[1].trim();
            body = greetingSplit[2].trim();
          } else {
            subject = rawSubject;
            body = "";
          }
        }
      }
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
  fullName?: string | null,
  companyName?: string | null,
  companyHomepageTitle?: string | null
): string | null {
  const promptNorm = originalPrompt ? normalizeCompare(originalPrompt) : "";
  const companyNorm = companyName ? normalizeCompare(companyName) : "";
  const companyTitleNorm = companyHomepageTitle
    ? normalizeCompare(companyHomepageTitle)
    : "";
  const escapedCompany =
    companyName && companyName.trim().length >= 2
      ? companyName.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      : "";
  const startsWithCompanyRe = escapedCompany
    ? new RegExp(`^${escapedCompany}\\s*[·|–—:\\-]`, "i")
    : null;

  const isRejected = (value: string): boolean => {
    const clean = value.replace(/\s+/g, " ").trim();
    if (clean.length < 3) return true;
    if (URL_IN_HEADLINE_RE.test(clean)) return true;
    if (PROMPT_PREFIX_RE.test(clean)) return true;
    const cleanNorm = normalizeCompare(clean);
    if (promptNorm && cleanNorm === promptNorm) return true;
    if (companyNorm && cleanNorm === companyNorm) return true;
    if (companyTitleNorm && cleanNorm === companyTitleNorm) return true;
    if (startsWithCompanyRe && startsWithCompanyRe.test(clean)) return true;
    return false;
  };

  if (raw && !isRejected(raw)) {
    return raw.replace(/\s+/g, " ").trim().slice(0, 96);
  }

  // Only parse a personal site <title> if it explicitly contains the person's name
  if (siteTitle && fullName && fullName.trim().length >= 2) {
    const cleanSiteTitle = siteTitle.replace(/\s+/g, " ").trim();
    const containsPerson = normalizeCompare(cleanSiteTitle).includes(
      normalizeCompare(fullName)
    );
    if (containsPerson) {
      const escapedName = fullName
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      let parsed = cleanSiteTitle.replace(
        new RegExp(`^${escapedName}\\s*[:|–—\\s-]+`, "i"),
        ""
      );
      parsed = parsed.replace(
        new RegExp(`\\s*[:|–—-]+\\s*${escapedName}$`, "i"),
        ""
      );
      parsed = parsed.replace(/^[:|–—\s-]+|[:|–—\s-]+$/g, "").trim();
      if (parsed && !isRejected(parsed)) {
        return parsed.slice(0, 96);
      }
    }
  }

  return null;
}

export function formatEmailStatusLabel(
  status: DiscoveredEmail["status"] | "not_found"
): string {
  switch (status) {
    case "verified":
      return "Verified";
    case "public":
      return "Public Email";
    case "catch_all":
      return "Catch-All";
    case "pattern":
      return "Likely Match";
    default:
      return "Unconfirmed";
  }
}

export function extractExecutiveBriefOnly(markdown: string): string {
  const blocks = markdown.replace(/\r\n/g, "\n").trim().split(/\n{2,}/);
  const proseBlocks: string[] = [];
  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;
    if (/^\*\*key findings\*\*/i.test(trimmed)) break;
    if (trimmed.split("\n").every((line) => /^[-*]\s+/.test(line.trim()))) {
      continue;
    }
    proseBlocks.push(
      trimmed
        .replace(/\(\s*pattern\s*\)/gi, "(likely match)")
        .replace(/\(\s*catch[_ ]all\s*\)/gi, "(catch-all)")
    );
  }
  return proseBlocks.join("\n\n").trim() || markdown.trim();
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

  const trimAtCleanBoundary = (text: string, maxLen: number): string => {
    const clean = text.replace(/\s+/g, " ").trim();
    const sentenceEndMatches = [...clean.matchAll(/[.!?](?:\s|$)/g)];
    let bestSentenceEnd = -1;
    for (const m of sentenceEndMatches) {
      const endPos = (m.index ?? 0) + 1;
      if (endPos >= 40 && endPos <= maxLen) {
        bestSentenceEnd = endPos;
      }
    }
    if (bestSentenceEnd > 0) {
      return clean.slice(0, bestSentenceEnd).trim();
    }
    if (clean.length <= maxLen) {
      return clean.replace(/\s+(?:and|or|the|with|in|of|for|to|a|an|at|by)[.,;:\s]*$/i, "").trim();
    }
    const sliced = clean.slice(0, maxLen);
    const lastSpace = sliced.lastIndexOf(" ");
    let trimmed = (lastSpace > maxLen * 0.55 ? sliced.slice(0, lastSpace) : sliced)
      .replace(/[,;:\s-]+$/, "")
      .trim();
    while (/\s+(?:and|or|the|with|in|of|for|to|a|an|at|by)$/i.test(trimmed)) {
      trimmed = trimmed
        .replace(/\s+(?:and|or|the|with|in|of|for|to|a|an|at|by)$/i, "")
        .replace(/[,;:\s-]+$/, "")
        .trim();
    }
    return trimmed;
  };

  let groundingSentence = "";
  if (descLine && descLine.length >= 24) {
    const cleanDesc = trimAtCleanBoundary(descLine, 150);
    groundingSentence = ` ${cleanDesc}${/[.!?]$/.test(cleanDesc) ? "" : "."}`;
  } else if (siteTitle && siteTitle.length >= 16) {
    const cleanTitle = trimAtCleanBoundary(siteTitle, 100);
    groundingSentence = ` Their site positions around ${cleanTitle}.`;
  } else if (params.githubRepos && params.githubRepos.length > 0) {
    const repo = params.githubRepos[0];
    groundingSentence = ` Active public code includes \`${repo.name}\`${repo.description ? ` (${trimAtCleanBoundary(repo.description, 75)})` : ""}.`;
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

export interface ResearchInputPreview {
  kind:
    | "linkedin"
    | "x"
    | "github"
    | "reddit"
    | "bluesky"
    | "website"
    | "email"
    | "person"
    | "empty";
  label: string | null;
  domain: string | null;
  handle: string | null;
}

export function detectResearchInputPreview(raw: string): ResearchInputPreview {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { kind: "empty", label: null, domain: null, handle: null };
  }

  const liMatch = trimmed.match(/linkedin\.com\/in\/([a-zA-Z0-9\-_%]+)/i);
  if (liMatch?.[1]) {
    const handle = liMatch[1].replace(/\/+$/, "");
    return {
      kind: "linkedin",
      label: `in/${handle}`,
      domain: "linkedin.com",
      handle,
    };
  }

  const xUrlMatch = trimmed.match(
    /(?:x|twitter)\.com\/([a-zA-Z0-9_]{1,30})(?:\/|\?|$|\s)/i
  );
  if (
    xUrlMatch?.[1] &&
    !/^(i|intent|share|search|home|explore)$/i.test(xUrlMatch[1])
  ) {
    return {
      kind: "x",
      label: `@${xUrlMatch[1]}`,
      domain: "x.com",
      handle: xUrlMatch[1],
    };
  }

  const ghMatch = trimmed.match(
    /github\.com\/([a-zA-Z0-9-]{1,39})(?:\/|\?|$|\s)/i
  );
  if (
    ghMatch?.[1] &&
    !/^(features|pricing|issues|pulls|orgs|topics|explore)$/i.test(ghMatch[1])
  ) {
    return {
      kind: "github",
      label: `github/${ghMatch[1]}`,
      domain: "github.com",
      handle: ghMatch[1],
    };
  }

  const bskyMatch = trimmed.match(/bsky\.app\/profile\/([a-zA-Z0-9.-]+)/i);
  if (bskyMatch?.[1]) {
    return {
      kind: "bluesky",
      label: bskyMatch[1],
      domain: "bsky.app",
      handle: bskyMatch[1],
    };
  }

  const redditMatch =
    trimmed.match(/reddit\.com\/(?:u|user)\/([a-zA-Z0-9_-]{2,32})/i) ??
    trimmed.match(/(?:^|\s)u\/([a-zA-Z0-9_-]{2,32})\b/i);
  if (redditMatch?.[1]) {
    return {
      kind: "reddit",
      label: `u/${redditMatch[1]}`,
      domain: "reddit.com",
      handle: redditMatch[1],
    };
  }

  const emailMatch = trimmed.match(/\b[a-z0-9._%+-]+@([a-z0-9.-]+\.[a-z]{2,})\b/i);
  if (emailMatch?.[1]) {
    const emailDomain = emailMatch[1].toLowerCase().replace(/^www\./, "");
    return {
      kind: "email",
      label: emailDomain,
      domain: emailDomain,
      handle: null,
    };
  }

  const atMatch = trimmed.match(/(?:^|\s)@([a-zA-Z0-9_]{2,30})\b/);
  if (atMatch?.[1]) {
    return {
      kind: "x",
      label: `@${atMatch[1]}`,
      domain: "x.com",
      handle: atMatch[1],
    };
  }

  const urlMatch = trimmed.match(
    /(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})(?:\/|\?|$|\s)/i
  );
  if (urlMatch?.[1]) {
    const host = urlMatch[1].toLowerCase().replace(/^www\./, "");
    if (
      !/^(linkedin|x|twitter|github|reddit|bsky)\.(com|app)$/i.test(host)
    ) {
      return {
        kind: "website",
        label: host,
        domain: host,
        handle: null,
      };
    }
  }

  return { kind: "person", label: null, domain: null, handle: null };
}

const HASH_OR_CACHE_KEY_RE =
  /^(?:v\d+:[a-z]+:.*|[a-f0-9]{12,})$/i;

const PLACEHOLDER_IDENTITY_RE =
  /^(?:unknown|unknown company|unknown contact|unknown person|n\/a|none|null|undefined|this contact|this prospect|professional|operator)$/i;

export function isPlaceholderIdentityValue(
  raw: string | null | undefined
): boolean {
  if (!raw) return true;
  const clean = raw.replace(/\s+/g, " ").trim();
  if (!clean) return true;
  if (HASH_OR_CACHE_KEY_RE.test(clean)) return true;
  if (PLACEHOLDER_IDENTITY_RE.test(clean)) return true;
  return false;
}

export function formatSafeDossierTitle(
  dossier:
    | {
        fullName?: string | null;
        companyName?: string | null;
        companyDomain?: string | null;
        cacheKey?: string | null;
      }
    | null
    | undefined
): string {
  if (!dossier) return "Unresolved Contact";
  if (!isPlaceholderIdentityValue(dossier.fullName)) {
    return dossier.fullName!.trim();
  }
  if (!isPlaceholderIdentityValue(dossier.companyName)) {
    return dossier.companyName!.trim();
  }
  if (!isPlaceholderIdentityValue(dossier.companyDomain)) {
    return dossier.companyDomain!.trim();
  }
  const rawKey = dossier.cacheKey?.trim() ?? "";
  if (rawKey) {
    // Only allow human-readable slug keys (e.g. v3:li:jordanmazer -> jordanmazer), NEVER hashes!
    const stripped = rawKey.replace(/^v\d+:(?:li|x|gh|rd|domain):/i, "");
    if (
      stripped !== rawKey &&
      stripped.length >= 2 &&
      !HASH_OR_CACHE_KEY_RE.test(stripped) &&
      !rawKey.includes(":q:")
    ) {
      return stripped.replace(/\|/g, " · ");
    }
  }
  return "Unresolved Contact";
}

export function hasVerifiedSubstance(
  dossier: LeadDossier | null | undefined
): boolean {
  if (!dossier) return false;
  if (dossier.sources && dossier.sources.length > 0) return true;
  if (dossier.bestEmail !== null) return true;
  const socials = dossier.socials;
  if (
    socials &&
    Boolean(socials.linkedin || socials.x || socials.github || socials.website)
  ) {
    return true;
  }
  return false;
}

const UI_GREETING_RE =
  /^(?:hi|hello|hey|yo|hiya|sup|howdy|good\s+(?:morning|afternoon|evening)|thanks|thank\s+you|ok|okay|help|start|menu|what\s+can\s+you\s+do|how\s+does\s+this\s+work|who\s+are\s+you|how\s+to\s+use)[\s!?.]*$/i;

export function classifyPromptForUi(prompt: string): {
  isGreeting: boolean;
  label: string;
} {
  const clean = prompt.replace(/\s+/g, " ").trim();
  if (!clean) return { isGreeting: true, label: "New Research" };

  const preview = detectResearchInputPreview(clean);
  if (preview.label) {
    return { isGreeting: false, label: preview.label };
  }

  if (UI_GREETING_RE.test(clean)) {
    return { isGreeting: true, label: "New Research" };
  }

  const stripped = clean
    .replace(
      /^(?:tell\s+me\s+about|research|find|lookup|look\s+up|who\s+is|enrich)\s+/i,
      ""
    )
    .trim();

  const sep = stripped.match(
    /^([A-Za-z][A-Za-z'’.\-\s]{2,40}?)\s*(?:,|\||\s[-–—/]\s|\s+(?:at|from|of|@)\s+|\()\s*([A-Za-z0-9][A-Za-z0-9&.'’\-\s]{1,40})\)?$/i
  );
  if (sep?.[1] && sep?.[2]) {
    return {
      isGreeting: false,
      label: `${sep[1].trim()} · ${sep[2].trim()}`,
    };
  }

  return {
    isGreeting: false,
    label: stripped.slice(0, 44) || "New Research",
  };
}
