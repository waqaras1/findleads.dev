import {
  isEmptyBrandVoice,
  sanitizeBrandVoice,
} from "@/lib/radar/brand-voice";
import {
  type BrandVoiceProfile,
  isPlatform,
  type Platform,
} from "@/lib/radar/types";
import {
  isOnboardingGoal,
  type OnboardingGoal,
} from "@/lib/radar/onboarding";
import {
  createServerSupabaseClient,
  createServiceRoleClient,
} from "@/lib/supabase/server";

export type UserPlan = "free" | "pro";
export type AlertFrequency = "instant" | "daily" | "off";

export interface UserContext {
  user: {
    id: string;
    email: string;
    displayName: string | null;
    onboardingCompleted: boolean;
    onboardingGoal: OnboardingGoal | null;
  } | null;
  plan: UserPlan;
  isPro: boolean;
  alertFrequency: AlertFrequency;
  alertPlatforms: Platform[];
  alertWebhookUrl: string | null;
  brandVoice: BrandVoiceProfile | null;
  emailDigestEnabled: boolean;
}

const DEFAULT_ALERT_PLATFORMS: Platform[] = [
  "reddit",
  "x",
  "linkedin",
  "hn",
];

function sanitizeAlertFrequency(value: unknown): AlertFrequency {
  if (value === "instant" || value === "daily" || value === "off") {
    return value;
  }
  return "daily";
}

function sanitizeAlertPlatforms(value: unknown): Platform[] {
  if (!Array.isArray(value)) return [...DEFAULT_ALERT_PLATFORMS];
  const valid = value.filter((item): item is Platform => isPlatform(item));
  return valid.length > 0 ? Array.from(new Set(valid)) : [...DEFAULT_ALERT_PLATFORMS];
}

export async function getCurrentUserContext(): Promise<UserContext> {
  const defaultContext: UserContext = {
    user: null,
    plan: "free",
    isPro: false,
    alertFrequency: "daily",
    alertPlatforms: [...DEFAULT_ALERT_PLATFORMS],
    alertWebhookUrl: null,
    brandVoice: null,
    emailDigestEnabled: true,
  };

  try {
    const supabase = await createServerSupabaseClient();
    if (!supabase) return defaultContext;

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) return defaultContext;

    const admin = createServiceRoleClient();
    const reader = admin ?? supabase;

    const { data: initialProfileRow, error: profileError } = await reader
      .from("profiles")
      .select(
        "plan, alert_frequency, alert_platforms, alert_webhook_url, brand_voice, email_digest_enabled"
      )
      .eq("id", user.id)
      .maybeSingle();

    let profileRow: {
      plan?: unknown;
      alert_frequency?: unknown;
      alert_platforms?: unknown;
      alert_webhook_url?: unknown;
      brand_voice?: unknown;
      email_digest_enabled?: unknown;
    } | null = initialProfileRow;

    if (profileError) {
      // Backwards-compatible fallback before brand_voice / email_digest_enabled / alert_webhook_url columns exist
      const fallbackRes = await reader
        .from("profiles")
        .select("plan, alert_frequency, alert_platforms")
        .eq("id", user.id)
        .maybeSingle();
      profileRow = fallbackRes.data
        ? {
            ...fallbackRes.data,
            alert_webhook_url: null,
            brand_voice: null,
            email_digest_enabled: true,
          }
        : null;
    }

    if (!profileRow && admin) {
      await admin
        .from("profiles")
        .upsert(
          {
            id: user.id,
            email: user.email ?? null,
            plan: "free",
          },
          { onConflict: "id" }
        );
    }

    const plan: UserPlan = profileRow?.plan === "pro" ? "pro" : "free";
    const parsedVoice = profileRow?.brand_voice
      ? sanitizeBrandVoice(profileRow.brand_voice)
      : null;

    const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
    const rawDisplayName =
      typeof metadata.full_name === "string" && metadata.full_name.trim()
        ? metadata.full_name.trim()
        : typeof metadata.name === "string" && metadata.name.trim()
          ? metadata.name.trim()
          : null;
    const rawGoal = metadata.onboarding_goal;

    return {
      user: {
        id: user.id,
        email: user.email ?? "",
        displayName: rawDisplayName,
        onboardingCompleted: Boolean(metadata.onboarding_completed),
        onboardingGoal: isOnboardingGoal(rawGoal) ? rawGoal : null,
      },
      plan,
      isPro: plan === "pro",
      alertFrequency: sanitizeAlertFrequency(profileRow?.alert_frequency),
      alertPlatforms: sanitizeAlertPlatforms(profileRow?.alert_platforms),
      alertWebhookUrl:
        typeof profileRow?.alert_webhook_url === "string" &&
        profileRow.alert_webhook_url.trim()
          ? profileRow.alert_webhook_url.trim()
          : null,
      brandVoice:
        parsedVoice && !isEmptyBrandVoice(parsedVoice) ? parsedVoice : null,
      emailDigestEnabled: profileRow?.email_digest_enabled !== false,
    };
  } catch {
    return defaultContext;
  }
}
