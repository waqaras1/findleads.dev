"use client";

import { useState } from "react";
import { ProRadarArt } from "@/components/hero/PricingCardArt";
import {
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  DiscordIcon,
  FindLeadsMark,
  LockIcon,
  PlatformIcon,
  RedditIcon,
  SlackIcon,
} from "@/components/icons/PlatformIcons";
import type { AlertFrequency } from "@/lib/auth/plan";
import {
  ALL_PLATFORMS,
  PLATFORM_DISPLAY_NAMES,
  type Platform,
} from "@/lib/radar/types";
import { parseAllowedWebhookUrl } from "@/lib/radar/webhook";

const FREE_PERKS = [
  "Scan any product URL or competitor",
  "First 3 live buyer threads unlocked per scan",
  "1 live Reply Studio draft & shareable reports",
] as const;

const PRO_PERKS = [
  "Every live buyer thread & direct link unlocked",
  "Unlimited Reply Studio drafts in all 3 tones",
  "Full Pipeline CRM with notes & CSV export",
  "Instant Slack & Discord webhook buyer alerts",
] as const;

const CADENCE_OPTIONS: readonly { id: AlertFrequency; label: string }[] = [
  { id: "instant", label: "Instant" },
  { id: "daily", label: "Daily digest" },
  { id: "off", label: "Off" },
];

const BILLING_PLATFORM_LABELS: Record<Platform, string> = {
  ...PLATFORM_DISPLAY_NAMES,
  x: "X / Twitter",
};

