import { callStructuredJson, type LlmTraceContext } from "../radar/llm.ts";
import { parseEntityHints } from "./tools.ts";
import type { LeadDossier, ResearchLeadContext } from "./types.ts";
import { normalizePersonSearchName } from "./utils.ts";

export type AgentTurnDecision =
  | { action: "chat"; reason: string }
  | {
      action: "research_lead";
      targetQuery: string;
      fullName?: string | null;
      companyName?: string | null;
      displayLabel: string;
    }
  | {
      action: "draft_outreach";
      channel: "cold_email" | "linkedin_note" | "x_dm" | "pre_call_brief";
      instructions: string;
    }
  | { action: "inspect_website"; url: string; question: string };

const CASUAL_OR_GENERAL_CHAT_RE =
  /^(?:hi|hello|hey|yo|sup|hiya|howdy|whats?\s+up|what's\s+up|how\s+are\s+you|how's\s+it\s+going|good\s+(?:morning|afternoon|evening)|thanks?|thank\s+you|awesome|cool|nice|got\s+it|ok(?:ay)?|bye|help|who\s+are\s+you|what\s+can\s+you\s+do|how\s+does\s+(?:this|it)\s+work)[\s!?.]*$/i;

const GENERAL_QUESTION_RE =
  /^(?:what\s+(?:is|are|does)|how\s+(?:do|does|should|can|to)|why\s+(?:is|are|do|does)|explain|define|compare|which\s+(?:angle|channel|email|approach))\b/i;

const STOP_COMPANY_CHECK_TOKENS = new Set([
  "inc",
  "llc",
  "ltd",
  "corp",
  "the",
  "and",
  "for",
  "company",
  "group",
  "labs",
  "studio",
  "media",
  "agency",
  "consulting",
  "services",
  "digital",
  "global",
  "solutions",
]);

export function ensureRouterCompanyGroundedInPrompt(
  companyName: string | null | undefined,
  prompt: string
): string | null {
  if (!companyName || !companyName.trim()) return null;
  const cleanComp = companyName.trim();
  const promptLower = prompt.toLowerCase();
  const compLower = cleanComp.toLowerCase();
  if (promptLower.includes(compLower)) return cleanComp;
  const compactPrompt = promptLower.replace(/[^a-z0-9]/g, "");
  const compactComp = compLower.replace(/[^a-z0-9]/g, "");
  if (compactComp.length >= 3 && compactPrompt.includes(compactComp)) {
    return cleanComp;
  }
  const significantTokens = compLower
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 4 && !STOP_COMPANY_CHECK_TOKENS.has(tok));
  if (
    significantTokens.length > 0 &&
    significantTokens.every((tok) => promptLower.includes(tok))
  ) {
    return cleanComp;
  }
  return null;
}

const DRAFT_INTENT_RE =
  /\b(?:draft|write|rewrite|make\s+(?:it|that|this)(?:\s+(?:email|note|dm|draft|message|reply))?\s+(?:shorter|longer|softer|direct|sharper)|cold\s*email|linkedin\s+note|connection\s+note|x\s*dm|twitter\s*dm|pre[- ]call\s+brief|follow[- ]?up\s+email)\b/i;

const EXPLICIT_URL_OR_HANDLE_RE =
  /(?:https?:\/\/|linkedin\.com\/in\/|github\.com\/[a-zA-Z0-9-]{1,39}|(?:x|twitter)\.com\/[a-zA-Z0-9_]{2,30}|(?:^|\s)@[a-zA-Z0-9_]{2,30}\b)/i;

function isSmallLowercasePhrase(prompt: string): boolean {
  const words = prompt.trim().split(/\s+/).filter(Boolean);
  if (words.length > 3) return false;
  if (EXPLICIT_URL_OR_HANDLE_RE.test(prompt)) return false;
  if (/[,|()]/.test(prompt)) return false;
  const hasProperPair =
    words.length >= 2 &&
    words.filter((w) => /^[A-Z][a-z]{1,}/.test(w)).length >= 2;
  return !hasProperPair;
}

