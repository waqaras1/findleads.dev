import { NextResponse } from "next/server";
import { requireAdminContext } from "@/lib/admin/auth";
import { getAdminUserActivity } from "@/lib/admin/queries";

export const dynamic = "force-dynamic";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminContext();
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.status === 401 ? "Sign in required." : "Forbidden." },
      { status: auth.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { id } = await context.params;
  const userId = (id ?? "").trim();
  if (!UUID_PATTERN.test(userId)) {
    return NextResponse.json(
      { error: "Invalid user id." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const activity = await getAdminUserActivity(userId);
  return NextResponse.json(activity, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
