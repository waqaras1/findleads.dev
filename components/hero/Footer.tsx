"use client";

import Link from "next/link";
import {
  BlueskyIcon,
  FindLeadsMark,
  GitHubIcon,
  HackerNewsIcon,
  IndieHackersIcon,
  LinkedInIcon,
  RedditIcon,
  StackOverflowIcon,
  XIcon,
} from "@/components/icons/PlatformIcons";

interface FooterProps {
  onOpenAuth?: () => void;
}

export function Footer({ onOpenAuth }: FooterProps) {
  return (
    <footer className="relative z-10 mt-12 border-t border-white/[0.07] py-10">
      <div className="mx-auto flex max-w-[1040px] flex-col gap-5 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
          >
            <FindLeadsMark className="h-5 w-5 shrink-0" />
            <span className="text-sm font-semibold tracking-[-0.02em] text-white">
              FindLeads
              <span className="font-mono font-normal text-zinc-500">.dev</span>
            </span>
          </Link>

          <span className="h-3.5 w-px bg-white/[0.10]" aria-hidden="true" />

          <div
            className="flex flex-wrap items-center gap-2"
            aria-label="Supported platforms: Reddit, X, LinkedIn, Hacker News, Bluesky, GitHub, Indie Hackers, and Stack Overflow"
          >
            <RedditIcon className="h-3.5 w-3.5" />
            <XIcon tone="light" className="h-3.5 w-3.5" />
            <LinkedInIcon className="h-3.5 w-3.5" />
            <HackerNewsIcon className="h-3.5 w-3.5" />
            <BlueskyIcon className="h-3.5 w-3.5" />
            <GitHubIcon className="h-3.5 w-3.5" />
            <IndieHackersIcon className="h-3.5 w-3.5" />
            <StackOverflowIcon className="h-3.5 w-3.5" />
          </div>
        </div>

        <nav
          aria-label="Footer"
          className="flex flex-wrap items-center gap-5 text-xs text-zinc-400"
        >
          <a href="#radar" className="transition-colors hover:text-white">
            Live Radar
          </a>
          <a
            href="#reply-studio"
            className="transition-colors hover:text-white"
          >
            Reply Studio
          </a>
          <a href="#pricing" className="transition-colors hover:text-white">
            Pricing
          </a>
          {onOpenAuth ? (
            <button
              type="button"
              onClick={onOpenAuth}
              className="cursor-pointer transition-colors hover:text-white"
            >
              Sign in
            </button>
          ) : (
            <Link href="/login" className="transition-colors hover:text-white">
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </footer>
  );
}
