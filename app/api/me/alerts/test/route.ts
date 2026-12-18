import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { listCachedScansForUser } from "@/lib/radar/cache";
import {
  parseAllowedWebhookUrl,
  sendBuyerAlertWebhook,
  type WebhookLeadItem,
} from "@/lib/radar/webhook";

export const dynamic = "force-dynamic";

const TEST_ALERT_WINDOW_MS = 15 * 60 * 1_000;
const TEST_ALERT_MAX = 6;

const globalForTestAlerts = globalThis as typeof globalThis & {
  __findLeadsTestAlertLimits?: Map<string, number[]>;
};

function checkTestAlertRateLimit(userId: string): boolean {
  if (!globalForTestAlerts.__findLeadsTestAlertLimits) {
    globalForTestAlerts.__findLeadsTestAlertLimits = new Map();
  }
  const map = globalForTestAlerts.__findLeadsTestAlertLimits;
  const now = Date.now();
  const cutoff = now - TEST_ALERT_WINDOW_MS;
  const recent = (map.get(userId) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= TEST_ALERT_MAX) {
    map.set(userId, recent);
    return false;
  }
  recent.push(now);
  map.set(userId, recent);
  return true;
}

const FALLBACK_TEST_LEAD: WebhookLeadItem = {
  productName: "Cal.com",
  platform: "reddit",
  community: "r/SaaS",
  score: 9.6,
  intentType: "Competitor Switch",
  title:
    "Looking for a Calendly alternative that handles team round-robin routing without paying $16/seat",
  snippet:
    "Our 8-person sales team is outgrowing basic scheduling links and needs CRM routing without enterprise tier pricing.",
  url: "https://cal.com",
};

export async function POST(request: Request) {
  const ctx = await getCurrentUserContext();
  if (!ctx.user) {
    return NextResponse.json(
      { error: "Sign in required to test buyer alerts." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!ctx.isPro) {
    return NextResponse.json(
      {
        error: "Upgrade to Pro ($29/mo) to test live Slack and Discord alerts.",
        code: "PRO_REQUIRED",
      },
      { status: 402, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: { webhookUrl?: unknown } = {};
  try {
    const text = await request.text();
    if (text.trim()) {
      body = JSON.parse(text) as { webhookUrl?: unknown };
    }
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const candidateUrl =
    typeof body.webhookUrl === "string" && body.webhookUrl.trim()
      ? body.webhookUrl.trim()
      : ctx.alertWebhookUrl ?? "";

  const checked = parseAllowedWebhookUrl(candidateUrl);
  if (!checked.ok) {
    return NextResponse.json(
      { error: checked.error },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!checkTestAlertRateLimit(ctx.user.id)) {
    return NextResponse.json(
      { error: "Too many test alerts sent. Please wait a few minutes before retrying." },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  const recentScans = listCachedScansForUser(ctx.user.id);
  const topScan = recentScans[0];
  const topLead = topScan?.scoredLeads[0];

  const payloadLead: WebhookLeadItem = topLead
    ? {
        productName: topScan.profile.productName,
        platform: topLead.platform,
        community: topLead.community,
        score: topLead.score,
        intentType: topLead.intentType,
        title: topLead.title,
        snippet: topLead.snippet,
        url: topLead.url,
      }
    : FALLBACK_TEST_LEAD;

  const result = await sendBuyerAlertWebhook(checked.url, [payloadLead], true);
  if (!result.ok) {
    return NextResponse.json(
      {
        error: result.error ?? "Webhook provider rejected the test alert.",
        provider: result.provider,
      },
      { status: 502, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    {
      delivered: true,
      provider: result.provider,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
