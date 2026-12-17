import type { Platform } from "@/lib/radar/types";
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
  } | null;
  plan: UserPlan;
  isPro: boolean;
  alertFrequency: AlertFrequency;
  alertPlatforms: Platform[];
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
  const valid = value.filter(
    (item): item is Platform =>
      item === "reddit" ||
      item === "x" ||
      item === "linkedin" ||
      item === "hn"
  );
  return valid.length > 0 ? Array.from(new Set(valid)) : [...DEFAULT_ALERT_PLATFORMS];
}

export async function getCurrentUserContext(): Promise<UserContext> {
  const defaultContext: UserContext = {
    user: null,
    plan: "free",
    isPro: false,
    alertFrequency: "daily",
    alertPlatforms: [...DEFAULT_ALERT_PLATFORMS],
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

    const { data: profileRow } = await reader
      .from("profiles")
      .select("plan, alert_frequency, alert_platforms")
      .eq("id", user.id)
      .maybeSingle();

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

    return {
      user: {
        id: user.id,
        email: user.email ?? "",
      },
      plan,
      isPro: plan === "pro",
      alertFrequency: sanitizeAlertFrequency(profileRow?.alert_frequency),
      alertPlatforms: sanitizeAlertPlatforms(profileRow?.alert_platforms),
    };
  } catch {
    return defaultContext;
  }
}
