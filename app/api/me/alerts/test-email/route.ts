import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { listCachedScansForUser } from "@/lib/radar/cache";
import {
  buildDigestEmailHtml,
  type DigestLeadItem,
  sendDigestEmail,
} from "@/lib/radar/email";

export const dynamic = "force-dynamic";

const TEST_EMAIL_WINDOW_MS = 15 * 60 * 1_000;
const TEST_EMAIL_MAX = 5;

const globalForTestEmails = globalThis as typeof globalThis & {
  __findLeadsTestEmailLimits?: Map<string, number[]>;
};

function checkTestEmailRateLimit(userId: string): boolean {
  if (!globalForTestEmails.__findLeadsTestEmailLimits) {
    globalForTestEmails.__findLeadsTestEmailLimits = new Map();
  }
  const map = globalForTestEmails.__findLeadsTestEmailLimits;
  const now = Date.now();
  const cutoff = now - TEST_EMAIL_WINDOW_MS;
  const recent = (map.get(userId) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= TEST_EMAIL_MAX) {
    map.set(userId, recent);
    return false;
  }
  recent.push(now);
  map.set(userId, recent);
  return true;
}

const FALLBACK_EMAIL_LEADS: DigestLeadItem[] = [
  {
    platform: "reddit",
    community: "r/SaaS",
    score: 9.6,
    intentType: "Competitor Switch",
    title:
      "Looking for a Calendly alternative that handles team round-robin routing without paying $16/seat",
    snippet:
      "Our 8-person sales team is outgrowing basic scheduling links and needs CRM routing without enterprise tier pricing.",
    url: "https://cal.com",
    ranksOnGoogle: true,
    geoCandidate: true,
  },
  {
    platform: "hn",
    community: "Ask HN",
    score: 9.1,
    intentType: "Tool Request",
    title: "Ask HN: Lightweight open scheduling stack you can embed cleanly?",
    snippet:
      "Looking for something modern with clean API webhooks instead of legacy calendar widgets.",
    url: "https://news.ycombinator.com",
  },
];

export async function POST() {
  const ctx = await getCurrentUserContext();
  if (!ctx.user) {
    return NextResponse.json(
      { error: "Sign in required to send a test email." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!ctx.isPro) {
    return NextResponse.json(
      {
        error: "Upgrade to Pro ($29/mo) to test automated email digests.",
        code: "PRO_REQUIRED",
      },
      { status: 402, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!ctx.user.email) {
    return NextResponse.json(
      { error: "No email address found on your account." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!checkTestEmailRateLimit(ctx.user.id)) {
    return NextResponse.json(
      {
        error:
          "Too many test emails sent. Please wait a few minutes before retrying.",
      },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  const recentScans = listCachedScansForUser(ctx.user.id);
  const latestScan = recentScans[0];
  const leads: DigestLeadItem[] =
    latestScan && latestScan.scoredLeads.length > 0
      ? latestScan.scoredLeads.slice(0, 3).map((lead) => ({
          platform: lead.platform,
          community: lead.community,
          score: lead.score,
          intentType: lead.intentType,
          title: lead.title,
          snippet: lead.snippet,
          url: lead.url,
          ranksOnGoogle: lead.ranksOnGoogle,
          geoCandidate: lead.geoCandidate,
        }))
      : FALLBACK_EMAIL_LEADS;

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";
  const digest = buildDigestEmailHtml({
    productName: latestScan?.profile.productName ?? "Cal.com",
    appUrl,
    scanId: latestScan?.scanId ?? null,
    leads,
    isTest: true,
  });

  const result = await sendDigestEmail({
    to: ctx.user.email,
    subject: digest.subject,
    html: digest.html,
    text: digest.text,
    idempotencyKey: `test-email-${ctx.user.id}-${crypto.randomUUID()}`,
  });

  if (result.skipped) {
    return NextResponse.json(
      { delivered: false, error: result.error },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!result.ok) {
    return NextResponse.json(
      {
        delivered: false,
        error: result.error ?? "Unable to send test email right now.",
      },
      { status: 422, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    { delivered: true, id: result.id ?? null },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
