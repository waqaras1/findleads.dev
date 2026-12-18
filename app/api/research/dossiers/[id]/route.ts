import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { deleteDossierForUser } from "@/lib/research/store";

export const dynamic = "force-dynamic";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await getCurrentUserContext();
  if (!ctx.user) {
    return NextResponse.json(
      { error: "Sign in required." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { id } = await context.params;
  if (!id?.trim()) {
    return NextResponse.json(
      { error: "Invalid dossier id." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  await deleteDossierForUser(ctx.user.id, id.trim());
  return NextResponse.json(
    { ok: true },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
