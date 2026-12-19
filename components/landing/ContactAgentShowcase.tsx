"use client";

import { useState } from "react";
import Link from "next/link";
import { ScrollReveal } from "@/components/hero/ScrollReveal";
import { MetallicText } from "@/components/hero/SectionHeadline";
import {
  ArrowRightIcon,
  AutoRouteIcon,
  CalendarBookIcon,
  CheckIcon,
  ClaudeBurstIcon,
  CopyIcon,
  GeminiSparkIcon,
  GoogleSearchIcon,
  LinkedInIcon,
  MailVerifyIcon,
  OpenAIMarkIcon,
  PodcastIcon,
  XIcon,
  YouTubeIcon,
} from "@/components/icons/PlatformIcons";
import { SiteFavicon } from "@/components/icons/SiteFavicon";
import type { ResearchModelChoice } from "@/lib/radar/llm-models";

type SampleTargetId = "jordan" | "despina" | "roy";

interface SampleTarget {
  id: SampleTargetId;
  tabLabel: string;
  prompt: string;
  fullName: string;
  initials: string;
  headline: string;
  companyDomain: string;
  email: string;
  emailStatus: "verified" | "pattern";
  statusLabel: string;
  telemetry: string;
  platforms: Array<"google" | "linkedin" | "x" | "web" | "mail" | "podcast">;
  profiles: Array<{
    id: "linkedin" | "x" | "youtube" | "podcast" | "book" | "site";
    label: string;
  }>;
  summary: string;
  starters: Array<{ source: string; title: string }>;
  drafts: Record<
    Exclude<ResearchModelChoice, "auto">,
    { subject: string; body: string }
  >;
}

const MODEL_BUTTONS: Array<{
  id: ResearchModelChoice;
  label: string;
  attribution: string;
}> = [
  {
    id: "auto",
    label: "Auto",
    attribution: "Gemini 4 · Google Search",
  },
  {
    id: "gemini",
    label: "Gemini 4",
    attribution: "Gemini 4 · Google Search",
  },
  {
    id: "claude",
    label: "Opus 5.5",
    attribution: "Opus 5.5 · Google Search",
  },
  {
    id: "openai",
    label: "GPT-6.2",
    attribution: "GPT-6.2 · Google Search",
  },
];

