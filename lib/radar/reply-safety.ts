import {
  PLATFORM_DISPLAY_NAMES,
  type Platform,
  type ReplySafetyCheck,
  type ReplyTone,
} from "./types.ts";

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
  {
    id: "ai_citation",
    label: "AI Citation",
    description: "Direct answer format built for AI search citations.",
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

function checkNoCliches(
  text: string,
  avoidPhrases: readonly string[] = []
): ReplySafetyCheck {
  const lower = text.toLowerCase();
  const matchedPhrase = AI_CLICHE_PHRASES.find((phrase) =>
    lower.includes(phrase)
  );
  const matchedAvoid = avoidPhrases
    .map((item) => item.trim())
    .find((item) => item.length >= 2 && lower.includes(item.toLowerCase()));
  const exclamationCount = (text.match(/!/g) ?? []).length;

  if (matchedPhrase) {
    return {
      id: "no_cliches",
      label: "No AI clichés",
      passed: false,
      detail: `Remove hype phrase "${matchedPhrase}" so moderators do not flag it.`,
    };
  }

  if (matchedAvoid) {
    return {
      id: "no_cliches",
      label: "No AI clichés",
      passed: false,
      detail: `Remove avoided phrase "${matchedAvoid}" from your saved voice.`,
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

export function defaultIncludeLinkForPlatform(platform: Platform): boolean {
  return (
    platform === "x" ||
    platform === "bluesky" ||
    platform === "linkedin" ||
    platform === "indiehackers"
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function checkLinkSafe(
  text: string,
  options?: {
    includeLink?: boolean;
    valueOnly?: boolean;
    productName?: string;
  }
): ReplySafetyCheck {
  const trimmed = text.trim();
  if (options?.valueOnly) {
    if (/https?:\/\/\S+/i.test(trimmed)) {
      return {
        id: "link_safe",
        label: "Link-safe",
        passed: false,
        detail: "Remove URLs when drafting in value-only mode.",
      };
    }

    const cleanName = options.productName?.trim() ?? "";
    if (cleanName.length >= 2) {
      const mentionRe = new RegExp(`\\b${escapeRegExp(cleanName)}\\b`, "i");
      if (mentionRe.test(trimmed)) {
        return {
          id: "link_safe",
          label: "Link-safe",
          passed: false,
          detail: `Remove product mention ("${cleanName}") in value-only mode.`,
        };
      }
    }
  }

  if (options?.includeLink === false && /https?:\/\/\S+/i.test(trimmed)) {
    return {
      id: "link_safe",
      label: "Link-safe",
      passed: false,
      detail: "Remove URL for link-strict communities.",
    };
  }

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

  if (platform === "bluesky") {
    const passed = charCount >= 35 && charCount <= 300;
    return {
      id: "length_fit",
      label: "Length fit",
      passed,
      detail: passed
        ? `${charCount}/300 chars fits Bluesky limit.`
        : charCount < 35
          ? `${charCount} chars is too brief for context (min 35).`
          : `${charCount}/300 chars exceeds the Bluesky 300-char cap.`,
    };
  }

  const wordBounds: Record<
    Exclude<Platform, "x" | "bluesky">,
    { min: number; max: number }
  > = {
    reddit: { min: 20, max: 165 },
    hn: { min: 20, max: 165 },
    linkedin: { min: 20, max: 140 },
    github: { min: 20, max: 180 },
    indiehackers: { min: 20, max: 165 },
    stackoverflow: { min: 25, max: 190 },
  };

  const { min, max } = wordBounds[platform];
  const passed = wordCount >= min && wordCount <= max;
  const platformLabel = PLATFORM_DISPLAY_NAMES[platform];

  return {
    id: "length_fit",
    label: "Length fit",
    passed,
    detail: passed
      ? `${wordCount} words fits ${platformLabel} norms.`
      : wordCount < min
        ? `${wordCount} words is too short to add real context (min ${min}).`
        : `${wordCount} words exceeds ${max}-word limit.`,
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
  productName: string,
  options?: {
    includeLink?: boolean;
    valueOnly?: boolean;
    avoidPhrases?: readonly string[];
  }
): {
  passed: boolean;
  checks: ReplySafetyCheck[];
  wordCount: number;
  charCount: number;
} {
  const trimmed = text.trim();
  const wordCount = countWords(trimmed);
  const charCount = trimmed.length;

  const checks: ReplySafetyCheck[] = [
    checkNoCliches(trimmed, options?.avoidPhrases),
    checkLinkSafe(trimmed, {
      includeLink: options?.includeLink,
      valueOnly: options?.valueOnly,
      productName,
    }),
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
