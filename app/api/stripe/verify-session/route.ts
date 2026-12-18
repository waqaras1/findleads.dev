import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { getStripeClient } from "@/lib/stripe";
import { createServiceRoleClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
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
      { error: "Sign in required to verify checkout session." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { searchParams } = new URL(request.url);
  const sessionId = searchParams.get("session_id")?.trim();
  if (!sessionId) {
    return NextResponse.json(
      { error: "Missing session_id parameter." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const ownerId =
      session.metadata?.userId?.trim() ||
      session.client_reference_id?.trim() ||
      "";

    if (ownerId !== userCtx.user.id) {
      return NextResponse.json(
        { error: "Checkout session does not belong to the signed-in user." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    const isPaid =
      session.payment_status === "paid" || session.status === "complete";
    if (!isPaid) {
      return NextResponse.json(
        { upgraded: false, plan: userCtx.plan },
        { status: 402, headers: { "Cache-Control": "no-store" } }
      );
    }

    const customerId =
      typeof session.customer === "string"
        ? session.customer
        : session.customer?.id ?? null;
    const subscriptionId =
      typeof session.subscription === "string"
        ? session.subscription
        : session.subscription?.id ?? null;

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
      console.error("[stripe/verify-session] profile upsert failed:", upsertError);
      return NextResponse.json(
        { error: "Unable to update Pro plan in database. Ensure supabase/schema.sql has been applied." },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { upgraded: true, plan: "pro" },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to verify Stripe Checkout session." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