const SAMPLE_TARGETS: SampleTarget[] = [
  {
    id: "jordan",
    tabLabel: "Jordan Mazer",
    prompt: "Jordan Mazer, a16z",
    fullName: "Jordan Mazer",
    initials: "JM",
    headline: "Partner at Andreessen Horowitz · Enterprise & AI",
    companyDomain: "a16z.com",
    email: "jordan@a16z.com",
    emailStatus: "verified",
    statusLabel: "Verified Email",
    telemetry: "6 sources · 8.4s",
    platforms: ["google", "linkedin", "x", "web", "mail"],
    profiles: [
      { id: "linkedin", label: "LinkedIn" },
      { id: "x", label: "@jmazer" },
      { id: "site", label: "a16z.com" },
    ],
    summary:
      "Partner at a16z focused on AI and go-to-market. Corporate inbox confirmed on a16z.com.",
    starters: [
      {
        source: "LinkedIn",
        title: "AI rollout bottlenecks after Series A",
      },
      {
        source: "a16z.com",
        title: "How dev tools win bottom-up adoption",
      },
    ],
    drafts: {
      gemini: {
        subject: "GTM notes for portfolio teams",
        body: "Hi Jordan — saw your focus on applied AI GTM. We find live buyer posts and verify work emails before outreach. Open to a quick look?",
      },
      claude: {
        subject: "Warm buyers for portfolio teams",
        body: "Hey Jordan — lean teams we work with replaced cold lists with live buyer posts and verified contacts. Happy to share what converted.",
      },
      openai: {
        subject: "Outbound for a16z teams",
        body: "Jordan — replies jump 3x when outreach starts from a live buyer post. Want a short breakdown?",
      },
    },
  },
  {
    id: "despina",
    tabLabel: "Despina Tsitsibeou",
    prompt: "Despina Tsitsibeou, 8x Social",
    fullName: "Despina Tsitsibeou",
    initials: "DT",
    headline: "Growth Lead at 8x Social · B2B Demand & Partnerships",
    companyDomain: "8x.social",
    email: "despina@8x.social",
    emailStatus: "verified",
    statusLabel: "Verified Email",
    telemetry: "7 sources · 7.9s",
    platforms: ["google", "linkedin", "x", "web", "mail"],
    profiles: [
      { id: "linkedin", label: "LinkedIn" },
      { id: "x", label: "X Profile" },
      { id: "site", label: "8x.social" },
    ],
    summary:
      "Growth lead at 8x Social. Verified work inbox on 8x.social.",
    starters: [
      {
        source: "LinkedIn",
        title: "Founder engagement into real pipeline",
      },
      {
        source: "8x.social",
        title: "High-trust LinkedIn and X outbound",
      },
    ],
    drafts: {
      gemini: {
        subject: "Warm buyer posts for 8x Social",
        body: "Hi Despina — we surface live buyer posts and verify work emails in one place. Worth swapping notes?",
      },
      claude: {
        subject: "Idea for your growth playbook",
        body: "Hi Despina — we flag high-intent posts so teams reply while topics are fresh. Want a quick example?",
      },
      openai: {
        subject: "Buyer posts to verified contacts",
        body: "Despina — are your clients finding buyers already asking for alternatives? We bundle posts, emails, and drafts. Open to a sample scan?",
      },
    },
  },
  {
    id: "roy",
    tabLabel: "Roy Coughlan",
    prompt: "Roy Coughlan",
    fullName: "Roy Coughlan",
    initials: "RC",
    headline: "Podcast Coach & Host of 10 Top-Ranked Shows",
    companyDomain: "roycoughlan.com",
    email: "roy@roycoughlan.com",
    emailStatus: "pattern",
    statusLabel: "Likely Match",
    telemetry: "8 sources · 11.2s",
    platforms: ["google", "linkedin", "x", "podcast", "web", "mail"],
    profiles: [
      { id: "linkedin", label: "LinkedIn" },
      { id: "x", label: "@roy_coughlan" },
      { id: "youtube", label: "YouTube" },
      { id: "podcast", label: "Podcast" },
      { id: "book", label: "Book Call" },
      { id: "site", label: "roycoughlan.com" },
    ],
    summary:
      "Podcast coach and host of 10 shows. Matched across LinkedIn, YouTube, and his site.",
    starters: [
      {
        source: "Podcast",
        title: "Growing shows through guest swaps",
      },
      {
        source: "YouTube",
        title: "Podcast coaching and launch tips",
      },
    ],
    drafts: {
      gemini: {
        subject: "Your 10-show podcast network",
        body: "Hi Roy — we help founders spot live podcast guest requests and verify host emails. Want a sample feed?",
      },
      claude: {
        subject: "Building long-term show authority",
        body: "Hey Roy — we surface real posts where founders ask for podcast coaching. Thought you'd like what came up this week.",
      },
      openai: {
        subject: "Warm leads for podcast coaching",
        body: "Roy — founders ask for podcast advice daily on Reddit, X, and LinkedIn. We pull those posts and contacts together. Worth a peek?",
      },
    },
  },
];

function ShowcaseModelIcon({
  id,
  className = "h-3.5 w-3.5",
}: {
  id: ResearchModelChoice;
  className?: string;
}) {
  if (id === "gemini") return <GeminiSparkIcon className={className} />;
  if (id === "claude") return <ClaudeBurstIcon className={className} />;
  if (id === "openai") return <OpenAIMarkIcon className={className} />;
  return <AutoRouteIcon className={className} />;
}

