import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  executeMonitorRun,
  listDueProMonitorsForCron,
} from "@/lib/radar/monitors";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function timingSafeBearerEquals(authHeader: string, secret: string): boolean {
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization")?.trim() ?? "";
  if (!authHeader) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) {
    return NextResponse.json(
      { error: "Cron secret is not configured on this server." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!timingSafeBearerEquals(authHeader, cronSecret)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const due = await listDueProMonitorsForCron(8);
  let processed = 0;
  let totalNewHits = 0;
  let emailsSent = 0;
  let webhooksSent = 0;

  for (const item of due) {
    try {
      const summary = await executeMonitorRun(item.monitor, item.delivery);
      processed += 1;
      totalNewHits += summary.newHitsCount;
      if (summary.emailDelivered) emailsSent += 1;
      if (summary.webhookDelivered) webhooksSent += 1;
    } catch {
      // Continue processing remaining due monitors cleanly
    }
  }

  return NextResponse.json(
    {
      processed,
      totalNewHits,
      emailsSent,
      webhooksSent,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
