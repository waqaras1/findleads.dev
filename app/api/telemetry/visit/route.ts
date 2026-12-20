import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import {
  clampDurationMs,
  clampScrollPct,
  extractGeoFromHeaders,
  hashVisitorIdentity,
  isBotUserAgent,
  normalizeReferrer,
  normalizeTrackedPath,
  parseUserAgent,
} from "@/lib/admin/telemetry";
import { createServiceRoleClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || "0.0.0.0";
}

function cleanOptionalText(value: unknown, maxLength: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLength);
}

function cleanDimension(value: unknown): number | null {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.min(16_384, Math.floor(num));
}

export async function POST(request: Request) {
  const headers = request.headers;
  const userAgent = headers.get("user-agent");

  if (isBotUserAgent(userAgent)) {
    return NextResponse.json(
      { ignored: true },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { ignored: true },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const path = normalizeTrackedPath(
    typeof payload.path === "string" ? payload.path : null
  );
  if (!path) {
    return NextResponse.json(
      { ignored: true },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const rawSession = cleanOptionalText(payload.sessionId, 120);
  const sessionId =
    rawSession && UUID_PATTERN.test(rawSession)
      ? rawSession
      : `s_${hashVisitorIdentity(getClientIp(headers), userAgent ?? "", "session").slice(0, 24)}`;

  const admin = createServiceRoleClient();
  if (!admin) {
    return NextResponse.json(
      { visitId: null, skipped: true },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const geo = extractGeoFromHeaders(headers);
  const ua = parseUserAgent(userAgent);
  const ip = getClientIp(headers);
  const secret =
    process.env.TELEMETRY_HASH_SECRET?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "findleads-telemetry";
  const visitorHash = hashVisitorIdentity(ip, userAgent ?? "", secret);

  const currentHost = (() => {
    try {
      return new URL(request.url).hostname;
    } catch {
      return null;
    }
  })();
  const referrerInfo = normalizeReferrer(
    typeof payload.referrer === "string" ? payload.referrer : null,
    currentHost
  );

  let userId: string | null = null;
  try {
    const ctx = await getCurrentUserContext();
    userId = ctx.user?.id ?? null;
  } catch {
    userId = null;
  }

  try {
    const { data, error } = await admin
      .from("site_visits")
      .insert({
        session_id: sessionId,
        visitor_hash: visitorHash,
        user_id: userId,
        path,
        referrer: referrerInfo.referrer,
        referrer_host: referrerInfo.referrerHost,
        utm_source: cleanOptionalText(payload.utmSource, 120),
        utm_medium: cleanOptionalText(payload.utmMedium, 120),
        utm_campaign: cleanOptionalText(payload.utmCampaign, 160),
        country: geo.country,
        region: geo.region,
        city: geo.city,
        timezone: geo.timezone,
        device_type: ua.deviceType,
        os: ua.os,
        browser: ua.browser,
        viewport_w: cleanDimension(payload.viewportW),
        viewport_h: cleanDimension(payload.viewportH),
        duration_ms: clampDurationMs(payload.durationMs),
        max_scroll_pct: clampScrollPct(payload.maxScrollPct),
      })
      .select("id")
      .single();

    if (error || !data?.id) {
      return NextResponse.json(
        { visitId: null, skipped: true },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { visitId: String(data.id) },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { visitId: null, skipped: true },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }
}
