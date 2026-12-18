"use client";

import {
  BlueskyIcon,
  CheckIcon,
  GitHubIcon,
  HackerNewsIcon,
  IndieHackersIcon,
  LinkedInIcon,
  RedditIcon,
  StackOverflowIcon,
  XIcon,
} from "@/components/icons/PlatformIcons";

const FREE_FEATURES = [
  "Scan any product URL",
  "First 3 live buyer threads unlocked",
  "1 reply draft per session",
  "Works without creating an account",
] as const;

const PRO_FEATURES = [
  "Every live buyer thread & direct link unlocked",
  "Unlimited Reply Studio drafts in all 3 tones",
  "Dedicated workspace & lead pipeline (New, Replied, Won)",
  "Daily or instant high-intent alerts",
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
      className="relative z-10 mx-auto max-w-[1040px] scroll-mt-24 px-4 pt-24 pb-20 sm:px-6 sm:pt-28"
    >
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
          Pricing
        </p>
        <h2
          id="pricing-heading"
          className="mt-3 max-w-2xl text-3xl font-semibold tracking-[-0.03em] text-white sm:text-[38px] sm:leading-[1.12]"
        >
          Start free. Upgrade when you see real buyers.
        </h2>
      </div>

      <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
        <div className="flex flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#0E0E11] p-7 sm:p-8">
          <div>
            <h3 className="text-base font-semibold text-white">Free</h3>

            <div className="mt-4 flex items-baseline gap-2">
              <span className="font-mono text-4xl font-semibold tracking-[-0.03em] text-white">
                $0
              </span>
              <span className="text-xs text-zinc-500">no card required</span>
            </div>

            <ul className="mt-6 space-y-3 text-[13.5px] text-zinc-300">
              {FREE_FEATURES.map((feature) => (
                <li key={feature} className="flex items-start gap-2.5">
                  <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </div>

          <a
            href="#top"
            onClick={(event) => {
              event.preventDefault();
              onFocusScanBar();
            }}
            className="mt-8 inline-flex w-full cursor-pointer items-center justify-center rounded-full border border-white/[0.12] bg-white/[0.04] px-5 py-2.5 text-xs font-semibold text-zinc-200 transition-colors hover:border-white/25 hover:bg-white/[0.08] hover:text-white"
          >
            Scan a URL
          </a>
        </div>

        <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.16] bg-[#111114] p-7 sm:p-8">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/60 to-transparent"
          />

          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-white">Pro</h3>
              <span className="text-xs text-zinc-400">Cancel anytime</span>
            </div>

            <div className="mt-4 flex items-baseline gap-1.5">
              <span className="font-mono text-4xl font-semibold tracking-[-0.03em] text-white">
                $29
              </span>
              <span className="text-xs text-zinc-400">/ month</span>
            </div>

            <div className="mt-4 flex items-center gap-2 border-b border-white/[0.06] pb-4">
              <div
                className="flex flex-wrap items-center gap-1.5"
                aria-label="Reddit, X, LinkedIn, Hacker News, Bluesky, GitHub, Indie Hackers, and Stack Overflow"
              >
                <RedditIcon className="h-3.5 w-3.5" />
                <XIcon tone="light" className="h-3.5 w-3.5" />
                <LinkedInIcon className="h-3.5 w-3.5" />
                <HackerNewsIcon className="h-3.5 w-3.5" />
                <BlueskyIcon className="h-3.5 w-3.5" />
                <GitHubIcon className="h-3.5 w-3.5" />
                <IndieHackersIcon className="h-3.5 w-3.5" />
                <StackOverflowIcon className="h-3.5 w-3.5" />
              </div>
              <span className="text-xs text-zinc-400">
                All 8 platforms unlocked
              </span>
            </div>

            <ul className="mt-5 space-y-3 text-[13.5px] text-zinc-200">
              {PRO_FEATURES.map((feature) => (
                <li key={feature} className="flex items-start gap-2.5">
                  <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </div>

          {isPro ? (
            <div className="mt-8 inline-flex w-full items-center justify-center gap-2 rounded-full border border-white/[0.14] bg-white/[0.05] px-5 py-2.5 text-xs font-semibold text-zinc-200">
              <CheckIcon className="h-4 w-4 text-[#10B981]" />
              <span>Current plan</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={onUpgradeClick}
              className="fl-sweep [--sweep-bg:#FAFAFA] mt-8 inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-[#10B981] px-5 py-2.5 text-xs font-semibold text-[#04120C] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_-4px_rgba(16,185,129,0.40)] transition-[transform,color] duration-300 hover:-translate-y-[1px] hover:text-[#04120C]"
            >
              <span>Upgrade to Pro — $29/mo</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
