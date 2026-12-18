"use client";

import { useRef, useState } from "react";
import type { MouseEvent } from "react";
import {
  InlinePlatformSquircle,
  type SquircleItem,
} from "@/components/hero/InlinePlatformSquircle";
import {
  FreeRadarArt,
  ProRadarArt,
} from "@/components/hero/PricingCardArt";
import { ScrollReveal } from "@/components/hero/ScrollReveal";
import {
  MetallicText,
  SectionHeadline,
} from "@/components/hero/SectionHeadline";
import { CheckIcon, LinkedInIcon, PlatformIcon, XIcon } from "@/components/icons/PlatformIcons";
import { ALL_PLATFORMS, type Platform } from "@/lib/radar/types";

const PRICING_SQUIRCLE_ITEMS: SquircleItem[] = [
  {
    id: "x",
    label: "X",
    render: () => <XIcon tone="dark" className="h-full w-full" />,
  },
  {
    id: "linkedin",
    label: "LinkedIn",
    render: () => <LinkedInIcon className="h-full w-full" />,
  },
];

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

const PLATFORM_HINTS: Record<Platform, string> = {
  reddit: "Reddit · Competitor switches & tool asks",
  x: "X · Live buyer recommendations",
  linkedin: "LinkedIn · Team & SaaS tool evaluations",
  hn: "Hacker News · Ask HN & technical tool threads",
  bluesky: "Bluesky · Founder & indie tool requests",
  github: "GitHub · Feature gaps & open-source switches",
  indiehackers: "Indie Hackers · SaaS stack recommendations",
  stackoverflow: "Stack Overflow · Technical tooling questions",
};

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
  const proCardRef = useRef<HTMLDivElement | null>(null);
  const [hoveredPlatformIdx, setHoveredPlatformIdx] = useState<number | null>(
    null
  );
  const [pinnedPlatformIdx, setPinnedPlatformIdx] = useState<number | null>(
    null
  );

  const activePlatformIndex = hoveredPlatformIdx ?? pinnedPlatformIdx;
  const activePlatformId =
    activePlatformIndex !== null ? ALL_PLATFORMS[activePlatformIndex] : null;
  const platformCaption = activePlatformId
    ? PLATFORM_HINTS[activePlatformId]
    : "All 8 communities unlocked";

  const handleProCardMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    const card = proCardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    card.style.setProperty("--mx", `${event.clientX - rect.left}px`);
    card.style.setProperty("--my", `${event.clientY - rect.top}px`);
  };

  return (
    <section
      id="pricing"
      aria-labelledby="pricing-heading"
      className="relative z-10 mx-auto max-w-[1040px] scroll-mt-24 px-4 pt-24 pb-12 sm:px-6 sm:pt-28"
    >
      <ScrollReveal>
        <div className="text-center">
          <SectionHeadline id="pricing-heading">
            <MetallicText>Start free. Upgrade when</MetallicText>
            <br className="hidden sm:block" />{" "}
            <InlinePlatformSquircle
              tilt="right"
              initialDelayMs={600}
              items={PRICING_SQUIRCLE_ITEMS}
            />{" "}
            <span className="text-[#34D399]">real buyers show up.</span>
          </SectionHeadline>
        </div>
      </ScrollReveal>

      <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
        <ScrollReveal delayMs={60} className="h-full">
          <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-[20px] border border-white/[0.08] bg-[#0E0E11] p-7 transition-colors duration-300 hover:border-white/[0.16] sm:p-8">
            <FreeRadarArt />

            <div className="relative z-10">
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
              className="fl-sweep [--sweep-bg:#FAFAFA] relative z-10 mt-8 inline-flex w-full cursor-pointer items-center justify-center rounded-full border border-white/[0.12] bg-white/[0.04] px-5 py-2.5 text-xs font-semibold text-zinc-200 transition-[border-color,color] duration-300 hover:border-white/60 hover:text-[#09090B]"
            >
              <span>Scan a URL</span>
            </a>
          </div>
        </ScrollReveal>

        <ScrollReveal delayMs={150} className="h-full">
          <div
            ref={proCardRef}
            onMouseMove={handleProCardMouseMove}
            className="fl-electrolite-card flex h-full flex-col justify-between rounded-[20px] border border-white/[0.14] bg-[#111114] p-7 sm:p-8"
          >
            <ProRadarArt activePlatformIndex={activePlatformIndex} />

            <div className="relative z-10">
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

              <div className="mt-4 space-y-2 border-b border-white/[0.06] pb-4">
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  onMouseLeave={() => setHoveredPlatformIdx(null)}
                  aria-label="Interactive 8-platform coverage selector"
                >
                  {ALL_PLATFORMS.map((platform, idx) => {
                    const isActive = activePlatformIndex === idx;
                    const label = PLATFORM_HINTS[platform].split(" · ")[0];
                    return (
                      <button
                        key={platform}
                        type="button"
                        aria-label={label}
                        aria-pressed={pinnedPlatformIdx === idx}
                        onMouseEnter={() => setHoveredPlatformIdx(idx)}
                        onFocus={() => setHoveredPlatformIdx(idx)}
                        onBlur={() => setHoveredPlatformIdx(null)}
                        onClick={() =>
                          setPinnedPlatformIdx((prev) =>
                            prev === idx ? null : idx
                          )
                        }
                        className={`inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-md border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                          isActive
                            ? "border-emerald-400/50 bg-white/[0.10] scale-110"
                            : "border-white/[0.08] bg-white/[0.02] opacity-80 hover:border-white/25 hover:opacity-100"
                        }`}
                      >
                        <PlatformIcon platform={platform} className="h-3.5 w-3.5" />
                      </button>
                    );
                  })}
                </div>
                <p className="min-h-[18px] text-xs text-zinc-400 transition-colors">
                  {platformCaption}
                </p>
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
              <div className="relative z-10 mt-8 inline-flex w-full items-center justify-center gap-2 rounded-full border border-white/[0.14] bg-white/[0.05] px-5 py-2.5 text-xs font-semibold text-zinc-200">
                <CheckIcon className="h-4 w-4 text-[#10B981]" />
                <span>Current plan</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={onUpgradeClick}
                className="fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] relative z-10 mt-8 inline-flex w-full cursor-pointer items-center justify-center rounded-full px-5 py-2.5 text-xs font-semibold text-[#04120C] hover:text-[#04120C]"
              >
                <span>Upgrade to Pro — $29/mo</span>
              </button>
            )}
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
