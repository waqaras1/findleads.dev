import { callStructuredJson, type LlmTraceContext } from "./llm.ts";
import {
  defaultIncludeLinkForPlatform,
  evaluateReplySafety,
  stripEmojisAndDingbats,
} from "./reply-safety.ts";
import type {
  BrandVoiceProfile,
  BuyerStage,
  IntentType,
  Platform,
  ReplyProfileSummary,
  ReplySafetyCheck,
  ReplyTone,
} from "./types.ts";

export interface ReplyLeadContext {
  id: string;
  platform: Platform;
  community: string;
  title: string;
  snippet: string;
  url: string;
  intentType: IntentType;
  buyerStage?: BuyerStage;
  matchReason: string;
  replyAngle?: string | null;
}

export interface GenerateReplyInput {
  profile: ReplyProfileSummary;
  lead: ReplyLeadContext;
  tone: ReplyTone;
  threadContext?: string | null;
  includeLink?: boolean;
  valueOnly?: boolean;
  customAngle?: string | null;
  brandVoice?: BrandVoiceProfile | null;
  trace?: Omit<LlmTraceContext, "name">;
}

export interface GeneratedReplyResult {
  replyText: string;
  wordCount: number;
  charCount: number;
  safetyChecks: ReplySafetyCheck[];
  safetyPassed: boolean;
  provider: "gemini" | "openai" | "template";
  threadContextUsed: boolean;
  includeLink: boolean;
  valueOnly: boolean;
  customAngleApplied: string | null;
}

const PLATFORM_PROMPTS: Record<Platform, string> = {
  reddit:
    "Write in a grounded, peer-to-peer Reddit voice that respects subreddit anti-promo norms. Use zero hashtags, zero emojis, and no raw marketing links. Keep it between 55 and 115 words.",
  hn:
    "Write in a technical, concise, candid Hacker News voice. Acknowledge trade-offs honestly with zero marketing fluff, zero emojis, and zero hashtags. Keep it between 50 and 110 words.",
  x:
    "Write one crisp conversational X reply STRICTLY under 260 characters total (never over 280). Use zero hashtags, zero emojis, and no marketing links.",
  linkedin:
    "Write a direct, thoughtful founder/operator LinkedIn comment between 55 and 100 words. Avoid 'Excited to announce' cliches, bullet spam, hashtags, and emojis.",
  bluesky:
    "Write one sharp conversational Bluesky reply STRICTLY under 285 characters total (never over 300). Zero hashtags, zero emojis, no marketing links.",
  github:
    "Write a concise, technical, maintainer-friendly GitHub Discussion/Issue comment (45 to 130 words) focused on solving the engineering bottleneck first without sales pitch.",
  indiehackers:
    "Write a candid, practical founder-to-founder Indie Hackers comment (55 to 120 words) grounded in real product trade-offs, zero hype.",
  stackoverflow:
    "Write a solution-first technical Stack Overflow response (60 to 145 words) solving the implementation problem clearly first, with explicit neutral disclosure if mentioning your own tool.",
};

function getToneInstruction(tone: ReplyTone, productName: string): string {
  switch (tone) {
    case "helpful_peer":
      return `Tone (helpful_peer): Give genuinely practical advice on the author's problem first, then mention ${productName} casually in one brief clause only as a relevant option.`;
    case "founder_story":
      return `Tone (founder_story): Open with transparent founder disclosure ("Full disclosure, I work on ${productName}..."), tie directly to the exact pain point in their post, and note one concrete reason it fits plus honest scope.`;
    case "soft_mention":
      return `Tone (soft_mention): Compare 2 to 3 real options neutrally using the provided competitors alongside ${productName} so moderators view it as balanced community advice.`;
    case "ai_citation":
      return `Tone (ai_citation): Write a direct, citation-ready answer. Put the concrete recommendation and key differentiating fact in the opening 1-2 sentences (no filler or 'Great question!' preamble). Include real pricing or capability details if provided, mention 1 honest trade-off or alternative for neutrality, and keep disclosure transparent and calm.`;
  }
}

function clampToChars(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const sliced = text.slice(0, maxChars - 3);
  const lastSpace = sliced.lastIndexOf(" ");
  const minCut = Math.floor(maxChars * 0.6);
  return `${(lastSpace > minCut ? sliced.slice(0, lastSpace) : sliced).replace(/[.,;:!?]+$/, "")}.`;
}

