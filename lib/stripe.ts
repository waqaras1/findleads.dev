import Stripe from "stripe";

const globalForStripe = globalThis as typeof globalThis & {
  __findLeadsStripe?: Stripe;
};

export function isStripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
}

export function getStripeClient(): Stripe | null {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) return null;

  if (!globalForStripe.__findLeadsStripe) {
    globalForStripe.__findLeadsStripe = new Stripe(secretKey);
  }

  return globalForStripe.__findLeadsStripe;
}

export function getAppUrl(request: Request): string {
  const envUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, "");
  }
  return new URL(request.url).origin.replace(/\/+$/, "");
}
