import type { OutreachDraftPayload } from "./types.ts";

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
