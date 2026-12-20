import { NextResponse } from "next/server";
import { getCurrentUserContext } from "@/lib/auth/plan";
import { getAvailableResearchModels } from "@/lib/radar/llm-models";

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
      onboardingCompleted: ctx.user?.onboardingCompleted ?? false,
      onboardingGoal: ctx.user?.onboardingGoal ?? null,
      availableModels: getAvailableResearchModels(),
    },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
