"use client";

import { CheckIcon } from "@/components/icons/PlatformIcons";

const FREE_FEATURES = [
  "Unlimited URL scans (rate-limited)",
  "Top 3 live buyer leads unlocked per scan",
  "1 free Helpful Peer Reply Studio draft",
  "Zero signup required",
] as const;

const PRO_FEATURES = [
  "Every live buyer thread unlocked (Reddit, X, LinkedIn, HN)",
  "Unlimited Reply Studio across all 3 human tones",
  "Saved Lead Pipeline (New -> Replied -> Won)",
  "High-intent alert preferences (Instant 9.0+ & Daily Digest)",
] as const;

interface PricingSectionProps {
  isPro: boolean;
  onFocusScanBar: () => void;
  onUpgradeClick: () => void;
}

export function PricingSection({
  isPro,
  onFocusScanBar,
  onUpgradeClick,
}: PricingSectionProps) {
  return (
    <section
      id="pricing"
      aria-labelledby="pricing-heading"
      className="relative z-10 mx-auto max-w-[1040px] scroll-mt-20 px-4 pt-16 pb-24 sm:px-6"
    >
      <div className="mx-auto max-w-[560px] text-center">
        <span className="inline-flex items-center rounded-full border border-white/[0.09] bg-[#111114] px-3 py-1 font-mono text-[11px] text-zinc-400">
          Transparent Pricing
        </span>
        <h2
          id="pricing-heading"
          className="mt-4 text-3xl font-semibold tracking-[-0.03em] text-white sm:text-4xl"
        >
          Start free. Upgrade when live buyers show up.
        </h2>
        <p className="mt-3 text-sm leading-[1.6] text-zinc-400">
          Verify real threads before paying a cent. Upgrade in one step when you
          want every live buyer URL and unlimited Reply Studio drafts.
        </p>
      </div>

      <div className="mt-10 grid gap-5 md:grid-cols-2">
        <div className="flex flex-col justify-between rounded-2xl border border-white/[0.09] bg-[#111114] p-6 sm:p-7">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-white">
                Free Instant Radar
              </h3>
              <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 font-mono text-[10.5px] text-zinc-400">
                No Login
              </span>
            </div>

            <div className="mt-4 flex items-baseline gap-1.5">
              <span className="font-mono text-4xl font-semibold tracking-[-0.03em] text-white">
                $0
              </span>
              <span className="text-xs text-zinc-500">forever</span>
            </div>

            <ul className="mt-6 space-y-3 text-[13px] text-zinc-300">
              {FREE_FEATURES.map((feature) => (
                <li key={feature} className="flex items-start gap-2.5">
                  <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </div>

          <button
            type="button"
            onClick={onFocusScanBar}
            className="mt-8 inline-flex w-full cursor-pointer items-center justify-center rounded-full border border-white/[0.12] bg-white/[0.04] px-5 py-2.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-white/25 hover:bg-white/[0.08] hover:text-white"
          >
            Scan a URL Free
          </button>
        </div>

        <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-emerald-500/30 bg-[#141418] p-6 shadow-[0_24px_70px_-24px_rgba(16,185,129,0.22)] sm:p-7">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/70 to-transparent"
          />

          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-white">
                Pro Buying-Intent Radar
              </h3>
              <span className="rounded-full border border-emerald-500/35 bg-emerald-500/[0.12] px-2.5 py-0.5 font-mono text-[10.5px] text-emerald-300">
                Most Popular
              </span>
            </div>

            <div className="mt-4 flex items-baseline gap-1.5">
              <span className="font-mono text-4xl font-semibold tracking-[-0.03em] text-white">
                $29
              </span>
              <span className="font-mono text-xs text-zinc-400">/mo</span>
            </div>

            <ul className="mt-6 space-y-3 text-[13px] text-zinc-200">
              {PRO_FEATURES.map((feature) => (
                <li key={feature} className="flex items-start gap-2.5">
                  <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </div>

          {isPro ? (
            <div className="mt-8 inline-flex w-full items-center justify-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/[0.12] px-5 py-2.5 text-xs font-semibold text-emerald-200">
              <CheckIcon className="h-4 w-4" />
              <span>Pro Plan Active</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={onUpgradeClick}
              className="fl-sweep [--sweep-bg:#FAFAFA] mt-8 inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-[#10B981] px-5 py-2.5 text-xs font-semibold text-[#04120C] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_-4px_rgba(16,185,129,0.40)] transition-[transform,color] duration-300 hover:-translate-y-[1px] hover:text-[#04120C]"
            >
              <span>Unlock Pro — $29/mo</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
