"use client";

import { useEffect } from "react";
import {
  EmeraldMetallicText,
  MetallicText,
} from "@/components/hero/SectionHeadline";
import {
  ArrowRightIcon,
  PlatformIcon,
  XCloseIcon,
} from "@/components/icons/PlatformIcons";
import { ALL_PLATFORMS } from "@/lib/radar/types";

interface ProWelcomeModalProps {
  open: boolean;
  hasActiveScan: boolean;
  activeScanHost?: string | null;
  onPrimaryAction: () => void;
  onSetupMonitor: () => void;
  onClose: () => void;
}

const ORBITAL_NODES = [
  { cx: 112, cy: 52, delayMs: 120 },
  { cx: 178, cy: 34, delayMs: 200 },
  { cx: 234, cy: 116, delayMs: 280 },
  { cx: 146, cy: 114, delayMs: 360 },
  { cx: 348, cy: 36, delayMs: 440 },
  { cx: 432, cy: 54, delayMs: 520 },
  { cx: 396, cy: 112, delayMs: 600 },
  { cx: 472, cy: 96, delayMs: 680 },
] as const;

const MICRO_GLINTS = [
  { left: "22%", top: "68%", size: 2, emerald: false, delay: "0.2s" },
  { left: "34%", top: "38%", size: 3, emerald: true, delay: "0.9s" },
  { left: "44%", top: "74%", size: 2, emerald: true, delay: "1.6s" },
  { left: "57%", top: "70%", size: 2, emerald: false, delay: "0.6s" },
  { left: "67%", top: "34%", size: 3, emerald: true, delay: "1.3s" },
  { left: "78%", top: "64%", size: 2, emerald: false, delay: "2.1s" },
] as const;

const RADAR_MASK =
  "radial-gradient(ellipse 80% 88% at 50% 48%, black 34%, transparent 96%)";

