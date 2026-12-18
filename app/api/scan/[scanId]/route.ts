import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { buildScanResponse } from "@/lib/radar/response";
import { claimScanForUser, loadCompletedScan } from "@/lib/radar/store";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  context: { params: Promise<{ scanId: string }> }
) {
  const { scanId } = await context.params;
  const cleanScanId = scanId?.trim();

  if (!cleanScanId) {
    return NextResponse.json(
      { error: "Missing scanId." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const [record, userCtx] = await Promise.all([
    loadCompletedScan(cleanScanId),
    getCurrentUserContext(),
  ]);

  if (!record) {
    return NextResponse.json(
      { error: "Scan not found or expired." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (userCtx.user) {
    await claimScanForUser(cleanScanId, userCtx.user.id);
  }

  return NextResponse.json(buildScanResponse(record, userCtx.isPro), {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