const PLATFORM_OPTIONS = ALL_PLATFORMS.map((id) => ({
  id,
  label: BILLING_PLATFORM_LABELS[id],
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
  const [copiedCard, setCopiedCard] = useState(false);
  const [manualPreviewProvider, setManualPreviewProvider] = useState<
    "slack" | "discord"
  >("slack");

  const effectiveWebhookValue = webhookTouched
    ? webhookInput
    : (alertWebhookUrl ?? "");
  const trimmedWebhook = effectiveWebhookValue.trim();
  const webhookCheck = trimmedWebhook
    ? parseAllowedWebhookUrl(trimmedWebhook)
    : null;

  const previewProvider: "slack" | "discord" =
    webhookCheck && webhookCheck.ok
      ? webhookCheck.provider
      : manualPreviewProvider;

  const handleCopyTestCard = async () => {
    setCopiedCard(true);
    window.setTimeout(() => setCopiedCard(false), 1500);
    try {
      await Promise.race([
        navigator.clipboard.writeText("4242424242424242"),
        new Promise((_, reject) =>
          window.setTimeout(() => reject(new Error("Clipboard timeout")), 250)
        ),
      ]);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = "4242424242424242";
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand("copy");
      } finally {
        document.body.removeChild(textarea);
      }
    }
  };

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
    <div className="mx-auto w-full max-w-[1080px] px-5 py-7 sm:px-8 sm:py-9">
      <div>
        <h1 className="fl-heading-group text-[26px] font-semibold tracking-[-0.03em] sm:text-[30px]">
          <span className="fl-silver-text">Alerts &amp; Billing</span>
        </h1>
        <p className="mt-1 text-xs text-zinc-400">
          Manage your subscription, buyer alert cadence, and team webhooks for{" "}
          <span className="font-mono text-zinc-300">{userEmail}</span>.
        </p>
      </div>

      {!isPro ? (
        <section
          aria-label="Subscription plans"
          className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12"
        >
          <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#0E0E11] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] sm:p-7 lg:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500">
                  Current plan
                </span>
                <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-zinc-400"
                  />
                  <span>Active</span>
                </span>
              </div>

              <div className="mt-3 flex items-baseline gap-2">
                <h2 className="text-2xl font-semibold text-white">Free</h2>
                <span className="font-mono text-sm text-zinc-400">
                  $0 / forever
                </span>
              </div>

              <ul className="mt-5 space-y-2.5 text-[13px] text-zinc-300">
                {FREE_PERKS.map((perk) => (
                  <li key={perk} className="flex items-start gap-2.5">
                    <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
                    <span>{perk}</span>
                  </li>
                ))}
              </ul>
            </div>

            <p className="mt-6 border-t border-white/[0.06] pt-4 text-[12px] text-zinc-500">
              Signed in as{" "}
              <span className="font-mono text-zinc-300">{userEmail}</span>
            </p>
          </div>

          <div className="fl-electrolite-card flex flex-col overflow-hidden rounded-2xl border border-white/[0.14] bg-[#111114] lg:col-span-7">
            <div className="relative flex flex-1 flex-col justify-between overflow-hidden">
              <div className="pointer-events-none absolute top-0 right-0 w-[340px] opacity-60">
                <ProRadarArt />
              </div>

              <div className="relative z-10 flex flex-1 flex-col justify-between p-6 sm:p-7">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-400">
                    Upgrade
                  </span>
                  <span className="text-xs text-zinc-400">Cancel anytime</span>
                </div>

                <div className="mt-3 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  <h2 className="fl-silver-text text-2xl font-semibold">Pro</h2>
                  <span className="font-mono text-2xl font-semibold tabular-nums text-white">
                    $29
                  </span>
                  <span className="text-xs text-zinc-400">/ month</span>
                </div>

                <div className="mt-3.5 flex flex-wrap items-center gap-2">
                  {ALL_PLATFORMS.map((platform) => (
                    <PlatformIcon
                      key={platform}
                      platform={platform}
                      className="h-3.5 w-3.5"
                    />
                  ))}
                  <span className="text-[11.5px] text-zinc-400">
                    All 8 communities unlocked
                  </span>
                </div>

                <ul className="mt-5 space-y-2.5 text-[13px] text-zinc-200">
                  {PRO_PERKS.map((perk) => (
                    <li key={perk} className="flex items-start gap-2.5">
                      <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                      <span>{perk}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-5">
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

                <button
                  type="button"
                  onClick={() => void handleCopyTestCard()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0B0B0E] px-3 py-1.5 font-mono text-[11.5px] text-zinc-400 transition-colors hover:border-white/20 hover:text-zinc-200"
                >
                  {copiedCard ? (
                    <>
                      <CheckIcon className="h-3 w-3 text-[#10B981]" />
                      <span className="text-zinc-200">Copied</span>
                    </>
                  ) : (
                    <>
                      <CopyIcon className="h-3 w-3" />
                      <span>Test card · 4242 4242 4242 4242</span>
                    </>
                  )}
                </button>
              </div>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section
          aria-label="Active Pro subscription"
          className="relative mt-6 rounded-[22px] border border-white/[0.08] bg-white/[0.025] p-1.5 backdrop-blur-sm sm:p-2"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/50 to-transparent"
          />
          <div className="grid grid-cols-1 items-center gap-6 rounded-[16px] border border-white/[0.09] bg-[#0E0E11] p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:p-7 lg:grid-cols-12">
            <div className="space-y-3 lg:col-span-5">
              <div className="flex items-center gap-2">
                <span className="relative flex h-2 w-2" aria-hidden="true">
                  <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[#10B981]" />
                </span>
                <span className="text-xs font-medium text-zinc-300">
                  Active subscription
                </span>
              </div>

              <div className="flex items-baseline gap-2">
                <h2 className="fl-silver-text text-2xl font-semibold">Pro</h2>
                <span className="font-mono text-sm text-zinc-400">
                  $29 / month
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {ALL_PLATFORMS.map((platform) => (
                  <PlatformIcon
                    key={platform}
                    platform={platform}
                    className="h-3.5 w-3.5"
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 text-[13px] text-zinc-300 sm:grid-cols-2 lg:col-span-5">
              {PRO_PERKS.map((perk) => (
                <div key={perk} className="flex items-start gap-2">
                  <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                  <span>{perk}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-col items-start gap-2 lg:col-span-2 lg:items-end">
              <button
                type="button"
                disabled={portalLoading}
                onClick={() => void handleOpenBillingPortal()}
                className="group/portal fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.04] px-4 py-2 text-xs font-semibold text-zinc-200 transition-[border-color,color] duration-300 hover:border-white/70 hover:text-[#09090B] disabled:opacity-60"
              >
                <span>
                  {portalLoading ? "Opening..." : "Manage billing"}
                </span>
                <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/portal:translate-x-0.5" />
              </button>
              {portalError && (
                <p role="alert" className="text-[11.5px] text-amber-300">
                  {portalError}
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      <section
        aria-label="Buyer alerts and team webhooks"
        className="relative mt-6 rounded-[22px] border border-white/[0.08] bg-white/[0.025] p-1.5 backdrop-blur-sm sm:p-2"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent"
        />

        <div className="grid grid-cols-1 overflow-hidden rounded-[16px] border border-white/[0.09] bg-[#0E0E11] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] lg:grid-cols-12">
          <div className="space-y-6 border-b border-white/[0.07] p-6 sm:p-7 lg:col-span-7 lg:border-r lg:border-b-0">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-white">
                  Buyer Alerts
                </h2>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Choose alert frequency, monitored communities, and team
                  channel delivery.
                </p>
              </div>
              {savedNotice && (
                <span className="text-xs font-medium text-[#10B981]">
                  {savedNotice}
                </span>
              )}
            </div>

            {!isPro && (
              <p className="inline-flex items-center gap-1.5 text-xs text-amber-300">
                <LockIcon className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Unlock Pro above to activate recurring alerts and webhooks.
                </span>
              </p>
            )}

            <div>
              <p className="mb-2 text-xs font-medium text-zinc-300">Cadence</p>
              <div className="inline-flex flex-wrap gap-1 rounded-xl border border-white/[0.08] bg-[#09090B] p-1">
                {CADENCE_OPTIONS.map((option) => {
                  const isActive = alertFrequency === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      disabled={!isPro || savingAlerts}
                      onClick={() => handleCadenceChange(option.id)}
                      className={`cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                        isActive
                          ? "bg-white/[0.10] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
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
                Monitored Communities
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {PLATFORM_OPTIONS.map((platform) => {
                  const isEnabled = alertPlatforms.includes(platform.id);
                  return (
                    <button
                      key={platform.id}
                      type="button"
                      aria-pressed={isEnabled}
                      disabled={!isPro || savingAlerts}
                      onClick={() => handlePlatformToggle(platform.id)}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                        isEnabled
                          ? "border-white/[0.22] bg-white/[0.06] text-white"
                          : "border-white/[0.08] bg-[#09090B] text-zinc-500 hover:text-zinc-300"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-[#141418]">
                          <PlatformIcon
                            platform={platform.id}
                            className="h-3.5 w-3.5"
                          />
                        </span>
                        <span className="truncate">{platform.label}</span>
                      </span>
                      {isEnabled && (
                        <span
                          aria-hidden="true"
                          className="h-[5px] w-[5px] shrink-0 rounded-full bg-[#10B981]"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-white/[0.06] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="alert-webhook-url"
                  className="inline-flex items-center gap-2 text-xs font-medium text-zinc-300"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <SlackIcon className="h-4 w-4" />
                    <DiscordIcon className="h-4 w-4" />
                  </span>
                  <span>Slack or Discord Webhook</span>
                </label>

                {webhookCheck && webhookCheck.ok && (
                  <span className="text-[11.5px] font-medium text-zinc-300">
                    {webhookCheck.provider === "discord"
                      ? "Discord webhook detected"
                      : "Slack webhook detected"}
                  </span>
                )}
              </div>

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
                className="mt-2.5 w-full rounded-xl border border-white/[0.09] bg-[#09090B] px-3.5 py-2.5 font-mono text-[13px] text-zinc-200 placeholder:font-sans placeholder:text-zinc-500 focus:border-white/[0.22] focus:outline-none disabled:cursor-not-allowed disabled:opacity-55"
              />

              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                {isPro ? (
                  <>
                    <button
                      type="button"
                      disabled={savingAlerts || testingWebhook}
                      onClick={() => void handleSaveWebhook()}
                      className="cursor-pointer rounded-full border border-white/[0.12] bg-white/[0.04] px-4 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {savingAlerts ? "Saving..." : "Save webhook"}
                    </button>

                    <button
                      type="button"
                      disabled={savingAlerts || testingWebhook || !trimmedWebhook}
                      onClick={() => void handleSendTestAlert()}
                      className="fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center justify-center rounded-full px-4 py-2 text-xs font-semibold text-[#04120C] transition-colors hover:text-[#04120C] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <span>
                        {testingWebhook ? "Sending..." : "Send Test Alert"}
                      </span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={checkoutLoading}
                    onClick={onUpgradeCheckout}
                    className="group/unlock fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.04] px-4 py-2 text-xs font-medium text-zinc-200 transition-[border-color,color] duration-300 hover:border-white/70 hover:text-[#09090B] disabled:opacity-60"
                  >
                    <span>Unlock webhooks with Pro</span>
                    <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/unlock:translate-x-0.5" />
                  </button>
                )}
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

          <div className="relative flex flex-col justify-between overflow-hidden bg-[#0B0B0E] p-6 sm:p-7 lg:col-span-5">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-[0.13]"
              style={{
                backgroundImage:
                  "radial-gradient(rgba(255, 255, 255, 0.35) 1px, transparent 1px)",
                backgroundSize: "20px 20px",
                maskImage:
                  "radial-gradient(ellipse 85% 75% at 50% 45%, #000 20%, transparent 90%)",
                WebkitMaskImage:
                  "radial-gradient(ellipse 85% 75% at 50% 45%, #000 20%, transparent 90%)",
              }}
            />

            <div className="relative z-10">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-zinc-500">
                  Channel preview
                </span>

                <div
                  role="group"
                  aria-label="Preview webhook channel format"
                  className="inline-flex items-center rounded-lg border border-white/[0.08] bg-[#09090B] p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={previewProvider === "slack"}
                    onClick={() => setManualPreviewProvider("slack")}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      previewProvider === "slack"
                        ? "bg-white/[0.10] text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <SlackIcon className="h-3.5 w-3.5" />
                    <span>Slack</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={previewProvider === "discord"}
                    onClick={() => setManualPreviewProvider("discord")}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      previewProvider === "discord"
                        ? "bg-white/[0.10] text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <DiscordIcon className="h-3.5 w-3.5" />
                    <span>Discord</span>
                  </button>
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-white/[0.09] border-l-2 border-l-[#10B981] bg-[#111114] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FindLeadsMark className="h-4 w-4 shrink-0" />
                    <span className="text-xs font-semibold text-white">
                      FindLeads
                    </span>
                    <span className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-wider text-zinc-300">
                      {previewProvider === "discord" ? "BOT" : "APP"}
                    </span>
                    <span className="text-[11px] text-zinc-500">Just now</span>
                  </div>
                  <span className="font-mono text-[11px] text-zinc-500">
                    #buyer-leads
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11.5px]">
                  <span className="inline-flex items-center gap-1.5 font-mono font-medium text-white">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-[#10B981]"
                    />
                    <span>High-intent match · 9.6</span>
                  </span>
                  <span className="text-zinc-600">·</span>
                  <span className="inline-flex items-center gap-1.5 text-zinc-300">
                    <RedditIcon className="h-3.5 w-3.5" />
                    <span>r/SaaS · Competitor Switch</span>
                  </span>
                </div>

                <p className="mt-2.5 border-l border-white/[0.12] pl-3 text-[12.5px] leading-relaxed text-zinc-300">
                  &ldquo;Looking for a Calendly alternative that handles team
                  round-robin routing without paying $16/seat...&rdquo;
                </p>

                <div className="mt-3.5 flex flex-wrap items-center gap-4 text-[11.5px] font-medium">
                  <span className="inline-flex items-center gap-1 text-[#34D399]">
                    <span>Open live thread</span>
                    <ArrowRightIcon className="h-3 w-3" />
                  </span>
                  <span className="text-zinc-400">Draft in Reply Studio</span>
                </div>
              </div>
            </div>

            <p className="relative z-10 mt-5 border-t border-white/[0.06] pt-4 text-[11.5px] leading-relaxed text-zinc-500">
              Delivers up to 3 fresh high-scoring threads (8.0+) automatically
              whenever you refresh a scan.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