export function ProWelcomeModal({
  open,
  hasActiveScan,
  activeScanHost = null,
  onPrimaryAction,
  onSetupMonitor,
  onClose,
}: ProWelcomeModalProps) {
  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const primaryLabel = hasActiveScan
    ? activeScanHost
      ? `Open ${activeScanHost} Leads`
      : "View All Unlocked Leads"
    : "Launch Your First Full Scan";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-black/80 backdrop-blur-md"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pro-welcome-title"
        className="relative z-10 w-full max-w-[580px] rounded-[26px] border border-white/[0.11] bg-white/[0.03] p-1.5 shadow-[0_40px_120px_-20px_rgba(0,0,0,0.95)]"
      >
        <div className="fl-electrolite-card relative max-h-[calc(100dvh-2.25rem)] overflow-y-auto rounded-[20px] border border-white/[0.10] bg-[#0D0D11]">
          <div className="relative h-[124px] w-full overflow-hidden sm:h-[156px]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(ellipse 68% 92% at 50% 44%, rgba(16, 185, 129, 0.24), transparent 72%)",
              }}
            />

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 opacity-[0.16]"
              style={{
                backgroundImage:
                  "radial-gradient(rgba(255, 255, 255, 0.4) 1px, transparent 1px)",
                backgroundSize: "18px 18px",
                maskImage: RADAR_MASK,
                WebkitMaskImage: RADAR_MASK,
              }}
            />

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                maskImage: RADAR_MASK,
                WebkitMaskImage: RADAR_MASK,
              }}
            >
              <svg
                viewBox="0 0 568 156"
                preserveAspectRatio="xMidYMid slice"
                fill="none"
                className="h-full w-full"
              >
                <g stroke="rgba(255, 255, 255, 0.08)" strokeWidth="1">
                  <circle cx="284" cy="78" r="38" />
                  <circle cx="284" cy="78" r="72" />
                  <circle cx="284" cy="78" r="118" />
                  <circle
                    cx="284"
                    cy="78"
                    r="168"
                    strokeDasharray="3 6"
                    stroke="rgba(255, 255, 255, 0.06)"
                  />
                </g>

                <g stroke="rgba(255, 255, 255, 0.06)" strokeWidth="1">
                  <line x1="60" y1="78" x2="508" y2="78" />
                  <line x1="284" y1="8" x2="284" y2="148" />
                </g>

                {ORBITAL_NODES.map((node, index) => (
                  <g
                    key={`${node.cx}-${node.cy}-${index}`}
                    className="fl-pro-node-in"
                    style={{ animationDelay: `${node.delayMs}ms` }}
                  >
                    <line
                      x1={node.cx}
                      y1={node.cy}
                      x2="284"
                      y2="78"
                      stroke="rgba(16, 185, 129, 0.22)"
                      strokeWidth="1"
                    />
                    <circle
                      cx={node.cx}
                      cy={node.cy}
                      r="5.5"
                      fill="rgba(16, 185, 129, 0.16)"
                      stroke="rgba(16, 185, 129, 0.55)"
                      strokeWidth="1"
                    />
                    <circle cx={node.cx} cy={node.cy} r="2" fill="#FAFAFA" />
                  </g>
                ))}
              </svg>
            </div>

            <div
              aria-hidden="true"
              className="fl-pro-ripple pointer-events-none absolute top-1/2 left-1/2 h-24 w-24 rounded-full border border-emerald-400/50"
            />
            <div
              aria-hidden="true"
              style={{ animationDelay: "1.3s" }}
              className="fl-pro-ripple pointer-events-none absolute top-1/2 left-1/2 h-24 w-24 rounded-full border border-emerald-400/35"
            />

            {MICRO_GLINTS.map((mote, index) => (
              <span
                key={index}
                aria-hidden="true"
                className="fl-pro-glint pointer-events-none absolute rounded-full"
                style={{
                  left: mote.left,
                  top: mote.top,
                  width: `${mote.size}px`,
                  height: `${mote.size}px`,
                  backgroundColor: mote.emerald ? "#34D399" : "#FAFAFA",
                  animationDelay: mote.delay,
                }}
              />
            ))}

            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/[0.18] bg-gradient-to-b from-[#172821] to-[#0D1311] shadow-[0_0_40px_rgba(16,185,129,0.35),inset_0_1px_0_rgba(255,255,255,0.22)]">
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  className="h-7 w-7 text-[#10B981]"
                >
                  <path
                    d="m5.5 12.5 4.25 4.25L18.5 8"
                    stroke="currentColor"
                    strokeWidth="2.25"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="fl-pro-check-draw"
                  />
                </svg>
              </div>
            </div>

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#0D0D11] to-transparent"
            />

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Pro welcome modal"
              className="absolute top-3.5 right-3.5 z-10 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0B0B0E]/80 px-2.5 font-mono text-[11px] text-zinc-400 transition-colors hover:border-white/20 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
            >
              <span>Esc</span>
              <XCloseIcon className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="px-5 pt-1 pb-5 sm:px-8 sm:pb-7">
            <div className="flex items-center justify-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-zinc-400">
              <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
                <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#10B981]" />
              </span>
              <span>Pro Radar Armed · Full Access</span>
            </div>

            <h2
              id="pro-welcome-title"
              className="fl-heading-group group/h1 mt-2.5 text-center text-[26px] font-semibold leading-[1.12] tracking-[-0.035em] sm:text-[32px]"
            >
              <MetallicText>Full radar unlocked.</MetallicText>
              <br />
              <EmeraldMetallicText>
                Go win your next customers.
              </EmeraldMetallicText>
            </h2>

            <p className="mx-auto mt-2.5 max-w-[440px] text-center text-[14px] leading-relaxed text-zinc-400">
              Every buying thread, community, and reply mode is now live across
              your workspace.
            </p>

            <div className="mt-4 grid grid-cols-1 gap-2 sm:mt-6 sm:grid-cols-2 sm:gap-2.5">
              <div
                style={{ animationDelay: "120ms" }}
                className="fl-pro-rise rounded-xl border border-white/[0.08] bg-[#111114]/90 p-3 sm:p-3.5"
              >
                <p className="text-[12.5px] font-semibold text-white">
                  All 8 communities live
                </p>
                <div
                  className="mt-1.5 flex items-center gap-1.5 sm:mt-2"
                  aria-label="All 8 supported communities"
                >
                  {ALL_PLATFORMS.map((platform) => (
                    <PlatformIcon
                      key={platform}
                      platform={platform}
                      className="h-[13px] w-[13px]"
                    />
                  ))}
                </div>
              </div>

              <div
                style={{ animationDelay: "180ms" }}
                className="fl-pro-rise rounded-xl border border-white/[0.08] bg-[#111114]/90 p-3 sm:p-3.5"
              >
                <p className="text-[12.5px] font-semibold text-white">
                  Zero redacted threads
                </p>
                <p className="mt-1 text-[11.5px] leading-snug text-zinc-400">
                  Every direct link, quote &amp; reply angle unlocked.
                </p>
              </div>

              <div
                style={{ animationDelay: "240ms" }}
                className="fl-pro-rise rounded-xl border border-white/[0.08] bg-[#111114]/90 p-3 sm:p-3.5"
              >
                <p className="text-[12.5px] font-semibold text-white">
                  All 4 Reply Studio tones
                </p>
                <p className="mt-1 text-[11.5px] leading-snug text-zinc-400">
                  Helpful Peer, Founder Story, Soft Mention &amp; AI Citation.
                </p>
              </div>

              <div
                style={{ animationDelay: "300ms" }}
                className="fl-pro-rise rounded-xl border border-white/[0.08] bg-[#111114]/90 p-3 sm:p-3.5"
              >
                <p className="text-[12.5px] font-semibold text-white">
                  Lead Research &amp; Monitors
                </p>
                <p className="mt-1 text-[11.5px] leading-snug text-zinc-400">
                  100 verified lookups/mo, 24/7 alerts &amp; CRM export.
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-col items-center gap-2.5 sm:mt-6 sm:flex-row">
              <button
                type="button"
                onClick={onPrimaryAction}
                className="group/cta fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold text-[#04120C] transition-[transform,color] duration-300 hover:text-[#04120C] sm:flex-1"
              >
                <span>{primaryLabel}</span>
                <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/cta:translate-x-0.5" />
              </button>

              <button
                type="button"
                onClick={onSetupMonitor}
                className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex w-full shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/[0.12] bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-zinc-200 transition-[border-color,color] duration-300 hover:border-white/70 hover:text-[#09090B] sm:w-auto"
              >
                <span>Set up 24/7 Monitor</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
