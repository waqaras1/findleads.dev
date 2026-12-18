"use client";

import { useState } from "react";
import {
  ArrowRightIcon,
  CheckIcon,
  LockIcon,
  PlatformIcon,
} from "@/components/icons/PlatformIcons";
import type { AlertFrequency } from "@/lib/auth/plan";
import {
  ALL_PLATFORMS,
  PLATFORM_DISPLAY_NAMES,
  type Platform,
} from "@/lib/radar/types";
import { parseAllowedWebhookUrl } from "@/lib/radar/webhook";

const PRO_PERKS = [
  "Every live buyer thread and direct link unlocked",
  "Unlimited Reply Studio drafts in all 3 tones",
  "Saved pipeline from New to Replied to Won",
  "Instant Slack and Discord webhook buyer alerts",
] as const;

const CADENCE_OPTIONS: readonly { id: AlertFrequency; label: string }[] = [
  { id: "instant", label: "Instant" },
  { id: "daily", label: "Daily digest" },
  { id: "off", label: "Off" },
];

const PLATFORM_OPTIONS = ALL_PLATFORMS.map((id) => ({
  id,
  label: PLATFORM_DISPLAY_NAMES[id],
}));

interface DashboardBillingViewProps {
  userEmail: string;
  isPro: boolean;
  alertFrequency: AlertFrequency;
  alertPlatforms: Platform[];
  alertWebhookUrl: string | null;
  checkoutLoading: boolean;
  onSaveAlerts: (
    frequency: AlertFrequency,
    platforms: Platform[],
    webhookUrl?: string | null
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpgradeCheckout: () => void;
}

export function DashboardBillingView({
  userEmail,
  isPro,
  alertFrequency,
  alertPlatforms,
  alertWebhookUrl,
  checkoutLoading,
  onSaveAlerts,
  onUpgradeCheckout,
}: DashboardBillingViewProps) {
  const [savingAlerts, setSavingAlerts] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const [webhookInput, setWebhookInput] = useState(alertWebhookUrl ?? "");
  const [webhookTouched, setWebhookTouched] = useState(false);
  const [webhookStatus, setWebhookStatus] = useState<{
    kind: "success" | "error";
    message: string;
  } | null>(null);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);

  const handleOpenBillingPortal = async () => {
    if (!isPro || portalLoading) return;
    setPortalError(null);
    setPortalLoading(true);
    try {
      const response = await fetch("/api/stripe/portal", {
        method: "POST",
      });
      const data = (await response.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
      };
      if (!response.ok || !data.url) {
        setPortalError(data.error ?? "Unable to open billing portal.");
        setPortalLoading(false);
        return;
      }
      window.location.assign(data.url);
    } catch {
      setPortalError("Network error connecting to billing portal.");
      setPortalLoading(false);
    }
  };

  const effectiveWebhookValue = webhookTouched
    ? webhookInput
    : (alertWebhookUrl ?? "");
  const trimmedWebhook = effectiveWebhookValue.trim();
  const webhookCheck = trimmedWebhook
    ? parseAllowedWebhookUrl(trimmedWebhook)
    : null;

