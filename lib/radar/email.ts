import { PLATFORM_DISPLAY_NAMES, type Platform } from "./types.ts";

export interface DigestLeadItem {
  platform: Platform;
  community: string;
  score: number;
  intentType: string;
  title: string;
  snippet: string;
  url: string;
  ranksOnGoogle?: boolean;
  geoCandidate?: boolean;
}

export interface BuildDigestEmailInput {
  productName: string;
  appUrl: string;
  scanId?: string | null;
  leads: DigestLeadItem[];
  isTest?: boolean;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function stripNonAsciiControl(text: string): string {
  return text
    .replace(/[\p{Extended_Pictographic}\u2600-\u27BF\uFE0F]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function sanitizeSafeHttpUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    // Ignore invalid URL
  }
  return "https://findleads.dev";
}

function resolveDashboardHref(appUrl: string, scanId?: string | null): string {
  const base = sanitizeSafeHttpUrl(appUrl || "https://findleads.dev").replace(
    /\/+$/,
    ""
  );
  if (scanId && scanId.trim()) {
    return `${base}/dashboard?scanId=${encodeURIComponent(scanId.trim())}`;
  }
  return `${base}/dashboard`;
}

export function buildDigestEmailHtml(input: BuildDigestEmailInput): {
  subject: string;
  html: string;
  text: string;
} {
  const cleanProduct =
    stripNonAsciiControl(input.productName).slice(0, 60) || "Your Product";
  const dashboardHref = resolveDashboardHref(input.appUrl, input.scanId);
  const topLeads = input.leads.slice(0, 8);
  const count = topLeads.length;

  const subject = input.isTest
    ? `[Test] FindLeads.dev buyer digest for ${cleanProduct}`
    : `${count} fresh buyer ${count === 1 ? "thread" : "threads"} found for ${cleanProduct}`;

  const leadCardsHtml = topLeads
    .map((lead) => {
      const platformName = PLATFORM_DISPLAY_NAMES[lead.platform];
      const cleanCommunity = stripNonAsciiControl(lead.community).slice(0, 80);
      const cleanIntent = stripNonAsciiControl(lead.intentType).slice(0, 40);
      const cleanTitle = stripNonAsciiControl(lead.title).slice(0, 200);
      const cleanSnippet = stripNonAsciiControl(lead.snippet).slice(0, 320);
      const safeUrl = sanitizeSafeHttpUrl(lead.url);
      const scoreColor = lead.score >= 8.5 ? "#10B981" : "#F59E0B";

      const metaParts = [
        `${escapeHtml(platformName)} · ${escapeHtml(cleanCommunity)}`,
        escapeHtml(cleanIntent),
      ];
      if (lead.ranksOnGoogle) metaParts.push("Ranks on Google");
      if (lead.geoCandidate) metaParts.push("AI Citation Fit");

      return `
        <tr>
          <td style="padding:0 0 14px 0;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#111114;border:1px solid #27272A;border-radius:14px;">
              <tr>
                <td style="padding:18px 20px;">
                  <div style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:12px;color:#A1A1AA;margin-bottom:8px;">
                    <span style="color:${scoreColor};font-weight:700;">${lead.score.toFixed(1)}/10</span>
                    <span style="color:#52525B;"> &middot; </span>
                    <span>${metaParts.join(' <span style="color:#52525B;">&middot;</span> ')}</span>
                  </div>
                  <div style="font-size:15px;line-height:1.45;font-weight:600;color:#FAFAFA;margin-bottom:8px;">
                    ${escapeHtml(cleanTitle)}
                  </div>
                  <div style="font-size:13px;line-height:1.55;color:#A1A1AA;margin-bottom:14px;">
                    ${escapeHtml(cleanSnippet)}
                  </div>
                  <div>
                    <a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:8px 14px;border-radius:999px;background-color:#10B981;color:#04120C;font-size:12px;font-weight:600;text-decoration:none;margin-right:8px;">
                      Open Thread
                    </a>
                    <a href="${escapeHtml(dashboardHref)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:8px 14px;border-radius:999px;border:1px solid #3F3F46;background-color:#18181B;color:#FAFAFA;font-size:12px;font-weight:500;text-decoration:none;">
                      Draft Reply in FindLeads
                    </a>
                  </div>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      `;
    })
    .join("\n");

  const heading = input.isTest
    ? `Preview buyer digest for ${escapeHtml(cleanProduct)}`
    : `${count} new high-intent ${count === 1 ? "thread" : "threads"} for ${escapeHtml(cleanProduct)}`;

  const intro = input.isTest
    ? "This is a sample automated digest showing how new buyer matches arrive in your inbox."
    : "Your active monitor surfaced fresh buyer conversations matching your thresholds.";

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1.0" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#09090B;color:#FAFAFA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#09090B;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;">
            <tr>
              <td style="padding:0 4px 20px 4px;">
                <div style="font-size:13px;font-weight:600;color:#FAFAFA;letter-spacing:-0.01em;">
                  FindLeads.dev
                </div>
                <h1 style="margin:12px 0 6px 0;font-size:22px;line-height:1.25;font-weight:600;letter-spacing:-0.02em;color:#FAFAFA;">
                  ${heading}
                </h1>
                <p style="margin:0;font-size:14px;line-height:1.5;color:#A1A1AA;">
                  ${escapeHtml(intro)}
                </p>
              </td>
            </tr>
            ${leadCardsHtml}
            <tr>
              <td style="padding:12px 4px 0 4px;border-top:1px solid #27272A;font-size:12px;line-height:1.5;color:#71717A;">
                <a href="${escapeHtml(dashboardHref)}" style="color:#10B981;text-decoration:none;font-weight:500;">
                  Open Monitor Inbox in FindLeads.dev
                </a>
                &nbsp;&middot;&nbsp;
                Manage delivery settings under Alerts &amp; Billing.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const textLines = [
    subject,
    "",
    intro,
    "",
    ...topLeads.flatMap((lead, idx) => [
      `${idx + 1}. [${lead.score.toFixed(1)}/10] ${PLATFORM_DISPLAY_NAMES[lead.platform]} (${stripNonAsciiControl(lead.community)}) - ${stripNonAsciiControl(lead.intentType)}`,
      stripNonAsciiControl(lead.title),
      stripNonAsciiControl(lead.snippet),
      `Open Thread: ${sanitizeSafeHttpUrl(lead.url)}`,
      `Draft Reply in FindLeads: ${dashboardHref}`,
      "",
    ]),
  ];

  return {
    subject,
    html,
    text: textLines.join("\n").trim(),
  };
}

export interface TransactionalEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
}

