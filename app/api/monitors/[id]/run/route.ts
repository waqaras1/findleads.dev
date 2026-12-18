import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import {
  executeMonitorRun,
  getMonitorByIdForUser,
} from "@/lib/radar/monitors";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const RUN_WINDOW_MS = 15 * 60 * 1_000;
const RUN_MAX_PER_WINDOW = 6;

const globalForMonitorRuns = globalThis as typeof globalThis & {
  __findLeadsManualMonitorRuns?: Map<string, number[]>;
};

function checkMonitorRunRateLimit(userId: string): boolean {
  if (!globalForMonitorRuns.__findLeadsManualMonitorRuns) {
    globalForMonitorRuns.__findLeadsManualMonitorRuns = new Map();
  }
  const map = globalForMonitorRuns.__findLeadsManualMonitorRuns;
  const now = Date.now();
  const cutoff = now - RUN_WINDOW_MS;
  const recent = (map.get(userId) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= RUN_MAX_PER_WINDOW) {
    map.set(userId, recent);
    return false;
  }
  recent.push(now);
  map.set(userId, recent);
  return true;
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const ctx = await getCurrentUserContext();
  if (!ctx.user) {
    return NextResponse.json(
      { error: "Sign in required to run monitors." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!ctx.isPro) {
    return NextResponse.json(
      {
        error: "Upgrade to Pro ($29/mo) to run background monitors.",
        code: "PRO_REQUIRED",
      },
      { status: 402, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!checkMonitorRunRateLimit(ctx.user.id)) {
    return NextResponse.json(
      {
        error:
          "Too many manual monitor runs right now. Please wait a few minutes.",
      },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  const monitor = await getMonitorByIdForUser(ctx.user.id, id);
  if (!monitor) {
    return NextResponse.json(
      { error: "Monitor not found." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const summary = await executeMonitorRun(monitor, ctx);
    return NextResponse.json(
      { summary },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to complete monitor check right now." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
