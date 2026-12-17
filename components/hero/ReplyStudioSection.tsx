"use client";

import {
  ArrowRightIcon,
  LockIcon,
  ShieldCheckIcon,
} from "@/components/icons/PlatformIcons";
import { TONE_OPTIONS } from "@/lib/radar/reply-safety";

const VERIFICATION_SPECS = [
  {
    id: "no_cliches",
    title: "No AI clichés",
    detail: "Blocks promotional buzzwords and stacked exclamation marks.",
  },
  {
    id: "link_safe",
    title: "Link-safe",
    detail: "Rejects utm_ tracking params, bit.ly links, and upfront URLs.",
  },
  {
    id: "length_fit",
    title: "Platform length fit",
    detail: "Tunes length to subreddit, HN, LinkedIn, and X thread norms.",
  },
  {
    id: "value_first",
    title: "Value-first opening",
    detail: "Requires problem context before any product mention.",
  },
] as const;

const PLATFORM_CONSTRAINTS = [
  "X.com <= 280 chars",
  "Reddit / HN <= 165 words",
  "Zero UTM spam",
  "Zero emojis",
] as const;

interface ReplyStudioSectionProps {
  onPreviewReplyStudio: () => void;
}

export function ReplyStudioSection({
  onPreviewReplyStudio,
}: ReplyStudioSectionProps) {
  return (
    <section
      id="reply-studio"
      aria-labelledby="reply-studio-section-heading"
      className="relative z-10 mx-auto max-w-[1040px] scroll-mt-24 px-4 pt-20 sm:px-6 sm:pt-24"
    >
      <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
        <div className="space-y-5">
          <div className="space-y-3">
            <span className="inline-flex items-center rounded-full border border-white/[0.09] bg-[#111114] px-3 py-1 font-mono text-[11px] text-zinc-400">
              Rule-Safe Reply Studio
            </span>
            <h2
              id="reply-studio-section-heading"
              className="text-3xl font-semibold tracking-[-0.03em] text-white sm:text-4xl"
            >
              Sound like a founder, not a spam bot.
            </h2>
            <p className="max-w-[490px] text-sm leading-[1.6] text-zinc-400">
              Automated DM bots get domains banned. Draft peer-level replies
              tuned to Reddit, HN, X, and LinkedIn norms with live anti-ban
              verification before you paste.
            </p>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-3">
            {TONE_OPTIONS.map((tone) => (
              <div
                key={tone.id}
                className="rounded-xl border border-white/[0.08] bg-[#111114] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">
                    {tone.label}
                  </span>
                  {tone.proOnly ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/[0.10] px-2 py-0.5 font-mono text-[10px] text-amber-300">
                      <LockIcon className="h-2.5 w-2.5" />
                      <span>Pro</span>
                    </span>
                  ) : (
                    <span className="rounded-full border border-emerald-500/30 bg-emerald-500/[0.10] px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                      Free
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-[11.5px] leading-[1.45] text-zinc-400">
                  {tone.description}
                </p>
              </div>
            ))}
          </div>

          <div>
            <button
              type="button"
              onClick={onPreviewReplyStudio}
              className="group/studio fl-sweep [--sweep-bg:#10B981] inline-flex cursor-pointer items-center gap-2 rounded-full border border-emerald-500/40 bg-[#141418] px-5 py-2.5 text-xs font-semibold text-emerald-200 transition-[border-color,color,transform] duration-300 hover:-translate-y-[1px] hover:border-emerald-400 hover:text-[#04120C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
            >
              <span>Preview Live Reply Studio</span>
              <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/studio:translate-x-0.5" />
            </button>
          </div>
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-white/[0.09] bg-[#111114] p-5 shadow-[0_24px_70px_-24px_rgba(0,0,0,0.85)] sm:p-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/50 to-transparent"
          />

          <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] pb-3.5">
            <span className="text-xs font-semibold text-white">
              Anti-Ban Verification Spec
            </span>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/[0.10] px-2.5 py-0.5 font-mono text-[10.5px] text-emerald-300">
              4/4 enforced
            </span>
          </div>

          <ul className="mt-4 space-y-3">
            {VERIFICATION_SPECS.map((item) => (
              <li
                key={item.id}
                className="flex items-start gap-2.5 rounded-xl border border-white/[0.06] bg-[#0D0D10] px-3.5 py-2.5"
              >
                <ShieldCheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white">{item.title}</p>
                  <p className="mt-0.5 text-[11.5px] leading-[1.45] text-zinc-400">
                    {item.detail}
                  </p>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-4 grid grid-cols-2 gap-2">
            {PLATFORM_CONSTRAINTS.map((constraint) => (
              <div
                key={constraint}
                className="rounded-lg border border-white/[0.07] bg-[#09090B] px-3 py-1.5 font-mono text-[11px] text-zinc-300"
              >
                {constraint}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
