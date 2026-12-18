"use client";

import { useState } from "react";
import {
  ArrowRightIcon,
  CheckIcon,
  HackerNewsIcon,
  LinkedInIcon,
  RedditIcon,
  XIcon,
} from "@/components/icons/PlatformIcons";

type ShowcaseToneId = "helpful_peer" | "founder_note" | "balanced_options";

interface ShowcaseTone {
  id: ShowcaseToneId;
  title: string;
  description: string;
  badge: string;
  draft: string;
}

const SHOWCASE_TONES: readonly ShowcaseTone[] = [
  {
    id: "helpful_peer",
    title: "Helpful Peer",
    description:
      "Answers their question first and mentions your product naturally.",
    badge: "Included",
    draft:
      "Per-seat round-robin adds up fast once an outbound team crosses 5 or 6 reps. Before migrating, audit whether you actually need weighted routing or simple timezone availability — most teams pay for calendar add-ons they never touch.\n\nIf you want clean team round-robin without $16 per seat, Cal.com handles multi-rep queues out of the box and stays flexible if you ever want to self-host.",
  },
  {
    id: "founder_note",
    title: "Founder Note",
    description:
      "Transparent founder disclosure with honest fit and trade-offs.",
    badge: "Pro",
    draft:
      "Full disclosure, I help build Cal.com. We see a lot of 8-person sales teams switch for this exact reason — paying per seat just for round-robin routing gets steep fast.\n\nYou get collective availability, round-robin queues, and CRM webhooks without enterprise tier gates. Only caveat: if you need heavy custom Salesforce territory rules out of the box, plan 20 minutes for webhook setup.",
  },
  {
    id: "balanced_options",
    title: "Balanced Options",
    description: "Compares 2–3 real tools neutrally for strict communities.",
    badge: "Pro",
    draft:
      "For an 8-rep team trying to avoid per-seat round-robin fees, three practical options stand out depending on your stack: SavvyCal if link UX matters most, Chili Piper if you need deep Salesforce lead scoring, and Cal.com if you want predictable team round-robin pricing with an open-source core.\n\nTesting your top two booking flows with real timezone edge cases usually makes the choice obvious.",
  },
];

const QUIET_CHECKS = [
  "Sounds human",
  "No spammy links",
  "Fits platform limit",
] as const;

interface ReplyStudioSectionProps {
  onPreviewReplyStudio: () => void;
}

export function ReplyStudioSection({
  onPreviewReplyStudio,
}: ReplyStudioSectionProps) {
  const [selectedToneId, setSelectedToneId] =
    useState<ShowcaseToneId>("helpful_peer");

  const activeTone =
    SHOWCASE_TONES.find((tone) => tone.id === selectedToneId) ??
    SHOWCASE_TONES[0];

  return (
    <section
      id="reply-studio"
      aria-labelledby="reply-studio-section-heading"
      className="relative z-10 mx-auto max-w-[1040px] scroll-mt-24 px-4 pt-24 sm:px-6 sm:pt-28"
    >
      <div>
        <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
          Reply Studio
        </p>
        <h2
          id="reply-studio-section-heading"
          className="mt-3 max-w-xl text-3xl font-semibold tracking-[-0.03em] text-white sm:text-[38px] sm:leading-[1.12]"
        >
          Sound like a founder, not a sales bot.
        </h2>
        <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-zinc-400">
          Draft natural replies matched to each community&apos;s tone—then copy
          and post directly in the thread.
        </p>
      </div>

      <div className="mt-10 grid grid-cols-1 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0E0E11] lg:grid-cols-12">
        <div className="flex flex-col justify-between gap-7 border-b border-white/[0.07] p-6 sm:p-8 lg:col-span-5 lg:border-r lg:border-b-0">
          <div
            role="tablist"
            aria-label="Reply tone examples"
            className="divide-y divide-white/[0.06]"
          >
            {SHOWCASE_TONES.map((tone) => {
              const isSelected = tone.id === activeTone.id;
              return (
                <button
                  key={tone.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedToneId(tone.id)}
                  className={`group relative w-full cursor-pointer py-4 text-left transition-colors first:pt-1 last:pb-1 focus-visible:outline-none ${
                    isSelected ? "text-white" : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 text-sm font-medium text-white">
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full transition-colors ${
                          isSelected ? "bg-[#10B981]" : "bg-zinc-700"
                        }`}
                      />
                      <span>{tone.title}</span>
                    </span>
                    <span
                      className={`text-[11.5px] font-medium ${
                        tone.badge === "Pro" ? "text-amber-300/90" : "text-zinc-500"
                      }`}
                    >
                      {tone.badge}
                    </span>
                  </div>
                  <p className="mt-1.5 pl-3.5 text-[13px] leading-[1.5] text-zinc-400">
                    {tone.description}
                  </p>
                </button>
              );
            })}
          </div>

          <div>
            <button
              type="button"
              onClick={onPreviewReplyStudio}
              className="group/studio fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#10B981] px-5 py-2.5 text-xs font-semibold text-[#04120C] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_-4px_rgba(16,185,129,0.40)] transition-[transform,color] duration-300 hover:-translate-y-[1px] hover:text-[#04120C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
            >
              <span>Try Reply Studio</span>
              <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/studio:translate-x-0.5" />
            </button>
          </div>
        </div>

        <div className="flex flex-col justify-between bg-[#0B0B0E] p-6 sm:p-8 lg:col-span-7">
          <div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <RedditIcon className="h-4 w-4 shrink-0" />
                <span className="font-mono text-zinc-200">r/SaaS</span>
                <span className="text-zinc-600">·</span>
                <span>22m ago</span>
              </div>

              <div
                className="flex items-center gap-2"
                aria-label="Tuned for Reddit, X, LinkedIn, and Hacker News"
              >
                <RedditIcon className="h-[15px] w-[15px]" />
                <XIcon tone="light" className="h-[15px] w-[15px]" />
                <LinkedInIcon className="h-[15px] w-[15px]" />
                <HackerNewsIcon className="h-[15px] w-[15px]" />
              </div>
            </div>

            <blockquote className="mt-5 border-l-2 border-white/[0.12] pl-3.5 text-[13.5px] leading-[1.55] text-zinc-400">
              &ldquo;Looking for a Calendly alternative that handles team
              round-robin routing without paying $16/seat...&rdquo;
            </blockquote>

            <div className="mt-5 whitespace-pre-line text-[14px] leading-[1.68] text-zinc-100">
              {activeTone.draft}
            </div>
          </div>

          <ul className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/[0.06] pt-5 text-[12px] text-zinc-400">
            {QUIET_CHECKS.map((label) => (
              <li key={label} className="inline-flex items-center gap-1.5">
                <CheckIcon className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                <span>{label}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
