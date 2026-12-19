"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent, MouseEvent, RefObject } from "react";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  CheckIcon,
  ClaudeBurstIcon,
  GeminiSparkIcon,
  GoogleSearchIcon,
  HackerNewsIcon,
  LinkedInIcon,
  OpenAIMarkIcon,
  PlatformIcon,
  RedditIcon,
  XIcon,
} from "@/components/icons/PlatformIcons";
import { SiteFavicon } from "@/components/icons/SiteFavicon";
import {
  InlinePlatformSquircle,
  type SquircleItem,
} from "@/components/hero/InlinePlatformSquircle";
import { ALL_PLATFORMS } from "@/lib/radar/types";

const PLACEHOLDER_DOMAINS = [
  "linear.app",
  "cal.com",
  "posthog.com",
  "resend.com",
] as const;

const SAMPLE_PRESETS = [
  { name: "Linear", domain: "linear.app", url: "https://linear.app" },
  { name: "Cal.com", domain: "cal.com", url: "https://cal.com" },
] as const;

const MICRO_PROOF_ITEMS = [
  "No signup required",
  "Real live threads",
  "Free 3 leads + 1 contact lookup",
] as const;

const LEFT_SQUIRCLE_ITEMS: SquircleItem[] = [
  {
    id: "reddit",
    label: "Reddit",
    render: () => <RedditIcon className="h-full w-full" />,
  },
  {
    id: "hacker-news",
    label: "Hacker News",
    surfaceClass:
      "bg-[#FF6600] ring-1 ring-[#FF7A1A]/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_10px_24px_-6px_rgba(0,0,0,0.75)]",
    render: () => <HackerNewsIcon variant="monogram" className="h-full w-full" />,
  },
];

const RIGHT_SQUIRCLE_ITEMS: SquircleItem[] = [
  {
    id: "x",
    label: "X",
    render: () => <XIcon tone="dark" className="h-full w-full" />,
  },
  {
    id: "linkedin",
    label: "LinkedIn",
    render: () => <LinkedInIcon className="h-full w-full" />,
  },
];

const HOSTNAME_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

export interface ParsedProductUrl {
  normalizedUrl: string;
  host: string;
}

export function normalizeProductUrl(rawInput: string): {
  ok: true;
  data: ParsedProductUrl;
} | {
  ok: false;
  message: string;
} {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      message: "Enter a product URL or domain (e.g. linear.app) to scan.",
    };
  }

  if (/\s/.test(trimmed)) {
    return {
      ok: false,
      message: "URLs cannot contain spaces. Try a domain like linear.app.",
    };
  }

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : trimmed.includes("://")
      ? trimmed
      : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return {
        ok: false,
        message: "Use a standard web URL starting with https:// or a domain.",
      };
    }

    const hostname = parsed.hostname;
    const tld = hostname.split(".").pop() ?? "";
    if (!HOSTNAME_PATTERN.test(hostname) || !/^[a-z]{2,}$/i.test(tld)) {
      return {
        ok: false,
        message: "Enter a valid product domain such as linear.app or cal.com.",
      };
    }

    const cleanHost = hostname.replace(/^www\./i, "");
    const cleanPath =
      parsed.pathname === "/" && !parsed.search ? "" : `${parsed.pathname}${parsed.search}`;

    return {
      ok: true,
      data: {
        normalizedUrl: `${parsed.protocol}//${hostname}${cleanPath}`,
        host: cleanHost,
      },
    };
  } catch {
    return {
      ok: false,
      message: "Enter a valid product domain such as linear.app or cal.com.",
    };
  }
}

interface HeroSectionProps {
  urlInput: string;
  onUrlInputChange: (value: string) => void;
  onStartScan: (parsed: ParsedProductUrl, trigger: "form" | "preset") => void;
  inputRef?: RefObject<HTMLInputElement | null>;
}

