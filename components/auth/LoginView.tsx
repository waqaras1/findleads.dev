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

const PREVIEW_CHECKS = [
  "Sounds human",
  "No promo links",
  "Fits platform limit",
] as const;

interface LoginViewProps {
  nextPath: string;
  initialMode?: "signin" | "signup";
  scanId?: string | null;
}

export function LoginView({
  nextPath,
  initialMode = "signin",
  scanId = null,
}: LoginViewProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">(initialMode);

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
            className="group/back inline-flex items-center gap-1.5 text-xs text-zinc-400 transition-colors hover:text-white"
          >
            <ArrowRightIcon className="h-3.5 w-3.5 rotate-180 transition-transform duration-200 group-hover/back:-translate-x-0.5" />
            <span>Back to home</span>
          </Link>
        </div>

        <div className="mx-auto my-auto w-full max-w-[380px] py-10">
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
              onSuccess={() => {
                router.push(nextPath);
                router.refresh();
              }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-zinc-500">
          <span>Free workspace included</span>
          <span>No credit card required</span>
        </div>
      </div>

      <aside className="relative hidden flex-col justify-between overflow-hidden border-l border-white/[0.07] bg-[#0C0C0F] p-10 lg:col-span-7 lg:flex xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 select-none"
        >
          <div
            className="absolute inset-x-0 top-0 h-[340px]"
            style={{
              background:
                "radial-gradient(ellipse 68% 42% at 50% 0%, rgba(16, 185, 129, 0.10), transparent 72%)",
            }}
          />

          <div
            className="absolute inset-0 opacity-[0.08]"
            style={{
              backgroundImage:
                "radial-gradient(rgba(255, 255, 255, 0.35) 1px, transparent 1px)",
              backgroundSize: "24px 24px",
              maskImage:
                "radial-gradient(ellipse 75% 70% at 50% 40%, #000 18%, transparent 82%)",
              WebkitMaskImage:
                "radial-gradient(ellipse 75% 70% at 50% 40%, #000 18%, transparent 82%)",
            }}
          />

          <svg
            viewBox="0 0 800 800"
            fill="none"
            className="absolute top-1/2 left-1/2 h-[780px] w-[780px] -translate-x-1/2 -translate-y-1/2"
            style={{
              maskImage:
                "radial-gradient(circle at 50% 50%, rgba(0,0,0,0.85) 20%, transparent 72%)",
              WebkitMaskImage:
                "radial-gradient(circle at 50% 50%, rgba(0,0,0,0.85) 20%, transparent 72%)",
            }}
          >
            <g stroke="rgba(255, 255, 255, 0.05)" strokeWidth="1">
              <circle cx="400" cy="400" r="185" />
              <circle cx="400" cy="400" r="275" />
              <circle cx="400" cy="400" r="365" strokeDasharray="3 8" />
            </g>
            <path
              d="M 185 230 A 275 275 0 0 1 325 135"
              stroke="rgba(16, 185, 129, 0.25)"
              strokeWidth="1.25"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <div className="relative z-10 mx-auto my-auto w-full max-w-[520px] space-y-7">
          <h2 className="fl-heading-group group/h1 cursor-default pb-1 text-[32px] font-semibold leading-[1.12] tracking-[-0.035em] xl:text-[36px]">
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

          <div className="relative rounded-[22px] border border-white/[0.08] bg-white/[0.025] p-1.5 backdrop-blur-sm">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/55 to-transparent"
            />

            <div className="overflow-hidden rounded-[16px] border border-white/[0.09] bg-[#0E0E11] shadow-[0_28px_72px_-20px_rgba(0,0,0,0.85)]">
              <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] bg-[#0B0B0E] px-4 py-2.5 text-[11.5px]">
                <span className="font-mono text-zinc-300">
                  cal.com · Live match
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono font-medium tabular-nums text-zinc-200">
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-1.5 rounded-full bg-[#10B981]"
                  />
                  <span>9.6</span>
                </span>
              </div>

              <div className="space-y-2 border-b border-white/[0.06] p-4">
                <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-zinc-400">
                  <RedditIcon className="h-3.5 w-3.5 shrink-0" />
                  <span className="font-mono">r/SaaS · 22m ago</span>
                  <span className="text-zinc-700" aria-hidden="true">
                    ·
                  </span>
                  <span>Competitor Switch</span>
                  <span className="text-zinc-700" aria-hidden="true">
                    ·
                  </span>
                  <span className="inline-flex items-center gap-1 text-zinc-300">
                    <SearchTrendIcon className="h-3 w-3 shrink-0" />
                    <span>Ranks on Google</span>
                  </span>
                </div>

                <p className="text-[13.5px] font-medium leading-snug text-white">
                  &ldquo;Looking for a Calendly alternative that handles team
                  round-robin routing without paying $16/seat&rdquo;
                </p>
              </div>

              <div className="space-y-2.5 bg-[#0B0B0E] p-4">
                <p className="text-[11px] font-medium text-zinc-500">
                  Reply Studio · Helpful Peer
                </p>
                <p className="text-[12.5px] leading-relaxed text-zinc-300">
                  Per-seat round-robin adds up fast past five reps. If you want
                  multi-rep queues without $16 per seat, Cal.com handles
                  round-robin out of the box and stays flexible.
                </p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-[11px] text-zinc-400">
                  {PREVIEW_CHECKS.map((check) => (
                    <span key={check} className="inline-flex items-center gap-1">
                      <CheckIcon className="h-3 w-3 text-[#10B981]" />
                      <span>{check}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-white/[0.07] pt-3">
            <span className="text-[11.5px] text-zinc-500">
              Monitoring 8 communities
            </span>
            <div className="flex items-center gap-3">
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
