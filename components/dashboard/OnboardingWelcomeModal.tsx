"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  EmeraldMetallicText,
  MetallicText,
} from "@/components/hero/SectionHeadline";
import {
  ArrowRightIcon,
  FindLeadsMark,
  PlatformIcon,
} from "@/components/icons/PlatformIcons";
import { trackEvent } from "@/lib/analytics/posthog";
import { getFirstName, type OnboardingGoal } from "@/lib/radar/onboarding";
import { ALL_PLATFORMS, PLATFORM_DISPLAY_NAMES } from "@/lib/radar/types";

export interface OnboardingCompletePayload {
  goal: OnboardingGoal;
  value: string;
  launchedAction: boolean;
}

interface OnboardingWelcomeModalProps {
  open: boolean;
  userId: string;
  email?: string | null;
  displayName?: string | null;
  initialGoal?: OnboardingGoal | null;
  onSkip: (atStep: 1 | 2 | 3) => void;
  onComplete: (payload: OnboardingCompletePayload) => void;
}

type Step = 1 | 2 | 3;

const GOAL_OPTIONS: ReadonlyArray<{
  id: OnboardingGoal;
  title: string;
  description: string;
  meta: string;
}> = [
  {
    id: "product",
    title: "Find buyers for my product",
    description: "Paste your site URL to uncover active buyer threads.",
    meta: "8 networks",
  },
  {
    id: "competitor",
    title: "Catch competitor switchers",
    description: "Enter a competitor to find users seeking alternatives.",
    meta: "Alternatives",
  },
  {
    id: "contact",
    title: "Research a decision-maker",
    description: "Drop a name, company, or LinkedIn URL to verify.",
    meta: "Verified email",
  },
];

const GOAL_ACTION_CONFIG: Record<
  OnboardingGoal,
  {
    headline: string;
    placeholder: string;
    cta: string;
    examples: ReadonlyArray<string>;
  }
> = {
  product: {
    headline: "Scan your product across 8 communities.",
    placeholder: "e.g. botraai.com or yoursite.com",
    cta: "Scan 8 Communities",
    examples: ["linear.app", "cal.com", "resend.com"],
  },
  competitor: {
    headline: "Find buyers switching from a competitor.",
    placeholder: "e.g. Calendly, Intercom, or HubSpot",
    cta: "Find Switchers",
    examples: ["Calendly", "Intercom", "Notion"],
  },
  contact: {
    headline: "Research your first decision-maker.",
    placeholder: "e.g. Name + Company or LinkedIn URL",
    cta: "Research Contact",
    examples: ["Peer Richelsen, Cal.com", "Guillermo Rauch, Vercel"],
  },
};

function GoalGlyph({
  goal,
  selected,
}: {
  goal: OnboardingGoal;
  selected: boolean;
}) {
  const className = `h-[18px] w-[18px] transition-colors ${
    selected ? "text-[#10B981]" : "text-zinc-200"
  }`;

  if (goal === "product") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={className}
      >
        <circle cx="12" cy="12" r="8.25" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none" />
        <path d="M12 1.75v2.5M12 19.75v2.5M1.75 12h2.5M19.75 12h2.5" />
      </svg>
    );
  }

  if (goal === "competitor") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={className}
      >
        <path d="M4 8h13" />
        <path d="m14 5 3 3-3 3" />
        <path d="M20 16H7" />
        <path d="m10 13-3 3 3 3" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <circle cx="10" cy="8" r="3.25" />
      <path d="M4.25 19.25c.5-3 2.75-4.75 5.75-4.75s5.25 1.75 5.75 4.75" />
      <circle cx="17.75" cy="15.25" r="2.75" />
      <path d="m19.75 17.25 1.75 1.75" />
    </svg>
  );
}

