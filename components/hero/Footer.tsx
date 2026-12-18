"use client";

import Link from "next/link";
import {
  FindLeadsMark,
  PlatformIcon,
} from "@/components/icons/PlatformIcons";
import { ALL_PLATFORMS, PLATFORM_DISPLAY_NAMES } from "@/lib/radar/types";

interface FooterProps {
  onOpenAuth?: () => void;
  onOpenUpgrade?: () => void;
}

export function Footer({ onOpenAuth, onOpenUpgrade }: FooterProps) {
  return (
    <footer className="relative z-10 mx-auto mt-16 max-w-[1040px] border-t border-white/[0.07] px-4 pt-16 pb-12 sm:px-6">
      <div className="grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
        <div className="space-y-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
          >
            <FindLeadsMark className="h-5 w-5 shrink-0" />
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-white">
              FindLeads
              <span className="font-mono font-normal text-zinc-500">.dev</span>
            </span>
          </Link>

          <p className="max-w-xs text-[13px] leading-relaxed text-zinc-400">
            Find real buyers actively asking for products like yours across 8
            online communities, and draft natural replies in seconds.
          </p>

          <div className="inline-flex items-center gap-2 text-xs text-zinc-400">
            <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
              <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            </span>
            <span>Live across 8 communities</span>
          </div>
        </div>

        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500">
            Product
          </p>
          <ul className="mt-3.5 space-y-2.5 text-[13px] text-zinc-400">
            <li>
              <a href="#radar" className="transition-colors hover:text-white">
                Live Radar
              </a>
            </li>
            <li>
              <a
                href="#reply-studio"
                className="transition-colors hover:text-white"
              >
                Reply Studio
              </a>
            </li>
            <li>
              <a href="#pricing" className="transition-colors hover:text-white">
                Pricing
              </a>
            </li>
            <li>
              <a href="#top" className="transition-colors hover:text-white">
                Scan a URL
              </a>
            </li>
          </ul>
        </div>

        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500">
            Workspace
          </p>
          <ul className="mt-3.5 space-y-2.5 text-[13px] text-zinc-400">
            <li>
              <Link
                href="/dashboard"
                className="transition-colors hover:text-white"
              >
                Dashboard
              </Link>
            </li>
            <li>
              <Link
                href="/dashboard"
                className="transition-colors hover:text-white"
              >
                Competitor Search
              </Link>
            </li>
            <li>
              <Link
                href="/dashboard?view=pipeline"
                className="transition-colors hover:text-white"
              >
                Lead Pipeline
              </Link>
            </li>
            <li>
              <Link
                href="/dashboard?view=billing"
                className="transition-colors hover:text-white"
              >
                Buyer Alerts
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500">
            Account
          </p>
          <ul className="mt-3.5 space-y-2.5 text-[13px] text-zinc-400">
            <li>
              {onOpenAuth ? (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="cursor-pointer transition-colors hover:text-white"
                >
                  Sign in
                </button>
              ) : (
                <Link
                  href="/login"
                  className="transition-colors hover:text-white"
                >
                  Sign in
                </Link>
              )}
            </li>
            <li>
              <Link
                href="/login"
                className="transition-colors hover:text-white"
              >
                Create free account
              </Link>
            </li>
            <li>
              {onOpenUpgrade ? (
                <button
                  type="button"
                  onClick={onOpenUpgrade}
                  className="cursor-pointer transition-colors hover:text-white"
                >
                  Upgrade to Pro
                </button>
              ) : (
                <a
                  href="#pricing"
                  className="transition-colors hover:text-white"
                >
                  Upgrade to Pro
                </a>
              )}
            </li>
          </ul>
        </div>
      </div>

      <div className="mt-12 flex flex-col gap-4 border-t border-white/[0.06] pt-8 sm:flex-row sm:items-center sm:justify-between">
        <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-zinc-500">
          Monitoring live threads on
        </p>

        <div
          className="flex flex-wrap items-center gap-5"
          aria-label="Supported platforms: Reddit, X, LinkedIn, Hacker News, Bluesky, GitHub, Indie Hackers, and Stack Overflow"
        >
          {ALL_PLATFORMS.map((platform) => {
            const label = PLATFORM_DISPLAY_NAMES[platform];
            return (
              <span
                key={platform}
                aria-label={label}
                className="group/icon relative inline-flex items-center justify-center opacity-75 transition-all duration-200 hover:-translate-y-0.5 hover:opacity-100"
              >
                <PlatformIcon platform={platform} className="h-4 w-4" />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-full left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap rounded-md border border-white/[0.12] bg-[#141418] px-2 py-0.5 text-[10.5px] font-medium text-zinc-200 opacity-0 shadow-lg transition-opacity duration-150 group-hover/icon:opacity-100"
                >
                  {label}
                </span>
              </span>
            );
          })}
        </div>
      </div>

      <div className="mt-8 flex flex-col items-center justify-between gap-3 border-t border-white/[0.05] pt-6 text-[12px] text-zinc-500 sm:flex-row">
        <span>&copy; 2026 FindLeads.dev</span>
        <span>Built for founders who ship.</span>
      </div>
    </footer>
  );
}
