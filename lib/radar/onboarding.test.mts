import assert from "node:assert/strict";
import test from "node:test";
import {
  getFirstName,
  getOnboardingStorageKey,
  shouldAutoOpenOnboarding,
  type OnboardingAutoOpenInput,
} from "./onboarding.ts";

test("getFirstName prefers a clean first word from display name", () => {
  assert.equal(getFirstName("Waqar Ahmed", "someone@example.com"), "Waqar");
  assert.equal(getFirstName("  waqar ahmed  ", null), "Waqar");
  assert.equal(getFirstName("Ada", null), "Ada");
});

test("getFirstName returns null for email-only signups instead of using the handle", () => {
  assert.equal(getFirstName(null, "waqaras.dev@gmail.com"), null);
  assert.equal(getFirstName("", "waqar.dev@gmail.com"), null);
  assert.equal(getFirstName(null, "cursormike@example.com"), null);
  assert.equal(getFirstName(null, "jane_doe+test@example.com"), null);
});

test("getFirstName returns null when no usable alphabetic name exists", () => {
  assert.equal(getFirstName(null, null), null);
  assert.equal(getFirstName("", ""), null);
  assert.equal(getFirstName("12345", "98765@example.com"), null);
  assert.equal(getFirstName("   ", null), null);
});

test("getOnboardingStorageKey namespaces by user id", () => {
  assert.equal(getOnboardingStorageKey("user-123"), "fl_onboarding_v1_user-123");
});

const freshUser: OnboardingAutoOpenInput = {
  onboardingCompleted: false,
  localDismissed: false,
  isUpgradedReturn: false,
  proWelcomeOpen: false,
  hasInitialScanId: false,
  recentScansCount: 0,
  savedLeadsCount: 0,
  dossiersCount: 0,
};

test("shouldAutoOpenOnboarding returns true for a genuinely fresh user", () => {
  assert.equal(shouldAutoOpenOnboarding(freshUser), true);
});

test("shouldAutoOpenOnboarding returns false when any guard condition is active", () => {
  const guardedCases: Array<[string, Partial<OnboardingAutoOpenInput>]> = [
    ["onboardingCompleted", { onboardingCompleted: true }],
    ["localDismissed", { localDismissed: true }],
    ["isUpgradedReturn", { isUpgradedReturn: true }],
    ["proWelcomeOpen", { proWelcomeOpen: true }],
    ["hasInitialScanId", { hasInitialScanId: true }],
    ["recentScansCount > 0", { recentScansCount: 1 }],
    ["savedLeadsCount > 0", { savedLeadsCount: 1 }],
    ["dossiersCount > 0", { dossiersCount: 1 }],
  ];

  for (const [label, override] of guardedCases) {
    assert.equal(
      shouldAutoOpenOnboarding({ ...freshUser, ...override }),
      false,
      `expected onboarding to stay closed for ${label}`
    );
  }
});
