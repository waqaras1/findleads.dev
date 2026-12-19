"use client";

import { useState } from "react";
import Link from "next/link";
import { ScrollReveal } from "@/components/hero/ScrollReveal";
import {
  EmeraldMetallicText,
  MetallicText,
  SectionHeadline,
} from "@/components/hero/SectionHeadline";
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
    label: "Claude 5.5",
    attribution: "Claude 5.5 · Google Search",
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
      "Partner at Andreessen Horowitz focused on enterprise AI infrastructure and applied GTM workflows. Disambiguated cleanly from homonym design portfolios in Philadelphia, with verified corporate inbox confirmed on a16z.com.",
    starters: [
      {
        source: "LinkedIn",
        title: "Enterprise AI rollout bottlenecks across post-Series A teams",
      },
      {
        source: "a16z.com",
        title: "How technical GTM tools win bottom-up developer adoption",
      },
    ],
    drafts: {
      gemini: {
        subject: "Signal-led GTM notes for portfolio teams",
        body: "Hi Jordan — noticed your focus on applied AI GTM stacks. We track live buyer requests across 8 communities and verify contacts directly from owned domains before outreach. Open to a 2-minute look for your portfolio founders?",
      },
      claude: {
        subject: "Quick note on how portfolio teams source warm buyers",
        body: "Hey Jordan, I've been following your writing around enterprise AI distribution. A few lean teams we work with replaced cold list blasts with live thread monitoring and verified founder contacts — happy to share what actually converted if helpful.",
      },
      openai: {
        subject: "Outbound efficiency for a16z portfolio",
        body: "Jordan — one pattern we keep seeing across seed and Series A teams: replies jump 3x when outreach starts from an active buying thread instead of a scraped list. Worth sending a concise breakdown?",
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
      "Leads growth and partner acquisition at 8x Social, working directly with B2B founders scaling social-led pipeline. Direct corporate mailbox verified on 8x.social with active LinkedIn presence.",
    starters: [
      {
        source: "LinkedIn",
        title: "Turning founder engagement into qualified pipeline without spam",
      },
      {
        source: "8x.social",
        title: "Playbook for high-trust LinkedIn and X outbound campaigns",
      },
    ],
    drafts: {
      gemini: {
        subject: "Warm buying threads for 8x Social clients",
        body: "Hi Despina — saw your work scaling founder-led pipeline at 8x Social. We surface real buyer intent threads and verify direct work emails in one workspace. Worth swapping notes this week?",
      },
      claude: {
        subject: "Idea for your founder-led growth playbook",
        body: "Hi Despina, really liked how 8x Social frames organic demand over noisy automation. We built a radar that flags high-intent social threads so teams reply while the topic is still fresh — glad to send a quick example tailored to your niche.",
      },
      openai: {
        subject: "Social intent -> verified contacts",
        body: "Despina — quick question: are your clients capturing buyers already asking for alternatives on Reddit, X, and LinkedIn? We bundle thread discovery, verified emails, and drafts in one flow. Open to seeing a sample scan?",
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
      "Podcast coach and host of 10 shows across personal development and founder media, with four ranked in the global top 0.5%. Matched across LinkedIn, YouTube, podcast feeds, and a direct booking calendar.",
    starters: [
      {
        source: "Podcast",
        title: "Growing authority shows through consistent guest partnerships",
      },
      {
        source: "YouTube",
        title: "Roy Coughlan — Podcast coaching & show launch frameworks",
      },
    ],
    drafts: {
      gemini: {
        subject: "Quick note on your 10-show podcast network",
        body: "Hi Roy — saw you run 10 shows including four in the global top 0.5%. We help founders spot live podcast guest requests and verified host contacts without manual digging. Happy to share a sample feed.",
      },
      claude: {
        subject: "Loved your take on building long-term show authority",
        body: "Hey Roy, impressive seeing how consistently you've grown 10 different shows. I'm building FindLeads to surface real conversations where founders ask for podcast coaching and guests — thought you might enjoy seeing what came up this week.",
      },
      openai: {
        subject: "Warm leads for podcast coaching",
        body: "Roy — founders ask for podcast launch and guest-booking advice every day on Reddit, X, and LinkedIn. We pull those threads together with direct contact profiles and drafts. Worth a 2-minute peek?",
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
      className="relative z-10 mx-auto max-w-[1040px] scroll-mt-24 px-4 pt-24 pb-6 sm:px-6 sm:pt-28"
    >
      <ScrollReveal>
        <div className="text-center">
          <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-white/[0.09] bg-[#111114]/90 px-3 py-1.5 text-[11px] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:text-xs">
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]"
              aria-hidden="true"
            />
            <span className="font-medium text-zinc-200">
              AI Contact Research Agent
            </span>
            <span
              className="h-3 w-px shrink-0 bg-white/[0.12]"
              aria-hidden="true"
            />
            <span className="text-zinc-400">
              Multi-model + Live Google Search
            </span>
          </div>

          <SectionHeadline id="contact-agent-heading" className="mt-5 max-w-[820px]">
            <MetallicText>From live buyer thread</MetallicText>
            <span className="sr-only"> </span>
            <span
              aria-hidden="true"
              className="relative -top-[0.06em] mx-1.5 inline-flex h-[0.76em] w-[0.76em] rotate-3 items-center justify-center rounded-[0.23em] bg-[#141418] align-middle ring-1 ring-white/[0.14] shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_10px_24px_-6px_rgba(0,0,0,0.75)] select-none sm:mx-2"
            >
              <GoogleSearchIcon className="h-[58%] w-[58%]" />
            </span>
            <span className="sr-only"> </span>
            <MetallicText>to</MetallicText>{" "}
            <EmeraldMetallicText>verified email</EmeraldMetallicText>{" "}
            <MetallicText>in seconds.</MetallicText>
          </SectionHeadline>

          <p className="mx-auto mt-3.5 max-w-[660px] text-balance text-[15px] leading-relaxed text-zinc-400">
            Drop a LinkedIn URL, @handle, or name and company. Live web
            grounding, cross-platform discovery, and real-time mailbox
            verification — switch frontier models mid-chat.
          </p>
        </div>
      </ScrollReveal>

      <ScrollReveal delayMs={80}>
        <div className="mx-auto mt-10 max-w-[1040px] overflow-hidden rounded-[22px] border border-white/[0.09] bg-[#0C0C10] shadow-[0_32px_90px_-32px_rgba(0,0,0,0.95)]">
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
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="inline-flex items-center gap-1.5 text-[11.5px] text-zinc-400">
                  <ShowcaseModelIcon
                    id={effectiveDraftKey}
                    className="h-3.5 w-3.5 shrink-0"
                  />
                  <span>{activeModelMeta.attribution}</span>
                </span>
                <span className="text-[11px] text-zinc-500">
                  Switch models mid-chat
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

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[11.5px] text-zinc-500">
                  1 free lookup included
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
      </ScrollReveal>
    </section>
  );
}