function ShowcaseScanChip({
  platform,
}: {
  platform: SampleTarget["platforms"][number];
}) {
  const icon =
    platform === "google" ? (
      <GoogleSearchIcon className="h-3 w-3 shrink-0" />
    ) : platform === "linkedin" ? (
      <LinkedInIcon className="h-3 w-3 shrink-0" />
    ) : platform === "x" ? (
      <XIcon tone="light" className="h-3 w-3 shrink-0" />
    ) : platform === "podcast" ? (
      <PodcastIcon className="h-3 w-3 shrink-0 text-[#10B981]" />
    ) : platform === "mail" ? (
      <MailVerifyIcon className="h-3 w-3 shrink-0 text-[#10B981]" />
    ) : (
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-400" />
    );

  const label =
    platform === "google"
      ? "Google"
      : platform === "linkedin"
        ? "LinkedIn"
        : platform === "x"
          ? "X"
          : platform === "podcast"
            ? "Podcast"
            : platform === "mail"
              ? "Mailbox"
              : "Web";

  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.07] bg-[#131318] px-2 py-1 text-[11px] text-zinc-300">
      {icon}
      <span>{label}</span>
    </span>
  );
}

interface ContactAgentShowcaseProps {
  isAuthenticated?: boolean;
}

export function ContactAgentShowcase({
  isAuthenticated = false,
}: ContactAgentShowcaseProps) {
  const [selectedTargetId, setSelectedTargetId] =
    useState<SampleTargetId>("jordan");
  const [selectedModel, setSelectedModel] =
    useState<ResearchModelChoice>("claude");
  const [copiedEmail, setCopiedEmail] = useState(false);

  const target =
    SAMPLE_TARGETS.find((item) => item.id === selectedTargetId) ??
    SAMPLE_TARGETS[0];

  const effectiveDraftKey: Exclude<ResearchModelChoice, "auto"> =
    selectedModel === "auto" ? "gemini" : selectedModel;
  const activeDraft = target.drafts[effectiveDraftKey];
  const activeModelMeta =
    MODEL_BUTTONS.find((btn) => btn.id === selectedModel) ?? MODEL_BUTTONS[0];
  const ctaHref = isAuthenticated ? "/dashboard?view=research" : "/signup";

  const handleCopyEmail = () => {
    void navigator.clipboard?.writeText(target.email).catch(() => {});
    setCopiedEmail(true);
    window.setTimeout(() => setCopiedEmail(false), 1600);
  };

  return (
    <section
      id="contact-agent"
      aria-labelledby="contact-agent-heading"
      className="relative z-10 mx-auto max-w-[1040px] scroll-mt-24 px-4 py-14 sm:px-6 sm:py-16"
    >
      <ScrollReveal>
        <div className="mx-auto mb-8 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-emerald-400/90">
              01 / Contact Research
            </p>
            <h2
              id="contact-agent-heading"
              className="mt-2.5 max-w-[600px] text-[28px] font-semibold leading-[1.08] tracking-[-0.035em] sm:text-[38px]"
            >
              <MetallicText>Turn any buyer post</MetallicText>
              <br className="hidden sm:block" />{" "}
              <MetallicText>into a</MetallicText>{" "}
              <span className="text-emerald-400 whitespace-nowrap">
                verified email.
              </span>
            </h2>
          </div>

          <p className="max-w-[380px] text-[14.5px] leading-relaxed text-zinc-400 lg:text-right">
            See who posted, where they work, and their real work email.
          </p>
        </div>
      </ScrollReveal>

      <ScrollReveal delayMs={80}>
        <div className="relative mx-auto max-w-[1040px]">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-12 inset-x-10 -z-10 h-32"
            style={{
              background:
                "radial-gradient(60% 100% at 50% 60%, rgba(16, 185, 129, 0.11), transparent 72%)",
            }}
          />
          <div className="fl-specular-rim overflow-hidden rounded-[22px] border border-white/[0.09] bg-[#0C0C10] shadow-[0_32px_90px_-32px_rgba(0,0,0,0.95)]">
          {/* Toolbar: Sample Target Tabs + Frontier Model Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] bg-[#0A0A0D] px-4 py-3 sm:px-5">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="tablist"
              aria-label="Sample contacts"
            >
              {SAMPLE_TARGETS.map((item) => {
                const isActive = item.id === target.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      setSelectedTargetId(item.id);
                      setCopiedEmail(false);
                    }}
                    className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                      isActive
                        ? "border-white/[0.16] bg-[#16161D] text-white"
                        : "border-transparent bg-transparent text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200"
                    }`}
                  >
                    <SiteFavicon
                      urlOrDomain={item.companyDomain}
                      size={14}
                      className="h-3.5 w-3.5 shrink-0 rounded-[3px]"
                    />
                    <span className="whitespace-nowrap">{item.tabLabel}</span>
                  </button>
                );
              })}
            </div>

            <div
              className="flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.08] bg-[#111116] p-1"
              role="group"
              aria-label="Preview AI model"
            >
              {MODEL_BUTTONS.map((btn) => {
                const isActive = selectedModel === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setSelectedModel(btn.id)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                      isActive
                        ? "bg-[#1A1A22] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <ShowcaseModelIcon
                      id={btn.id}
                      className="h-3.5 w-3.5 shrink-0"
                    />
                    <span className="whitespace-nowrap">{btn.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Split Body */}
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Left Pane: Prompt + Scan Strip + Summary + Model-Adaptive Outreach Draft */}
            <div className="flex flex-col justify-between gap-4 border-b border-white/[0.07] p-5 sm:p-6 lg:col-span-6 lg:border-b-0 lg:border-r">
              <div className="space-y-4">
                <div className="flex justify-end">
                  <div className="rounded-2xl rounded-tr-sm border border-white/[0.08] bg-[#15151C] px-3.5 py-2 text-[13px] text-zinc-100">
                    {target.prompt}
                  </div>
                </div>

                {/* Live Platform-Icon Scan Strip */}
                <div className="rounded-xl border border-white/[0.07] bg-[#0E0E12] p-3">
                  <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                    <span className="inline-flex items-center gap-1.5 font-medium text-zinc-200">
                      <CheckIcon className="h-3.5 w-3.5 text-[#10B981]" />
                      <span>Verified public lookup</span>
                    </span>
                    <span className="font-mono text-[10.5px] text-zinc-500">
                      {target.telemetry}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {target.platforms.map((platform) => (
                      <ShowcaseScanChip key={platform} platform={platform} />
                    ))}
                  </div>
                </div>

                {/* Grounded Summary */}
                <p className="text-[13.5px] leading-[1.65] text-zinc-300">
                  {target.summary}
                </p>

                {/* Model-Adaptive Outreach Draft Preview */}
                <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#101015]">
                  <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] bg-[#13131A] px-3.5 py-2">
                    <span className="shrink-0 text-[11.5px] font-medium text-zinc-200">
                      Draft Cold Email
                    </span>
                    <span className="min-w-0 truncate font-mono text-[10.5px] text-zinc-500">
                      Subject: {activeDraft.subject}
                    </span>
                  </div>
                  <p className="px-3.5 py-3 text-[12.5px] leading-[1.62] text-zinc-300">
                    {activeDraft.body}
                  </p>
                </div>
              </div>

              {/* Subtle Model Attribution */}
              <div className="mt-auto flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3.5">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] text-zinc-400">
                  <ShowcaseModelIcon
                    id={effectiveDraftKey}
                    className="h-3.5 w-3.5 shrink-0"
                  />
                  <span>{activeModelMeta.attribution}</span>
                </span>
                <span className="text-[11px] text-zinc-500">
                  Switch models anytime mid-chat
                </span>
              </div>
            </div>

            {/* Right Pane: Contact Profile */}
            <div className="flex flex-col justify-between gap-5 bg-[#0B0B0F] p-5 sm:p-6 lg:col-span-6">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-[12px] font-medium text-zinc-300">
                    <span
                      aria-hidden="true"
                      className={`h-1.5 w-1.5 rounded-full ${
                        target.emailStatus === "verified"
                          ? "bg-[#10B981]"
                          : "bg-zinc-400"
                      }`}
                    />
                    <span>Contact Profile</span>
                    <span className="text-zinc-600">·</span>
                    <span className="text-zinc-400">{target.statusLabel}</span>
                  </span>
                </div>

                {/* Identity Header */}
                <div className="flex items-start gap-3.5">
                  <div className="relative h-[52px] w-[52px] shrink-0">
                    <div className="flex h-[52px] w-[52px] items-center justify-center rounded-full border border-white/[0.11] bg-gradient-to-b from-[#1C1C24] to-[#121217] text-[15px] font-semibold text-white">
                      {target.initials}
                    </div>
                    <span className="absolute -bottom-0.5 -right-0.5 flex h-[22px] w-[22px] items-center justify-center overflow-hidden rounded-md border border-[#0B0B0F] bg-[#14141A]">
                      <SiteFavicon
                        urlOrDomain={target.companyDomain}
                        size={16}
                        className="h-4 w-4 rounded-[3px]"
                      />
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <h3 className="truncate text-[18px] font-semibold tracking-[-0.02em] text-white">
                      {target.fullName}
                    </h3>
                    <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-zinc-400">
                      {target.headline}
                    </p>
                  </div>
                </div>

                {/* Profile Pills */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {target.profiles.map((prof) => (
                    <span
                      key={prof.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#111116] px-2.5 py-1 text-[11.5px] font-medium text-zinc-200"
                    >
                      {prof.id === "linkedin" ? (
                        <LinkedInIcon className="h-3 w-3 shrink-0" />
                      ) : prof.id === "x" ? (
                        <XIcon tone="light" className="h-3 w-3 shrink-0" />
                      ) : prof.id === "youtube" ? (
                        <YouTubeIcon className="h-3 w-3 shrink-0" />
                      ) : prof.id === "podcast" ? (
                        <PodcastIcon className="h-3 w-3 shrink-0 text-[#10B981]" />
                      ) : prof.id === "book" ? (
                        <CalendarBookIcon className="h-3 w-3 shrink-0 text-[#10B981]" />
                      ) : (
                        <SiteFavicon
                          urlOrDomain={target.companyDomain}
                          size={12}
                          className="h-3 w-3 shrink-0 rounded-[2px]"
                        />
                      )}
                      <span>{prof.label}</span>
                    </span>
                  ))}
                </div>

                {/* Primary Email Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#101015] px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[10.5px] font-medium uppercase tracking-[0.09em] text-zinc-500">
                      <span>Work Email</span>
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full ${
                          target.emailStatus === "verified"
                            ? "bg-[#10B981]"
                            : "bg-zinc-400"
                        }`}
                      />
                      <span className="normal-case tracking-normal text-zinc-400">
                        {target.emailStatus === "verified"
                          ? "Verified"
                          : "Likely Match"}
                      </span>
                    </div>
                    <p className="mt-1 truncate font-mono text-[14.5px] font-medium text-white">
                      {target.email}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyEmail}
                    className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.11] bg-[#16161C] px-3 py-1.5 text-[11.5px] font-medium text-zinc-200 transition-colors hover:text-[#09090B]"
                  >
                    {copiedEmail ? (
                      <>
                        <CheckIcon className="h-3.5 w-3.5 text-[#10B981]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <CopyIcon className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Conversation Starters */}
                <div className="space-y-2">
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-zinc-500">
                    Conversation Starters
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {target.starters.map((starter) => (
                      <div
                        key={starter.title}
                        className="rounded-xl border border-white/[0.07] bg-[#101014] p-3"
                      >
                        <p className="font-mono text-[10px] text-zinc-500">
                          {starter.source}
                        </p>
                        <p className="mt-1 line-clamp-2 text-[12px] leading-snug text-zinc-200">
                          {starter.title}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-auto flex items-center justify-between gap-3 border-t border-white/[0.06] pt-3.5">
                <span className="text-[11.5px] text-zinc-500">
                  1 free lookup
                </span>
                <Link
                  href={ctaHref}
                  className="fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex shrink-0 items-center gap-1.5 rounded-full px-5 py-2.5 text-[12.5px] font-semibold text-[#04120C] hover:text-[#04120C]"
                >
                  <span>Try Contact Agent Free</span>
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
          </div>
        </div>
      </ScrollReveal>
    </section>
  );
}
