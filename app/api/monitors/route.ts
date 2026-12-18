import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import {
  createMonitorForUser,
  listMonitorHitsForUser,
  listMonitorsForUser,
  MonitorLimitError,
  MonitorValidationError,
} from "@/lib/radar/monitors";
import { isPlatform, type Platform, type TimeWindow } from "@/lib/radar/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await getCurrentUserContext();
  if (!ctx.user) {
    return NextResponse.json(
      { error: "Sign in required to view monitors." },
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

  const [monitors, hits] = await Promise.all([
    listMonitorsForUser(ctx.user.id),
    listMonitorHitsForUser(ctx.user.id, 40),
  ]);

  return NextResponse.json(
    { monitors, hits },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  const ctx = await getCurrentUserContext();
  if (!ctx.user) {
    return NextResponse.json(
      { error: "Sign in required to create a monitor." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!ctx.isPro) {
    return NextResponse.json(
      {
        error: "Upgrade to Pro ($29/mo) to monitor targets automatically.",
        code: "PRO_REQUIRED",
      },
      { status: 402, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: {
    mode?: unknown;
    target?: unknown;
    productName?: unknown;
    platforms?: unknown;
    customCompetitors?: unknown;
    excludeKeywords?: unknown;
    timeWindow?: unknown;
    minScore?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const target = typeof body.target === "string" ? body.target.trim() : "";
  if (!target) {
    return NextResponse.json(
      { error: "Provide a product URL or competitor name to monitor." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const mode = body.mode === "competitor" ? "competitor" : "url";
  const platforms = Array.isArray(body.platforms)
    ? body.platforms.filter((item): item is Platform => isPlatform(item))
    : undefined;
  const customCompetitors = Array.isArray(body.customCompetitors)
    ? body.customCompetitors.filter(
        (item): item is string => typeof item === "string"
      )
    : undefined;
  const excludeKeywords = Array.isArray(body.excludeKeywords)
    ? body.excludeKeywords.filter(
        (item): item is string => typeof item === "string"
      )
    : undefined;
  const timeWindow: TimeWindow | undefined =
    body.timeWindow === "7d" ||
    body.timeWindow === "30d" ||
    body.timeWindow === "evergreen"
      ? body.timeWindow
      : undefined;
  const minScore =
    typeof body.minScore === "number" ? body.minScore : undefined;

  try {
    const result = await createMonitorForUser(ctx.user.id, {
      mode,
      target,
      productName:
        typeof body.productName === "string" ? body.productName : undefined,
      platforms,
      customCompetitors,
      excludeKeywords,
      timeWindow,
      minScore,
    });

    return NextResponse.json(
      { monitor: result.monitor, created: result.created },
      { status: result.created ? 201 : 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof MonitorLimitError) {
      return NextResponse.json(
        { error: error.message },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }
    if (error instanceof MonitorValidationError) {
      return NextResponse.json(
        { error: error.message },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json(
      { error: "Unable to create monitor right now." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
}