export function HeroSection({
  urlInput,
  onUrlInputChange,
  onStartScan,
  inputRef,
}: HeroSectionProps) {
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  const [validationError, setValidationError] = useState<string | null>(null);
  const heroRef = useRef<HTMLElement | null>(null);

  const handleHeroMouseMove = (event: MouseEvent<HTMLElement>) => {
    const el = heroRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = `${event.clientX - rect.left}px`;
    const y = `${event.clientY - rect.top}px`;
    el.style.setProperty("--hero-mx", x);
    el.style.setProperty("--hero-my", y);
  };

  useEffect(() => {
    if (urlInput.length > 0) return;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motionQuery.matches) return;

    const timer = setInterval(() => {
      setPlaceholderIndex((prev) => (prev + 1) % PLACEHOLDER_DOMAINS.length);
    }, 2600);

    const handleMotionChange = (event: MediaQueryListEvent) => {
      if (event.matches) {
        clearInterval(timer);
        setPlaceholderIndex(0);
      }
    };

    motionQuery.addEventListener("change", handleMotionChange);

    return () => {
      clearInterval(timer);
      motionQuery.removeEventListener("change", handleMotionChange);
    };
  }, [urlInput]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = normalizeProductUrl(urlInput);
    if (!result.ok) {
      setValidationError(result.message);
      return;
    }

    setValidationError(null);
    onStartScan(result.data, "form");
  };

  const handlePresetClick = (domain: string, url: string) => {
    setValidationError(null);
    onUrlInputChange(domain);
    const parsed = normalizeProductUrl(url);
    if (parsed.ok) {
      onStartScan(parsed.data, "preset");
    }
  };

  return (
    <section
      id="top"
      ref={heroRef}
      onMouseMove={handleHeroMouseMove}
      className="group/hero relative z-10 pt-7 pb-6 sm:pt-9 sm:pb-7"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      >
        <div
          className="absolute inset-0 opacity-0 transition-opacity duration-500 group-hover/hero:opacity-100"
          style={{
            background:
              "radial-gradient(520px circle at var(--hero-mx, 50%) var(--hero-my, 35%), rgba(16, 185, 129, 0.065), transparent 70%)",
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 60% 42% at 50% -6%, rgba(255, 255, 255, 0.03), transparent 70%)",
          }}
        />
        <div
          className="absolute inset-0 opacity-[0.11]"
          style={{
            backgroundImage:
              "radial-gradient(rgba(255, 255, 255, 0.35) 1px, transparent 1px)",
            backgroundSize: "24px 24px",
            maskImage:
              "radial-gradient(ellipse 70% 60% at 50% 20%, #000 10%, transparent 75%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 70% 60% at 50% 20%, #000 10%, transparent 75%)",
          }}
        />
      </div>

      <div className="mx-auto max-w-[1040px] px-4 text-center sm:px-6">
        <div
          style={{ animationDelay: "0ms" }}
          className="fl-rise-in inline-flex max-w-full items-center gap-2 rounded-full border border-white/[0.09] bg-[#111114]/90 px-3 py-1.5 text-[11px] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:gap-2.5 sm:px-3.5 sm:text-xs"
        >
          <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
            <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#10B981]" />
          </span>
          <span className="whitespace-nowrap font-medium text-zinc-200">
            Live buyer search
          </span>
          <span
            className="h-3 w-px shrink-0 bg-white/[0.12]"
            aria-hidden="true"
          />
          <span
            className="hidden shrink-0 items-center gap-1.5 sm:inline-flex"
            aria-label="Reddit, X, LinkedIn, Hacker News, Bluesky, GitHub, Indie Hackers, and Stack Overflow"
          >
            {ALL_PLATFORMS.map((platform) => (
              <PlatformIcon
                key={platform}
                platform={platform}
                className="h-3.5 w-3.5"
              />
            ))}
          </span>
          <span
            className="inline-flex shrink-0 items-center gap-1 sm:hidden"
            aria-label="8 founder and tech communities"
          >
            <RedditIcon className="h-3 w-3" />
            <XIcon tone="light" className="h-3 w-3" />
            <LinkedInIcon className="h-3 w-3" />
            <HackerNewsIcon className="h-3 w-3" />
            <span className="ml-0.5 font-mono text-[10px] text-zinc-400">
              +4
            </span>
          </span>
        </div>

        <h1
          style={{ animationDelay: "70ms" }}
          className="fl-rise-in fl-heading-group group/h1 cursor-default mx-auto mt-4 max-w-[920px] pb-1 text-center text-[34px] font-semibold leading-[1.08] tracking-[-0.038em] text-white sm:text-[52px] lg:text-[62px]"
        >
          <span className="fl-silver-text">Find buyers</span>
          <span className="sr-only"> </span>
          <InlinePlatformSquircle
            tilt="left"
            initialDelayMs={0}
            items={LEFT_SQUIRCLE_ITEMS}
          />
          <span className="sr-only"> </span>
          <span className="fl-silver-text">actively asking</span>{" "}
          <span className="sm:block">
            <span className="fl-silver-text">for your product</span>
            <span className="sr-only"> </span>
            <InlinePlatformSquircle
              tilt="right"
              initialDelayMs={1800}
              items={RIGHT_SQUIRCLE_ITEMS}
            />
            <span className="sr-only"> </span>
            <span className="fl-silver-text">right now.</span>
          </span>
        </h1>

        <p
          style={{ animationDelay: "130ms" }}
          className="fl-rise-in mx-auto mt-3.5 max-w-[600px] text-balance text-center text-[15px] leading-[1.58] text-zinc-400 sm:text-[16px]"
        >
          Paste any product URL to surface live buyer threads across 8
          communities, uncover verified contacts with our AI Contact Agent, and
          draft human outreach in seconds.
        </p>

        <form
          onSubmit={handleSubmit}
          noValidate
          style={{ animationDelay: "190ms" }}
          className="fl-rise-in mx-auto mt-6 max-w-[640px]"
        >
          <div className="relative flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#141418] p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_18px_45px_-16px_rgba(0,0,0,0.85)] transition-all focus-within:border-emerald-500/50 focus-within:ring-4 focus-within:ring-emerald-500/[0.10] sm:gap-2 sm:p-2">
            <SiteFavicon
              urlOrDomain={urlInput}
              className="ml-2.5 h-4 w-4 sm:ml-3"
            />

            <div className="relative flex min-w-0 flex-1 items-center">
              <label htmlFor="product-url-input" className="sr-only">
                Product URL
              </label>

              <input
                ref={inputRef}
                id="product-url-input"
                type="text"
                inputMode="url"
                autoComplete="url"
                spellCheck={false}
                value={urlInput}
                onChange={(event) => {
                  onUrlInputChange(event.target.value);
                  if (validationError) setValidationError(null);
                }}
                placeholder={`Paste your product URL (e.g. ${PLACEHOLDER_DOMAINS[placeholderIndex]})`}
                aria-invalid={validationError ? "true" : "false"}
                aria-describedby={
                  validationError ? "product-url-error" : undefined
                }
                className="w-full bg-transparent px-1.5 py-2 text-[14px] text-[#FAFAFA] placeholder:text-transparent focus:outline-none sm:px-2 sm:text-[15px]"
              />

              {urlInput.length === 0 && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center overflow-hidden px-1.5 text-[14px] text-zinc-400 select-none sm:px-2 sm:text-[15px]"
                >
                  <span className="whitespace-nowrap">
                    <span className="hidden sm:inline">
                      Paste your product URL (e.g.{" "}
                    </span>
                    <span className="sm:hidden">URL: </span>
                    <span
                      key={PLACEHOLDER_DOMAINS[placeholderIndex]}
                      className="animate-placeholder-in inline-block font-mono text-zinc-200"
                    >
                      {PLACEHOLDER_DOMAINS[placeholderIndex]}
                    </span>
                    <span className="hidden sm:inline">)</span>
                  </span>
                </div>
              )}
            </div>

            <button
              type="submit"
              className="group/cta fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2.5 text-[13px] font-semibold text-[#04120C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 sm:gap-2 sm:px-6 sm:py-3 sm:text-sm"
            >
              <span>Find Buyers</span>
              <ArrowRightIcon className="h-4 w-4 transition-transform duration-300 group-hover/cta:translate-x-1 group-focus-visible/cta:translate-x-1" />
            </button>
          </div>

          {validationError && (
            <p
              id="product-url-error"
              role="alert"
              className="mt-2 text-xs text-amber-300/90"
            >
              {validationError}
            </p>
          )}
        </form>

        <div
          style={{ animationDelay: "250ms" }}
          className="fl-rise-in"
        >
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <span className="text-xs text-zinc-500">Try instant scan:</span>
            {SAMPLE_PRESETS.map((preset) => (
              <button
                key={preset.domain}
                type="button"
                onClick={() => handlePresetClick(preset.domain, preset.url)}
                className="group/preset fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.05] px-3 py-1 text-xs text-zinc-200 transition-[border-color,color] duration-300 hover:border-white/80 hover:text-[#09090B] focus-visible:border-white/80 focus-visible:text-[#09090B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
              >
                <span
                  className="h-1.5 w-1.5 rounded-full bg-emerald-400/75 transition-colors duration-300 group-hover/preset:bg-[#059669] group-focus-visible/preset:bg-[#059669]"
                  aria-hidden="true"
                />
                <span>{preset.name}</span>
                <span className="font-mono text-[11px] text-zinc-400 transition-colors duration-300 group-hover/preset:text-zinc-600 group-focus-visible/preset:text-zinc-600">
                  {preset.domain}
                </span>
                <ArrowUpRightIcon className="h-3 w-3 text-zinc-500 transition-all duration-300 group-hover/preset:translate-x-0.5 group-hover/preset:-translate-y-0.5 group-hover/preset:text-[#09090B] group-focus-visible/preset:translate-x-0.5 group-focus-visible/preset:-translate-y-0.5 group-focus-visible/preset:text-[#09090B]" />
              </button>
            ))}
          </div>

          <ul className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-[12px] text-zinc-400">
            {MICRO_PROOF_ITEMS.map((item) => (
              <li key={item} className="inline-flex items-center gap-1.5">
                <CheckIcon className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          <div className="mt-2.5 flex justify-center">
            <div className="inline-flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[12px] text-zinc-400">
              <span className="text-zinc-500">Powered by</span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <GeminiSparkIcon className="h-3.5 w-3.5 shrink-0" />
                <span>Gemini 4</span>
              </span>
              <span aria-hidden="true" className="text-zinc-600">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <ClaudeBurstIcon className="h-3.5 w-3.5 shrink-0" />
                <span>Claude 5.5</span>
              </span>
              <span aria-hidden="true" className="text-zinc-600">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <OpenAIMarkIcon className="h-3.5 w-3.5 shrink-0" />
                <span>GPT-6.2</span>
              </span>
              <span aria-hidden="true" className="text-zinc-600">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <GoogleSearchIcon className="h-3.5 w-3.5 shrink-0" />
                <span>Google Search</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
