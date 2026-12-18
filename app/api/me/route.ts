import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await getCurrentUserContext();
  return NextResponse.json(
    {
      authenticated: Boolean(ctx.user),
      user: ctx.user,
      plan: ctx.plan,
      isPro: ctx.isPro,
      alertFrequency: ctx.alertFrequency,
      alertPlatforms: ctx.alertPlatforms,
      alertWebhookUrl: ctx.alertWebhookUrl,
      brandVoice: ctx.brandVoice,
      emailDigestEnabled: ctx.emailDigestEnabled,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