export function OnboardingWelcomeModal({
  open,
  email = null,
  displayName = null,
  initialGoal = null,
  onSkip,
  onComplete,
}: OnboardingWelcomeModalProps) {
  const [step, setStep] = useState<Step>(1);
  const [goal, setGoal] = useState<OnboardingGoal>(initialGoal ?? "product");
  const [actionValue, setActionValue] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const viewedTrackedRef = useRef(false);

  useEffect(() => {
    if (!open) {
      viewedTrackedRef.current = false;
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onSkip(step);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onSkip, step]);

  useEffect(() => {
    if (open) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      setStep(1);
      setGoal(initialGoal ?? "product");
      setActionValue("");
    });
    return () => {
      cancelled = true;
    };
  }, [open, initialGoal]);

  useEffect(() => {
    if (!open) {
      viewedTrackedRef.current = false;
      return;
    }
    if (!viewedTrackedRef.current) {
      viewedTrackedRef.current = true;
      trackEvent("onboarding_viewed");
    }
  }, [open]);

  useEffect(() => {
    if (!open || step !== 3) return;
    const id = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [open, step]);

  if (!open) return null;

  const firstName = getFirstName(displayName, email);
  const actionConfig = GOAL_ACTION_CONFIG[goal];

  const goToStep = (next: Step) => {
    if (next > step) {
      trackEvent("onboarding_step_completed", { step, goal });
    }
    setStep(next);
  };

  const handleSubmitAction = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = actionValue.trim();
    if (!trimmed) return;
    trackEvent("onboarding_step_completed", { step: 3, goal });
    onComplete({ goal, value: trimmed, launchedAction: true });
  };

  const handleExploreFirst = () => {
    trackEvent("onboarding_step_completed", { step: 3, goal });
    onComplete({ goal, value: "", launchedAction: false });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
      onClick={() => onSkip(step)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-welcome-title"
        onClick={(event) => event.stopPropagation()}
        className="relative z-10 max-h-[calc(100dvh-2rem)] w-full max-w-[660px] overflow-y-auto rounded-[26px] border border-white/[0.11] bg-white/[0.03] p-1.5 shadow-[0_40px_120px_-20px_rgba(0,0,0,0.95)]"
      >
        <div className="fl-electrolite-card relative overflow-hidden rounded-[20px] border border-white/[0.10] bg-[#0D0D11]">
          <div className="relative">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 z-0 h-44"
              style={{
                background:
                  "radial-gradient(ellipse 72% 100% at 50% 0%, rgba(16, 185, 129, 0.16), transparent 72%)",
              }}
            />

            <div className="relative z-10 flex items-center justify-between gap-4 border-b border-white/[0.06] px-6 pt-4 pb-3.5">
              <div className="flex items-center gap-2.5">
                <FindLeadsMark className="h-[18px] w-[18px] shrink-0" />
                <div
                  className="flex items-center gap-1.5"
                  aria-label={`Step ${step} of 3`}
                >
                  {[1, 2, 3].map((segment) => (
                    <span
                      key={segment}
                      aria-hidden="true"
                      className={`h-1 w-7 rounded-full transition-colors ${
                        segment <= step ? "bg-[#10B981]" : "bg-white/[0.10]"
                      }`}
                    />
                  ))}
                </div>
                <span className="font-mono text-[11px] tracking-[0.04em] text-zinc-400">
                  Step {step} of 3
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onSkip(step)}
                  className="cursor-pointer text-[12px] text-zinc-400 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                >
                  Skip
                </button>
                <span className="rounded-md border border-white/[0.08] bg-[#0B0B0E]/80 px-1.5 py-0.5 font-mono text-[10.5px] text-zinc-500">
                  Esc
                </span>
              </div>
            </div>

            {step === 1 && (
              <div className="fl-step-enter">
                <div className="px-6 pt-5 pb-6 sm:px-7">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-zinc-400">
                      <span
                        aria-hidden="true"
                        className="relative flex h-[6px] w-[6px] shrink-0"
                      >
                        <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
                        <span className="relative inline-flex h-[6px] w-[6px] rounded-full bg-[#10B981]" />
                      </span>
                      <span>Quick Start</span>
                    </div>

                    <div
                      className="flex items-center gap-1.5 opacity-85"
                      aria-label="All 8 supported communities"
                    >
                      {ALL_PLATFORMS.map((platform) => (
                        <span
                          key={platform}
                          title={PLATFORM_DISPLAY_NAMES[platform]}
                        >
                          <PlatformIcon
                            platform={platform}
                            className="h-[13px] w-[13px]"
                          />
                        </span>
                      ))}
                    </div>
                  </div>

                  <h2
                    id="onboarding-welcome-title"
                    className="fl-heading-group group/h1 mt-2 text-[24px] font-semibold leading-[1.18] tracking-[-0.03em] sm:text-[26px]"
                  >
                    <MetallicText>
                      {firstName
                        ? `Welcome, ${firstName}.`
                        : "Welcome to FindLeads."}
                    </MetallicText>
                    <br />
                    <EmeraldMetallicText>
                      What are you hunting for first?
                    </EmeraldMetallicText>
                  </h2>

                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-zinc-400">
                    Pick a starting point — your first live run launches in
                    under 30 seconds.
                  </p>
                </div>

                <div
                  role="radiogroup"
                  aria-label="Onboarding goal"
                  className="space-y-2 px-6 sm:px-7"
                >
                  {GOAL_OPTIONS.map((option) => {
                    const selected = goal === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setGoal(option.id)}
                        className={`flex w-full cursor-pointer items-center gap-3.5 rounded-xl border p-3.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                          selected
                            ? "border-white/25 bg-white/[0.05] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                            : "border-white/[0.08] bg-[#111114]/90 hover:border-white/[0.16] hover:bg-white/[0.03]"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.09] bg-[#141418]"
                        >
                          <GoalGlyph goal={option.id} selected={selected} />
                        </span>

                        <span className="min-w-0 flex-1">
                          <span className="block text-[14px] font-semibold leading-snug text-white">
                            {option.title}
                          </span>
                          <span className="mt-0.5 block text-[12.5px] leading-snug text-zinc-400 sm:truncate">
                            {option.description}
                          </span>
                        </span>

                        <span className="flex shrink-0 items-center gap-2.5">
                          <span className="hidden font-mono text-[11px] text-zinc-500 sm:inline">
                            {option.meta}
                          </span>
                          <span
                            aria-hidden="true"
                            className={`flex h-4 w-4 items-center justify-center rounded-full border transition-colors ${
                              selected
                                ? "border-[#10B981]"
                                : "border-white/[0.22]"
                            }`}
                          >
                            {selected && (
                              <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                            )}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-5 flex justify-end border-t border-white/[0.06] px-6 py-4 sm:px-7">
                  <button
                    type="button"
                    onClick={() => goToStep(2)}
                    className="group/cta fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center justify-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold text-[#04120C] transition-[transform,color] duration-300 hover:text-[#04120C]"
                  >
                    <span>Continue</span>
                    <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/cta:translate-x-0.5" />
                  </button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="fl-step-enter">
                <div className="px-6 pt-5 pb-4 sm:px-7">
                  <h2
                    id="onboarding-welcome-title"
                    className="fl-heading-group group/h1 text-[22px] font-semibold leading-[1.18] tracking-[-0.03em] sm:text-[24px]"
                  >
                    <MetallicText>Three steps from</MetallicText>{" "}
                    <EmeraldMetallicText>
                      signal to customer.
                    </EmeraldMetallicText>
                  </h2>

                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-zinc-400">
                    Everything runs live across public threads and verified
                    contact sources.
                  </p>
                </div>

                <div className="space-y-2 px-6 sm:px-7">
                  <div
                    style={{ animationDelay: "60ms" }}
                    className="fl-pro-rise rounded-xl border border-white/[0.08] bg-[#111114]/90 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-zinc-400">
                        01 · Live Buyer Radar
                      </p>
                      <div
                        className="flex items-center gap-1.5"
                        aria-label="All 8 supported communities"
                      >
                        {ALL_PLATFORMS.map((platform) => (
                          <span
                            key={platform}
                            title={PLATFORM_DISPLAY_NAMES[platform]}
                          >
                            <PlatformIcon
                              platform={platform}
                              className="h-[13px] w-[13px]"
                            />
                          </span>
                        ))}
                      </div>
                    </div>
                    <p className="mt-1.5 text-[12.5px] leading-relaxed text-zinc-400">
                      Scores live buying intent 1-10 across Reddit, X, LinkedIn,
                      HN, Stack Overflow, Bluesky, Indie Hackers &amp; Lobsters.
                    </p>
                  </div>

                  <div
                    style={{ animationDelay: "130ms" }}
                    className="fl-pro-rise rounded-xl border border-white/[0.08] bg-[#111114]/90 p-3.5"
                  >
                    <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-zinc-400">
                      02 · Reply Studio
                    </p>
                    <p className="mt-1.5 text-[12.5px] leading-relaxed text-zinc-400">
                      Drafts natural, rule-safe replies in 4 tones calibrated to
                      each thread. Your first draft is unlocked free.
                    </p>
                  </div>

                  <div
                    style={{ animationDelay: "200ms" }}
                    className="fl-pro-rise rounded-xl border border-white/[0.08] bg-[#111114]/90 p-3.5"
                  >
                    <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-zinc-400">
                      03 · Contact Agent &amp; Monitors
                    </p>
                    <p className="mt-1.5 text-[12.5px] leading-relaxed text-zinc-400">
                      Find verified work emails with tech-stack context, or arm
                      24/7 monitors to catch fresh buyers automatically.
                    </p>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/[0.06] px-6 py-4 sm:px-7">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-medium text-zinc-400 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                  >
                    <ArrowRightIcon className="h-3.5 w-3.5 rotate-180" />
                    <span>Back</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => goToStep(3)}
                    className="group/cta fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center justify-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold text-[#04120C] transition-[transform,color] duration-300 hover:text-[#04120C]"
                  >
                    <span>Set Up First Run</span>
                    <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/cta:translate-x-0.5" />
                  </button>
                </div>
              </div>
            )}

            {step === 3 && (
              <form onSubmit={handleSubmitAction} className="fl-step-enter">
                <div className="px-6 pt-5 pb-4 sm:px-7">
                  <h2
                    id="onboarding-welcome-title"
                    className="fl-heading-group group/h1 text-[22px] font-semibold leading-[1.18] tracking-[-0.03em] sm:text-[24px]"
                  >
                    <MetallicText>{actionConfig.headline}</MetallicText>
                  </h2>

                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-zinc-400">
                    {goal === "product"
                      ? "Drop your domain and we will scan live public threads for buyers asking for what you build."
                      : goal === "competitor"
                        ? "Name the tool you replace and we will surface users looking for a way out."
                        : "Add a name, company, or LinkedIn URL to verify their email, signals, and tech stack."}
                  </p>
                </div>

                <div className="px-6 sm:px-7">
                  <div className="rounded-2xl border border-white/[0.12] bg-[#0B0B0E] p-1.5 transition-colors focus-within:border-[#10B981]/50">
                    <input
                      ref={inputRef}
                      autoFocus
                      type="text"
                      spellCheck={false}
                      value={actionValue}
                      onChange={(event) => setActionValue(event.target.value)}
                      placeholder={actionConfig.placeholder}
                      aria-label={actionConfig.headline}
                      className="w-full bg-transparent px-3.5 py-2.5 text-[14px] text-white placeholder:text-zinc-500 focus:outline-none"
                    />
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {actionConfig.examples.map((example) => (
                      <button
                        key={example}
                        type="button"
                        onClick={() => setActionValue(example)}
                        className="cursor-pointer rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[11.5px] text-zinc-300 transition-colors hover:bg-white/[0.07] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                      >
                        {example}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] px-6 py-4 sm:px-7">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-medium text-zinc-400 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                  >
                    <ArrowRightIcon className="h-3.5 w-3.5 rotate-180" />
                    <span>Back</span>
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleExploreFirst}
                      className="cursor-pointer px-1 text-[12px] font-medium text-zinc-400 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                    >
                      Explore workspace first
                    </button>
                    <button
                      type="submit"
                      disabled={!actionValue.trim()}
                      className="group/cta fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center justify-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold text-[#04120C] transition-[transform,color] duration-300 hover:text-[#04120C] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <span>{actionConfig.cta}</span>
                      <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/cta:translate-x-0.5" />
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
