import { NextResponse } from "next/server";
import { getAvailableResearchModels } from "@/lib/radar/llm-models";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      timestamp: new Date().toISOString(),
      services: {
        serper: Boolean(process.env.SERPER_API_KEY),
        nativeReddit: Boolean(process.env.SCRAPECREATORS_API_KEY),
        nativeX: Boolean(
          process.env.SCRAPECREATORS_API_KEY || process.env.SERPER_API_KEY
        ),
        nativeLinkedIn: Boolean(
          process.env.APIFY_API_TOKEN || process.env.SCRAPECREATORS_API_KEY
        ),
        voyageRerank: Boolean(process.env.VOYAGE_API_KEY),
        mailsSo: Boolean(process.env.MAILS_SO_API_KEY),
        millionVerifier: Boolean(process.env.MILLIONVERIFIER_API_KEY),
        apifyVerifier: Boolean(
          process.env.APIFY_API_TOKEN || process.env.APIFY_TOKEN
        ),
        icypeas: Boolean(process.env.ICYPEAS_API_KEY),
        llm: Boolean(
          process.env.GEMINI_API_KEY ||
            process.env.ANTHROPIC_API_KEY ||
            process.env.OPENAI_API_KEY
        ),
        availableModels: getAvailableResearchModels(),
        supabasePublic: Boolean(
          process.env.NEXT_PUBLIC_SUPABASE_URL &&
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
        ),
        supabaseServiceRole: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
        stripeCheckout: Boolean(process.env.STRIPE_SECRET_KEY),
        stripeWebhook: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
        posthog: Boolean(process.env.NEXT_PUBLIC_POSTHOG_KEY),
      },
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
