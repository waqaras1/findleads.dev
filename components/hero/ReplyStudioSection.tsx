"use client";

import { useState } from "react";
import {
  InlinePlatformSquircle,
  type SquircleItem,
} from "@/components/hero/InlinePlatformSquircle";
import { ScrollReveal } from "@/components/hero/ScrollReveal";
import {
  EmeraldMetallicText,
  MetallicText,
  SectionHeadline,
} from "@/components/hero/SectionHeadline";
import {
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  HackerNewsIcon,
  PlatformIcon,
  RedditIcon,
} from "@/components/icons/PlatformIcons";

type ShowcaseToneId = "helpful_peer" | "founder_note" | "balanced_options";
type ShowcasePlatformId = "reddit" | "x" | "hn" | "bluesky";

interface ShowcaseToneMeta {
  id: ShowcaseToneId;
  title: string;
  description: string;
  badge: string;
}

interface ShowcasePlatformMeta {
  id: ShowcasePlatformId;
  label: string;
  meta: string;
  quote: string;
  drafts: Record<ShowcaseToneId, string>;
}

const HEADLINE_SQUIRCLE_ITEMS: SquircleItem[] = [
  {
    id: "reddit",
    label: "Reddit",
    render: () => <RedditIcon className="h-full w-full" />,
  },
  {
    id: "hn",
    label: "Hacker News",
    surfaceClass:
      "bg-[#FF6600] ring-1 ring-[#FF8533]/60 shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_10px_24px_-6px_rgba(0,0,0,0.75)]",
    render: () => <HackerNewsIcon variant="monogram" className="h-full w-full" />,
  },
];

const SHOWCASE_TONES: readonly ShowcaseToneMeta[] = [
  {
    id: "helpful_peer",
    title: "Helpful Peer",
    description:
      "Answers their question first and mentions your product naturally.",
    badge: "Included",
  },
  {
    id: "founder_note",
    title: "Founder Note",
    description:
      "Transparent founder disclosure with honest fit and trade-offs.",
    badge: "Pro",
  },
  {
    id: "balanced_options",
    title: "Balanced Options",
    description: "Compares 2–3 real tools neutrally for strict communities.",
    badge: "Pro",
  },
];

const SHOWCASE_PLATFORMS: readonly ShowcasePlatformMeta[] = [
  {
    id: "reddit",
    label: "Reddit",
    meta: "r/SaaS · 22m ago",
    quote:
      "Looking for a Calendly alternative that handles team round-robin routing without paying $16/seat...",
    drafts: {
      helpful_peer:
        "Per-seat round-robin adds up fast once an outbound team crosses 5 or 6 reps. Before migrating, audit whether you actually need weighted routing or simple timezone availability — most teams pay for calendar add-ons they never touch.\n\nIf you want clean team round-robin without $16 per seat, Cal.com handles multi-rep queues out of the box and stays flexible if you ever want to self-host.",
      founder_note:
        "Full disclosure, I help build Cal.com. We see a lot of 8-person sales teams switch for this exact reason — paying per seat just for round-robin routing gets steep fast.\n\nYou get collective availability, round-robin queues, and CRM webhooks without enterprise tier gates. Only caveat: if you need heavy custom Salesforce territory rules out of the box, plan 20 minutes for webhook setup.",
      balanced_options:
        "For an 8-rep team trying to avoid per-seat round-robin fees, three practical options stand out depending on your stack: SavvyCal if link UX matters most, Chili Piper if you need deep Salesforce lead scoring, and Cal.com if you want predictable team round-robin pricing with an open-source core.\n\nTesting your top two booking flows with real timezone edge cases usually makes the choice obvious.",
    },
  },
  {
    id: "x",
    label: "X",
    meta: "@devfounder · 14m ago",
    quote:
      "Anyone switched off Calendly lately? Paying $16/seat just to round-robin demo calls across 6 reps feels wild.",
    drafts: {
      helpful_peer:
        "Audit weighted vs simple availability first so you do not overpay for CRM extras. For 6 reps needing round-robin without heavy per-seat jumps, Cal.com handles team queues cleanly (cal.com).",
      founder_note:
        "Full disclosure, I work on Cal.com. We built team round-robin and routing forms specifically so outbound teams do not hit steep $16/seat walls just to assign demos cleanly.",
      balanced_options:
        "Three clean options to compare: SavvyCal for polished link UX, Chili Piper if you need deep Salesforce routing, or Cal.com for open-source team round-robin without enterprise bloat.",
    },
  },
  {
    id: "hn",
    label: "Hacker News",
    meta: "Ask HN · 1h ago",
    quote:
      "Ask HN: What scheduling tool are you actually running in production for multi-rep sales demos?",
    drafts: {
      helpful_peer:
        "In production for sales demos, the real failure mode is usually calendar webhook drift and timezone edge cases rather than UI polish. Whichever stack you pick, verify OAuth token refresh and idempotent CRM handoffs before routing inbound traffic.\n\nCal.com is the most battle-tested open-source option for multi-rep round-robin, though self-hosting still requires keeping an eye on worker queues.",
      founder_note:
        "Full disclosure, I help maintain Cal.com. We focused heavily on deterministic round-robin assignment and webhook retries after seeing teams drop inbound leads during Google Calendar sync blips.\n\nSelf-hosting works cleanly via Docker if you want full data ownership, while managed cloud removes the Redis and cron maintenance overhead.",
      balanced_options:
        "Most engineering-led teams end up choosing between three paths: building thin Google Calendar API availability in-house if you have zero routing rules, TidyCal/SavvyCal for lighter seat budgets, or Cal.com when you want open-source workflows plus multi-rep round-robin webhooks.",
    },
  },
  {
    id: "bluesky",
    label: "Bluesky",
    meta: "@indiebuilder.bsky.social · 38m ago",
    quote:
      "Setting up round-robin demo booking for our small team without paying enterprise seat tax — any favorites?",
    drafts: {
      helpful_peer:
        "Check whether you need CRM ownership lookup or strict round-robin fairness first. If you want lean team scheduling without per-seat lock-in, Cal.com (cal.com) is worth testing alongside lighter link tools.",
      founder_note:
        "Disclosure: I work on Cal.com. Keeping round-robin queues accessible without forcing teams onto an enterprise plan was a core goal for us—happy to share how routing forms work.",
      balanced_options:
        "SavvyCal is great for personalized links, Calendly fits teams already deep in its ecosystem, and Cal.com gives you open-source team round-robin if you want predictable pricing.",
    },
  },
];