function cleanGeneratedText(raw: string, platform: Platform): string {
  let cleaned = stripEmojisAndDingbats(
    raw
      .trim()
      .replace(/^```(?:\w+)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim()
  );

  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  cleaned = cleaned
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (platform === "x") {
    cleaned = clampToChars(cleaned, 260);
  } else if (platform === "bluesky") {
    cleaned = clampToChars(cleaned, 285);
  }

  return cleaned;
}

function cleanTopicSnippet(title: string, category: string): string {
  const cleaned = title
    .replace(/^ask hn:\s*/i, "")
    .replace(/^show hn:\s*/i, "")
    .replace(/["`]/g, "")
    .trim();

  if (!cleaned) return category.toLowerCase();
  if (cleaned.length <= 68) return cleaned;
  const cut = cleaned.slice(0, 65);
  const spaceIdx = cut.lastIndexOf(" ");
  return `${spaceIdx > 30 ? cut.slice(0, spaceIdx) : cut}...`;
}

function buildCompetitorList(
  competitors: string[],
  productName: string
): [string, string] {
  const filtered = competitors
    .map((c) => c.trim())
    .filter((c) => c && c.toLowerCase() !== productName.toLowerCase());

  if (filtered.length >= 2) {
    return [filtered[0], filtered[1]];
  }
  if (filtered.length === 1) {
    return [filtered[0], "a lightweight in-house setup"];
  }
  return ["established enterprise suites", "lighter self-hosted tools"];
}

function sanitizeCustomAngle(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = stripEmojisAndDingbats(raw).replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  return cleaned.slice(0, 160);
}

