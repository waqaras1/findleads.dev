import { NextResponse } from "next/server";
import { clampDurationMs, clampScrollPct } from "@/lib/admin/telemetry";
import { createServiceRoleClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  try {
    let payload: Record<string, unknown> = {};
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      payload = (await request.json()) as Record<string, unknown>;
    } else {
      const text = await request.text();
      try {
        payload = JSON.parse(text) as Record<string, unknown>;
      } catch {
        payload = {};
      }
    }

    const visitId = typeof payload.visitId === "string" ? payload.visitId.trim() : "";
    const sessionId =
      typeof payload.sessionId === "string" ? payload.sessionId.trim() : "";
    if (!UUID_PATTERN.test(visitId) || !sessionId) {
      return NextResponse.json(
        { ok: true },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    const durationMs = clampDurationMs(payload.durationMs);
    const maxScrollPct = clampScrollPct(payload.maxScrollPct);

    const admin = createServiceRoleClient();
    if (!admin) {
      return NextResponse.json(
        { ok: true },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    const { data: existing } = await admin
      .from("site_visits")
      .select("duration_ms, max_scroll_pct")
      .eq("id", visitId)
      .eq("session_id", sessionId)
      .maybeSingle();

    if (!existing) {
      return NextResponse.json(
        { ok: true },
        { status: 200, headers: { "Cache-Control": "no-store" } }
      );
    }

    const nextDuration = Math.max(
      clampDurationMs((existing as { duration_ms?: number }).duration_ms ?? 0),
      durationMs
    );
    const nextScroll = Math.max(
      clampScrollPct(
        (existing as { max_scroll_pct?: number }).max_scroll_pct ?? 0
      ),
      maxScrollPct
    );

    await admin
      .from("site_visits")
      .update({
        duration_ms: nextDuration,
        max_scroll_pct: nextScroll,
        ended_at: new Date().toISOString(),
      })
      .eq("id", visitId)
      .eq("session_id", sessionId);
  } catch {
    // Fail-safe: telemetry pings never surface errors
  }

  return NextResponse.json(
    { ok: true },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
