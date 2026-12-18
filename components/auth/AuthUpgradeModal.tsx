"use client";

import { useEffect, useState } from "react";
import { AuthCredentialsForm } from "@/components/auth/AuthCredentialsForm";
import { trackEvent } from "@/lib/analytics/posthog";
import { buildAuthRedirectTarget } from "@/lib/auth/redirect";
import {
  CheckIcon,
  FindLeadsMark,
  LockIcon,
  PlatformIcon,
  XCloseIcon,
} from "@/components/icons/PlatformIcons";
import { ALL_PLATFORMS } from "@/lib/radar/types";

const PRO_UNLOCK_BENEFITS = [
  "All live buyer threads unredacted across 8 communities",
  "Unlimited multi-platform buying-intent scans",
  "All 3 Reply Studio tones (Helpful Peer, Founder Note, Balanced Options)",
  "Saved Lead Pipeline (New -> Replied -> Won) + high-intent alerts",
] as const;

interface AuthUpgradeModalProps {
  open: boolean;
  mode: "auth" | "upgrade";
  user: { id: string; email: string } | null;
  isPro: boolean;
  lockedCount: number;
  activeScanId: string | null;
  onClose: () => void;
  onAuthSuccess: (flowMode: "auth" | "upgrade") => Promise<void> | void;
  onOpenDashboard?: () => void;
}

export function AuthUpgradeModal({
  open,
  mode,
  user,
  isPro,
  lockedCount,
  activeScanId,
  onClose,
  onAuthSuccess,
  onOpenDashboard,
}: AuthUpgradeModalProps) {
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const showCheckoutStep = Boolean(user) && mode === "upgrade";
  const oauthRedirectPath = buildAuthRedirectTarget(
    "/dashboard",
    activeScanId,
    mode === "upgrade" ? "upgrade" : null
  ).nextPath;

  const handleCheckout = async () => {
    setCheckoutError(null);
    setCheckoutLoading(true);

    try {
      const response = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scanId: activeScanId ?? undefined }),
      });

      const payload = (await response.json()) as {
        url?: string;
        error?: string;
      };

      if (!response.ok || !payload.url) {
        setCheckoutError(
          payload.error ?? "Unable to start Stripe Checkout right now."
        );
        setCheckoutLoading(false);
        return;
      }

      trackEvent("checkout_started", { scanId: activeScanId ?? null });
      window.location.assign(payload.url);
    } catch {
      setCheckoutError("Network error connecting to Stripe Checkout.");
      setCheckoutLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-black/70 backdrop-blur-xs"
      />

      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-upgrade-modal-title"
        className="relative z-10 w-full max-w-[460px] overflow-hidden rounded-2xl border border-white/[0.10] bg-[#0D0D10] shadow-[0_28px_90px_-20px_rgba(0,0,0,0.95)]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/55 to-transparent"
        />

        <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <FindLeadsMark className="h-5 w-5 shrink-0" />
            <h2
              id="auth-upgrade-modal-title"
              className="fl-silver-text text-sm font-semibold"
            >
              {showCheckoutStep
                ? isPro
                  ? "FindLeads.dev Pro Active"
                  : "Upgrade to FindLeads.dev Pro"
                : mode === "upgrade"
                  ? "Create account to unlock Pro"
                  : "Sign in to FindLeads.dev"}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/[0.10] bg-white/[0.03] px-2 py-1 font-mono text-[11px] text-zinc-400 transition-colors hover:border-white/25 hover:text-white"
          >
            <span>Esc</span>
            <XCloseIcon className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {!user ? (
            <>
              <p className="text-xs leading-[1.55] text-zinc-400">
                {mode === "upgrade" && lockedCount > 0
                  ? `Create a free account to unlock all ${lockedCount} hidden buyer threads with Pro.`
                  : mode === "upgrade"
                    ? "Create a free account or sign in to continue to Stripe Checkout ($29/mo)."
                    : "Access your saved pipeline, alert preferences, and Pro radar unlocks."}
              </p>

              <AuthCredentialsForm
                initialMode={mode === "upgrade" ? "signup" : "signin"}
                oauthRedirectPath={oauthRedirectPath}
                onSuccess={async () => {
                  await onAuthSuccess(mode);
                  if (mode === "auth") {
                    onClose();
                  }
                }}
              />
            </>
          ) : isPro ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/[0.12] bg-[#111114] p-4">
                <p className="inline-flex items-center gap-2 text-sm font-semibold text-white">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full bg-[#10B981]"
                  />
                  <span>Your Pro plan is active</span>
                </p>
                <p className="mt-1.5 text-xs leading-[1.55] text-zinc-400">
                  Signed in as{" "}
                  <span className="font-mono text-zinc-200">{user.email}</span>.
                  All live buyer threads, Reply Studio tones, and your workspace
                  pipeline are unlocked.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDashboard?.();
                }}
                className="fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex w-full cursor-pointer items-center justify-center rounded-full px-4 py-2.5 text-xs font-semibold text-[#04120C] transition-colors hover:text-[#04120C]"
              >
                <span>Open Dashboard</span>
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/[0.08] bg-[#111114] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-zinc-300">
                    Signed in as{" "}
                    <span className="font-mono text-white">{user.email}</span>
                  </span>
                  <span className="rounded-full border border-amber-500/30 bg-amber-500/[0.10] px-2 py-0.5 font-mono text-[10.5px] text-amber-300">
                    Free Plan
                  </span>
                </div>

                <div className="mt-3 flex items-center gap-1.5 border-t border-white/[0.06] pt-3">
                  {ALL_PLATFORMS.map((platform) => (
                    <PlatformIcon
                      key={platform}
                      platform={platform}
                      className="h-3.5 w-3.5"
                    />
                  ))}
                  <span className="ml-1 text-[11px] text-zinc-500">
                    8 communities
                  </span>
                </div>

                <ul className="mt-3 space-y-2 text-xs text-zinc-300">
                  {PRO_UNLOCK_BENEFITS.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#0B0B0E] px-3.5 py-2.5 font-mono text-[11px] text-zinc-400">
                <LockIcon className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span>Stripe Test Mode · Use test card 4242 4242 4242 4242</span>
              </div>

              {checkoutError && (
                <p role="alert" className="text-xs text-amber-300">
                  {checkoutError}
                </p>
              )}

              <button
                type="button"
                disabled={checkoutLoading}
                onClick={handleCheckout}
                className="fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex w-full cursor-pointer items-center justify-center rounded-full px-5 py-3 text-xs font-semibold text-[#04120C] transition-colors hover:text-[#04120C] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span>
                  {checkoutLoading
                    ? "Redirecting to Stripe Checkout..."
                    : "Continue to Stripe Checkout — $29/mo"}
                </span>
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
