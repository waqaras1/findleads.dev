import { after, NextResponse } from "next/server";
import type Stripe from "stripe";
import { mapSubscriptionStatusToPlan } from "@/lib/radar/billing";
import { captureServerEvent } from "@/lib/analytics/server";
import {
  sendProActivatedEmail,
  sendSubscriptionCanceledEmail,
} from "@/lib/radar/email";
import { flushPostHogLogs, postHogLog } from "@/lib/analytics/logs";
import { getStripeClient } from "@/lib/stripe";
import { createServiceRoleClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function extractId(
  value: string | { id: string } | null | undefined
): string | null {
  if (!value) return null;
  return typeof value === "string" ? value : value.id;
}

export async function POST(request: Request) {
  const stripe = getStripeClient();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const admin = createServiceRoleClient();

  if (!stripe || !webhookSecret || !admin) {
    return NextResponse.json(
      { error: "Stripe webhook dependencies are not configured." },
      { status: 503 }
    );
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json(
      { error: "Missing stripe-signature header." },
      { status: 400 }
    );
  }

  const rawBody = await request.text();
  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch {
    return NextResponse.json(
      { error: "Invalid Stripe webhook signature." },
      { status: 400 }
    );
  }

  try {
    const nowIso = new Date().toISOString();
    postHogLog("info", "stripe webhook event received", {
      stripe_event_type: event.type,
    });
    after(flushPostHogLogs);

    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId =
        session.metadata?.userId?.trim() ||
        session.client_reference_id?.trim() ||
        null;
      const customerId = extractId(session.customer);
      const subscriptionId = extractId(session.subscription);

      let recipientEmail =
        session.customer_details?.email?.trim() ||
        session.customer_email?.trim() ||
        "";

      if (userId) {
        await captureServerEvent(userId, "subscription_started", {
          subscriptionId,
        });
        await admin.from("profiles").upsert(
          {
            id: userId,
            email: recipientEmail || null,
            plan: "pro",
            stripe_customer_id: customerId,
            stripe_subscription_id: subscriptionId,
            updated_at: nowIso,
          },
          { onConflict: "id" }
        );
      } else if (customerId) {
        await admin
          .from("profiles")
          .update({
            plan: "pro",
            stripe_subscription_id: subscriptionId,
            updated_at: nowIso,
          })
          .eq("stripe_customer_id", customerId);
      }

      if (!recipientEmail) {
        const query = userId
          ? admin
              .from("profiles")
              .select("email")
              .eq("id", userId)
              .maybeSingle()
          : customerId
            ? admin
                .from("profiles")
                .select("email")
                .eq("stripe_customer_id", customerId)
                .maybeSingle()
            : null;
        if (query) {
          const { data: profileRow } = await query;
          const profileEmail =
            profileRow && typeof profileRow.email === "string"
              ? profileRow.email.trim()
              : "";
          if (profileEmail) recipientEmail = profileEmail;
        }
      }

      if (recipientEmail) {
        try {
          const appUrl =
            process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://findleads.dev";
          await sendProActivatedEmail({
            to: recipientEmail,
            sessionId: session.id,
            appUrl,
            planLabel: "FindLeads Pro",
          });
        } catch {
          // Non-blocking: never fail the Stripe webhook because email delivery failed
        }
      }
    } else if (event.type === "customer.subscription.updated") {
      const subscription = event.data.object as Stripe.Subscription;
      const nextPlan = mapSubscriptionStatusToPlan(subscription.status);
      const userId = subscription.metadata?.userId?.trim() || null;
      const customerId = extractId(subscription.customer);

      if (userId) {
        await admin
          .from("profiles")
          .update({
            plan: nextPlan,
            stripe_subscription_id: subscription.id,
            stripe_customer_id: customerId,
            updated_at: nowIso,
          })
          .eq("id", userId);
      } else if (customerId) {
        await admin
          .from("profiles")
          .update({
            plan: nextPlan,
            stripe_subscription_id: subscription.id,
            updated_at: nowIso,
          })
          .eq("stripe_customer_id", customerId);
      }
    } else if (event.type === "customer.subscription.deleted") {
      const subscription = event.data.object as Stripe.Subscription;
      const userId = subscription.metadata?.userId?.trim() || null;
      const customerId = extractId(subscription.customer);

      if (userId) {
        await captureServerEvent(userId, "subscription_canceled", {
          subscriptionId: subscription.id,
        });
        await admin
          .from("profiles")
          .update({
            plan: "free",
            updated_at: nowIso,
          })
          .eq("id", userId);
      } else if (customerId) {
        await admin
          .from("profiles")
          .update({
            plan: "free",
            updated_at: nowIso,
          })
          .eq("stripe_customer_id", customerId);
      } else {
        await admin
          .from("profiles")
          .update({
            plan: "free",
            updated_at: nowIso,
          })
          .eq("stripe_subscription_id", subscription.id);
      }

      let recipientEmail = "";
      const query = userId
        ? admin
            .from("profiles")
            .select("email")
            .eq("id", userId)
            .maybeSingle()
        : customerId
          ? admin
              .from("profiles")
              .select("email")
              .eq("stripe_customer_id", customerId)
              .maybeSingle()
          : admin
              .from("profiles")
              .select("email")
              .eq("stripe_subscription_id", subscription.id)
              .maybeSingle();
      const { data: profileRow } = await query;
      if (profileRow && typeof profileRow.email === "string") {
        recipientEmail = profileRow.email.trim();
      }

      if (recipientEmail) {
        try {
          const appUrl =
            process.env.NEXT_PUBLIC_APP_URL?.trim() || "https://findleads.dev";
          await sendSubscriptionCanceledEmail({
            to: recipientEmail,
            subscriptionId: subscription.id,
            appUrl,
          });
        } catch {
          // Non-blocking: never fail the Stripe webhook because email delivery failed
        }
      }
    }

    return NextResponse.json({ received: true }, { status: 200 });
  } catch {
    postHogLog("error", "stripe webhook event processing failed", {
      stripe_event_type: event.type,
    });
    after(flushPostHogLogs);
    return NextResponse.json(
      { error: "Failed to process Stripe webhook event." },
      { status: 500 }
    );
  }
}
