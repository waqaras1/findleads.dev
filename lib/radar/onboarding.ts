export type OnboardingGoal = "product" | "competitor" | "contact";

export function isOnboardingGoal(value: unknown): value is OnboardingGoal {
  return value === "product" || value === "competitor" || value === "contact";
}

function capitalizeWord(word: string): string {
  const lower = word.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export function getFirstName(
  displayName?: string | null,
  email?: string | null
): string {
  if (displayName) {
    const firstWord = displayName.trim().split(/\s+/)[0] ?? "";
    const cleaned = firstWord.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, "");
    if (cleaned && /^[A-Za-z]+$/.test(cleaned)) {
      return capitalizeWord(cleaned);
    }
  }

  if (email) {
    const localPart = email.trim().split("@")[0] ?? "";
    const prefix = localPart.split(/[._+]/)[0] ?? "";
    const alphaPrefix = prefix.match(/^[A-Za-z]+/)?.[0] ?? "";
    if (alphaPrefix) {
      return capitalizeWord(alphaPrefix);
    }
  }

  return "there";
}

export interface OnboardingAutoOpenInput {
  onboardingCompleted: boolean;
  localDismissed: boolean;
  isUpgradedReturn: boolean;
  proWelcomeOpen: boolean;
  hasInitialScanId: boolean;
  recentScansCount: number;
  savedLeadsCount: number;
  dossiersCount: number;
}

export function shouldAutoOpenOnboarding(
  input: OnboardingAutoOpenInput
): boolean {
  return (
    input.onboardingCompleted === false &&
    input.localDismissed === false &&
    input.isUpgradedReturn === false &&
    input.proWelcomeOpen === false &&
    input.hasInitialScanId === false &&
    input.recentScansCount === 0 &&
    input.savedLeadsCount === 0 &&
    input.dossiersCount === 0
  );
}

export function getOnboardingStorageKey(userId: string): string {
  return `fl_onboarding_v1_${userId}`;
}