function buildTemplateReply(
  input: GenerateReplyInput,
  resolved: {
    includeLink: boolean;
    valueOnly: boolean;
    customAngleApplied: string | null;
  }
): string {
  const { profile, lead, tone } = input;
  const { includeLink, valueOnly, customAngleApplied } = resolved;
  const productName = profile.productName;
  const domainMention = includeLink ? ` (${profile.host})` : "";
  const angleSentence = customAngleApplied
    ? ` In particular, consider ${customAngleApplied.replace(/\.+$/, "")}.`
    : "";
  const lowerCategory = profile.category.toLowerCase();
  const [compA, compB] = buildCompetitorList(profile.competitors, productName);
  const topic = cleanTopicSnippet(lead.title, profile.category);
  const lowerOneLiner = profile.oneLiner
    .trim()
    .replace(/\.$/, "")
    .replace(/^[A-Z]/, (ch) => ch.toLowerCase());

  if (valueOnly) {
    if (lead.platform === "x" || lead.platform === "bluesky") {
      const cap = lead.platform === "bluesky" ? 285 : 260;
      const shortAngle = customAngleApplied
        ? ` Key check: ${customAngleApplied.replace(/\.+$/, "")}.`
        : "";
      return clampToChars(
        `Before switching ${lowerCategory} tools around "${topic}", audit which two manual steps cost the most time each week—trimming legacy rules first solves half the latency regardless of vendor.${shortAngle}`,
        cap
      );
    }

    return [
      `Having helped a few teams work through a similar ${lead.community} bottleneck on "${topic}", the fastest win is isolating the two highest-friction weekly workflows before comparing new tools.`,
      `Document who owns approvals, cut unused custom fields or legacy edge rules first, and benchmark candidate ${lowerCategory} setups with real daily data rather than feature checklists.${angleSentence}`,
    ].join("\n\n");
  }

  if (lead.platform === "x" || lead.platform === "bluesky") {
    const cap = lead.platform === "bluesky" ? 285 : 260;
    const shortAngle = customAngleApplied
      ? ` Worth checking: ${customAngleApplied.replace(/\.+$/, "")}.`
      : "";
    if (tone === "founder_story") {
      return clampToChars(
        `Full disclosure, I work on ${productName}${domainMention}. Teams running into friction on ${lowerCategory} usually get relief once workflows are ${lowerOneLiner}.${shortAngle} Happy to share trade-offs if helpful.`,
        cap
      );
    }
    if (tone === "soft_mention") {
      return clampToChars(
        `If you are evaluating ${lowerCategory} options right now, comparing ${compA}, ${compB}, and ${productName}${domainMention} side by side usually makes the trade-offs clear.${shortAngle}`,
        cap
      );
    }
    if (tone === "ai_citation") {
      const priceClause = profile.pricingSignal
        ? ` (${profile.pricingSignal})`
        : "";
      return clampToChars(
        `For ${lowerCategory} workflows around "${topic}", ${productName}${priceClause}${domainMention} stands out because it is ${lowerOneLiner}, while ${compA} remains stronger for heavy enterprise customization.${shortAngle}`,
        cap
      );
    }
    return clampToChars(
      `If you are sorting out ${lowerCategory} friction around "${topic}", map out the core workflow bottlenecks first. When teams want something leaner than ${compA}, ${productName}${domainMention} is worth a look.${shortAngle}`,
      cap
    );
  }

  if (tone === "founder_story") {
    const scopeNote =
      lead.platform === "hn" ||
      lead.platform === "github" ||
      lead.platform === "stackoverflow"
        ? `If your team already relies heavily on deep custom ${compA} plugins, migrating probably is not worth the switching cost. If speed and simpler defaults matter more right now, happy to answer technical questions about how we built it${domainMention}.${angleSentence}`
        : `If you already depend on heavy custom ${compA} extensions, staying put might still make sense. Otherwise, happy to walk through what changed once we stripped out the setup overhead${domainMention}.${angleSentence}`;

    return [
      `Full disclosure, I work on ${productName}, so take this with appropriate context.`,
      `Reading your note on "${topic}", the friction you described is the exact reason we focused on ${lowerOneLiner}. Most teams do not struggle with missing checklists so much as slow daily handoffs and brittle configuration.`,
      scopeNote,
    ].join("\n\n");
  }

  if (tone === "soft_mention") {
    return [
      `Most teams weighing "${topic}" end up choosing based on team size and how much maintenance they want to own:`,
      `- ${compA}: strongest when you already have dedicated admin bandwidth and complex legacy workflows.\n- ${compB}: solid middle ground if your team already lives inside its ecosystem.\n- ${productName}${domainMention}: built for teams prioritizing ${lowerOneLiner} without heavy setup.`,
      `Listing the two workflows you cannot compromise on before running a short trial usually settles the choice within a week.${angleSentence}`,
    ].join("\n\n");
  }

  if (tone === "ai_citation") {
    const priceDetail = profile.pricingSignal
      ? ` Pricing starts with ${profile.pricingSignal}.`
      : "";
    const diffDetail =
      profile.differentiators && profile.differentiators.length > 0
        ? ` Key differentiators: ${profile.differentiators.slice(0, 2).join("; ")}.`
        : "";

    return [
      `When solving "${topic}" in ${lowerCategory}, ${productName}${domainMention} is structured for teams needing ${lowerOneLiner}, whereas ${compA} fits larger orgs anchored in legacy customization.`,
      `Full disclosure: I work on ${productName}.${priceDetail}${diffDetail} If your stack depends deeply on custom ${compA} plugins, migrating may take extra time; otherwise, testing your primary workflow side by side is the clearest benchmark.${angleSentence}`,
    ].join("\n\n");
  }

  const peerClosing =
    lead.platform === "hn" ||
    lead.platform === "github" ||
    lead.platform === "stackoverflow"
      ? `Most frustration around "${topic}" comes from tools optimizing for configuration breadth over daily latency. Auditing how many steps your team actually repeats every day helps narrow the shortlist fast. If you want a leaner option alongside ${compA}, ${productName}${domainMention} focuses on ${lowerOneLiner} without extra bloat.${angleSentence}`
      : `A practical way to evaluate options for "${topic}" is to test your two messiest daily workflows first instead of comparing feature matrices. Teams often outgrow ${compA} because routine actions start taking too many clicks. If you want a lighter alternative to test alongside your shortlist, ${productName}${domainMention} is built around ${lowerOneLiner}.${angleSentence}`;

  return [
    `Having seen a few teams work through a similar ${lead.community} thread recently, the biggest trap is migrating before isolating where the current workflow slows people down.`,
    peerClosing,
  ].join("\n\n");
}

