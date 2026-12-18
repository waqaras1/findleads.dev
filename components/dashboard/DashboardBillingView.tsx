"use client";

import { useState } from "react";
import {
  CheckIcon,
  LockIcon,
  PlatformIcon,
} from "@/components/icons/PlatformIcons";
import type { AlertFrequency } from "@/lib/auth/plan";
import type { Platform } from "@/lib/radar/types";

const PRO_PERKS = [
  "Every live buyer thread and direct link unlocked",
  "Unlimited Reply Studio drafts in all 3 tones",
  "Saved pipeline from New to Replied to Won",
  "Instant and daily buyer alerts",
] as const;

const CADENCE_OPTIONS: readonly { id: AlertFrequency; label: string }[] = [
  { id: "instant", label: "Instant" },
  { id: "daily", label: "Daily digest" },
  { id: "off", label: "Off" },
];

const PLATFORM_OPTIONS: readonly { id: Platform; label: string }[] = [
  { id: "reddit", label: "Reddit" },
  { id: "x", label: "X" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "hn", label: "HN" },
];

interface DashboardBillingViewProps {
  userEmail: string;
  isPro: boolean;
  alertFrequency: AlertFrequency;
  alertPlatforms: Platform[];
  checkoutLoading: boolean;
  onSaveAlerts: (
    frequency: AlertFrequency,
    platforms: Platform[]
  ) => Promise<boolean>;
  onUpgradeCheckout: () => void;
}

export function DashboardBillingView({
  userEmail,
  isPro,
  alertFrequency,
  alertPlatforms,
  checkoutLoading,
  onSaveAlerts,
  onUpgradeCheckout,
}: DashboardBillingViewProps) {
  const [savingAlerts, setSavingAlerts] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const handleCadenceChange = async (next: AlertFrequency) => {
    if (!isPro) return;
    setSavingAlerts(true);
    setSavedNotice(null);
    const ok = await onSaveAlerts(next, alertPlatforms);
    setSavingAlerts(false);
    if (ok) {
      setSavedNotice("Saved");
      window.setTimeout(() => setSavedNotice(null), 2000);
    }
  };

  const handlePlatformToggle = async (platform: Platform) => {
    if (!isPro) return;
    const exists = alertPlatforms.includes(platform);
    const nextPlatforms = exists
      ? alertPlatforms.filter((p) => p !== platform)
      : [...alertPlatforms, platform];
    if (nextPlatforms.length === 0) return;

    setSavingAlerts(true);
    setSavedNotice(null);
    const ok = await onSaveAlerts(alertFrequency, nextPlatforms);
    setSavingAlerts(false);
    if (ok) {
      setSavedNotice("Saved");
      window.setTimeout(() => setSavedNotice(null), 2000);
    }
  };

  return (
    <div className="px-4 py-6 sm:px-6">
      <div className="max-w-2xl space-y-6">
        <div>
          <h1 className="text-lg font-semibold tracking-[-0.02em] text-white">
            Alerts &amp; Billing
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Manage your subscription and buyer alert preferences for{" "}
            <span className="font-mono text-zinc-300">{userEmail}</span>.
          </p>
        </div>

        <section className="rounded-xl border border-white/[0.08] bg-[#0E0E11] p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-zinc-400">Current plan</p>
              <div className="mt-1 flex items-center gap-2">
                {isPro && (
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-[#10B981]"
                  />
                )}
                <h2 className="text-base font-semibold text-white">
                  {isPro ? "Pro ($29 / month)" : "Free"}
                </h2>
              </div>
            </div>

            {isPro && (
              <span className="text-xs text-zinc-400">Active subscription</span>
            )}
          </div>

          <ul className="mt-5 space-y-2.5 text-[13px] text-zinc-300">
            {PRO_PERKS.map((perk) => (
              <li key={perk} className="flex items-start gap-2.5">
                <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                <span>{perk}</span>
              </li>
            ))}
          </ul>

          {!isPro && (
            <div className="mt-6 space-y-2.5 border-t border-white/[0.06] pt-5">
              <button
                type="button"
                disabled={checkoutLoading}
                onClick={onUpgradeCheckout}
                className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center justify-center rounded-full bg-[#10B981] px-5 py-2.5 text-xs font-semibold text-[#04120C] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_-4px_rgba(16,185,129,0.40)] transition-colors hover:text-[#04120C] disabled:opacity-60"
              >
                <span>
                  {checkoutLoading
                    ? "Redirecting..."
                    : "Upgrade to Pro — $29/mo"}
                </span>
              </button>
              <p className="font-mono text-[11px] text-zinc-500">
                Test mode enabled · Use card 4242 4242 4242 4242
              </p>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-white/[0.08] bg-[#0E0E11] p-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">
                Buyer Alerts
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Choose how often you receive high-intent buyer matches and which
                platforms to include.
              </p>
            </div>
            {savedNotice && (
              <span className="text-xs font-medium text-[#10B981]">
                {savedNotice}
              </span>
            )}
          </div>

          {!isPro && (
            <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-amber-300">
              <LockIcon className="h-3.5 w-3.5 shrink-0" />
              <span>Upgrade to Pro above to configure recurring alerts.</span>
            </p>
          )}

          <div className="mt-5 space-y-5">
            <div>
              <p className="mb-2 text-xs font-medium text-zinc-300">Cadence</p>
              <div className="inline-flex flex-wrap gap-1.5 rounded-lg border border-white/[0.08] bg-[#09090B] p-1">
                {CADENCE_OPTIONS.map((option) => {
                  const isActive = alertFrequency === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      disabled={!isPro || savingAlerts}
                      onClick={() => handleCadenceChange(option.id)}
                      className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        isActive
                          ? "bg-white/[0.12] text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-zinc-300">
                Platforms
              </p>
              <div className="flex flex-wrap gap-2">
                {PLATFORM_OPTIONS.map((platform) => {
                  const isEnabled = alertPlatforms.includes(platform.id);
                  return (
                    <button
                      key={platform.id}
                      type="button"
                      aria-pressed={isEnabled}
                      disabled={!isPro || savingAlerts}
                      onClick={() => handlePlatformToggle(platform.id)}
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        isEnabled
                          ? "border-white/25 bg-white/[0.08] text-white"
                          : "border-white/[0.08] bg-transparent text-zinc-500 hover:text-zinc-300"
                      }`}
                    >
                      <PlatformIcon platform={platform.id} />
                      <span>{platform.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
