import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import {
  deleteMonitorForUser,
  MonitorLimitError,
  updateMonitorForUser,
} from "@/lib/radar/monitors";
import { isPlatform, type Platform, type TimeWindow } from "@/lib/radar/types";

export const dynamic = "force-dynamic";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const ctx = await getCurrentUserContext();
  if (!ctx.user) {
    return NextResponse.json(
      { error: "Sign in required." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!ctx.isPro) {
    return NextResponse.json(
      {
        error: "Upgrade to Pro ($29/mo) to update background monitors.",
        code: "PRO_REQUIRED",
      },
      { status: 402, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: {
    active?: unknown;
    minScore?: unknown;
    timeWindow?: unknown;
    platforms?: unknown;
    excludeKeywords?: unknown;
    customCompetitors?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const updated = await updateMonitorForUser(ctx.user.id, id, {
      ...(typeof body.active === "boolean" ? { active: body.active } : {}),
      ...(typeof body.minScore === "number"
        ? { minScore: body.minScore }
        : {}),
      ...(body.timeWindow === "7d" ||
      body.timeWindow === "30d" ||
      body.timeWindow === "evergreen"
        ? { timeWindow: body.timeWindow as TimeWindow }
        : {}),
      ...(Array.isArray(body.platforms)
        ? {
            platforms: body.platforms.filter((item): item is Platform =>
              isPlatform(item)
            ),
          }
        : {}),
      ...(Array.isArray(body.excludeKeywords)
        ? {
            excludeKeywords: body.excludeKeywords.filter(
              (item): item is string => typeof item === "string"
            ),
          }
        : {}),
      ...(Array.isArray(body.customCompetitors)
        ? {
            customCompetitors: body.customCompetitors.filter(
              (item): item is string => typeof item === "string"
            ),
          }
        : {}),
    });

    if (!updated) {
      return NextResponse.json(
        { error: "Monitor not found." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { monitor: updated },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    if (error instanceof MonitorLimitError) {
      return NextResponse.json(
        { error: error.message },
        { status: 409, headers: { "Cache-Control": "no-store" } }
      );
    }
    return NextResponse.json(
      { error: "Unable to update monitor." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const ctx = await getCurrentUserContext();
  if (!ctx.user) {
    return NextResponse.json(
      { error: "Sign in required." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!ctx.isPro) {
    return NextResponse.json(
      {
        error: "Upgrade to Pro ($29/mo) to remove monitors.",
        code: "PRO_REQUIRED",
      },
      { status: 402, headers: { "Cache-Control": "no-store" } }
    );
  }

  await deleteMonitorForUser(ctx.user.id, id);
  return NextResponse.json(
    { deleted: true, id },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
