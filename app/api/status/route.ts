import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { STATUS_COOKIE_NAME, verifyStatusSessionToken } from "@/lib/status/auth";
import { probeStatusServices } from "@/lib/status/checks";

export const dynamic = "force-dynamic";

async function isAuthenticated(): Promise<boolean> {
  const store = await cookies();
  return verifyStatusSessionToken(store.get(STATUS_COOKIE_NAME)?.value);
}

export async function GET(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const url = new URL(request.url);
  const mode = url.searchParams.get("mode") === "deep" ? "deep" : "standard";
  const serviceId = url.searchParams.get("service")?.trim() || undefined;

  const result = await probeStatusServices({ mode, serviceId });
  const memory = process.memoryUsage();
  const runtime = {
    uptimeSec: Math.round(process.uptime()),
    heapUsedMb: Math.round((memory.heapUsed / 1024 / 1024) * 10) / 10,
    nodeVersion: process.version,
    env: process.env.NODE_ENV ?? "development",
  };

  return NextResponse.json(
    {
      overall: result.overall,
      runtime,
      checkedAt: result.checkedAt,
      summary: result.summary,
      services: result.services,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
