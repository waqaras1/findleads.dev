"use client";

import { getDisplayCompetitors } from "@/lib/radar/domain";
import { CheckIcon, PlatformIcon } from "@/components/icons/PlatformIcons";
import { SiteFavicon } from "@/components/icons/SiteFavicon";
import {
  ALL_PLATFORMS,
  PLATFORM_SHORT_NAMES,
  type Platform,
  type ProductProfile,
} from "@/lib/radar/types";

interface StreamingRadarProgressProps {
  steps: readonly string[];
  activeStepIndex: number;
  elapsedMs: number;
  understoodProfile: Omit<ProductProfile, "queries"> | null;
  platformCounts: Partial<Record<Platform, number>>;
  horizontalPaddingClass?: string;
}

export function StreamingRadarProgress({
  steps,
  activeStepIndex,
  elapsedMs,
  understoodProfile,
  platformCounts,
  horizontalPaddingClass = "px-4 sm:px-5",
}: StreamingRadarProgressProps) {
  return (
    <div>
      <div
        className={`flex flex-col gap-3 border-b border-white/[0.06] bg-[#0B0B0E] py-3.5 sm:flex-row sm:items-center sm:justify-between ${horizontalPaddingClass}`}
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {steps.map((label, idx) => {
            const isDone = idx < activeStepIndex;
            const isCurrent = idx === activeStepIndex;
            return (
              <div
                key={label}
                className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                  isCurrent
                    ? "text-emerald-300"
                    : isDone
                      ? "text-zinc-300"
                      : "text-zinc-500"
                }`}
              >
                {isDone ? (
                  <CheckIcon className="h-3.5 w-3.5 text-[#10B981]" />
                ) : isCurrent ? (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-[#10B981]"
                    aria-hidden="true"
                  />
                ) : (
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-zinc-700"
                    aria-hidden="true"
                  />
                )}
                <span>{label}</span>
              </div>
            );
          })}
        </div>

        <span className="shrink-0 font-mono text-xs tabular-nums text-emerald-300">
          {(elapsedMs / 1000).toFixed(1).padStart(4, "0")}s
        </span>
      </div>

      {understoodProfile && (
        <div
          className={`border-b border-white/[0.06] bg-[#0D0D10] py-3.5 ${horizontalPaddingClass}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <SiteFavicon
                urlOrDomain={understoodProfile.host}
                className="h-4 w-4"
              />
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500">
                Target Understood
              </span>
              <span className="text-zinc-700" aria-hidden="true">
                ·
              </span>
              <span className="truncate text-[13px] font-medium text-white">
                {understoodProfile.productName}
              </span>
              <span className="text-xs text-zinc-500">
                {understoodProfile.category}
              </span>
            </div>

            {understoodProfile.pagesAnalyzed &&
              understoodProfile.pagesAnalyzed.length > 0 && (
                <span className="font-mono text-[11px] text-zinc-500">
                  {understoodProfile.pagesAnalyzed.join(" · ")}
                </span>
              )}
          </div>

          <p className="mt-1.5 text-[12.5px] leading-relaxed text-zinc-300">
            {understoodProfile.oneLiner}
          </p>

          {(understoodProfile.targetIcp ||
            understoodProfile.pricingSignal ||
            understoodProfile.competitors.length > 0) && (
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-zinc-400">
              {understoodProfile.targetIcp && (
                <span>
                  <span className="text-zinc-500">ICP: </span>
                  {understoodProfile.targetIcp}
                </span>
              )}
              {understoodProfile.pricingSignal && (
                <span>
                  <span className="text-zinc-500">Pricing: </span>
                  {understoodProfile.pricingSignal}
                </span>
              )}
              {getDisplayCompetitors(understoodProfile).length > 0 && (
                <span>
                  <span className="text-zinc-500">Comparing: </span>
                  {getDisplayCompetitors(understoodProfile)
                    .slice(0, 3)
                    .join(", ")}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      <div
        className={`flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-white/[0.06] bg-[#0B0B0E]/60 py-2.5 ${horizontalPaddingClass}`}
      >
        {ALL_PLATFORMS.map((platform) => {
          const count = platformCounts[platform];
          const isReady = count !== undefined;
          return (
            <div
              key={platform}
              className={`inline-flex items-center gap-1.5 text-[11.5px] transition-opacity duration-200 ${
                isReady ? "opacity-100 text-zinc-200" : "opacity-35 text-zinc-500"
              }`}
            >
              <PlatformIcon platform={platform} className="h-3.5 w-3.5" />
              <span>{PLATFORM_SHORT_NAMES[platform]}</span>
              <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                {isReady ? count : "..."}
              </span>
            </div>
          );
        })}
      </div>

      <div className="divide-y divide-white/[0.06]">
        {[0, 1, 2].map((row) => (
          <div
            key={row}
            className={`flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between ${horizontalPaddingClass}`}
          >
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="h-6 w-6 animate-pulse rounded-md bg-white/[0.05]" />
                <span className="h-3.5 w-28 animate-pulse rounded bg-white/[0.05]" />
                <span className="h-4 w-10 animate-pulse rounded-full bg-white/[0.05]" />
                <span className="h-4 w-24 animate-pulse rounded-full bg-white/[0.04]" />
              </div>
              <span className="block h-4 w-11/12 animate-pulse rounded bg-white/[0.04]" />
              <span className="block h-3.5 w-7/12 animate-pulse rounded bg-white/[0.03]" />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="h-8 w-24 animate-pulse rounded-lg bg-white/[0.04]" />
              <span className="h-8 w-24 animate-pulse rounded-lg bg-white/[0.04]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
