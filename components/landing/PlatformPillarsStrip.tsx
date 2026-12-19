import { ScrollReveal } from "@/components/hero/ScrollReveal";
import {
  DiscordIcon,
  MailIcon,
  RedditIcon,
  SlackIcon,
  XIcon,
} from "@/components/icons/PlatformIcons";

export function PlatformPillarsStrip() {
  return (
    <section
      aria-label="Automation and trust guarantees"
      className="relative z-10 mx-auto max-w-[1040px] px-4 pt-8 pb-16 sm:px-6 sm:pb-20"
    >
      <ScrollReveal>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* Card 1: 24/7 Autonomous Monitors */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0E0E11] p-4 transition-colors duration-200 hover:border-white/[0.15]">
            <div
              aria-hidden="true"
              className="flex h-[112px] flex-col justify-between overflow-hidden rounded-xl border border-white/[0.06] bg-[#09090C] p-3.5"
            >
              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                <span className="inline-flex items-center gap-1.5 font-mono text-zinc-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                  <span>Every 30m</span>
                </span>
                <span className="inline-flex items-center gap-2 text-zinc-500">
                  <SlackIcon className="h-3 w-3" />
                  <DiscordIcon className="h-3 w-3" />
                  <MailIcon className="h-3 w-3" />
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2 rounded-lg border border-white/[0.06] bg-[#101015] px-2.5 py-1.5">
                  <RedditIcon className="h-3 w-3 shrink-0" />
                  <span className="min-w-0 flex-1 truncate text-[11px] text-zinc-200">
                    Looking for an OpusClip alternative...
                  </span>
                </div>
                <div className="flex items-center gap-2 rounded-lg border border-white/[0.05] bg-[#101015]/70 px-2.5 py-1.5">
                  <XIcon tone="light" className="h-2.5 w-2.5 shrink-0" />
                  <span className="min-w-0 flex-1 truncate text-[11px] text-zinc-400">
                    Best scheduling tool for 8 reps?
                  </span>
                </div>
              </div>
            </div>

            <div className="px-1 pt-4 pb-1">
              <h3 className="text-[14.5px] font-semibold tracking-[-0.015em] text-white">
                24/7 Autonomous Monitors
              </h3>
              <p className="mt-1.5 text-[13px] leading-[1.58] text-zinc-400">
                Background scans across 8 communities push high-intent matches
                straight to Email, Slack, or Discord.
              </p>
            </div>
          </div>

          {/* Card 2: Zero-Fabrication Guardrails */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0E0E11] p-4 transition-colors duration-200 hover:border-white/[0.15]">
            <div
              aria-hidden="true"
              className="flex h-[112px] flex-col justify-between overflow-hidden rounded-xl border border-white/[0.06] bg-[#09090C] p-3.5"
            >
              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                <span className="font-mono uppercase tracking-[0.08em] text-zinc-500">
                  Mailbox Guard
                </span>
                <span className="font-mono text-zinc-400">Owned domains</span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.07] bg-[#101015] px-2.5 py-1.5">
                  <span className="min-w-0 truncate font-mono text-[11px] text-zinc-100">
                    jordan@a16z.com
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-[10.5px] text-zinc-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                    <span>Verified</span>
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.05] bg-[#101015]/55 px-2.5 py-1.5">
                  <span className="min-w-0 truncate font-mono text-[11px] text-zinc-500 line-through">
                    name@fiverr.com
                  </span>
                  <span className="shrink-0 rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 text-[9.5px] text-zinc-400">
                    Blocked
                  </span>
                </div>
              </div>
            </div>

            <div className="px-1 pt-4 pb-1">
              <h3 className="text-[14.5px] font-semibold tracking-[-0.015em] text-white">
                Zero-Fabrication Guardrails
              </h3>
              <p className="mt-1.5 text-[13px] leading-[1.58] text-zinc-400">
                Live mailbox checks run only on confirmed owned domains — never
                guessing fake emails on freelancer platforms.
              </p>
            </div>
          </div>

          {/* Card 3: Pipeline CRM & Safe Ratio */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#0E0E11] p-4 transition-colors duration-200 hover:border-white/[0.15]">
            <div
              aria-hidden="true"
              className="flex h-[112px] flex-col justify-between overflow-hidden rounded-xl border border-white/[0.06] bg-[#09090C] p-3.5"
            >
              <div className="flex items-center justify-between gap-1.5 font-mono text-[11px]">
                <span className="rounded-md border border-white/[0.07] bg-[#101015] px-2 py-1 text-zinc-300">
                  New <span className="text-zinc-500">14</span>
                </span>
                <span className="text-zinc-600">-&gt;</span>
                <span className="rounded-md border border-white/[0.07] bg-[#101015] px-2 py-1 text-zinc-300">
                  Replied <span className="text-zinc-500">6</span>
                </span>
                <span className="text-zinc-600">-&gt;</span>
                <span className="rounded-md border border-white/[0.12] bg-[#14141A] px-2 py-1 text-white">
                  Won <span className="text-emerald-400">3</span>
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10.5px]">
                  <span className="text-zinc-400">Value-First Ratio</span>
                  <span className="font-mono text-zinc-200">85%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <div className="h-full w-[85%] rounded-full bg-[#10B981]" />
                </div>
              </div>
            </div>

            <div className="px-1 pt-4 pb-1">
              <h3 className="text-[14.5px] font-semibold tracking-[-0.015em] text-white">
                Pipeline CRM &amp; Safe Ratio
              </h3>
              <p className="mt-1.5 text-[13px] leading-[1.58] text-zinc-400">
                Track buyers from thread to deal, attach verified contacts, keep
                replies ban-safe, and export CSV anytime.
              </p>
            </div>
          </div>
        </div>
      </ScrollReveal>
    </section>
  );
}
