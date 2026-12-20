import assert from "node:assert/strict";
import test from "node:test";
import {
  getFirstName,
  getOnboardingStorageKey,
  shouldAutoOpenOnboarding,
  type OnboardingAutoOpenInput,
} from "./onboarding.ts";

test("getFirstName returns a capitalized first word from a real display name", () => {
  assert.equal(getFirstName("Waqar Ahmed"), "Waqar");
  assert.equal(getFirstName("  waqar ahmed  "), "Waqar");
  assert.equal(getFirstName("Ada"), "Ada");
});

test("getFirstName returns null when no real alphabetic name exists", () => {
  assert.equal(getFirstName(null), null);
  assert.equal(getFirstName(undefined), null);
  assert.equal(getFirstName(""), null);
  assert.equal(getFirstName("   "), null);
  assert.equal(getFirstName("12345"), null);
  assert.equal(getFirstName("cursormike"), "Cursormike");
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