const QUIET_CHECKS = [
  "Sounds human",
  "No promo links",
  "Fits platform limit",
] as const;

function formatLengthReadout(
  platform: ShowcasePlatformId,
  text: string
): string {
  if (platform === "x") {
    return `${text.length} / 280 chars`;
  }
  if (platform === "bluesky") {
    return `${text.length} / 300 chars`;
  }
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  return `${words} words`;
}

interface ReplyStudioSectionProps {
  onPreviewReplyStudio: () => void;
}

export function ReplyStudioSection({
  onPreviewReplyStudio,
}: ReplyStudioSectionProps) {
  const [selectedToneId, setSelectedToneId] =
    useState<ShowcaseToneId>("helpful_peer");
  const [selectedPlatformId, setSelectedPlatformId] =
    useState<ShowcasePlatformId>("reddit");
  const [copiedExampleKey, setCopiedExampleKey] = useState<string | null>(null);

  const activeTone =
    SHOWCASE_TONES.find((tone) => tone.id === selectedToneId) ??
    SHOWCASE_TONES[0];
  const activePlatform =
    SHOWCASE_PLATFORMS.find((p) => p.id === selectedPlatformId) ??
    SHOWCASE_PLATFORMS[0];
  const activeDraftText = activePlatform.drafts[activeTone.id];
  const lengthReadout = formatLengthReadout(activePlatform.id, activeDraftText);
  const currentExampleKey = `${activePlatform.id}-${activeTone.id}`;
  const isExampleCopied = copiedExampleKey === currentExampleKey;

  const handleCopyExample = async () => {
    try {
      await navigator.clipboard.writeText(activeDraftText);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = activeDraftText;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand("copy");
      } finally {
        document.body.removeChild(textarea);
      }
    }
    setCopiedExampleKey(currentExampleKey);
    window.setTimeout(() => {
      setCopiedExampleKey((prev) => (prev === currentExampleKey ? null : prev));
    }, 1800);
  };

  return (
    <section
      id="reply-studio"
      aria-labelledby="reply-studio-section-heading"
      className="relative z-10 mx-auto max-w-[1040px] scroll-mt-24 px-4 pt-24 sm:px-6 sm:pt-28"
    >
      <ScrollReveal>
        <div className="text-center">
          <SectionHeadline id="reply-studio-section-heading">
            <MetallicText>Sound like a founder,</MetallicText>{" "}
            <InlinePlatformSquircle
              tilt="left"
              initialDelayMs={300}
              items={HEADLINE_SQUIRCLE_ITEMS}
            />
            <br className="hidden sm:block" />{" "}
            <MetallicText>not a</MetallicText>{" "}
            <EmeraldMetallicText>spam bot.</EmeraldMetallicText>
          </SectionHeadline>

          <p className="mx-auto mt-3 max-w-[540px] text-balance text-center text-[15px] leading-relaxed text-zinc-400">
            Pick a community and tone below to see how FindLeads adapts every
            reply to local norms.
          </p>
        </div>

        <div className="relative mt-10 rounded-[22px] border border-white/[0.08] bg-white/[0.02] p-1.5 backdrop-blur-sm sm:p-2">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/50 to-transparent"
          />

          <div className="grid grid-cols-1 overflow-hidden rounded-[16px] border border-white/[0.09] bg-[#0E0E11] lg:grid-cols-12">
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
                      className={`group relative w-full cursor-pointer py-4 pl-3.5 text-left transition-colors first:pt-1 last:pb-1 focus-visible:outline-none ${
                        isSelected
                          ? "text-white before:absolute before:top-3 before:bottom-3 before:left-0 before:w-[2px] before:rounded-full before:bg-[#10B981]"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-medium text-white">
                          {tone.title}
                        </span>
                        <span
                          className={`text-[11.5px] font-medium ${
                            tone.badge === "Pro"
                              ? "text-amber-300/90"
                              : "text-zinc-500"
                          }`}
                        >
                          {tone.badge}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[13px] leading-[1.5] text-zinc-400">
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
                  className="group/studio fl-electrolite-pill fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#10B981] px-5 py-2.5 text-xs font-semibold text-[#04120C] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_-4px_rgba(16,185,129,0.40)] transition-[transform,color] duration-300 hover:-translate-y-[1px] hover:text-[#04120C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60"
                >
                  <span>Try Reply Studio</span>
                  <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/studio:translate-x-0.5" />
                </button>
              </div>
            </div>

            <div className="relative flex flex-col justify-between overflow-hidden bg-[#0B0B0E] p-6 sm:p-8 lg:col-span-7">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-[0.07]"
                style={{
                  backgroundImage:
                    "radial-gradient(rgba(255, 255, 255, 0.35) 1px, transparent 1px)",
                  backgroundSize: "22px 22px",
                  maskImage:
                    "radial-gradient(ellipse 80% 70% at 65% 45%, #000 10%, transparent 80%)",
                  WebkitMaskImage:
                    "radial-gradient(ellipse 80% 70% at 65% 45%, #000 10%, transparent 80%)",
                }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-3.5 right-3.5 h-2 w-2 border-t border-r border-white/[0.10]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-3.5 bottom-3.5 h-2 w-2 border-r border-b border-white/[0.10]"
              />

              <div className="relative z-10">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div
                    role="tablist"
                    aria-label="Preview reply by community"
                    className="inline-flex items-center gap-1 rounded-full border border-white/[0.08] bg-[#111114] p-1"
                  >
                    {SHOWCASE_PLATFORMS.map((platform) => {
                      const isActive = platform.id === activePlatform.id;
                      return (
                        <button
                          key={platform.id}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          aria-label={platform.label}
                          title={platform.label}
                          onClick={() => setSelectedPlatformId(platform.id)}
                          className={`inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                            isActive
                              ? "border-white/[0.18] bg-white/[0.07] opacity-100"
                              : "border-transparent opacity-65 hover:bg-white/[0.04] hover:opacity-100"
                          }`}
                        >
                          <PlatformIcon
                            platform={platform.id}
                            className="h-3.5 w-3.5"
                          />
                        </button>
                      );
                    })}
                  </div>

                  <span className="font-mono text-xs text-zinc-400">
                    {activePlatform.meta}
                  </span>
                </div>

                <div key={currentExampleKey} className="fl-draft-swap">
                  <blockquote className="mt-5 border-l-2 border-white/[0.12] pl-3.5 text-[13.5px] leading-[1.55] text-zinc-400">
                    &ldquo;{activePlatform.quote}&rdquo;
                  </blockquote>

                  <div className="mt-5 whitespace-pre-line text-[14px] leading-[1.68] text-zinc-100">
                    {activeDraftText}
                  </div>
                </div>
              </div>

              <div className="relative z-10 mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-5">
                <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-zinc-400">
                  {QUIET_CHECKS.map((label) => (
                    <li key={label} className="inline-flex items-center gap-1.5">
                      <CheckIcon className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                      <span>{label}</span>
                    </li>
                  ))}
                </ul>

                <div className="flex items-center gap-3">
                  <span className="font-mono text-[11.5px] tabular-nums text-zinc-500">
                    {lengthReadout}
                  </span>

                  <button
                    type="button"
                    onClick={() => void handleCopyExample()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-white/[0.10] bg-white/[0.03] px-2.5 py-1 text-[11.5px] font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                  >
                    {isExampleCopied ? (
                      <>
                        <CheckIcon className="h-3 w-3 text-[#10B981]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <CopyIcon className="h-3 w-3 text-zinc-400" />
                        <span>Copy example</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </ScrollReveal>
    </section>
  );
}
