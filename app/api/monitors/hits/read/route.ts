import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { markMonitorHitsRead } from "@/lib/radar/monitors";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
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
        error: "Upgrade to Pro ($29/mo) to manage monitor hits.",
        code: "PRO_REQUIRED",
      },
      { status: 402, headers: { "Cache-Control": "no-store" } }
    );
  }

  let hitIds: string[] | undefined;
  try {
    const text = await request.text();
    if (text.trim()) {
      const body = JSON.parse(text) as { hitIds?: unknown };
      if (Array.isArray(body.hitIds)) {
        hitIds = body.hitIds.filter(
          (item): item is string => typeof item === "string"
        );
      }
    }
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  await markMonitorHitsRead(ctx.user.id, hitIds);
  return NextResponse.json(
    { ok: true },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
