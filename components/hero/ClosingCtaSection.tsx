"use client";

import { useRef } from "react";
import type { MouseEvent } from "react";
import Link from "next/link";
import { ScrollReveal } from "@/components/hero/ScrollReveal";
import {
  EmeraldMetallicText,
  MetallicText,
  SectionHeadline,
} from "@/components/hero/SectionHeadline";
import {
  ArrowRightIcon,
  CheckIcon,
  FindLeadsMark,
} from "@/components/icons/PlatformIcons";

const CLOSING_PROOF_ITEMS = [
  "No signup required",
  "First 3 leads free",
  "Cancel anytime",
] as const;

interface ClosingCtaSectionProps {
  isPro: boolean;
  onFocusScanBar: () => void;
  onUpgradeClick: () => void;
}

export function ClosingCtaSection({
  isPro,
  onFocusScanBar,
  onUpgradeClick,
}: ClosingCtaSectionProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);

  const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--cta-mx", `${event.clientX - rect.left}px`);
    el.style.setProperty("--cta-my", `${event.clientY - rect.top}px`);
  };

  return (
    <section
      aria-labelledby="closing-cta-heading"
      className="relative z-10 mx-auto max-w-[1040px] px-4 pt-24 sm:px-6 sm:pt-28"
    >
      <ScrollReveal>
        <div
          ref={cardRef}
          onMouseMove={handleMouseMove}
          className="group/closing relative overflow-hidden rounded-[26px] border border-white/[0.09] bg-[#0D0D10] px-6 pt-14 pb-20 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] sm:px-12 sm:pt-18 sm:pb-24"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(ellipse 65% 45% at 50% 0%, rgba(16, 185, 129, 0.09), transparent 72%)",
            }}
          />

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover/closing:opacity-100"
            style={{
              background:
                "radial-gradient(480px circle at var(--cta-mx, 50%) var(--cta-my, 40%), rgba(16, 185, 129, 0.08), transparent 72%)",
            }}
          />

          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-[calc(100%-52px)] left-1/2 h-[1600px] w-[1600px] -translate-x-1/2 rounded-full border border-emerald-400/55 bg-gradient-to-b from-emerald-500/[0.12] via-transparent to-transparent shadow-[0_-18px_70px_-8px_rgba(16,185,129,0.42)]"
            style={{
              maskImage:
                "radial-gradient(ellipse 52% 18% at 50% 0%, #000 22%, transparent 80%)",
              WebkitMaskImage:
                "radial-gradient(ellipse 52% 18% at 50% 0%, #000 22%, transparent 80%)",
            }}
          />

          <svg
            aria-hidden="true"
            viewBox="0 0 1000 420"
            fill="none"
            className="pointer-events-none absolute inset-0 hidden h-full w-full select-none md:block"
          >
            <g stroke="rgba(255, 255, 255, 0.06)" strokeWidth="1">
              <circle cx="500" cy="460" r="360" />
              <circle cx="500" cy="460" r="460" strokeDasharray="3 8" />
            </g>

            <path
              d="M 88 92 C 88 215, 210 295, 290 385"
              stroke="rgba(255, 255, 255, 0.09)"
              strokeWidth="1"
            />
            <path
              d="M 142 225 C 142 290, 235 335, 315 392"
              stroke="rgba(16, 185, 129, 0.24)"
              strokeWidth="1"
            />
            <path
              d="M 912 92 C 912 215, 790 295, 710 385"
              stroke="rgba(255, 255, 255, 0.09)"
              strokeWidth="1"
            />
            <path
              d="M 858 225 C 858 290, 765 335, 685 392"
              stroke="rgba(16, 185, 129, 0.24)"
              strokeWidth="1"
            />

            {[
              { cx: 88, cy: 92, color: "#FF4500" },
              { cx: 142, cy: 225, color: "#FF6600" },
              { cx: 912, cy: 92, color: "#FAFAFA" },
              { cx: 858, cy: 225, color: "#0A66C2" },
            ].map((node) => (
              <g key={`${node.cx}-${node.cy}`}>
                <circle
                  cx={node.cx}
                  cy={node.cy}
                  r="11"
                  stroke="rgba(255, 255, 255, 0.14)"
                  strokeWidth="1"
                />
                <circle cx={node.cx} cy={node.cy} r="2" fill={node.color} />
              </g>
            ))}
          </svg>

          <div className="relative z-10">
            <SectionHeadline id="closing-cta-heading">
              <MetallicText>Your next ten customers</MetallicText>
              <br className="hidden sm:block" />{" "}
              <span
                aria-hidden="true"
                className="relative -top-[0.06em] mx-1.5 inline-flex h-[0.76em] w-[0.76em] -rotate-3 items-center justify-center rounded-[0.23em] bg-[#0A1F17] align-middle ring-1 ring-emerald-400/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_10px_24px_-6px_rgba(0,0,0,0.75)] select-none transition-transform duration-200 hover:rotate-0 group-hover/h1:rotate-0 group-hover/h1:scale-[1.03] sm:mx-2.5"
              >
                <FindLeadsMark className="h-[64%] w-[64%]" />
              </span>{" "}
              <MetallicText>are</MetallicText>{" "}
              <EmeraldMetallicText>asking right now.</EmeraldMetallicText>
            </SectionHeadline>

            <p className="mx-auto mt-3 max-w-[520px] text-balance text-[15px] leading-relaxed text-zinc-400">
              Surface live buyer threads across 8 communities, find verified
              contacts with frontier AI, and close deals in one workspace.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onFocusScanBar}
                className="group/scan fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-2 rounded-full px-6 py-3 text-xs font-semibold text-[#04120C] hover:text-[#04120C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 sm:text-[13px]"
              >
                <span>Scan Your URL Free</span>
                <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/scan:translate-x-1" />
              </button>

              {isPro ? (
                <Link
                  href="/dashboard"
                  className="group/dash fl-electrolite-pill fl-sweep [--sweep-bg:#FAFAFA] inline-flex items-center gap-2 rounded-full border border-white/[0.14] bg-[#141418] px-6 py-3 text-xs font-semibold text-zinc-100 transition-[border-color,color] duration-300 hover:border-white/70 hover:text-[#09090B] sm:text-[13px]"
                >
                  <span>Open Dashboard</span>
                  <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/dash:translate-x-0.5" />
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={onUpgradeClick}
                  className="fl-electrolite-pill fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center justify-center rounded-full border border-white/[0.14] bg-[#141418] px-6 py-3 text-xs font-semibold text-zinc-100 transition-[border-color,color] duration-300 hover:border-white/70 hover:text-[#09090B] sm:text-[13px]"
                >
                  <span>Upgrade to Pro — $29/mo</span>
                </button>
              )}
            </div>

            <ul className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[12px] text-zinc-400">
              {CLOSING_PROOF_ITEMS.map((item) => (
                <li key={item} className="inline-flex items-center gap-1.5">
                  <CheckIcon className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </ScrollReveal>
    </section>
  );
}
