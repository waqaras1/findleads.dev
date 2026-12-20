import { NextResponse } from "next/server";
import { parseAdminEmails, requireAdminContext } from "@/lib/admin/auth";
import { getAdminOverview, type AdminRange } from "@/lib/admin/queries";

export const dynamic = "force-dynamic";

function resolveRange(value: string | null): AdminRange {
  if (value === "24h" || value === "30d") return value;
  return "7d";
}

export async function GET(request: Request) {
  const auth = await requireAdminContext();
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.status === 401 ? "Sign in required." : "Forbidden." },
      { status: auth.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const url = new URL(request.url);
  const range = resolveRange(url.searchParams.get("range"));
  const excludeSelf = url.searchParams.get("excludeSelf") === "1";

  const adminEmails = parseAdminEmails(process.env.ADMIN_EMAILS);
  const excludeAdminEmails = excludeSelf ? adminEmails : [];

  const overview = await getAdminOverview({ range, excludeAdminEmails });
  return NextResponse.json(overview, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