export interface TransactionalEmailResult {
  ok: boolean;
  id?: string;
  skipped?: boolean;
  error?: string;
}

function stripOuterQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export async function sendTransactionalEmail(
  input: TransactionalEmailInput
): Promise<TransactionalEmailResult> {
  const apiKey = stripOuterQuotes(process.env.RESEND_API_KEY ?? "");
  if (!apiKey) {
    return {
      ok: false,
      skipped: true,
      error: "Email delivery is not configured yet.",
    };
  }

  const configuredFrom = stripOuterQuotes(process.env.RESEND_FROM_EMAIL ?? "");
  const from = configuredFrom || "FindLeads <alerts@botraai.com>";
  const recipient = input.to.trim();
  if (!recipient) {
    return { ok: false, error: "Missing recipient email address." };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": "FindLeadsBot/1.0",
        "Idempotency-Key": input.idempotencyKey.slice(0, 200),
      },
      body: JSON.stringify({
        from,
        to: [recipient],
        subject: input.subject,
        html: input.html,
        text: input.text,
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (response.ok) {
      const payload = (await response.json().catch(() => ({}))) as {
        id?: string;
      };
      return { ok: true, id: payload.id };
    }

    const errPayload = (await response.json().catch(() => ({}))) as {
      message?: string;
    };

    if (response.status === 403) {
      return {
        ok: false,
        error:
          errPayload.message?.trim() ||
          "Sender address is not verified yet for automated email delivery.",
      };
    }

    return {
      ok: false,
      error:
        errPayload.message?.trim() ||
        `Email service returned HTTP ${response.status}.`,
    };
  } catch {
    return {
      ok: false,
      error: "Email service request timed out.",
    };
  }
}

export async function sendDigestEmail(
  input: TransactionalEmailInput
): Promise<TransactionalEmailResult> {
  return sendTransactionalEmail(input);
}

function resolveBaseAppUrl(appUrl: string): string {
  return sanitizeSafeHttpUrl(appUrl || "https://findleads.dev").replace(
    /\/+$/,
    ""
  );
}

function resolveDashboardUrl(appUrl: string): string {
  return `${resolveBaseAppUrl(appUrl)}/dashboard`;
}

export function buildWelcomeIdempotencyKey(userId: string): string {
  return `welcome-${userId.trim()}`;
}

export function buildProActivatedIdempotencyKey(sessionId: string): string {
  return `pro-welcome-${sessionId.trim()}`;
}

export function buildSubscriptionCanceledIdempotencyKey(
  subscriptionId: string
): string {
  return `pro-canceled-${subscriptionId.trim()}`;
}

interface TransactionalLayoutInput {
  subject: string;
  preheader: string;
  heading: string;
  intro: string;
  bodyHtml: string;
  ctaLabel: string;
  ctaHref: string;
  footerNote: string;
}

function buildTransactionalLayout(input: TransactionalLayoutInput): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1.0" />
    <title>${escapeHtml(input.subject)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#09090B;color:#FAFAFA;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(input.preheader)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#09090B;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;">
            <tr>
              <td style="padding:0 4px 18px 4px;">
                <div style="font-size:13px;font-weight:600;color:#FAFAFA;letter-spacing:-0.01em;">
                  FindLeads.dev
                </div>
              </td>
            </tr>
            <tr>
              <td style="background-color:#111114;border:1px solid #27272A;border-radius:16px;padding:26px 24px;">
                <h1 style="margin:0 0 10px 0;font-size:22px;line-height:1.3;font-weight:600;letter-spacing:-0.02em;color:#FAFAFA;">
                  ${escapeHtml(input.heading)}
                </h1>
                <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#A1A1AA;">
                  ${escapeHtml(input.intro)}
                </p>
                ${input.bodyHtml}
                <div style="margin-top:22px;">
                  <a href="${escapeHtml(input.ctaHref)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:10px 18px;border-radius:999px;background-color:#10B981;color:#04120C;font-size:13px;font-weight:600;text-decoration:none;">
                    ${escapeHtml(input.ctaLabel)}
                  </a>
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:14px 4px 0 4px;font-size:12px;line-height:1.5;color:#71717A;">
                ${escapeHtml(input.footerNote)}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function buildFeatureRows(
  items: ReadonlyArray<{ title: string; description: string }>
): string {
  const rows = items
    .map(
      (item) => `
                  <tr>
                    <td style="padding:0 0 12px 0;">
                      <div style="font-size:13px;font-weight:600;color:#FAFAFA;margin-bottom:2px;">
                        ${escapeHtml(item.title)}
                      </div>
                      <div style="font-size:12.5px;line-height:1.55;color:#A1A1AA;">
                        ${escapeHtml(item.description)}
                      </div>
                    </td>
                  </tr>`
    )
    .join("");
  return `
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#0B0B0E;border:1px solid #1F1F24;border-radius:12px;padding:16px 18px;">
                  ${rows}
                </table>`;
}

export interface BuildWelcomeEmailInput {
  appUrl: string;
  firstName?: string | null;
}

export function buildWelcomeEmail(input: BuildWelcomeEmailInput): {
  subject: string;
  html: string;
  text: string;
} {
  const cleanFirst = input.firstName
    ? stripNonAsciiControl(input.firstName).slice(0, 40)
    : "";
  const dashboardHref = resolveDashboardUrl(input.appUrl);
  const greeting = cleanFirst ? `Welcome, ${cleanFirst}.` : "Welcome to FindLeads.";
  const subject = "Welcome to FindLeads — your live buyer radar is ready";

  const features = [
    {
      title: "Live Radar across 8 communities",
      description:
        "Scores live buying intent 1-10 across Reddit, X, LinkedIn, HN, Stack Overflow, Bluesky, Indie Hackers and Lobsters.",
    },
    {
      title: "Reply Studio",
      description:
        "Drafts natural, rule-safe replies in four tones calibrated to each thread. Your first draft is unlocked free.",
    },
    {
      title: "Contact Agent",
      description:
        "Verifies work emails with tech-stack context, or arms 24/7 monitors to catch fresh buyers automatically.",
    },
  ];

  const html = buildTransactionalLayout({
    subject,
    preheader: "Pick a goal and launch your first live run in under 30 seconds.",
    heading: greeting,
    intro:
      "Your workspace is ready. Pick a goal and launch your first live run in under 30 seconds.",
    bodyHtml: buildFeatureRows(features),
    ctaLabel: "Open Dashboard",
    ctaHref: dashboardHref,
    footerNote:
      "You are receiving this one-time email because you created a FindLeads account.",
  });

  const text = [
    subject,
    "",
    greeting,
    "",
    "Your workspace is ready. Pick a goal and launch your first live run in under 30 seconds.",
    "",
    ...features.flatMap((item) => [`${item.title}: ${item.description}`, ""]),
    `Open Dashboard: ${dashboardHref}`,
  ]
    .join("\n")
    .trim();

  return { subject, html, text };
}

export async function sendWelcomeEmail(input: {
  to: string;
  userId: string;
  appUrl: string;
  firstName?: string | null;
}): Promise<TransactionalEmailResult> {
  const email = buildWelcomeEmail({
    appUrl: input.appUrl,
    firstName: input.firstName,
  });
  return sendTransactionalEmail({
    to: input.to,
    subject: email.subject,
    html: email.html,
    text: email.text,
    idempotencyKey: buildWelcomeIdempotencyKey(input.userId),
  });
}

export interface BuildProActivatedEmailInput {
  appUrl: string;
  planLabel?: string | null;
}

export function buildProActivatedEmail(
  input: BuildProActivatedEmailInput
): {
  subject: string;
  html: string;
  text: string;
} {
  const cleanPlan =
    stripNonAsciiControl(input.planLabel ?? "").slice(0, 40) ||
    "FindLeads Pro";
  const dashboardHref = resolveDashboardUrl(input.appUrl);
  const subject = "Your FindLeads Pro plan is active";

  const features = [
    {
      title: "All 8 communities live",
      description:
        "Every buying thread, direct link, quote and reply angle unlocked across all supported communities.",
    },
    {
      title: "Unlimited Reply Studio",
      description:
        "All four reply tones with brand voice, link controls and custom angles on every thread.",
    },
    {
      title: "Contact Agent and 24/7 monitors",
      description:
        "100 verified lookups per month, recurring buyer alerts and CRM pipeline export.",
    },
  ];

  const html = buildTransactionalLayout({
    subject,
    preheader: "Your $29/mo Pro subscription is active and every feature is unlocked.",
    heading: `${cleanPlan} is active.`,
    intro:
      "Your $29/mo Pro subscription is confirmed and every feature is now unlocked in your workspace.",
    bodyHtml: buildFeatureRows(features),
    ctaLabel: "Open Dashboard",
    ctaHref: dashboardHref,
    footerNote:
      "You can manage or cancel your subscription anytime under Alerts & Billing.",
  });

  const text = [
    subject,
    "",
    `${cleanPlan} is active.`,
    "",
    "Your $29/mo Pro subscription is confirmed and every feature is now unlocked in your workspace.",
    "",
    ...features.flatMap((item) => [`${item.title}: ${item.description}`, ""]),
    `Open Dashboard: ${dashboardHref}`,
  ]
    .join("\n")
    .trim();

  return { subject, html, text };
}

export async function sendProActivatedEmail(input: {
  to: string;
  sessionId: string;
  appUrl: string;
  planLabel?: string | null;
}): Promise<TransactionalEmailResult> {
  const email = buildProActivatedEmail({
    appUrl: input.appUrl,
    planLabel: input.planLabel,
  });
  return sendTransactionalEmail({
    to: input.to,
    subject: email.subject,
    html: email.html,
    text: email.text,
    idempotencyKey: buildProActivatedIdempotencyKey(input.sessionId),
  });
}

export interface BuildSubscriptionCanceledEmailInput {
  appUrl: string;
}

export function buildSubscriptionCanceledEmail(
  input: BuildSubscriptionCanceledEmailInput
): {
  subject: string;
  html: string;
  text: string;
} {
  const dashboardHref = resolveDashboardUrl(input.appUrl);
  const subject = "Your FindLeads Pro subscription has ended";

  const html = buildTransactionalLayout({
    subject,
    preheader: "Billing has ended and your workspace is back on the Free plan.",
    heading: "Your Pro subscription has ended.",
    intro:
      "Billing has ended and your account has returned to the Free plan. Your saved scans, pipeline leads, research dossiers and alert settings remain intact.",
    bodyHtml: buildFeatureRows([
      {
        title: "Your data stays intact",
        description:
          "Saved leads, research contacts, monitors and preferences are preserved on your account.",
      },
      {
        title: "Back on Free",
        description:
          "You can still run live scans, preview buyer threads and use your free Reply Studio draft.",
      },
    ]),
    ctaLabel: "Open Dashboard",
    ctaHref: dashboardHref,
    footerNote:
      "You can resubscribe anytime from Alerts & Billing in your dashboard.",
  });

  const text = [
    subject,
    "",
    "Your Pro subscription has ended.",
    "",
    "Billing has ended and your account has returned to the Free plan. Your saved scans, pipeline leads, research dossiers and alert settings remain intact.",
    "",
    `Open Dashboard: ${dashboardHref}`,
  ]
    .join("\n")
    .trim();

  return { subject, html, text };
}

export async function sendSubscriptionCanceledEmail(input: {
  to: string;
  subscriptionId: string;
  appUrl: string;
}): Promise<TransactionalEmailResult> {
  const email = buildSubscriptionCanceledEmail({ appUrl: input.appUrl });
  return sendTransactionalEmail({
    to: input.to,
    subject: email.subject,
    html: email.html,
    text: email.text,
    idempotencyKey: buildSubscriptionCanceledIdempotencyKey(input.subscriptionId),
  });
}
