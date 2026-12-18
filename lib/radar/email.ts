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

export async function sendDigestEmail(input: {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey: string;
}): Promise<{ ok: boolean; id?: string; skipped?: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      ok: false,
      skipped: true,
      error: "Email delivery is not configured on this server.",
    };
  }

  const from =
    process.env.RESEND_FROM_EMAIL?.trim() ||
    "FindLeads.dev <alerts@findleads.dev>";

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
        to: [input.to],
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
