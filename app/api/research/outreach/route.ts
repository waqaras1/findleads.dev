import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { normalizeResearchModelChoice } from "@/lib/radar/llm-models";
import {
  generateResearchTextWithModelChoice,
  parseJsonFromModelText,
} from "@/lib/research/agent";
import { getDossierById, upsertDossierForUser } from "@/lib/research/store";
import { buildStructuredOutreachDraft } from "@/lib/research/utils";

export const dynamic = "force-dynamic";

type OutreachChannel = "cold_email" | "linkedin_note" | "x_dm";

function stripEmojis(raw: string): string {
  return raw
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200D}]/gu, "")
    .trim();
}

export async function POST(request: Request) {
  const ctx = await getCurrentUserContext();
  if (!ctx.user) {
    return NextResponse.json(
      { error: "Sign in required.", code: "UNAUTHORIZED" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const dossierId =
    typeof body.dossierId === "string" ? body.dossierId.trim() : "";
  const channel: OutreachChannel =
    body.channel === "linkedin_note" || body.channel === "x_dm"
      ? body.channel
      : "cold_email";
  const customAngle =
    typeof body.customAngle === "string" && body.customAngle.trim()
      ? stripEmojis(body.customAngle).slice(0, 160)
      : null;
  const modelChoice = normalizeResearchModelChoice(body.modelChoice);

  if (!dossierId) {
    return NextResponse.json(
      { error: "Missing dossierId." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const record = await getDossierById(ctx.user.id, dossierId);
  if (!record) {
    return NextResponse.json(
      { error: "Lead dossier not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  const dossier = record.dossier;
  const brandVoice = ctx.brandVoice;

  const channelInstruction =
    channel === "linkedin_note"
      ? "Write a crisp LinkedIn connection note strictly <= 280 characters total. No subject line."
      : channel === "x_dm"
        ? "Write a direct, casual X DM strictly <= 280 characters total referencing their recent signal or role."
        : "Write a sharp founder-to-founder cold email strictly under 85 words, starting with line 1 'Subject: ...'.";

  const systemPrompt = [
    "You draft concise, zero-fluff B2B outreach grounded strictly in a verified contact dossier.",
    channelInstruction,
    "Rules:",
    "- ZERO emojis or hype clichés ('game-changer', 'revolutionize', 'synergy', 'hope this finds you well').",
    "- Cite only real company/role/signal context provided.",
    "- When techStack, ossPackages, hnAbout, or llmsTxtSummary are provided, reference real stack or OSS work naturally where relevant; never invent tools, packages, or facts.",
    brandVoice?.persona ? `Sender voice: ${brandVoice.persona}` : "",
    brandVoice?.proofPoints?.length
      ? `Sender proof points: ${brandVoice.proofPoints.join(" | ")}`
      : "",
    brandVoice?.avoidPhrases?.length
      ? `Forbidden phrases: ${brandVoice.avoidPhrases.join(", ")}`
      : "",
    customAngle ? `Include this angle naturally: ${customAngle}` : "",
    'Return valid JSON only: {"messageText":"..."}',
  ]
    .filter(Boolean)
    .join("\n");

  const userPrompt = JSON.stringify({
    fullName: dossier.fullName,
    headline: dossier.headline,
    companyName: dossier.companyName,
    companyDomain: dossier.companyDomain,
    bestEmail: dossier.bestEmail?.email ?? null,
    recentSignals: dossier.recentSignals.slice(0, 2),
    outreachHooks: dossier.outreachHooks,
    techStack: dossier.techStack ?? null,
    ossPackages: dossier.osintSignals?.ossPackages ?? [],
    hnAbout: dossier.osintSignals?.hnAbout ?? null,
    llmsTxtSummary: dossier.osintSignals?.llmsTxtSummary ?? null,
  });

  const llmGen = await generateResearchTextWithModelChoice({
    modelChoice,
    system: systemPrompt,
    userPrompt,
    maxTokens: 900,
    temperature: 0.35,
    timeoutMs: 9_500,
    jsonMode: true,
    tier: "reply",
  });
  const parsedOutreach = parseJsonFromModelText<{ messageText?: string }>(
    llmGen.text
  );

  let messageText =
    typeof parsedOutreach?.messageText === "string" &&
    parsedOutreach.messageText.trim()
      ? stripEmojis(parsedOutreach.messageText)
      : "";

  if (!messageText) {
    const firstName = dossier.fullName?.split(/\s+/)[0] || "there";
    const company = dossier.companyName || dossier.companyDomain || "your team";
    const signal = dossier.recentSignals[0]?.text.slice(0, 85);

    if (channel === "linkedin_note" || channel === "x_dm") {
      messageText = signal
        ? `Hi ${firstName} — noticed your note on "${signal}". Building in this space and would love to connect and swap notes.`
        : `Hi ${firstName} — following what you are building at ${company}. Would love to connect and swap notes.`;
      messageText = messageText.slice(0, 275);
    } else {
      const opener = signal
        ? `Saw your recent note around "${signal}".`
        : `Noticed what you and the team at ${company} are building.`;
      messageText = [
        `Subject: Quick thought for ${company}`,
        "",
        `Hi ${firstName},`,
        "",
        `${opener} Teams solving that usually run into configuration bottlenecks before scaling.`,
        "",
        "Open to a 2-minute teardown of what worked for similar teams?",
      ].join("\n");
    }
  }

  if ((channel === "linkedin_note" || channel === "x_dm") && messageText.length > 280) {
    messageText = `${messageText.slice(0, 276).trimEnd()}...`;
  }

  const draft = buildStructuredOutreachDraft(channel, messageText);
  const savedMessage = {
    id: crypto.randomUUID(),
    role: "assistant" as const,
    kind: "draft" as const,
    content: messageText,
    draft,
    modelUsedLabel: llmGen.modelLabel,
    createdAt: new Date().toISOString(),
  };

  await upsertDossierForUser(
    ctx.user.id,
    record.inputQuery,
    record.dossier,
    [...record.messages, savedMessage]
  );

  return NextResponse.json(
    {
      dossierId: record.id,
      channel,
      messageText,
      draft,
      modelUsedLabel: llmGen.modelLabel,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
