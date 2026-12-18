import { PLATFORM_DISPLAY_NAMES, type Platform } from "./types.ts";

export type WebhookProvider = "slack" | "discord";

export type WebhookValidationResult =
  | { ok: true; url: string; provider: WebhookProvider }
  | { ok: false; error: string };

export interface WebhookLeadItem {
  productName: string;
  platform: Platform;
  community: string;
  score: number;
  intentType: string;
  title: string;
  snippet: string;
  url: string;
}

const SLACK_SERVICES_PATH_RE =
  /^\/services\/[A-Za-z0-9]+\/[A-Za-z0-9]+\/[A-Za-z0-9_-]+\/?$/;
const DISCORD_WEBHOOK_PATH_RE =
  /^\/api\/webhooks\/\d+\/[A-Za-z0-9._-]+\/?$/;

export function parseAllowedWebhookUrl(raw: string): WebhookValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: "Webhook URL cannot be empty." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Enter a valid HTTPS Slack or Discord webhook URL." };
  }

  if (parsed.protocol !== "https:") {
    return { ok: false, error: "Webhook URL must use HTTPS." };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: "Webhook URL must not contain embedded credentials." };
  }

  const host = parsed.hostname.toLowerCase();

  if (host === "hooks.slack.com") {
    if (!SLACK_SERVICES_PATH_RE.test(parsed.pathname)) {
      return {
        ok: false,
        error: "Slack webhook URL must look like https://hooks.slack.com/services/...",
      };
    }
    return { ok: true, url: parsed.toString(), provider: "slack" };
  }

  if (host === "discord.com" || host === "discordapp.com") {
    if (!DISCORD_WEBHOOK_PATH_RE.test(parsed.pathname)) {
      return {
        ok: false,
        error: "Discord webhook URL must look like https://discord.com/api/webhooks/...",
      };
    }
    return { ok: true, url: parsed.toString(), provider: "discord" };
  }

  return {
    ok: false,
    error: "Only official Slack (hooks.slack.com) and Discord (discord.com/api/webhooks) URLs are supported.",
  };
}

function stripNonAsciiControl(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\u2600-\u27BF\uFE0F]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildWebhookPayload(
  provider: WebhookProvider,
  lead: WebhookLeadItem,
  isTest: boolean
): Record<string, unknown> {
  const platformName = PLATFORM_DISPLAY_NAMES[lead.platform];
  const cleanProduct = stripNonAsciiControl(lead.productName).slice(0, 60) || "FindLeads";
  const cleanTitle = stripNonAsciiControl(lead.title).slice(0, 180);
  const cleanSnippet = stripNonAsciiControl(lead.snippet).slice(0, 260);
  const cleanCommunity = stripNonAsciiControl(lead.community).slice(0, 80);
  const cleanIntent = stripNonAsciiControl(lead.intentType).slice(0, 40);
  const scoreLabel = `${lead.score.toFixed(1)}/10`;
  const heading = isTest
    ? `FindLeads.dev Test Alert for ${cleanProduct}`
    : `New high-intent buyer for ${cleanProduct}`;

  if (provider === "slack") {
    const blocks: Array<Record<string, unknown>> = [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: heading,
          emoji: false,
        },
      },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: `*Source*\n${platformName} (${cleanCommunity})` },
          { type: "mrkdwn", text: `*Score*\n${scoreLabel} · ${cleanIntent}` },
        ],
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*${cleanTitle}*\n${cleanSnippet}`,
        },
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `<${lead.url}|Open thread>`,
        },
      },
    ];

    return {
      text: `${heading}: ${cleanTitle} (${scoreLabel}) — ${lead.url}`,
      blocks,
    };
  }

  return {
    username: "FindLeads.dev",
    embeds: [
      {
        title: cleanTitle || heading,
        url: lead.url,
        color: 1096065,
        description: cleanSnippet,
        fields: [
          { name: "Score", value: scoreLabel, inline: true },
          { name: "Intent", value: cleanIntent, inline: true },
          { name: "Source", value: `${platformName} · ${cleanCommunity}`, inline: true },
        ],
        footer: {
          text: isTest
            ? `Test alert · ${cleanProduct}`
            : `Live buyer alert · ${cleanProduct}`,
        },
      },
    ],
  };
}

export async function sendBuyerAlertWebhook(
  webhookUrl: string,
  leads: WebhookLeadItem[],
  isTest: boolean
): Promise<{
  ok: boolean;
  provider?: WebhookProvider;
  status?: number;
  error?: string;
}> {
  const checked = parseAllowedWebhookUrl(webhookUrl);
  if (!checked.ok) {
    return { ok: false, error: checked.error };
  }

  const targetLead = leads[0];
  if (!targetLead) {
    return { ok: false, error: "No alert payload provided." };
  }

  try {
    const payload = buildWebhookPayload(checked.provider, targetLead, isTest);
    const response = await fetch(checked.url, {
      method: "POST",
      signal: AbortSignal.timeout(5_000),
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      return {
        ok: false,
        provider: checked.provider,
        status: response.status,
        error: `Webhook endpoint returned HTTP ${response.status}.`,
      };
    }

    return {
      ok: true,
      provider: checked.provider,
      status: response.status,
    };
  } catch {
    return {
      ok: false,
      provider: checked.provider,
      error: "Timed out or failed while connecting to webhook endpoint.",
    };
  }
}
