"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthCredentialsForm } from "@/components/auth/AuthCredentialsForm";
import {
  InlinePlatformSquircle,
  type SquircleItem,
} from "@/components/hero/InlinePlatformSquircle";
import {
  EmeraldMetallicText,
  MetallicText,
} from "@/components/hero/SectionHeadline";
import {
  ArrowRightIcon,
  CheckIcon,
  FindLeadsMark,
  HackerNewsIcon,
  PlatformIcon,
  RedditIcon,
  SearchTrendIcon,
} from "@/components/icons/PlatformIcons";
import { ALL_PLATFORMS } from "@/lib/radar/types";

const AUTH_SQUIRCLE_ITEMS: SquircleItem[] = [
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

type AuthShowcasePlatform = "reddit" | "hn" | "x";

interface ShowcaseSample {
  id: AuthShowcasePlatform;
  label: string;
  community: string;
  postedAt: string;
  score: string;
  intentType: string;
  ranksOnGoogle: boolean;
  quote: string;
  toneLabel: string;
  reply: string;
}

const AUTH_SHOWCASE_SAMPLES: readonly ShowcaseSample[] = [
  {
    id: "reddit",
    label: "Reddit",
    community: "r/SaaS",
    postedAt: "22m ago",
    score: "9.6",
    intentType: "Competitor Switch",
    ranksOnGoogle: true,
    quote:
      "Looking for a Calendly alternative that handles team round-robin routing without paying $16/seat.",
    toneLabel: "Reply Studio · Helpful Peer",
    reply:
      "Per-seat round-robin adds up fast past five reps. If you want multi-rep queues without $16 per seat, Cal.com handles round-robin out of the box and stays flexible.",
  },
  {
    id: "hn",
    label: "Hacker News",
    community: "Ask HN",
    postedAt: "41m ago",
    score: "9.2",
    intentType: "Tool Request",
    ranksOnGoogle: false,
    quote:
      "What lightweight issue tracker are small product teams moving to from Jira right now?",
    toneLabel: "Reply Studio · Founder Note",
    reply:
      "Full disclosure, we moved a 14-person team off Jira last quarter. Keyboard-first triage and sub-50ms issue search cut our Monday grooming calls in half; happy to share our migration notes.",
  },
  {
    id: "x",
    label: "X",
    community: "@saasbuilder",
    postedAt: "14m ago",
    score: "8.9",
    intentType: "Pain Point",
    ranksOnGoogle: false,
    quote:
      "Our Intercom bill jumped another 40% after adding 3 support seats. Anyone using a leaner alternative?",
    toneLabel: "Reply Studio · Direct Reply",
    reply:
      "Seat-based support pricing gets rough fast. Teams migrating from Intercom usually keep ticket workflows snappy while cutting monthly spend cleanly—worth comparing shared-inbox pricing tiers first.",
  },
];

const PREVIEW_CHECKS = [
  "Sounds human",
  "No promo links",
  "Fits platform limit",
] as const;

interface LoginViewProps {
  nextPath: string;
  initialMode?: "signin" | "signup";
  scanId?: string | null;
  initialError?: string | null;
}

export function LoginView({
  nextPath,
  initialMode = "signin",
  scanId = null,
  initialError = null,
}: LoginViewProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);
  const [activeSampleId, setActiveSampleId] =
    useState<AuthShowcasePlatform>("reddit");

  const activeSample =
    AUTH_SHOWCASE_SAMPLES.find((sample) => sample.id === activeSampleId) ??
    AUTH_SHOWCASE_SAMPLES[0];

  return (
    <div className="grid min-h-screen grid-cols-1 bg-[#09090B] text-[#FAFAFA] lg:grid-cols-12">
      <div className="relative z-10 flex flex-col justify-between bg-[#09090B] px-6 py-6 sm:px-10 lg:col-span-5 lg:px-12">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
          >
            <FindLeadsMark className="h-6 w-6 shrink-0" />
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-white">
              FindLeads
              <span className="font-mono font-normal text-zinc-500">.dev</span>
            </span>
          </Link>

          <Link
            href="/"
            className="group/back inline-flex items-center gap-1.5 rounded-full border border-white/[0.10] bg-white/[0.03] px-3 py-1 text-xs text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
          >
            <ArrowRightIcon className="h-3.5 w-3.5 rotate-180 transition-transform duration-200 group-hover/back:-translate-x-0.5" />
            <span>Back to home</span>
          </Link>
        </div>

        <div className="mx-auto my-auto w-full max-w-[390px] py-10">
          <h1 className="fl-heading-group pb-0.5 text-[26px] font-semibold tracking-[-0.03em] sm:text-[30px]">
            <span className="fl-silver-text">
              {mode === "signup" ? "Create your account" : "Welcome back"}
            </span>
          </h1>
          <p className="mt-1.5 text-[13px] leading-[1.55] text-zinc-400">
            Access your saved pipeline, buyer alerts, and unlocked threads.
          </p>

          {scanId && (
            <div className="mt-4 rounded-xl border border-white/[0.09] bg-[#0E0E11] px-3.5 py-2.5 text-xs text-zinc-300">
              Your active scan will open automatically in your dashboard.
            </div>
          )}

          <div className="mt-6">
            <AuthCredentialsForm
              initialMode={initialMode}
              mode={mode}
              onModeChange={setMode}
              oauthRedirectPath={nextPath}
              initialError={initialError}
              onSuccess={() => {
                router.push(nextPath);
                router.refresh();
              }}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-white/[0.06] pt-6 text-[12px] text-zinc-500">
          <span>Free workspace included</span>
          <span>No card required</span>
        </div>
      </div>

      <aside className="hidden bg-[#09090B] p-3.5 lg:col-span-7 lg:flex xl:p-5">
        <div className="relative flex w-full flex-col justify-between overflow-hidden rounded-[24px] border border-white/[0.09] bg-[#0D0D11] p-9 shadow-[inset_0_1px_0_rgba(255,255,255,0.07),0_32px_80px_-24px_rgba(0,0,0,0.9)] xl:p-12">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 select-none"
          >
            <div
              className="absolute inset-x-0 top-0 h-[360px]"
              style={{
                background:
                  "radial-gradient(ellipse 75% 42% at 50% -6%, rgba(16, 185, 129, 0.20), transparent 72%)",
              }}
            />

            <div
              className="absolute inset-0 opacity-[0.12]"
              style={{
                backgroundImage:
                  "radial-gradient(rgba(255, 255, 255, 0.35) 1px, transparent 1px)",
                backgroundSize: "24px 24px",
                maskImage:
                  "radial-gradient(ellipse 78% 72% at 50% 42%, #000 18%, transparent 84%)",
                WebkitMaskImage:
                  "radial-gradient(ellipse 78% 72% at 50% 42%, #000 18%, transparent 84%)",
              }}
            />

            <svg
              viewBox="0 0 900 900"
              fill="none"
              className="absolute top-1/2 left-1/2 h-[880px] w-[880px] -translate-x-1/2 -translate-y-1/2"
              style={{
                maskImage:
                  "radial-gradient(circle at 50% 50%, transparent 18%, rgba(0,0,0,0.9) 46%, transparent 78%)",
                WebkitMaskImage:
                  "radial-gradient(circle at 50% 50%, transparent 18%, rgba(0,0,0,0.9) 46%, transparent 78%)",
              }}
            >
              <g stroke="rgba(255, 255, 255, 0.085)" strokeWidth="1">
                <circle cx="450" cy="450" r="240" />
                <circle cx="450" cy="450" r="325" />
                <circle cx="450" cy="450" r="410" strokeDasharray="3 8" />
              </g>
              <path
                d="M 162 292 A 325 325 0 0 1 355 138"
                stroke="rgba(16, 185, 129, 0.34)"
                strokeWidth="1.25"
                strokeLinecap="round"
              />
              <path
                d="M 650 708 A 325 325 0 0 0 765 535"
                stroke="rgba(16, 185, 129, 0.34)"
                strokeWidth="1.25"
                strokeLinecap="round"
              />
              <g stroke="rgba(255, 255, 255, 0.16)" strokeWidth="1">
                <line x1="84" y1="450" x2="94" y2="450" />
                <line x1="89" y1="445" x2="89" y2="455" />
                <line x1="806" y1="450" x2="816" y2="450" />
                <line x1="811" y1="445" x2="811" y2="455" />
              </g>
            </svg>

            <div
              className="absolute top-[calc(100%-44px)] left-1/2 h-[1400px] w-[1400px] -translate-x-1/2 rounded-full border border-emerald-400/45 bg-gradient-to-b from-emerald-500/[0.10] via-transparent to-transparent shadow-[0_-16px_60px_-10px_rgba(16,185,129,0.34)]"
              style={{
                maskImage:
                  "radial-gradient(ellipse 52% 18% at 50% 0%, #000 22%, transparent 80%)",
                WebkitMaskImage:
                  "radial-gradient(ellipse 52% 18% at 50% 0%, #000 22%, transparent 80%)",
              }}
            />
          </div>

          <div className="relative z-10 flex items-center justify-between gap-3 text-xs">
            <span className="inline-flex items-center gap-2 text-zinc-300">
              <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              </span>
              <span>Live buying-intent radar</span>
            </span>
            <span className="font-mono text-zinc-500">
              8 communities · &lt; 10s scan
            </span>
          </div>

          <div className="relative z-10 mx-auto my-auto w-full max-w-[540px] space-y-6 py-6">
            <h2 className="fl-heading-group group/h1 cursor-default pb-1 text-[32px] font-semibold leading-[1.1] tracking-[-0.036em] xl:text-[38px]">
              <MetallicText>Surface live buyers</MetallicText>{" "}
              <InlinePlatformSquircle
                tilt="left"
                initialDelayMs={400}
                items={AUTH_SQUIRCLE_ITEMS}
              />
              <br />
              <MetallicText>before</MetallicText>{" "}
              <EmeraldMetallicText>your competitors.</EmeraldMetallicText>
            </h2>

            <div className="relative rounded-[20px] border border-white/[0.09] bg-white/[0.025] p-1.5 backdrop-blur-sm">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/55 to-transparent"
              />

              <div className="overflow-hidden rounded-[14px] border border-white/[0.09] bg-[#0E0E11] shadow-[0_28px_72px_-20px_rgba(0,0,0,0.85)]">
                <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] bg-[#0B0B0E] px-4 py-2.5 text-[11.5px]">
                  <div
                    role="tablist"
                    aria-label="Preview live buyer platforms"
                    className="flex items-center gap-1.5"
                  >
                    {AUTH_SHOWCASE_SAMPLES.map((sample) => {
                      const isActive = sample.id === activeSample.id;
                      return (
                        <button
                          key={sample.id}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => setActiveSampleId(sample.id)}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            isActive
                              ? "border-white/25 bg-white/[0.10] text-white"
                              : "border-white/[0.08] bg-white/[0.02] text-zinc-400 hover:border-white/20 hover:text-zinc-200"
                          }`}
                        >
                          <PlatformIcon
                            platform={sample.id}
                            className="h-3 w-3 shrink-0"
                          />
                          <span>{sample.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <span className="inline-flex items-center gap-1.5 font-mono font-medium tabular-nums text-zinc-200">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-[#10B981]"
                    />
                    <span>{activeSample.score}</span>
                  </span>
                </div>

                <div key={activeSample.id} className="fl-draft-swap">
                  <div className="space-y-2 border-b border-white/[0.06] p-4">
                    <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-zinc-400">
                      <PlatformIcon
                        platform={activeSample.id}
                        className="h-3.5 w-3.5 shrink-0"
                      />
                      <span className="font-mono">
                        {activeSample.community} · {activeSample.postedAt}
                      </span>
                      <span className="text-zinc-700" aria-hidden="true">
                        ·
                      </span>
                      <span>{activeSample.intentType}</span>
                      {activeSample.ranksOnGoogle && (
                        <>
                          <span className="text-zinc-700" aria-hidden="true">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1 text-zinc-300">
                            <SearchTrendIcon className="h-3 w-3 shrink-0" />
                            <span>Ranks on Google</span>
                          </span>
                        </>
                      )}
                    </div>

                    <p className="text-[13.5px] font-medium leading-snug text-white">
                      &ldquo;{activeSample.quote}&rdquo;
                    </p>
                  </div>

                  <div className="space-y-2.5 bg-[#0B0B0E] p-4">
                    <p className="text-[11px] font-medium text-zinc-500">
                      {activeSample.toneLabel}
                    </p>
                    <p className="text-[12.5px] leading-relaxed text-zinc-300">
                      {activeSample.reply}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-[11px] text-zinc-400">
                      {PREVIEW_CHECKS.map((check) => (
                        <span
                          key={check}
                          className="inline-flex items-center gap-1"
                        >
                          <CheckIcon className="h-3 w-3 text-[#10B981]" />
                          <span>{check}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="relative z-10 flex items-center justify-between gap-4 border-t border-white/[0.08] pt-5">
            <span className="text-[12px] text-zinc-400">
              Monitoring 8 communities
            </span>
            <div className="flex items-center gap-3.5">
              {ALL_PLATFORMS.map((platform) => (
                <PlatformIcon
                  key={platform}
                  platform={platform}
                  className="h-4 w-4"
                />
              ))}
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
