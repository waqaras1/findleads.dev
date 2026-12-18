"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthCredentialsForm } from "@/components/auth/AuthCredentialsForm";
import {
  FindLeadsMark,
  PlatformIcon,
} from "@/components/icons/PlatformIcons";
import { ALL_PLATFORMS } from "@/lib/radar/types";

interface LoginViewProps {
  nextPath: string;
}

export function LoginView({ nextPath }: LoginViewProps) {
  const router = useRouter();

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#09090B] px-4 py-12 text-[#FAFAFA]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 60% 42% at 50% 8%, rgba(16, 185, 129, 0.09), transparent 72%)",
        }}
      />

      <svg
        aria-hidden="true"
        viewBox="0 0 720 480"
        fill="none"
        className="pointer-events-none absolute top-1/2 left-1/2 h-[480px] w-[720px] -translate-x-1/2 -translate-y-1/2 opacity-65 select-none"
      >
        <g stroke="rgba(255, 255, 255, 0.055)" strokeWidth="1">
          <circle cx="360" cy="240" r="115" />
          <circle cx="360" cy="240" r="195" />
          <circle cx="360" cy="240" r="275" strokeDasharray="3 8" />
        </g>
        <g stroke="rgba(255, 255, 255, 0.04)" strokeWidth="1">
          <line x1="40" y1="240" x2="680" y2="240" />
          <line x1="360" y1="20" x2="360" y2="460" />
        </g>
      </svg>

      <div className="relative z-10 w-full max-w-[436px] space-y-6">
        <div className="flex flex-col items-center text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
          >
            <FindLeadsMark className="h-7 w-7" />
            <span className="text-base font-semibold tracking-[-0.02em] text-white">
              FindLeads
              <span className="font-mono font-normal text-zinc-500">.dev</span>
            </span>
          </Link>
          <h1 className="fl-heading-group mt-5 pb-0.5 text-2xl font-semibold tracking-[-0.03em] sm:text-[26px]">
            <span className="fl-silver-text">Welcome back</span>
          </h1>
          <p className="mt-1.5 text-xs leading-[1.55] text-zinc-400">
            Sign in or create an account for saved searches, your lead pipeline,
            and Pro unlocks.
          </p>
        </div>

        <div className="relative rounded-[22px] border border-white/[0.08] bg-white/[0.025] p-1.5 backdrop-blur-sm">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/55 to-transparent"
          />

          <div className="relative overflow-hidden rounded-[16px] border border-white/[0.09] bg-[#0E0E11] p-6 shadow-[0_24px_70px_-20px_rgba(0,0,0,0.85)]">
            <AuthCredentialsForm
              initialMode="signin"
              onSuccess={() => {
                router.push(nextPath);
                router.refresh();
              }}
            />
          </div>
        </div>

        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex items-center gap-2">
            {ALL_PLATFORMS.map((platform) => (
              <PlatformIcon
                key={platform}
                platform={platform}
                className="h-3.5 w-3.5 opacity-75"
              />
            ))}
          </div>
          <p className="text-[11px] text-zinc-500">
            Live across 8 founder &amp; tech communities
          </p>
          <p className="text-xs text-zinc-500">
            <Link
              href="/"
              className="text-zinc-400 transition-colors hover:text-white"
            >
              Back to homepage
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
