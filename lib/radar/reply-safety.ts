import type {
  Platform,
  ReplySafetyCheck,
  ReplyTone,
} from "@/lib/radar/types";

export interface ToneOptionMeta {
  id: ReplyTone;
  label: string;
  description: string;
  proOnly: boolean;
}

export const TONE_OPTIONS: readonly ToneOptionMeta[] = [
  {
    id: "helpful_peer",
    label: "Helpful Peer",
    description: "Practical advice first with one casual mention.",
    proOnly: false,
  },
  {
    id: "founder_story",
    label: "Founder Story",
    description: "Transparent founder disclosure tied to their pain.",
    proOnly: true,
  },
  {
    id: "soft_mention",
    label: "Soft Mention",
    description: "Neutral comparison alongside 2-3 alternatives.",
    proOnly: true,
  },
];

const AI_CLICHE_PHRASES = [
  "game-changer",
  "game changer",
  "revolutionize",
  "supercharge",
  "skyrocket",
  "delve into",
  "look no further",
  "check out our amazing",
  "seamless solution",
] as const;

const COLD_PITCH_OPENERS = [
  /^try\s+/i,
  /^buy\s+/i,
  /^sign up\b/i,
  /^use my\b/i,
  /^we built\b/i,
] as const;

export function stripEmojisAndDingbats(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\u2600-\u27BF\uFE0F]/gu, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function checkNoCliches(text: string): ReplySafetyCheck {
  const lower = text.toLowerCase();
  const matchedPhrase = AI_CLICHE_PHRASES.find((phrase) =>
    lower.includes(phrase)
  );
  const exclamationCount = (text.match(/!/g) ?? []).length;

  if (matchedPhrase) {
    return {
      id: "no_cliches",
      label: "No AI clichés",
      passed: false,
      detail: `Remove hype phrase "${matchedPhrase}" so moderators do not flag it.`,
    };
  }

  if (exclamationCount >= 3) {
    return {
      id: "no_cliches",
      label: "No AI clichés",
      passed: false,
      detail: `Reduce exclamation marks (${exclamationCount} used; keep under 3).`,
    };
  }

  return {
    id: "no_cliches",
    label: "No AI clichés",
    passed: true,
    detail: "Natural tone without promotional buzzwords.",
  };
}

function checkLinkSafe(text: string): ReplySafetyCheck {
  const trimmed = text.trim();
  if (/\butm_[a-z0-9_]*=?/i.test(trimmed)) {
    return {
      id: "link_safe",
      label: "Link-safe",
      passed: false,
      detail: "Remove utm_ tracking parameters before posting.",
    };
  }

  if (/\bbit\.ly\b/i.test(trimmed)) {
    return {
      id: "link_safe",
      label: "Link-safe",
      passed: false,
      detail: "Avoid shortened bit.ly links that trigger anti-spam filters.",
    };
  }

  if (/^.{0,34}https?:\/\//i.test(trimmed)) {
    return {
      id: "link_safe",
      label: "Link-safe",
      passed: false,
      detail: "Do not drop a URL inside the first 35 characters.",
    };
  }

  return {
    id: "link_safe",
    label: "Link-safe",
    passed: true,
    detail: "No tracking links or upfront URL drops.",
  };
}

function checkLengthFit(
  platform: Platform,
  wordCount: number,
  charCount: number
): ReplySafetyCheck {
  if (platform === "x") {
    const passed = charCount >= 40 && charCount <= 280;
    return {
      id: "length_fit",
      label: "Length fit",
      passed,
      detail: passed
        ? `${charCount}/280 chars fits X reply limit.`
        : charCount < 40
          ? `${charCount} chars is too brief for context (min 40).`
          : `${charCount}/280 chars exceeds the X reply cap.`,
    };
  }

  const maxWords = platform === "linkedin" ? 140 : 165;
  const passed = wordCount >= 20 && wordCount <= maxWords;
  return {
    id: "length_fit",
    label: "Length fit",
    passed,
    detail: passed
      ? `${wordCount} words fits ${platform === "hn" ? "HN" : platform === "reddit" ? "Reddit" : "LinkedIn"} norms.`
      : wordCount < 20
        ? `${wordCount} words is too short to add real context (min 20).`
        : `${wordCount} words exceeds ${maxWords}-word limit.`,
  };
}

function checkValueFirst(text: string): ReplySafetyCheck {
  const trimmed = text.trim();
  if (!trimmed) {
    return {
      id: "value_first",
      label: "Value-first",
      passed: false,
      detail: "Draft is empty.",
    };
  }

  const firstSentence = (trimmed.split(/[.!?\n]/)[0] ?? "")
    .slice(0, 100)
    .trim();

  const opensWithPitch = COLD_PITCH_OPENERS.some((pattern) =>
    pattern.test(firstSentence)
  );

  if (opensWithPitch) {
    return {
      id: "value_first",
      label: "Value-first",
      passed: false,
      detail: "Engage the buyer's problem or give honest context before pitching.",
    };
  }

  return {
    id: "value_first",
    label: "Value-first",
    passed: true,
    detail: "Opens with problem context before mentioning any tool.",
  };
}

export function evaluateReplySafety(
  text: string,
  platform: Platform,
  productName: string
): {
  passed: boolean;
  checks: ReplySafetyCheck[];
  wordCount: number;
  charCount: number;
} {
  void productName;
  const trimmed = text.trim();
  const wordCount = countWords(trimmed);
  const charCount = trimmed.length;

  const checks: ReplySafetyCheck[] = [
    checkNoCliches(trimmed),
    checkLinkSafe(trimmed),
    checkLengthFit(platform, wordCount, charCount),
    checkValueFirst(trimmed),
  ];

  return {
    passed: checks.every((check) => check.passed),
    checks,
    wordCount,
    charCount,
  };
}
