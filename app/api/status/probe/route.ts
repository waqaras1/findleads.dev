import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { STATUS_COOKIE_NAME, verifyStatusSessionToken } from "@/lib/status/auth";
import { probeStatusServices } from "@/lib/status/checks";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const store = await cookies();
  if (!verifyStatusSessionToken(store.get(STATUS_COOKIE_NAME)?.value)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const url = new URL(request.url);
  const serviceId = url.searchParams.get("service")?.trim().toLowerCase();
  if (!serviceId) {
    return NextResponse.json(
      { error: "Missing service parameter." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
  const mode = url.searchParams.get("mode") === "standard" ? "standard" : "deep";
  const result = await probeStatusServices({ mode, serviceId });

  return NextResponse.json(
    {
      overall: result.overall,
      checkedAt: result.checkedAt,
      summary: result.summary,
      services: result.services,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
