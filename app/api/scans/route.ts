import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { listRecentScansForUser } from "@/lib/radar/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const userCtx = await getCurrentUserContext();
  if (!userCtx.user) {
    return NextResponse.json(
      { error: "Sign in required to view recent scans." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const scans = await listRecentScansForUser(userCtx.user.id, 15);
  return NextResponse.json(
    { scans },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
