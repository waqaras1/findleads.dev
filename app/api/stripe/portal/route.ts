import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { getAppUrl, getStripeClient } from "@/lib/stripe";
import { createServiceRoleClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const stripe = getStripeClient();
  if (!stripe) {
    return NextResponse.json(
      { error: "Stripe billing is not configured on this server." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const admin = createServiceRoleClient();
  if (!admin) {
    return NextResponse.json(
      { error: "Supabase service role is not configured on this server." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const userCtx = await getCurrentUserContext();
  if (!userCtx.user) {
    return NextResponse.json(
      { error: "Please sign in to manage billing." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const { data: profile } = await admin
      .from("profiles")
      .select("stripe_customer_id")
      .eq("id", userCtx.user.id)
      .maybeSingle();

    const customerId =
      typeof profile?.stripe_customer_id === "string" &&
      profile.stripe_customer_id.trim()
        ? profile.stripe_customer_id.trim()
        : null;

    if (!customerId) {
      return NextResponse.json(
        { error: "No Stripe billing profile found for this account yet." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    const origin = getAppUrl(request);
    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${origin}/dashboard`,
    });

    return NextResponse.json(
      { url: portalSession.url },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unable to open billing portal.";

    if (/configuration|portal/i.test(message)) {
      return NextResponse.json(
        {
          error:
            "Billing portal is not enabled in this Stripe sandbox yet.",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { error: "Unable to open Stripe billing portal right now." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
