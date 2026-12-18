import { NextResponse } from "next/server";
import type Stripe from "stripe";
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
      { error: "Please sign in before upgrading to Pro." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: { scanId?: unknown } = {};
  try {
    body = (await request.json()) as { scanId?: unknown };
  } catch {
    body = {};
  }

  const scanId =
    typeof body.scanId === "string" && body.scanId.trim()
      ? body.scanId.trim()
      : "";

  try {
    const { data: profile } = await admin
      .from("profiles")
      .select("stripe_customer_id")
      .eq("id", userCtx.user.id)
      .maybeSingle();

    let customerId =
      typeof profile?.stripe_customer_id === "string" &&
      profile.stripe_customer_id
        ? profile.stripe_customer_id
        : null;

    if (!customerId) {
      const customer = await stripe.customers.create({
        email: userCtx.user.email || undefined,
        metadata: {
          userId: userCtx.user.id,
        },
      });
      customerId = customer.id;

      await admin
        .from("profiles")
        .upsert(
          {
            id: userCtx.user.id,
            email: userCtx.user.email || null,
            stripe_customer_id: customerId,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" }
        );
    }

    const appUrl = getAppUrl(request);
    const configuredPriceId = process.env.STRIPE_PRICE_ID_PRO?.trim();

    const lineItems = configuredPriceId
      ? [{ price: configuredPriceId, quantity: 1 }]
      : [
          {
            price_data: {
              currency: "usd",
              product_data: {
                name: "FindLeads.dev Pro",
                description:
                  "All live buyer threads unredacted, unlimited scans, all 3 Reply Studio tones, and Saved Pipeline.",
                tax_code: "txcd_10103001",
              },
              recurring: {
                interval: "month" as const,
              },
              unit_amount: 2900,
            },
            quantity: 1,
          },
        ];

    const scanQuery = scanId ? `&scanId=${encodeURIComponent(scanId)}` : "";
    const sessionParams: Stripe.Checkout.SessionCreateParams = {
      mode: "subscription",
      customer: customerId,
      client_reference_id: userCtx.user.id,
      line_items: lineItems,
      metadata: {
        userId: userCtx.user.id,
        scanId,
      },
      subscription_data: {
        metadata: {
          userId: userCtx.user.id,
        },
      },
      success_url: `${appUrl}/dashboard?upgraded=true${scanQuery}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/dashboard?checkout_canceled=true${scanQuery}`,
    };

    let session: Stripe.Checkout.Session;
    try {
      session = await stripe.checkout.sessions.create(sessionParams);
    } catch (checkoutError) {
      const message =
        checkoutError instanceof Error
          ? checkoutError.message
          : String(checkoutError);
      if (/managed_payments|tax code|tax_code/i.test(message)) {
        session = await stripe.checkout.sessions.create({
          ...sessionParams,
          managed_payments: { enabled: false },
        });
      } else {
        throw checkoutError;
      }
    }

    if (!session.url) {
      return NextResponse.json(
        { error: "Unable to create Stripe Checkout URL." },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { url: session.url },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[stripe/checkout] failed:", error);
    return NextResponse.json(
      { error: "Unable to initialize Stripe Checkout session." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