  const handleCadenceChange = async (next: AlertFrequency) => {
    if (!isPro) return;
    setSavingAlerts(true);
    setSavedNotice(null);
    const result = await onSaveAlerts(next, alertPlatforms);
    setSavingAlerts(false);
    if (result.ok) {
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
    const result = await onSaveAlerts(alertFrequency, nextPlatforms);
    setSavingAlerts(false);
    if (result.ok) {
      setSavedNotice("Saved");
      window.setTimeout(() => setSavedNotice(null), 2000);
    }
  };

  const handleSaveWebhook = async () => {
    if (!isPro) return;
    setWebhookStatus(null);

    if (trimmedWebhook && webhookCheck && !webhookCheck.ok) {
      setWebhookStatus({ kind: "error", message: webhookCheck.error });
      return;
    }

    setSavingAlerts(true);
    const result = await onSaveAlerts(
      alertFrequency,
      alertPlatforms,
      trimmedWebhook || null
    );
    setSavingAlerts(false);

    if (!result.ok) {
      setWebhookStatus({
        kind: "error",
        message: result.error ?? "Unable to save webhook URL.",
      });
      return;
    }

    setWebhookTouched(false);
    setWebhookStatus({
      kind: "success",
      message: trimmedWebhook
        ? `Saved ${webhookCheck?.ok && webhookCheck.provider === "discord" ? "Discord" : "Slack"} webhook.`
        : "Webhook removed.",
    });
  };

  const handleSendTestAlert = async () => {
    if (!isPro) return;
    setWebhookStatus(null);

    if (!trimmedWebhook) {
      setWebhookStatus({
        kind: "error",
        message: "Enter a Slack or Discord webhook URL first.",
      });
      return;
    }

    if (webhookCheck && !webhookCheck.ok) {
      setWebhookStatus({ kind: "error", message: webhookCheck.error });
      return;
    }

    setTestingWebhook(true);
    try {
      const response = await fetch("/api/me/alerts/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ webhookUrl: trimmedWebhook }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        delivered?: boolean;
        provider?: "slack" | "discord";
        error?: string;
      };

      if (!response.ok || !data.delivered) {
        setWebhookStatus({
          kind: "error",
          message: data.error ?? "Unable to deliver test alert.",
        });
        return;
      }

      const providerLabel = data.provider === "discord" ? "Discord" : "Slack";
      setWebhookStatus({
        kind: "success",
        message: `Test alert delivered to ${providerLabel}.`,
      });
    } catch {
      setWebhookStatus({
        kind: "error",
        message: "Network error while sending test alert.",
      });
    } finally {
      setTestingWebhook(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1040px] px-5 py-6 sm:px-7">
      <div className="max-w-2xl space-y-6">
        <div>
          <h1 className="fl-silver-text text-xl font-semibold tracking-[-0.025em] sm:text-2xl">
            Alerts &amp; Billing
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Manage your subscription and buyer alert preferences for{" "}
            <span className="font-mono text-zinc-300">{userEmail}</span>.
          </p>
        </div>

        <section className="relative overflow-hidden rounded-2xl border border-white/[0.09] bg-[#0E0E11] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/40 to-transparent"
          />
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

          {isPro ? (
            <div className="mt-6 space-y-2.5 border-t border-white/[0.06] pt-5">
              <button
                type="button"
                disabled={portalLoading}
                onClick={handleOpenBillingPortal}
                className="group/portal fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.04] px-4 py-2 text-xs font-semibold text-zinc-200 transition-[border-color,color] duration-300 hover:border-white/70 hover:text-[#09090B] disabled:opacity-60"
              >
                <span>
                  {portalLoading ? "Opening portal..." : "Manage billing"}
                </span>
                <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/portal:translate-x-0.5" />
              </button>
              {portalError && (
                <p role="alert" className="text-xs text-amber-300">
                  {portalError}
                </p>
              )}
            </div>
          ) : (
            <div className="mt-6 space-y-2.5 border-t border-white/[0.06] pt-5">
              <button
                type="button"
                disabled={checkoutLoading}
                onClick={onUpgradeCheckout}
                className="fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center justify-center rounded-full px-5 py-2.5 text-xs font-semibold text-[#04120C] transition-colors hover:text-[#04120C] disabled:opacity-60"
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

        <section className="relative overflow-hidden rounded-2xl border border-white/[0.09] bg-[#0E0E11] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/20 to-transparent"
          />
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
              <span>Upgrade to Pro above to configure recurring alerts and webhooks.</span>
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
                          ? "border-white/[0.24] bg-white/[0.06] text-white"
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

            <div className="border-t border-white/[0.06] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label
                    htmlFor="alert-webhook-url"
                    className="block text-xs font-medium text-zinc-300"
                  >
                    Slack or Discord Webhook
                  </label>
                  <p className="mt-0.5 text-[11.5px] text-zinc-500">
                    Automatically send new high-scoring buyer threads straight
                    into your team channel when refreshing a scan.
                  </p>
                </div>

                {webhookCheck && webhookCheck.ok && (
                  <span className="text-[11.5px] font-medium text-zinc-300">
                    {webhookCheck.provider === "discord"
                      ? "Discord webhook detected"
                      : "Slack webhook detected"}
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  id="alert-webhook-url"
                  type="url"
                  disabled={!isPro || savingAlerts || testingWebhook}
                  value={effectiveWebhookValue}
                  onChange={(event) => {
                    setWebhookTouched(true);
                    setWebhookInput(event.target.value);
                    if (webhookStatus) setWebhookStatus(null);
                  }}
                  placeholder="https://hooks.slack.com/services/... or https://discord.com/api/webhooks/..."
                  className="min-w-0 flex-1 rounded-lg border border-white/[0.10] bg-[#09090B] px-3 py-2 font-mono text-xs text-zinc-200 placeholder:font-sans placeholder:text-zinc-500 focus:border-white/25 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                />

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={!isPro || savingAlerts || testingWebhook}
                    onClick={() => void handleSaveWebhook()}
                    className="cursor-pointer rounded-lg border border-white/[0.12] bg-white/[0.04] px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {savingAlerts ? "Saving..." : "Save webhook"}
                  </button>

                  <button
                    type="button"
                    disabled={
                      !isPro || savingAlerts || testingWebhook || !trimmedWebhook
                    }
                    onClick={() => void handleSendTestAlert()}
                    className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center justify-center rounded-lg bg-[#10B981] px-3.5 py-2 text-xs font-semibold text-[#04120C] transition-colors hover:text-[#04120C] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <span>
                      {testingWebhook ? "Sending..." : "Send Test Alert"}
                    </span>
                  </button>
                </div>
              </div>

              {webhookCheck && !webhookCheck.ok && (
                <p className="mt-2 text-[11.5px] text-amber-300">
                  {webhookCheck.error}
                </p>
              )}

              {webhookStatus && (
                <p
                  className={`mt-2 text-[11.5px] ${
                    webhookStatus.kind === "success"
                      ? "text-[#10B981]"
                      : "text-amber-300"
                  }`}
                >
                  {webhookStatus.message}
                </p>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
