"use client";

import { useEffect, useRef } from "react";
import {
  EmeraldMetallicText,
  MetallicText,
} from "@/components/hero/SectionHeadline";
import {
  ArrowRightIcon,
  FindLeadsMark,
  MailVerifyIcon,
  MessageSquareIcon,
  PlatformIcon,
  RadarMonitorIcon,
  ShieldCheckIcon,
  XCloseIcon,
} from "@/components/icons/PlatformIcons";
import { trackEvent } from "@/lib/analytics/posthog";
import { getFirstName } from "@/lib/radar/onboarding";
import { ALL_PLATFORMS, PLATFORM_DISPLAY_NAMES } from "@/lib/radar/types";

interface OnboardingWelcomeModalProps {
  open: boolean;
  displayName?: string | null;
  onStartScan: () => void;
  onOpenResearch: () => void;
  onDismiss: () => void;
}

const VIGNETTE_MASK =
  "radial-gradient(ellipse 82% 92% at 50% 48%, black 30%, transparent 96%)";

const CORE_X = 270;
const CORE_Y = 88;

const NODE_POSITIONS = [
  { x: 186, y: 146, delayMs: 80, hideOnMobile: false },
  { x: 120, y: 135, delayMs: 140, hideOnMobile: true },
  { x: 71, y: 118, delayMs: 200, hideOnMobile: false },
  { x: 45, y: 98, delayMs: 260, hideOnMobile: true },
  { x: 45, y: 78, delayMs: 320, hideOnMobile: true },
  { x: 71, y: 58, delayMs: 380, hideOnMobile: false },
  { x: 120, y: 41, delayMs: 440, hideOnMobile: true },
  { x: 186, y: 30, delayMs: 500, hideOnMobile: false },
] as const;

const CAPABILITIES = [
  {
    title: "Live Buyer Radar",
    description:
      "Uncover high-intent threads scored 1-10 across 8 communities.",
    Icon: RadarMonitorIcon,
  },
  {
    title: "Reply Studio",
    description: "Draft natural, rule-safe replies calibrated to each thread.",
    Icon: MessageSquareIcon,
  },
  {
    title: "Contact Agent & Monitors",
    description: "Verify decision-maker emails and catch new buyers 24/7.",
    Icon: MailVerifyIcon,
  },
] as const;

