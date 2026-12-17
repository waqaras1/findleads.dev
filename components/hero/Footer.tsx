"use client";

import Link from "next/link";
import { FindLeadsMark } from "@/components/icons/PlatformIcons";

interface FooterProps {
  onOpenAuth?: () => void;
}

export function Footer({ onOpenAuth }: FooterProps) {
  return (
    <footer className="relative z-10 mt-20 border-t border-white/[0.07] py-10">
      <div className="mx-auto flex max-w-[1040px] flex-col gap-6 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="space-y-1.5">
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
          <p className="text-xs text-zinc-500">
            Multi-platform buying-intent radar for indie founders &amp; lean SaaS
            teams.
          </p>
        </div>

        <div className="flex flex-col items-start gap-2.5 sm:items-end">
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

          <p className="font-mono text-[11px] text-zinc-500">
            Real-time Serper + HN Algolia · Stripe Test Mode enabled
          </p>
        </div>
      </div>
    </footer>
  );
}
