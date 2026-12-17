"use client";

import type { ReactNode } from "react";
import {
  HackerNewsIcon,
  LockIcon,
  MessageSquareIcon,
  RedditIcon,
  XIcon,
} from "@/components/icons/PlatformIcons";

interface PreviewLead {
  id: string;
  sourceLabel: string;
  score: string;
  intentTag: string;
  excerpt: string;
  isRedacted?: boolean;
  renderIcon: () => ReactNode;
}

const PREVIEW_LEADS: readonly PreviewLead[] = [
  {
    id: "reddit-saas",
    sourceLabel: "r/SaaS · 22m ago",
    score: "9.6",
    intentTag: "Competitor Switch",
    excerpt:
      '"Looking for a Calendly alternative that handles team round-robin routing without paying $16/seat..."',
    renderIcon: () => <RedditIcon className="h-3.5 w-3.5" />,
  },
  {
    id: "hn-ask",
    sourceLabel: "Ask HN · 1h ago",
    score: "9.2",
    intentTag: "Tool Request",
    excerpt:
      '"Ask HN: What open-source scheduling tool are you actually running in production for sales demos?"',
    renderIcon: () => <HackerNewsIcon className="h-3.5 w-3.5" />,
  },
  {
    id: "x-pain-point",
    sourceLabel: "X.com · 2h ago",
    score: "8.9",
    intentTag: "Pain Point",
    excerpt:
      "Anyone else fighting broken round-robin booking links and timezone mismatches across three sales calendars? Ready to switch tools this week.",
    isRedacted: true,
    renderIcon: () => <XIcon tone="light" className="h-3.5 w-3.5" />,
  },
];

interface PeekingRadarFrameProps {
  activeHost: string | null;
  isScanningPreview: boolean;
  onFocusCommandBar?: () => void;
}

export function PeekingRadarFrame({
  activeHost,
  isScanningPreview,
  onFocusCommandBar,
}: PeekingRadarFrameProps) {
  const statusReadout = activeHost
    ? `radar://${activeHost} · queued for live scan`
    : "radar://cal.com · 4 platforms · 14 live buyers found";

  return (
    <section
      id="radar"
      aria-label="Live intent-feed preview"
      style={{ animationDelay: "310ms" }}
      className="fl-rise-in relative z-10 mx-auto max-w-[1040px] px-4 sm:px-6"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-4 -top-14 -z-10 h-14"
        style={{
          background:
            "radial-gradient(ellipse 56% 56px at 50% 100%, rgba(16, 185, 129, 0.12), transparent 75%)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[140px]"
        style={{
          background:
            "radial-gradient(ellipse 68% 120px at 50% 0%, rgba(16, 185, 129, 0.20), transparent 72%)",
        }}
      />

      <div className="relative rounded-t-[22px] border border-b-0 border-white/[0.08] bg-white/[0.025] p-1.5 backdrop-blur-sm sm:p-2">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/55 to-transparent"
        />

        <div className="relative overflow-hidden rounded-t-[16px] border border-b-0 border-white/[0.09] bg-[#0E0E11]">
          {isScanningPreview && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[2px] overflow-hidden"
            >
              <div className="animate-scan-sweep h-full w-1/3 bg-gradient-to-r from-transparent via-[#10B981] to-transparent" />
            </div>
          )}

          <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] bg-[#0B0B0E] px-4 py-2.5 sm:px-5">
            <div className="flex shrink-0 items-center gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-white/[0.10]" />
              <span className="h-2.5 w-2.5 rounded-full bg-white/[0.10]" />
              <span className="h-2.5 w-2.5 rounded-full bg-white/[0.10]" />
            </div>

            <p className="truncate font-mono text-[11.5px] text-zinc-400">
              {statusReadout}
            </p>

            {isScanningPreview ? (
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/[0.08] px-2.5 py-0.5 font-mono text-[10.5px] text-emerald-300">
                <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                  <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                </span>
                <span>Scanning...</span>
              </span>
            ) : (
              <span className="shrink-0 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 font-mono text-[10.5px] text-zinc-400">
                Sample Output
              </span>
            )}
          </div>

          <div className="divide-y divide-white/[0.06] pb-3">
            {PREVIEW_LEADS.map((lead) => (
              <article
                key={lead.id}
                className={`relative flex flex-col gap-2.5 px-4 sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:px-5 ${
                  lead.isRedacted
                    ? "pt-3.5 pb-6 sm:pb-7"
                    : "py-3.5 transition-colors before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-[2px] before:bg-emerald-400 before:opacity-0 before:transition-opacity before:duration-200 hover:bg-white/[0.025] hover:before:opacity-100"
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-[#18181B]">
                      {lead.renderIcon()}
                    </span>
                    <span className="font-mono text-[11.5px] text-zinc-400">
                      {lead.sourceLabel}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium ${
                        lead.isRedacted
                          ? "border-amber-500/25 bg-amber-500/[0.10] text-amber-300"
                          : "border-emerald-500/25 bg-emerald-500/[0.10] text-emerald-300"
                      }`}
                    >
                      {lead.score}
                    </span>
                    <span className="rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300">
                      {lead.intentTag}
                    </span>
                  </div>

                  {lead.isRedacted ? (
                    <p
                      aria-hidden="true"
                      className="pointer-events-none select-none text-[13.5px] leading-[1.52] text-zinc-500 blur-[5px] sm:text-[14px]"
                    >
                      {lead.excerpt}
                    </p>
                  ) : (
                    <p className="text-[13.5px] leading-[1.52] text-zinc-200 sm:text-[14px]">
                      {lead.excerpt}
                    </p>
                  )}
                </div>

                <div className="relative z-30 flex shrink-0 items-center">
                  {lead.isRedacted ? (
                    <a
                      href="#pricing"
                      className="group/lock fl-sweep [--sweep-bg:#F59E0B] inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/[0.10] px-3 py-1 text-[11.5px] font-medium text-amber-300 transition-[transform,border-color,color] duration-300 hover:-translate-y-[1px] hover:border-amber-400 hover:text-[#09090B] focus-visible:border-amber-400 focus-visible:text-[#09090B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50"
                    >
                      <LockIcon className="h-3.5 w-3.5 shrink-0 transition-colors duration-300 group-hover/lock:text-[#09090B] group-focus-visible/lock:text-[#09090B]" />
                      <span>11 more live threads · Unlock Pro ($29/mo)</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={onFocusCommandBar}
                      className="group/reply fl-sweep [--sweep-bg:#10B981] inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-[border-color,color] duration-300 hover:border-emerald-400 hover:text-[#04120C] focus-visible:border-emerald-400 focus-visible:text-[#04120C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                    >
                      <MessageSquareIcon className="h-3.5 w-3.5 text-zinc-400 transition-colors duration-300 group-hover/reply:text-[#04120C] group-focus-visible/reply:text-[#04120C]" />
                      <span>Draft Reply</span>
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-16 bg-gradient-to-t from-[#09090B] via-[#09090B]/65 to-transparent"
        />
      </div>
    </section>
  );
}
