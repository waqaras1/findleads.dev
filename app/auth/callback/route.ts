import { NextResponse, type NextRequest } from "next/server";
import { sanitizeRedirectPath } from "@/lib/auth/redirect";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get("code");
  const next = searchParams.get("next");
  const errorParam = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");

  const origin =
    request.nextUrl.origin ||
    process.env.NEXT_PUBLIC_APP_URL?.trim()?.replace(/\/+$/, "") ||
    "http://localhost:3000";

  const safeNext = sanitizeRedirectPath(next, "/dashboard");

  if (errorParam || !code) {
    const message =
      errorDescription?.trim() ||
      "Google sign-in was canceled. Please try again.";
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(message)}`, origin),
      { status: 307, headers: { "Cache-Control": "no-store" } }
    );
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.redirect(
      new URL(
        `/login?error=${encodeURIComponent("Authentication is not configured on this server.")}`,
        origin
      ),
      { status: 307, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { error: exchangeError } =
    await supabase.auth.exchangeCodeForSession(code);

  if (exchangeError) {
    return NextResponse.redirect(
      new URL(
        `/login?error=${encodeURIComponent("Could not complete Google sign-in. Please try again or use email.")}`,
        origin
      ),
      { status: 307, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.redirect(new URL(safeNext, origin), {
    status: 307,
    headers: { "Cache-Control": "no-store" },
  });
}