export function OnboardingWelcomeModal({
  open,
  displayName = null,
  onStartScan,
  onOpenResearch,
  onDismiss,
}: OnboardingWelcomeModalProps) {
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
        onDismiss();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onDismiss]);

  useEffect(() => {
    if (!open) return;
    if (!viewedTrackedRef.current) {
      viewedTrackedRef.current = true;
      trackEvent("onboarding_viewed");
    }
  }, [open]);

  if (!open) return null;

  const firstName = getFirstName(displayName);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
      onClick={onDismiss}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-welcome-title"
        onClick={(event) => event.stopPropagation()}
        className="relative z-10 max-h-[calc(100dvh-2rem)] w-full max-w-[540px] overflow-y-auto rounded-[26px] border border-white/[0.11] bg-white/[0.03] p-1.5 shadow-[0_40px_120px_-20px_rgba(0,0,0,0.95)]"
      >
        <div className="fl-electrolite-card relative overflow-hidden rounded-[20px] border border-white/[0.10] bg-[#0D0D11]">
          <div className="relative h-[176px] w-full overflow-hidden border-b border-white/[0.06]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(ellipse 62% 96% at 50% 50%, rgba(16, 185, 129, 0.20), transparent 74%)",
              }}
            />

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-[0.15]"
              style={{
                backgroundImage:
                  "radial-gradient(rgba(255, 255, 255, 0.42) 1px, transparent 1px)",
                backgroundSize: "18px 18px",
                maskImage: VIGNETTE_MASK,
                WebkitMaskImage: VIGNETTE_MASK,
              }}
            />

            <svg
              viewBox="0 0 540 176"
              preserveAspectRatio="none"
              fill="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              <g stroke="rgba(255, 255, 255, 0.07)" strokeWidth="1">
                <circle cx={CORE_X} cy={CORE_Y} r="42" />
                <circle cx={CORE_X} cy={CORE_Y} r="76" />
                <circle cx={CORE_X} cy={CORE_Y} r="114" />
                <circle
                  cx={CORE_X}
                  cy={CORE_Y}
                  r="152"
                  strokeDasharray="3 7"
                  stroke="rgba(255, 255, 255, 0.055)"
                />
              </g>

              <g stroke="rgba(255, 255, 255, 0.05)" strokeWidth="1">
                <line x1="20" y1={CORE_Y} x2="520" y2={CORE_Y} />
              </g>

              <g>
                {NODE_POSITIONS.map((node, index) => {
                  const controlX = (node.x + CORE_X) / 2;
                  const controlY =
                    node.y + (CORE_Y - node.y) * 0.2 + (index < 4 ? 8 : -8);
                  return (
                    <path
                      key={`rail-${index}`}
                      d={`M ${node.x} ${node.y} Q ${controlX} ${controlY} ${CORE_X - 20} ${CORE_Y}`}
                      stroke="rgba(16, 185, 129, 0.18)"
                      strokeWidth="1"
                      strokeLinecap="round"
                    />
                  );
                })}
              </g>

              <defs>
                <linearGradient
                  id="onboarding-beam-a"
                  x1={CORE_X + 22}
                  y1={CORE_Y - 6}
                  x2="392"
                  y2="56"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop stopColor="#10B981" stopOpacity="0.75" />
                  <stop offset="1" stopColor="#FAFAFA" stopOpacity="0.16" />
                </linearGradient>
                <linearGradient
                  id="onboarding-beam-b"
                  x1={CORE_X + 22}
                  y1={CORE_Y + 6}
                  x2="392"
                  y2="120"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop stopColor="#FAFAFA" stopOpacity="0.42" />
                  <stop offset="1" stopColor="#10B981" stopOpacity="0.22" />
                </linearGradient>
              </defs>

              <path
                d={`M ${CORE_X + 22} ${CORE_Y - 4} C 322 80, 340 56, 392 56`}
                stroke="url(#onboarding-beam-a)"
                strokeWidth="1.25"
                strokeLinecap="round"
              />
              <path
                d={`M ${CORE_X + 22} ${CORE_Y + 4} C 322 96, 340 120, 392 120`}
                stroke="url(#onboarding-beam-b)"
                strokeWidth="1.25"
                strokeLinecap="round"
              />
            </svg>

            {NODE_POSITIONS.map((node, index) => {
              const platform = ALL_PLATFORMS[index];
              return (
                <div
                  key={platform}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                    node.hideOnMobile ? "hidden sm:block" : "block"
                  }`}
                  style={{
                    left: `${(node.x / 540) * 100}%`,
                    top: `${(node.y / 176) * 100}%`,
                  }}
                >
                  <div
                    title={PLATFORM_DISPLAY_NAMES[platform]}
                    style={{ animationDelay: `${node.delayMs}ms` }}
                    className="fl-pro-node-in flex h-6 w-6 items-center justify-center rounded-lg border border-white/[0.10] bg-[#141418] shadow-[0_4px_12px_rgba(0,0,0,0.45)]"
                  >
                    <PlatformIcon
                      platform={platform}
                      className="h-[12px] w-[12px] sm:h-[13px] sm:w-[13px]"
                    />
                  </div>
                </div>
              );
            })}

            <div
              aria-hidden="true"
              className="fl-pro-ripple pointer-events-none absolute top-1/2 left-1/2 h-20 w-20 rounded-full border border-emerald-400/50"
            />
            <div
              aria-hidden="true"
              style={{ animationDelay: "1.3s" }}
              className="fl-pro-ripple pointer-events-none absolute top-1/2 left-1/2 h-20 w-20 rounded-full border border-emerald-400/35"
            />

            <div className="pointer-events-none absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/[0.18] bg-gradient-to-b from-[#172821] to-[#0D1311] shadow-[0_0_36px_rgba(16,185,129,0.32),inset_0_1px_0_rgba(255,255,255,0.22)]">
                <FindLeadsMark className="h-6 w-6" />
              </div>
            </div>

            <div
              style={{ animationDelay: "260ms" }}
              className="fl-pro-node-in absolute top-[46px] right-2.5 z-10 w-[126px] rounded-xl border border-white/[0.10] bg-[#111114]/95 px-2 py-2 shadow-lg sm:right-4 sm:w-[132px] sm:px-2.5"
            >
              <div className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-[6px] w-[6px] shrink-0 rounded-full bg-[#10B981]"
                />
                <span className="truncate font-mono text-[10px] text-zinc-200 sm:text-[10.5px]">
                  9.4 · High Intent
                </span>
              </div>
              <p className="mt-0.5 text-[10px] text-zinc-500">
                Live buyer thread
              </p>
            </div>

            <div
              style={{ animationDelay: "360ms" }}
              className="fl-pro-node-in absolute top-[104px] right-2.5 z-10 w-[126px] rounded-xl border border-white/[0.10] bg-[#111114]/95 px-2 py-2 shadow-lg sm:right-4 sm:w-[132px] sm:px-2.5"
            >
              <div className="flex items-center gap-1.5">
                <ShieldCheckIcon className="h-[12px] w-[12px] shrink-0 text-zinc-300" />
                <span className="truncate font-mono text-[10px] text-zinc-200 sm:text-[10.5px]">
                  Verified Email
                </span>
              </div>
              <p className="mt-0.5 text-[10px] text-zinc-500">
                Direct decision-maker
              </p>
            </div>

            <button
              type="button"
              onClick={onDismiss}
              aria-label="Close welcome guide"
              className="absolute top-3.5 right-3.5 z-10 inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#0B0B0E]/85 px-2.5 text-[11px] text-zinc-400 transition-colors hover:border-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
            >
              <span>Esc</span>
              <XCloseIcon className="h-3 w-3" />
            </button>

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-[#0D0D11] to-transparent"
            />
          </div>

          <div className="px-6 pt-4 pb-4.5 sm:px-7">
            <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.16em] text-zinc-400">
              <span
                aria-hidden="true"
                className="relative flex h-[6px] w-[6px] shrink-0"
              >
                <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
                <span className="relative inline-flex h-[6px] w-[6px] rounded-full bg-[#10B981]" />
              </span>
              <span>Welcome to FindLeads</span>
            </div>

            <h2
              id="onboarding-welcome-title"
              className="fl-heading-group group/h1 mt-1.5 text-[22px] font-semibold leading-[1.14] tracking-[-0.032em] sm:text-[25px]"
            >
              <MetallicText>
                {firstName ? `Welcome, ${firstName}.` : "Welcome to FindLeads."}
              </MetallicText>
              <br />
              <EmeraldMetallicText>
                Find buyers already asking for you.
              </EmeraldMetallicText>
            </h2>

            <p className="mt-1.5 text-[13.5px] leading-relaxed text-zinc-400">
              Everything is armed across your workspace. Start with a domain
              scan or jump straight into contact research.
            </p>

            <div className="mt-3 divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-[#111114]/85">
              {CAPABILITIES.map((capability, index) => {
                const Icon = capability.Icon;
                return (
                  <div
                    key={capability.title}
                    style={{ animationDelay: `${120 + index * 70}ms` }}
                    className="fl-pro-rise flex items-center gap-3 px-3.5 py-2"
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#16161B]">
                      <Icon className="h-3.5 w-3.5 text-zinc-300" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-semibold leading-[1.2] text-white">
                        {capability.title}
                      </p>
                      <p className="text-[12px] leading-[1.2] text-zinc-400">
                        {capability.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-3.5 flex flex-col items-center gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={onStartScan}
                className="group/cta fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full px-5 py-2 text-xs font-semibold text-[#04120C] transition-[transform,color] duration-300 hover:text-[#04120C] sm:flex-1"
              >
                <span>Start Your First Scan</span>
                <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/cta:translate-x-0.5" />
              </button>

              <button
                type="button"
                onClick={onOpenResearch}
                className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex w-full shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/[0.12] bg-white/[0.04] px-4 py-2 text-xs font-medium text-zinc-200 transition-[border-color,color] duration-300 hover:border-white/70 hover:text-[#09090B] sm:w-auto"
              >
                <span>Explore Research Agent</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
