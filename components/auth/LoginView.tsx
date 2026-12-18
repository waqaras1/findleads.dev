"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthCredentialsForm } from "@/components/auth/AuthCredentialsForm";
import { FindLeadsMark } from "@/components/icons/PlatformIcons";

interface LoginViewProps {
  nextPath: string;
}

export function LoginView({ nextPath }: LoginViewProps) {
  const router = useRouter();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#09090B] px-4 py-12 text-[#FAFAFA]">
      <div className="w-full max-w-[420px] space-y-6">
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
          <h1 className="mt-5 text-2xl font-semibold tracking-[-0.03em] text-white">
            Sign in to FindLeads.dev
          </h1>
          <p className="mt-1.5 text-xs leading-[1.55] text-zinc-400">
            Access your saved searches, buyer pipeline, alerts, and Pro account.
          </p>
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-white/[0.10] bg-[#0D0D10] p-6 shadow-[0_24px_70px_-20px_rgba(0,0,0,0.85)]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/50 to-transparent"
          />

          <AuthCredentialsForm
            initialMode="signin"
            onSuccess={() => {
              router.push(nextPath);
              router.refresh();
            }}
          />
        </div>

        <p className="text-center text-xs text-zinc-500">
          <Link
            href="/"
            className="text-zinc-400 transition-colors hover:text-white"
          >
            Back to homepage
          </Link>
        </p>
      </div>
    </div>
  );
}