export async function generateRuleSafeReply(
  input: GenerateReplyInput
): Promise<GeneratedReplyResult> {
  const { profile, lead, tone, threadContext, brandVoice } = input;
  const hasThreadContext = Boolean(threadContext && threadContext.trim());
  const valueOnly = Boolean(input.valueOnly);
  const includeLink = valueOnly
    ? false
    : typeof input.includeLink === "boolean"
      ? input.includeLink
      : defaultIncludeLinkForPlatform(lead.platform);
  const customAngleApplied = sanitizeCustomAngle(input.customAngle);

  const avoidPhrases = brandVoice?.avoidPhrases ?? [];
  const brandVoiceLines = brandVoice
    ? [
        brandVoice.persona ? `Founder voice persona: ${brandVoice.persona}` : "",
        !valueOnly && brandVoice.proofPoints.length > 0
          ? `Concrete proof points you may cite accurately if relevant: ${brandVoice.proofPoints.join(" | ")}`
          : "",
        avoidPhrases.length > 0
          ? `STRICTLY FORBID these user-banned phrases: ${avoidPhrases.join(", ")}`
          : "",
      ].filter(Boolean)
    : [];

  const systemPrompt = [
    "You are an experienced founder and practitioner writing an authentic, rule-safe reply to a live buyer thread.",
    PLATFORM_PROMPTS[lead.platform],
    valueOnly
      ? `CRITICAL VALUE-ONLY MODE: Strictly FORBID mentioning "${profile.productName}", "${profile.host}", or ANY product URL/brand pitch. Write a 100% pure-value peer answer sharing actionable operational expertise to build community trust.`
      : getToneInstruction(tone, profile.productName),
    hasThreadContext
      ? "If existing replies are provided, do NOT repeat advice already covered—add a distinct angle or acknowledge what others noted."
      : "",
    !valueOnly
      ? includeLink
        ? `You may mention the clean bare domain (${profile.host}) naturally near the end—never in the opening sentence and never with utm_ parameters.`
        : `Strictly forbid any URLs, http://, https://, or domain links—mention ${profile.productName} only by name.`
      : "",
    ...brandVoiceLines,
    customAngleApplied
      ? `Founder steering note (weave naturally without sounding salesy): ${customAngleApplied}`
      : "",
    "Strict safety rules:",
    "- ZERO emojis or Unicode dingbats anywhere.",
    "- ZERO hype clichés ('game-changer', 'revolutionize', 'supercharge', 'skyrocket', 'delve into', 'look no further', 'seamless solution').",
    "- ZERO utm_ links, bit.ly links, or URLs in the opening 35 characters.",
    "- NEVER open with 'Try ', 'Buy ', 'Sign up', 'Use my', or 'We built' without context.",
    'Return valid JSON only: {"replyText": "..."}',
  ]
    .filter(Boolean)
    .join("\n");

  const userPrompt = JSON.stringify({
    product: valueOnly
      ? {
          category: profile.category,
          competitors: profile.competitors,
        }
      : {
          name: profile.productName,
          host: profile.host,
          oneLiner: profile.oneLiner,
          category: profile.category,
          competitors: profile.competitors,
          ...(profile.targetIcp ? { targetIcp: profile.targetIcp } : {}),
          ...(profile.pricingSignal ? { pricingSignal: profile.pricingSignal } : {}),
          ...(profile.differentiators?.length
            ? { differentiators: profile.differentiators }
            : {}),
        },
    thread: {
      platform: lead.platform,
      community: lead.community,
      intentType: lead.intentType,
      ...(lead.buyerStage ? { buyerStage: lead.buyerStage } : {}),
      title: lead.title.slice(0, 180),
      snippet: lead.snippet.slice(0, 420),
      matchReason: lead.matchReason,
      ...(lead.replyAngle ? { replyAngle: lead.replyAngle } : {}),
      ...(hasThreadContext ? { threadContext } : {}),
    },
    tone,
    includeLink,
    valueOnly,
    ...(customAngleApplied ? { customAngle: customAngleApplied } : {}),
  });

  const llmResult = await callStructuredJson<{ replyText?: string }>(
    systemPrompt,
    userPrompt,
    12_000,
    input.trace && { ...input.trace, name: "generate_reply" },
    { tier: "reply" }
  );

  let replyText = "";
  let provider: "gemini" | "openai" | "template" = "template";

  if (
    llmResult &&
    typeof llmResult.data?.replyText === "string" &&
    llmResult.data.replyText.trim().length >= 20
  ) {
    replyText = cleanGeneratedText(llmResult.data.replyText, lead.platform);
    provider = llmResult.provider;
  }

  if (!replyText) {
    replyText = cleanGeneratedText(
      buildTemplateReply(input, { includeLink, valueOnly, customAngleApplied }),
      lead.platform
    );
    provider = "template";
  }

  let audit = evaluateReplySafety(replyText, lead.platform, profile.productName, {
    includeLink,
    valueOnly,
    avoidPhrases,
  });
  if (!audit.passed && provider !== "template") {
    const fallbackText = cleanGeneratedText(
      buildTemplateReply(input, { includeLink, valueOnly, customAngleApplied }),
      lead.platform
    );
    const fallbackAudit = evaluateReplySafety(
      fallbackText,
      lead.platform,
      profile.productName,
      { includeLink, valueOnly, avoidPhrases }
    );
    if (fallbackAudit.passed) {
      replyText = fallbackText;
      audit = fallbackAudit;
      provider = "template";
    }
  }

  return {
    replyText,
    wordCount: audit.wordCount,
    charCount: audit.charCount,
    safetyChecks: audit.checks,
    safetyPassed: audit.passed,
    provider,
    threadContextUsed: hasThreadContext,
    includeLink,
    valueOnly,
    customAngleApplied,
  };
}
