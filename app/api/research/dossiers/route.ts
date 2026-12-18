import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { listDossiersForUser } from "@/lib/research/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await getCurrentUserContext();
  if (!ctx.user) {
    return NextResponse.json(
      { error: "Sign in required to view saved research." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const dossiers = await listDossiersForUser(ctx.user.id, 25);
  return NextResponse.json(
    { dossiers, isPro: ctx.isPro },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
