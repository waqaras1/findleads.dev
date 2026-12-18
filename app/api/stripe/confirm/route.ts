import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { getStripeClient } from "@/lib/stripe";
import { createServiceRoleClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const stripe = getStripeClient();
  const admin = createServiceRoleClient();

  if (!stripe || !admin) {
    return NextResponse.json(
      { error: "Stripe or Supabase admin is not configured on this server." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const userCtx = await getCurrentUserContext();
  if (!userCtx.user) {
    return NextResponse.json(
      { error: "Sign in required to confirm checkout session." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: { sessionId?: unknown };
  try {
    body = (await request.json()) as { sessionId?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const sessionId =
    typeof body.sessionId === "string" ? body.sessionId.trim() : "";
  if (!sessionId || !sessionId.startsWith("cs_")) {
    return NextResponse.json(
      { error: "Invalid Stripe Checkout sessionId." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const ownerId =
      session.client_reference_id?.trim() ||
      session.metadata?.supabase_user_id?.trim() ||
      session.metadata?.userId?.trim() ||
      "";

    if (!ownerId || ownerId !== userCtx.user.id) {
      return NextResponse.json(
        { error: "Checkout session does not belong to the signed-in user." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    const isPaid =
      session.payment_status === "paid" || session.status === "complete";
    if (!isPaid) {
      return NextResponse.json(
        { isPro: userCtx.isPro, error: "Checkout session is not paid yet." },
        { status: 402, headers: { "Cache-Control": "no-store" } }
      );
    }

    const customerId =
      typeof session.customer === "string"
        ? session.customer
        : (session.customer?.id ?? null);
    const subscriptionId =
      typeof session.subscription === "string"
        ? session.subscription
        : (session.subscription?.id ?? null);

    const { error: upsertError } = await admin.from("profiles").upsert(
      {
        id: userCtx.user.id,
        email: userCtx.user.email || null,
        plan: "pro",
        stripe_customer_id: customerId,
        stripe_subscription_id: subscriptionId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );

    if (upsertError) {
      console.error("[stripe/confirm] profile upsert failed:", upsertError);
      return NextResponse.json(
        {
          error:
            "Unable to update Pro plan in database. Ensure supabase/schema.sql has been applied.",
        },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { isPro: true },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to verify Stripe Checkout session." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