export function fallbackRouteTurn(params: {
  prompt: string;
  activeDossier?: LeadDossier | null;
  leadContext?: ResearchLeadContext;
}): AgentTurnDecision {
  const trimmed = params.prompt.trim();
  if (!trimmed) {
    return { action: "chat", reason: "empty_prompt" };
  }

  // 1. Direct 1-click handoff from Live Search / Pipeline
  if (params.leadContext) {
    const hints = parseEntityHints(trimmed, params.leadContext);
    return {
      action: "research_lead",
      targetQuery: trimmed,
      fullName: hints.nameHint,
      companyName: hints.companyHint,
      displayLabel: hints.displayLabel,
    };
  }

  // 2. Casual greetings / small talk / general how-to questions NEVER trigger lookup
  if (CASUAL_OR_GENERAL_CHAT_RE.test(trimmed)) {
    return { action: "chat", reason: "casual_greeting" };
  }
  if (
    GENERAL_QUESTION_RE.test(trimmed) &&
    !trimmed.toLowerCase().includes("linkedin.com/in/") &&
    !/\bwho\s+runs\s+[a-z0-9.-]+\.[a-z]{2,}\b/i.test(trimmed)
  ) {
    return { action: "chat", reason: "general_question" };
  }

  // 3. Explicit LinkedIn / GitHub / X handle URL -> immediate research_lead
  if (
    EXPLICIT_URL_OR_HANDLE_RE.test(trimmed) &&
    !/\bwhat\s+is\b|\bhow\s+do\b/i.test(trimmed)
  ) {
    const hints = parseEntityHints(trimmed);
    return {
      action: "research_lead",
      targetQuery: trimmed,
      fullName: hints.nameHint,
      companyName: hints.companyHint,
      displayLabel: hints.displayLabel,
    };
  }

  // 4. Draft / refine outreach when an active dossier exists
  if (params.activeDossier && DRAFT_INTENT_RE.test(trimmed)) {
    const channel: "cold_email" | "linkedin_note" | "x_dm" | "pre_call_brief" =
      /\bpre[- ]call\b/i.test(trimmed)
        ? "pre_call_brief"
        : /\blinkedin\b/i.test(trimmed)
          ? "linkedin_note"
          : /\b(?:x\s*dm|twitter\s*dm|\bdm\b)\b/i.test(trimmed)
            ? "x_dm"
            : "cold_email";
    return {
      action: "draft_outreach",
      channel,
      instructions: trimmed,
    };
  }

  // 5. Inspect company website when active dossier exists
  if (
    params.activeDossier?.companyDomain &&
    /\b(?:pricing|price|website|site|actually\s+sell|what\s+does\s+.+\s+sell)\b/i.test(
      trimmed
    )
  ) {
    return {
      action: "inspect_website",
      url: `https://${params.activeDossier.companyDomain}`,
      question: trimmed,
    };
  }

  // 6. Explicit research verb or clear Name + Company pair (e.g. "Despina Tsitsibeou, 8x Social")
  const hints = parseEntityHints(trimmed);
  const looksLikeFullPersonName =
    Boolean(hints.nameHint) &&
    !hints.companyHint &&
    !hints.domain &&
    !hints.explicitEmail &&
    (hints.nameHint ?? "").split(/\s+/).filter(Boolean).length >= 2 &&
    (hints.nameHint ?? "")
      .split(/\s+/)
      .filter(Boolean)
      .every((word) => /^[A-Z][a-z.'-]+$/.test(word));
  if (
    !hints.ambiguousPrompt &&
    (looksLikeFullPersonName ||
      Boolean(hints.nameHint && hints.companyHint) ||
      Boolean(hints.domain) ||
      Boolean(hints.explicitEmail) ||
      /^(?:research|find|look\s*up|lookup|enrich)\s+/i.test(trimmed))
  ) {
    return {
      action: "research_lead",
      targetQuery: trimmed,
      fullName: hints.nameHint,
      companyName: hints.companyHint,
      displayLabel: hints.displayLabel,
    };
  }

  // 7. Safe default: short lowercase ambiguous phrases stay in chat!
  if (isSmallLowercasePhrase(trimmed)) {
    return { action: "chat", reason: "ambiguous_short_phrase" };
  }

  return { action: "chat", reason: "default_conversational" };
}

export async function routeAgentTurn(params: {
  prompt: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  activeDossier?: LeadDossier | null;
  leadContext?: ResearchLeadContext;
  trace?: LlmTraceContext;
}): Promise<AgentTurnDecision> {
  const trimmed = params.prompt.trim();
  if (!trimmed) return { action: "chat", reason: "empty" };

  // 0ms deterministic fast-paths
  if (params.leadContext) {
    return fallbackRouteTurn(params);
  }
  if (CASUAL_OR_GENERAL_CHAT_RE.test(trimmed)) {
    return { action: "chat", reason: "fast_greeting" };
  }
  if (
    EXPLICIT_URL_OR_HANDLE_RE.test(trimmed) &&
    !/\b(?:what\s+is|how\s+do|explain)\b/i.test(trimmed)
  ) {
    return fallbackRouteTurn(params);
  }

  const systemPrompt = [
    "You are the intent router for FindLeads.dev's conversational Lead Research & Outreach Agent.",
    "Choose the SINGLE best action for the user's latest message:",
    '- "chat": Casual greetings ("hi", "whats up", "thanks"), general B2B sales / cold email / deliverability questions ("what is a catch-all email?", "how do I cold email VCs?"), strategy advice, or simple follow-up questions about the active dossier.',
    '- "research_lead": The user explicitly names or asks to look up a specific person, founder, buyer, LinkedIn URL, X handle, GitHub profile, or company domain.',
    '- "draft_outreach": The user wants to write, draft, or rewrite a cold email, LinkedIn note, X DM, or pre-call brief (ONLY if activeDossier is non-null).',
    '- "inspect_website": The user wants to check the active dossier company\'s website or pricing page (ONLY if activeDossier.companyDomain is present).',
    "CRITICAL: When in doubt on short casual phrases (<= 3 lowercase words without a URL/handle/company), ALWAYS choose \"chat\".",
    "CRITICAL: For research_lead, NEVER invent, guess, or infer a companyName unless that company name is EXPLICITLY written in the user's latest prompt! If the user only wrote a person's name (or name + nickname/credentials), set companyName to null and keep targetQuery equal to the user's prompt.",
    "Return valid JSON only matching one of:",
    '{"action":"chat","reason":"..."}',
    '{"action":"research_lead","targetQuery":"...","fullName":null,"companyName":null,"displayLabel":"..."}',
    '{"action":"draft_outreach","channel":"cold_email|linkedin_note|x_dm|pre_call_brief","instructions":"..."}',
    '{"action":"inspect_website","url":"https://...","question":"..."}',
  ].join("\n");

  const userPrompt = JSON.stringify({
    prompt: trimmed,
    activeDossier: params.activeDossier
      ? {
          fullName: params.activeDossier.fullName,
          headline: params.activeDossier.headline,
          companyName: params.activeDossier.companyName,
          companyDomain: params.activeDossier.companyDomain,
          bestEmail: params.activeDossier.bestEmail?.email ?? null,
        }
      : null,
    recentHistory: params.history.slice(-6),
  });

  try {
    const llmRes = await callStructuredJson<Record<string, unknown>>(
      systemPrompt,
      userPrompt,
      3_500,
      params.trace && { ...params.trace, name: "route_agent_turn" },
      { tier: "fast" }
    );
    const data = llmRes?.data;
    if (!data || typeof data.action !== "string") {
      return fallbackRouteTurn(params);
    }

    if (data.action === "chat") {
      const parsedPrompt = parseEntityHints(trimmed);
      const isFullName =
        Boolean(parsedPrompt.nameHint) &&
        !parsedPrompt.companyHint &&
        !parsedPrompt.domain &&
        (parsedPrompt.nameHint ?? "").split(/\s+/).filter(Boolean).length >= 2 &&
        (parsedPrompt.nameHint ?? "")
          .split(/\s+/)
          .filter(Boolean)
          .every((word) => /^[A-Z][a-z.'-]+$/.test(word));
      if (isFullName) {
        return {
          action: "research_lead",
          targetQuery: trimmed,
          fullName: parsedPrompt.nameHint,
          companyName: null,
          displayLabel: parsedPrompt.nameHint ?? trimmed,
        };
      }
      return {
        action: "chat",
        reason: typeof data.reason === "string" ? data.reason : "llm_chat",
      };
    }

    if (data.action === "research_lead") {
      const rawCompanyName =
        typeof data.companyName === "string" && data.companyName.trim()
          ? data.companyName.trim()
          : null;
      const groundedCompany = params.leadContext
        ? rawCompanyName
        : ensureRouterCompanyGroundedInPrompt(rawCompanyName, trimmed);
      const rawTargetQuery =
        typeof data.targetQuery === "string" && data.targetQuery.trim()
          ? data.targetQuery.trim()
          : trimmed;
      // If the LLM hallucinated an unprompted company into targetQuery, revert cleanly to user's prompt
      const targetQuery =
        rawCompanyName && !groundedCompany ? trimmed : rawTargetQuery;
      const rawFullName =
        typeof data.fullName === "string" && data.fullName.trim()
          ? data.fullName.trim()
          : null;
      const normName = rawFullName ? normalizePersonSearchName(rawFullName) : null;
      const fullName = normName?.cleanFullName || rawFullName;
      const companyName = groundedCompany;
      const hints = parseEntityHints(targetQuery);
      const rawLabel =
        typeof data.displayLabel === "string" && data.displayLabel.trim()
          ? data.displayLabel.trim().slice(0, 56)
          : fullName && companyName
            ? `${fullName} · ${companyName}`
            : hints.displayLabel;
      const normLabel = normalizePersonSearchName(rawLabel);
      const baseDisplay =
        rawCompanyName && !groundedCompany
          ? fullName || hints.displayLabel
          : normLabel.cleanFullName || rawLabel;
      const displayLabel = baseDisplay.replace(
        /\s+at\s+(fiverr|upwork|youtube|etsy|behance|dribbble|substack|patreon|gumroad|linkedin|freelancer)\b/gi,
        " · $1"
      );
      return {
        action: "research_lead",
        targetQuery,
        fullName: fullName ?? hints.nameHint,
        companyName: companyName ?? hints.companyHint,
        displayLabel,
      };
    }

    if (data.action === "draft_outreach" && params.activeDossier) {
      const rawChannel = data.channel;
      const channel: "cold_email" | "linkedin_note" | "x_dm" | "pre_call_brief" =
        rawChannel === "linkedin_note" ||
        rawChannel === "x_dm" ||
        rawChannel === "pre_call_brief"
          ? rawChannel
          : "cold_email";
      return {
        action: "draft_outreach",
        channel,
        instructions:
          typeof data.instructions === "string" && data.instructions.trim()
            ? data.instructions.trim()
            : trimmed,
      };
    }

    if (
      data.action === "inspect_website" &&
      params.activeDossier?.companyDomain
    ) {
      return {
        action: "inspect_website",
        url: `https://${params.activeDossier.companyDomain}`,
        question:
          typeof data.question === "string" && data.question.trim()
            ? data.question.trim()
            : trimmed,
      };
    }
  } catch {
    // Fall through safely to deterministic router
  }

  return fallbackRouteTurn(params);
}
