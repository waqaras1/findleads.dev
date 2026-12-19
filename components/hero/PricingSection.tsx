"use client";

import { useRef, useState } from "react";
import type { MouseEvent } from "react";
import {
  FreeRadarArt,
  ProRadarArt,
} from "@/components/hero/PricingCardArt";
import { ScrollReveal } from "@/components/hero/ScrollReveal";
import {
  EmeraldMetallicText,
  MetallicText,
  SectionHeadline,
} from "@/components/hero/SectionHeadline";
import {
  CheckIcon,
  ClaudeBurstIcon,
  GeminiSparkIcon,
  GoogleSearchIcon,
  HackerNewsIcon,
  OpenAIMarkIcon,
  PlatformIcon,
  RedditIcon,
  XIcon,
} from "@/components/icons/PlatformIcons";
import { ALL_PLATFORMS, type Platform } from "@/lib/radar/types";

const FREE_FEATURES = [
  "Scan any product URL across 3 communities",
  "First 3 live buyer threads unlocked",
  "1 free AI Reply Studio draft",
  "1 free AI Contact Agent lookup",
  "Browse without creating an account",
] as const;

const PRO_FEATURES = [
  {
    text: "All 8 buyer communities unlocked + real-time intent scoring",
  },
  {
    text: "AI Contact Research Agent — 100 verified lookups/mo",
  },
  {
    text: "Switch between Gemini 4, Claude 5.5 & GPT-6.2 + Google Search",
    showModelIcons: true,
  },
  {
    text: "Unlimited Reply Studio drafts & saved Brand Voice",
  },
  {
    text: "24/7 autonomous monitors (Email, Slack, Discord) + Pipeline CRM & CSV",
  },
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
      className="relative z-10 mx-auto max-w-[1040px] scroll-mt-24 px-4 py-16 sm:px-6 sm:py-20"
    >
      <ScrollReveal>
        <div className="text-center">
          <SectionHeadline id="pricing-heading">
            <MetallicText>Start free. Upgrade when</MetallicText>
            <br className="hidden sm:block" />{" "}
            <EmeraldMetallicText>real buyers show up.</EmeraldMetallicText>
          </SectionHeadline>

          <div className="mt-4 flex justify-center">
            <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-white/[0.08] bg-[#101015] px-4 py-1.5 text-[12.5px] text-zinc-300">
              <span className="text-zinc-500 line-through">
                $99/mo listening + $49/mo enrichment
              </span>
              <span aria-hidden="true" className="text-zinc-500">
                -&gt;
              </span>
              <span className="font-medium text-white">
                One $29/mo workspace
              </span>
            </div>
          </div>
        </div>
      </ScrollReveal>

      <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
        <ScrollReveal delayMs={60} className="h-full">
          <div className="group relative flex h-full flex-col overflow-hidden rounded-[20px] border border-white/[0.07] bg-[#0B0B0E] transition-colors duration-300 hover:border-white/[0.14]">
            <FreeRadarArt />

            <div className="relative z-10 flex flex-1 flex-col px-7 pt-2 pb-7 sm:px-8 sm:pb-8">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold leading-6 text-white">
                  Free
                </h3>
                <span className="text-xs leading-6 text-zinc-500">
                  No card required
                </span>
              </div>

              <div className="mt-4 flex items-baseline gap-2">
                <span className="fl-silver-text font-mono text-[42px] font-semibold leading-none tracking-[-0.03em] tabular-nums">
                  $0
                </span>
                <span className="text-xs text-zinc-500">/ forever</span>
              </div>

              <div className="mt-5 mb-5 flex min-h-[68px] flex-col justify-between border-b border-white/[0.07] pb-5">
                <div className="flex min-h-[26px] items-center gap-2">
                  <span
                    className="inline-flex items-center gap-2 opacity-70 grayscale-[30%]"
                    aria-label="Preview of Reddit, Hacker News, and X"
                  >
                    <RedditIcon className="h-[22px] w-[22px] shrink-0" />
                    <HackerNewsIcon className="h-[22px] w-[22px] shrink-0" />
                    <XIcon tone="light" className="h-[20px] w-[20px] shrink-0" />
                  </span>
                  <span className="ml-1 text-xs text-zinc-500">
                    +5 more on Pro
                  </span>
                </div>
                <p className="text-xs leading-[18px] text-zinc-500">
                  First 3 live threads unlocked per scan
                </p>
              </div>

              <ul className="mb-7 flex-1 space-y-3 text-[13.5px] text-zinc-300">
                {FREE_FEATURES.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5">
                    <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>

              <a
                href="#top"
                onClick={(event) => {
                  event.preventDefault();
                  onFocusScanBar();
                }}
                className="fl-sweep [--sweep-bg:#FAFAFA] mt-auto inline-flex w-full cursor-pointer items-center justify-center rounded-full border border-white/[0.12] bg-white/[0.04] px-5 py-2.5 text-xs font-semibold text-zinc-200 transition-[border-color,color] duration-300 hover:border-white/60 hover:text-[#09090B]"
              >
                <span>Scan a URL</span>
              </a>
            </div>
          </div>
        </ScrollReveal>

        <ScrollReveal delayMs={150} className="h-full">
          <div
            ref={proCardRef}
            onMouseMove={handleProCardMouseMove}
            className="fl-electrolite-card fl-specular-emerald flex h-full flex-col overflow-hidden rounded-[20px] border border-white/[0.14] bg-[#101016]"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(55% 45% at 85% 0%, rgba(16, 185, 129, 0.11), transparent 70%)",
              }}
            />
            <ProRadarArt activePlatformIndex={activePlatformIndex} />

            <div className="relative z-10 flex flex-1 flex-col px-7 pt-2 pb-7 sm:px-8 sm:pb-8">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold leading-6 text-white">
                  Pro
                </h3>
                <span className="inline-flex items-center rounded-full border border-white/[0.12] bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-zinc-200">
                  Recommended
                </span>
              </div>

              <div className="mt-4 flex items-baseline gap-2">
                <span className="fl-silver-text font-mono text-[42px] font-semibold leading-none tracking-[-0.03em] tabular-nums">
                  $29
                </span>
                <span className="text-xs text-zinc-400">/ month</span>
              </div>

              <div className="mt-5 mb-5 flex min-h-[68px] flex-col justify-between border-b border-white/[0.07] pb-5">
                <div
                  className="flex min-h-[26px] flex-wrap items-center gap-1.5"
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
                        className={`inline-flex h-[26px] w-[26px] cursor-pointer items-center justify-center rounded-md transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                          isActive
                            ? "scale-110 bg-white/[0.09] ring-1 ring-emerald-400/55 opacity-100"
                            : "opacity-80 hover:bg-white/[0.06] hover:ring-1 hover:ring-white/20 hover:opacity-100"
                        }`}
                      >
                        <PlatformIcon
                          platform={platform}
                          className="h-4 w-4"
                        />
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs leading-[18px] text-zinc-400 transition-colors">
                  {platformCaption}
                </p>
              </div>

              <ul className="mb-7 flex-1 space-y-3 text-[13.5px] text-zinc-200">
                {PRO_FEATURES.map((feature) => (
                  <li key={feature.text} className="flex items-start gap-2.5">
                    <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                    <span className="min-w-0">
                      <span>{feature.text}</span>
                      {"showModelIcons" in feature && feature.showModelIcons && (
                        <span
                          aria-hidden="true"
                          className="mt-1.5 flex items-center gap-2"
                        >
                          <GeminiSparkIcon className="h-3.5 w-3.5 shrink-0" />
                          <ClaudeBurstIcon className="h-3.5 w-3.5 shrink-0" />
                          <OpenAIMarkIcon className="h-3.5 w-3.5 shrink-0" />
                          <GoogleSearchIcon className="h-3.5 w-3.5 shrink-0" />
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>

              {isPro ? (
                <div className="mt-auto inline-flex w-full items-center justify-center gap-2 rounded-full border border-white/[0.14] bg-white/[0.05] px-5 py-2.5 text-xs font-semibold text-zinc-200">
                  <CheckIcon className="h-4 w-4 text-[#10B981]" />
                  <span>Current plan</span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onUpgradeClick}
                  className="fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] mt-auto inline-flex w-full cursor-pointer items-center justify-center rounded-full px-5 py-2.5 text-xs font-semibold text-[#04120C] hover:text-[#04120C]"
                >
                  <span>Upgrade to Pro — $29/mo</span>
                </button>
              )}
            </div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
