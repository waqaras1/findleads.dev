"use client";

import { useEffect, useRef, useState } from "react";
import { getDisplayCompetitors } from "@/lib/radar/domain";
import type { ReactNode } from "react";
import { trackEvent } from "@/lib/analytics/posthog";
import {
  BookmarkIcon,
  ExternalLinkIcon,
  HackerNewsIcon,
  LockIcon,
  MessageSquareIcon,
  PlatformIcon,
  RedditIcon,
  SearchTrendIcon,
  XIcon,
} from "@/components/icons/PlatformIcons";
import { LeadSortControl } from "@/components/radar/LeadSortControl";
import { ShareReportButton } from "@/components/radar/ShareReportButton";
import { StreamingRadarProgress } from "@/components/radar/StreamingRadarProgress";
import { formatBuyerContext } from "@/lib/radar/author-meta";
import { sortPublicLeads, type LeadSortMode } from "@/lib/radar/sort";
import {
  ALL_PLATFORMS,
  PLATFORM_SHORT_NAMES,
  type Platform,
  type ProductProfile,
  type PublicLead,
  type ScanResponse,
  type UnlockedPublicLead,
} from "@/lib/radar/types";

interface PreviewLead {
  id: string;
  sourceLabel: string;
  score: string;
  intentTag: string;
  excerpt: string;
  isRedacted?: boolean;
  sampleLead?: UnlockedPublicLead;
  renderIcon: () => ReactNode;
}

const PREVIEW_LEADS: readonly PreviewLead[] = [
  {
    id: "reddit-saas",
    sourceLabel: "r/SaaS · 22m ago",
    score: "9.6",
    intentTag: "Competitor Switch",
    excerpt:
      '"Looking for a Calendly alternative that handles team round-robin routing without paying $16/seat..."',
    sampleLead: {
      id: "sample-reddit-saas",
      platform: "reddit",
      community: "r/SaaS",
      postedAt: "22m ago",
      score: 9.6,
      fitScore: 9.6,
      urgencyScore: 9.4,
      ranksOnGoogle: true,
      intentType: "Competitor Switch",
      locked: false,
      author: null,
      title:
        "Looking for a Calendly alternative that handles team round-robin routing without paying $16/seat",
      snippet:
        "Looking for a Calendly alternative that handles team round-robin routing without paying $16/seat across an 8-person AE team.",
      url: "",
      matchReason:
        "Actively switching from Calendly due to per-seat round-robin pricing.",
      supportingQuote:
        "Looking for a Calendly alternative that handles team round-robin routing without paying $16/seat",
    },
    renderIcon: () => <RedditIcon className="h-3.5 w-3.5" />,
  },
  {
    id: "hn-ask",
    sourceLabel: "Ask HN · 1h ago",
    score: "9.2",
    intentTag: "Tool Request",
    excerpt:
      '"Ask HN: What open-source scheduling tool are you actually running in production for sales demos?"',
    sampleLead: {
      id: "sample-hn-ask",
      platform: "hn",
      community: "Ask HN",
      postedAt: "1h ago",
      score: 9.2,
      fitScore: 9.3,
      urgencyScore: 9.0,
      ranksOnGoogle: false,
      intentType: "Tool Request",
      locked: false,
      author: null,
      title:
        "Ask HN: What open-source scheduling tool are you actually running in production for sales demos?",
      snippet:
        "Ask HN: What open-source scheduling tool are you actually running in production for sales demos with multi-rep round-robin?",
      url: "",
      matchReason:
        "Evaluating production-ready open-source scheduling for sales demos.",
      supportingQuote:
        "What open-source scheduling tool are you actually running in production for sales demos?",
    },
    renderIcon: () => <HackerNewsIcon className="h-3.5 w-3.5" />,
  },
  {
    id: "x-pain-point",
    sourceLabel: "X.com · 2h ago",
    score: "8.9",
    intentTag: "Pain Point",
    excerpt:
      "Anyone else fighting broken round-robin booking links and timezone mismatches across three sales calendars? Ready to switch tools this week.",
    isRedacted: true,
    renderIcon: () => <XIcon tone="light" className="h-3.5 w-3.5" />,
  },
];

const SCAN_TELEMETRY_STEPS = [
  "1. Reading page",
  "2. Understanding product",
  "3. Searching discussions",
  "4. Ranking buyer intent",
] as const;

function renderScoreReadout(score: number, forceAmber = false): ReactNode {
  const isHigh = !forceAmber && score >= 8.5;
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] font-medium tabular-nums text-zinc-200">
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${
          isHigh ? "bg-[#10B981]" : "bg-amber-400"
        }`}
      />
      <span>{score.toFixed(1)}</span>
    </span>
  );
}

function formatLeadMeta(lead: PublicLead): string {
  if (!lead.locked && lead.author && !lead.community.includes(lead.author)) {
    return `${lead.community} · ${lead.author} · ${lead.postedAt}`;
  }
  return `${lead.community} · ${lead.postedAt}`;
}

export type RadarStatus = "idle" | "scanning" | "loaded" | "error";

interface PeekingRadarFrameProps {
  status: RadarStatus;
  scanStartedAt?: number | null;
  scanStage?: "reading" | "profiling" | "searching" | "scoring" | null;
  understoodProfile?: Omit<ProductProfile, "queries"> | null;
  platformCounts?: Partial<Record<Platform, number>>;
  activeHost: string | null;
  scanData: ScanResponse | null;
  errorMessage: string | null;
  selectedReplyLeadId: string | null;
  upgradeBannerVisible: boolean;
  isPro?: boolean;
  savedUrls?: Set<string>;
  savingLeadId?: string | null;
  pipelineCount?: number;
  onFocusCommandBar?: () => void;
  onRescan?: () => void;
  onQuickPreset?: (url: string) => void;
  onSelectLeadForReply?: (lead: UnlockedPublicLead) => void;
  onSaveLead?: (lead: UnlockedPublicLead) => void;
  onOpenPipeline?: () => void;
  onOpenUpgrade?: () => void;
}

export function PeekingRadarFrame({
  status,
  scanStartedAt = null,
  scanStage = null,
  understoodProfile = null,
  platformCounts = {},
  activeHost,
  scanData,
  errorMessage,
  selectedReplyLeadId,
  upgradeBannerVisible,
  isPro = false,
  savedUrls,
  savingLeadId = null,
  pipelineCount = 0,
  onFocusCommandBar,
  onRescan,
  onQuickPreset,
  onSelectLeadForReply,
  onSaveLead,
  onOpenPipeline,
  onOpenUpgrade,
}: PeekingRadarFrameProps) {
  const [filterSelection, setFilterSelection] = useState<{
    scanId: string | null;
    filter: "all" | Platform;
  }>({ scanId: null, filter: "all" });
  const [sortSelection, setSortSelection] = useState<{
    scanId: string | null;
    mode: LeadSortMode;
  }>({ scanId: null, mode: "intent" });
  const [nowMs, setNowMs] = useState(0);
  const paywallCardRef = useRef<HTMLDivElement | null>(null);
  const trackedPaywallScansRef = useRef<Set<string>>(new Set());

  const currentScanId = scanData?.scanId ?? null;
  const platformFilter =
    filterSelection.scanId === currentScanId ? filterSelection.filter : "all";
  const sortMode =
    sortSelection.scanId === currentScanId ? sortSelection.mode : "intent";

  useEffect(() => {
    if (status !== "scanning" || !scanStartedAt) return;

    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 100);

    return () => clearInterval(timer);
  }, [status, scanStartedAt]);

  useEffect(() => {
    if (
      status !== "loaded" ||
      isPro ||
      !scanData ||
      scanData.stats.lockedCount <= 0
    ) {
      return;
    }
    if (trackedPaywallScansRef.current.has(scanData.scanId)) {
      return;
    }
    const target = paywallCardRef.current;
    if (!target || typeof IntersectionObserver === "undefined") {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          if (!trackedPaywallScansRef.current.has(scanData.scanId)) {
            trackedPaywallScansRef.current.add(scanData.scanId);
            trackEvent("paywall_viewed", {
              scanId: scanData.scanId,
              lockedCount: scanData.stats.lockedCount,
              surface: "feed",
            });
          }
          observer.disconnect();
        }
      },
      { threshold: 0.25 }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [status, isPro, scanData]);

  const elapsedMs =
    status === "scanning" && scanStartedAt && nowMs >= scanStartedAt
      ? nowMs - scanStartedAt
      : 0;

  const fallbackStepIndex =
    elapsedMs < 750 ? 0 : elapsedMs < 1800 ? 1 : elapsedMs < 4200 ? 2 : 3;
  const stageToIndex: Record<
    "reading" | "profiling" | "searching" | "scoring",
    number
  > = {
    reading: 0,
    profiling: 1,
    searching: 2,
    scoring: 3,
  };
  const activeStepIndex = scanStage
    ? stageToIndex[scanStage]
    : fallbackStepIndex;

  const isIdle = status === "idle";

  let headerDomain = "cal.com";
  let headerSummary = "14 live buyer threads";
  if (status === "scanning" && activeHost) {
    headerDomain = activeHost;
    headerSummary = "searching live threads...";
  } else if (status === "loaded" && scanData) {
    headerDomain = scanData.profile.host;
    headerSummary = `${scanData.stats.totalFound} live buyer threads · ${(scanData.durationMs / 1000).toFixed(1)}s`;
  } else if (status === "error") {
    headerDomain = activeHost ?? "scan";
    headerSummary = "search interrupted";
  }

  const filteredLeads = (scanData?.leads ?? []).filter((lead) =>
    platformFilter === "all" ? true : lead.platform === platformFilter
  );
  const sortedLeads = sortPublicLeads(filteredLeads, sortMode);
  const unlockedLeads = sortedLeads.filter(
    (lead): lead is UnlockedPublicLead => !lead.locked
  );
  const redactedLeads = sortedLeads
    .filter((lead) => lead.locked)
    .slice(0, 5);

  return (
    <section
      id="radar"
      aria-label="Live buying-intent radar feed"
      style={{ animationDelay: "310ms" }}
      className={`fl-rise-in relative z-10 mx-auto max-w-[1040px] scroll-mt-20 px-4 sm:px-6 ${
        isIdle ? "" : "pb-16"
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-4 -top-14 -z-10 h-14"
        style={{
          background:
            "radial-gradient(ellipse 56% 56px at 50% 100%, rgba(16, 185, 129, 0.12), transparent 75%)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[140px]"
        style={{
          background:
            "radial-gradient(ellipse 68% 120px at 50% 0%, rgba(16, 185, 129, 0.20), transparent 72%)",
        }}
      />

      <div
        className={`relative border border-white/[0.08] bg-white/[0.025] p-1.5 backdrop-blur-sm sm:p-2 ${
          isIdle ? "rounded-t-[22px] border-b-0" : "rounded-[22px]"
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/55 to-transparent"
        />

        <div
          className={`relative overflow-hidden border border-white/[0.09] bg-[#0E0E11] ${
            isIdle ? "rounded-t-[16px] border-b-0" : "rounded-[16px]"
          }`}
        >
          {status === "scanning" && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[2px] overflow-hidden"
            >
              <div className="animate-scan-sweep h-full w-1/3 bg-gradient-to-r from-transparent via-[#10B981] to-transparent" />
            </div>
          )}

          <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] bg-[#0B0B0E] px-4 py-2.5 sm:px-5">
            <div className="flex shrink-0 items-center gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-white/[0.10]" />
              <span className="h-2.5 w-2.5 rounded-full bg-white/[0.10]" />
              <span className="h-2.5 w-2.5 rounded-full bg-white/[0.10]" />
            </div>

            <div className="flex min-w-0 items-center gap-2 text-[11.5px] text-zinc-400">
              <span className="truncate font-mono text-zinc-200">
                {headerDomain}
              </span>
              <span
                className="hidden h-3 w-px shrink-0 bg-white/[0.12] sm:inline-block"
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
              <span className="hidden text-zinc-600 md:inline">·</span>
              <span className="hidden truncate md:inline">{headerSummary}</span>
            </div>

            <div className="flex shrink-0 items-center gap-2.5">
              {status === "idle" && (
                <span className="text-[11px] font-medium text-zinc-500">
                  Example
                </span>
              )}

              {status === "scanning" && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
                  <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                    <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                  </span>
                  <span>Searching</span>
                </span>
              )}

              {status === "loaded" && (
                <>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
                    <span className="relative flex h-1.5 w-1.5" aria-hidden="true">
                      <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                    </span>
                    <span>Live</span>
                  </span>
                  {isPro && onOpenPipeline && (
                    <button
                      type="button"
                      onClick={onOpenPipeline}
                      className="cursor-pointer rounded-full border border-white/[0.12] bg-white/[0.04] px-2.5 py-0.5 text-[11px] font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                    >
                      Pipeline ({pipelineCount})
                    </button>
                  )}
                  {scanData && (
                    <ShareReportButton
                      scanId={scanData.scanId}
                      host={scanData.profile.host}
                      className="py-0.5 text-[11px]"
                    />
                  )}
                  {onRescan && (
                    <button
                      type="button"
                      onClick={onRescan}
                      className="cursor-pointer rounded-full border border-white/[0.10] bg-white/[0.03] px-2.5 py-0.5 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                    >
                      Rescan
                    </button>
                  )}
                </>
              )}

              {status === "error" && (
                <span className="text-[11px] font-medium text-amber-300">
                  Unavailable
                </span>
              )}
            </div>
          </div>

          {status === "idle" && (
            <div className="divide-y divide-white/[0.06] pb-3">
              {PREVIEW_LEADS.map((lead) => (
                <article
                  key={lead.id}
                  className={`relative flex flex-col gap-2.5 px-4 sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:px-5 ${
                    lead.isRedacted
                      ? "pt-3.5 pb-6 sm:pb-7"
                      : "py-3.5 transition-colors before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-[2px] before:bg-emerald-400 before:opacity-0 before:transition-opacity before:duration-200 hover:bg-white/[0.025] hover:before:opacity-100"
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-[#18181B]">
                        {lead.renderIcon()}
                      </span>
                      <span className="font-mono text-[11.5px] text-zinc-400">
                        {lead.sourceLabel}
                      </span>
                      <span className="text-zinc-700" aria-hidden="true">
                        ·
                      </span>
                      {renderScoreReadout(
                        Number(lead.score),
                        Boolean(lead.isRedacted)
                      )}
                      <span className="text-zinc-700" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-[11.5px] font-medium text-zinc-400">
                        {lead.intentTag}
                      </span>
                    </div>

                    {lead.isRedacted ? (
                      <p
                        aria-hidden="true"
                        className="pointer-events-none select-none text-[13.5px] leading-[1.52] text-zinc-500 blur-[5px] sm:text-[14px]"
                      >
                        {lead.excerpt}
                      </p>
                    ) : (
                      <p className="text-[13.5px] leading-[1.52] text-zinc-200 sm:text-[14px]">
                        {lead.excerpt}
                      </p>
                    )}
                  </div>

                  <div className="relative z-30 flex shrink-0 items-center">
                    {lead.isRedacted ? (
                      <a
                        href="#pricing"
                        className="group/lock fl-sweep [--sweep-bg:#F59E0B] inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/[0.10] px-3 py-1 text-[11.5px] font-medium text-amber-300 transition-[transform,border-color,color] duration-300 hover:-translate-y-[1px] hover:border-amber-400 hover:text-[#09090B] focus-visible:border-amber-400 focus-visible:text-[#09090B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50"
                      >
                        <LockIcon className="h-3.5 w-3.5 shrink-0 transition-colors duration-300 group-hover/lock:text-[#09090B] group-focus-visible/lock:text-[#09090B]" />
                        <span>11 more live threads · Unlock Pro ($29/mo)</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          lead.sampleLead
                            ? onSelectLeadForReply?.(lead.sampleLead)
                            : onFocusCommandBar?.()
                        }
                        className="group/reply fl-sweep [--sweep-bg:#10B981] inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-[border-color,color] duration-300 hover:border-emerald-400 hover:text-[#04120C] focus-visible:border-emerald-400 focus-visible:text-[#04120C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                      >
                        <MessageSquareIcon className="h-3.5 w-3.5 text-zinc-400 transition-colors duration-300 group-hover/reply:text-[#04120C] group-focus-visible/reply:text-[#04120C]" />
                        <span>Draft Reply</span>
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}

          {status === "scanning" && (
            <StreamingRadarProgress
              steps={SCAN_TELEMETRY_STEPS}
              activeStepIndex={activeStepIndex}
              elapsedMs={elapsedMs}
              understoodProfile={understoodProfile}
              platformCounts={platformCounts}
              horizontalPaddingClass="px-4 sm:px-5"
            />
          )}

          {status === "error" && (
            <div className="px-4 py-10 text-center sm:px-6">
              <p className="text-sm font-medium text-white">
                {errorMessage ?? "Unable to complete the live scan right now."}
              </p>
              <p className="mt-1.5 text-xs text-zinc-400">
                Try another product domain or launch an instant scan below.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                {onRescan && (
                  <button
                    type="button"
                    onClick={onRescan}
                    className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center rounded-full bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#04120C] transition-colors hover:text-[#04120C]"
                  >
                    <span>Retry Scan</span>
                  </button>
                )}
                {onQuickPreset && (
                  <>
                    <button
                      type="button"
                      onClick={() => onQuickPreset("https://linear.app")}
                      className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center rounded-full border border-white/[0.12] bg-white/[0.05] px-4 py-2 text-xs font-medium text-zinc-200 transition-colors hover:text-[#09090B]"
                    >
                      <span>Scan Linear</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickPreset("https://cal.com")}
                      className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center rounded-full border border-white/[0.12] bg-white/[0.05] px-4 py-2 text-xs font-medium text-zinc-200 transition-colors hover:text-[#09090B]"
                    >
                      <span>Scan Cal.com</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {status === "loaded" && scanData && (
            <div>
              <div className="flex flex-col gap-3.5 border-b border-white/[0.06] bg-[#0B0B0E] px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-white">
                      {scanData.profile.productName}
                    </span>
                    <span className="text-xs text-zinc-500">
                      {scanData.profile.category}
                    </span>
                    {getDisplayCompetitors(scanData.profile).length > 0 && (
                      <span className="text-[11px] text-zinc-500">
                        Tracking:{" "}
                        <span className="text-zinc-300">
                          {getDisplayCompetitors(scanData.profile).join(", ")}
                        </span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs leading-[1.5] text-zinc-400">
                    {scanData.profile.oneLiner}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div
                    role="tablist"
                    aria-label="Filter leads by platform"
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    {(
                      [
                        { id: "all" as const, label: "All" },
                        ...ALL_PLATFORMS.filter(
                          (p) => (scanData.stats.byPlatform[p] ?? 0) > 0
                        ).map((p) => ({
                          id: p,
                          label: PLATFORM_SHORT_NAMES[p],
                        })),
                      ] as const
                    ).map((filter) => {
                      const count =
                        filter.id === "all"
                          ? scanData.stats.totalFound
                          : (scanData.stats.byPlatform[filter.id] ?? 0);
                      const isActive = platformFilter === filter.id;

                      return (
                        <button
                          key={filter.id}
                          type="button"
                          role="tab"
                          aria-selected={isActive}
                          onClick={() =>
                            setFilterSelection({
                              scanId: currentScanId,
                              filter: filter.id,
                            })
                          }
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                            isActive
                              ? "border-white/25 bg-white/[0.10] text-white"
                              : "border-white/[0.10] bg-white/[0.04] text-zinc-300 hover:border-white/25 hover:text-white"
                          }`}
                        >
                          {filter.id !== "all" && (
                            <PlatformIcon platform={filter.id} className="h-3 w-3 shrink-0" />
                          )}
                          <span>{filter.label}</span>
                          <span
                            className={`font-mono text-[10.5px] tabular-nums ${
                              isActive ? "text-zinc-200" : "text-zinc-400"
                            }`}
                          >
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <LeadSortControl
                    value={sortMode}
                    onChange={(next) =>
                      setSortSelection({
                        scanId: currentScanId,
                        mode: next,
                      })
                    }
                  />
                </div>
              </div>

              {scanData.stats.totalFound === 0 ? (
                <div className="px-4 py-10 text-center sm:px-6">
                  <p className="text-sm font-medium text-white">
                    No recent high-intent threads matched {scanData.profile.productName}.
                  </p>
                  <p className="mt-1.5 text-xs text-zinc-400">
                    {scanData.sourcesUsed.serper
                      ? "Try scanning a broader product domain or test one of our instant presets."
                      : "No Hacker News matches found for this niche domain yet. Try Linear or Cal.com."}
                  </p>
                  {onQuickPreset && (
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => onQuickPreset("https://linear.app")}
                        className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center rounded-full border border-white/[0.12] bg-white/[0.05] px-4 py-2 text-xs font-medium text-zinc-200 transition-colors hover:text-[#09090B]"
                      >
                        <span>Scan Linear</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onQuickPreset("https://cal.com")}
                        className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center rounded-full border border-white/[0.12] bg-white/[0.05] px-4 py-2 text-xs font-medium text-zinc-200 transition-colors hover:text-[#09090B]"
                      >
                        <span>Scan Cal.com</span>
                      </button>
                    </div>
                  )}
                </div>
              ) : filteredLeads.length === 0 ? (
                <div className="px-4 py-8 text-center sm:px-6">
                  <p className="text-xs text-zinc-400">
                    No matches captured on this platform for the current scan.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      setFilterSelection({
                        scanId: currentScanId,
                        filter: "all",
                      })
                    }
                    className="mt-3 cursor-pointer rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1 text-xs font-medium text-zinc-200 transition-colors hover:border-emerald-500/40 hover:text-white"
                  >
                    Show all platforms
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-white/[0.06]">
                  {unlockedLeads.map((lead) => {
                    const isReplyQueued = selectedReplyLeadId === lead.id;
                    const isSaved = Boolean(savedUrls?.has(lead.url));
                    const isSaving = savingLeadId === lead.id;
                    return (
                      <article
                        key={lead.id}
                        className="relative flex flex-col gap-3 px-4 py-4 transition-colors before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-[2px] before:bg-emerald-400 before:opacity-0 before:transition-opacity before:duration-200 hover:bg-white/[0.025] hover:before:opacity-100 sm:flex-row sm:items-start sm:justify-between sm:gap-5 sm:px-5"
                      >
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-[#18181B]">
                              <PlatformIcon platform={lead.platform} />
                            </span>
                            <span className="font-mono text-[11.5px] text-zinc-400">
                              {formatLeadMeta(lead)}
                            </span>
                            {(() => {
                              const buyerContext = formatBuyerContext(lead, {
                                maxHeadlineChars: 42,
                              });
                              if (!buyerContext) return null;
                              return (
                                <>
                                  <span
                                    className="text-zinc-700"
                                    aria-hidden="true"
                                  >
                                    ·
                                  </span>
                                  <span className="max-w-[260px] truncate text-[11.5px] text-zinc-500">
                                    {buyerContext}
                                  </span>
                                </>
                              );
                            })()}
                            <span className="text-zinc-700" aria-hidden="true">
                              ·
                            </span>
                            {renderScoreReadout(lead.score)}
                            <span className="text-zinc-700" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[11.5px] font-medium text-zinc-400">
                              {lead.intentType}
                            </span>
                            {lead.buyerStage && (
                              <>
                                <span className="text-zinc-700" aria-hidden="true">
                                  ·
                                </span>
                                <span className="text-[11.5px] text-zinc-500">
                                  {lead.buyerStage}
                                </span>
                              </>
                            )}
                            {lead.ranksOnGoogle && (
                              <>
                                <span className="text-zinc-700" aria-hidden="true">
                                  ·
                                </span>
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400">
                                  <SearchTrendIcon className="h-3 w-3 shrink-0" />
                                  <span>Ranks on Google</span>
                                </span>
                              </>
                            )}
                            {lead.geoCandidate && (
                              <>
                                <span className="text-zinc-700" aria-hidden="true">
                                  ·
                                </span>
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-300">
                                  <span
                                    aria-hidden="true"
                                    className="h-[5px] w-[5px] rounded-full bg-[#10B981]"
                                  />
                                  <span>AI Citation Fit</span>
                                </span>
                              </>
                            )}
                          </div>

                          <h3 className="text-[14px] font-medium leading-[1.45] text-white sm:text-[14.5px]">
                            {lead.title}
                          </h3>

                          {lead.supportingQuote &&
                          lead.supportingQuote.toLowerCase() !==
                            lead.title.toLowerCase() ? (
                            <blockquote className="border-l-2 border-white/[0.12] pl-3 text-[12.5px] leading-[1.5] text-zinc-300">
                              &ldquo;{lead.supportingQuote}&rdquo;
                            </blockquote>
                          ) : (
                            <p className="line-clamp-2 text-[13px] leading-[1.55] text-zinc-300">
                              {lead.snippet}
                            </p>
                          )}

                          <p className="text-xs leading-[1.5] text-zinc-400">
                            <span className="font-medium text-zinc-500">
                              Why they&apos;re buying:
                            </span>{" "}
                            {lead.matchReason}
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:pt-1">
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() =>
                              isPro ? onSaveLead?.(lead) : onOpenUpgrade?.()
                            }
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 disabled:opacity-60 ${
                              isSaved
                                ? "border-white/[0.20] bg-white/[0.08] text-white"
                                : "border-white/[0.10] bg-white/[0.03] text-zinc-300 hover:border-white/25 hover:text-white"
                            }`}
                          >
                            <BookmarkIcon
                              filled={isSaved}
                              className={`h-3.5 w-3.5 ${isSaved ? "text-[#10B981]" : ""}`}
                            />
                            <span>
                              {isSaving ? "Saving..." : isSaved ? "Saved" : "Save"}
                            </span>
                          </button>

                          <a
                            href={lead.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
                          >
                            <span>Open Thread</span>
                            <ExternalLinkIcon className="h-3.5 w-3.5" />
                          </a>

                          <button
                            type="button"
                            onClick={() => onSelectLeadForReply?.(lead)}
                            className={`group/reply fl-sweep [--sweep-bg:#10B981] inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-[border-color,color] duration-300 hover:border-emerald-400 hover:text-[#04120C] focus-visible:border-emerald-400 focus-visible:text-[#04120C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                              isReplyQueued
                                ? "border-white/25 bg-white/[0.08] text-white"
                                : "border-white/[0.10] bg-white/[0.03] text-zinc-200"
                            }`}
                          >
                            <MessageSquareIcon className="h-3.5 w-3.5 text-zinc-400 transition-colors duration-300 group-hover/reply:text-[#04120C] group-focus-visible/reply:text-[#04120C]" />
                            <span>
                              {isReplyQueued ? "Selected" : "Draft Reply"}
                            </span>
                          </button>
                        </div>
                      </article>
                    );
                  })}

                  {redactedLeads.map((lead) => (
                    <article
                      key={lead.id}
                      className="flex flex-col gap-2.5 bg-[#0C0C0F] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:px-5"
                    >
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-[#18181B]">
                            <PlatformIcon platform={lead.platform} />
                          </span>
                          <span className="font-mono text-[11.5px] text-zinc-400">
                            {formatLeadMeta(lead)}
                          </span>
                          <span className="text-zinc-700" aria-hidden="true">
                            ·
                          </span>
                          {renderScoreReadout(lead.score, true)}
                          <span className="text-zinc-700" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[11.5px] font-medium text-zinc-400">
                            {lead.intentType}
                          </span>
                          {lead.ranksOnGoogle && (
                            <>
                              <span className="text-zinc-700" aria-hidden="true">
                                ·
                              </span>
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400">
                                <SearchTrendIcon className="h-3 w-3 shrink-0" />
                                <span>Ranks on Google</span>
                              </span>
                            </>
                          )}
                          {lead.geoCandidate && (
                            <>
                              <span className="text-zinc-700" aria-hidden="true">
                                ·
                              </span>
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-300">
                                <span
                                  aria-hidden="true"
                                  className="h-[5px] w-[5px] rounded-full bg-[#10B981]"
                                />
                                <span>AI Citation Fit</span>
                              </span>
                            </>
                          )}
                        </div>

                        <div
                          aria-hidden="true"
                          className="space-y-1.5"
                        >
                          <div className="h-3.5 w-4/5 rounded bg-white/[0.06]" />
                          <div className="h-3 w-3/5 rounded bg-white/[0.04]" />
                        </div>

                        <p className="text-xs text-zinc-500">
                          {lead.redactedTitleHint}
                        </p>
                      </div>

                      <div className="shrink-0">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/[0.08] px-3 py-1 text-[11.5px] font-medium text-amber-300">
                          <LockIcon className="h-3.5 w-3.5 shrink-0" />
                          <span>Locked</span>
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              )}

              {scanData.stats.lockedCount > 0 && (
                <div
                  ref={paywallCardRef}
                  className="border-t border-white/[0.08] bg-[#0B0B0E] px-4 py-6 sm:px-6"
                >
                  <div className="flex flex-col gap-4 rounded-2xl border border-white/[0.12] bg-[#111114] p-5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1.5">
                      <div className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-amber-300">
                        <LockIcon className="h-3.5 w-3.5" />
                        <span>Pro access</span>
                      </div>
                      <h3 className="text-base font-semibold text-white">
                        {scanData.stats.lockedCount} more high-intent buyers found for{" "}
                        {scanData.profile.productName}
                      </h3>
                      <p className="max-w-[540px] text-xs leading-[1.55] text-zinc-400">
                        Unlock every live thread link, unlimited searches, and
                        Reply Studio drafts in all 3 tones.
                      </p>
                      {upgradeBannerVisible && (
                        <p className="text-[11.5px] text-amber-300">
                          Pro checkout unlocks every live thread link immediately.
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={onOpenUpgrade}
                      className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#10B981] px-5 py-2.5 text-xs font-semibold text-[#04120C] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_-4px_rgba(16,185,129,0.40)] transition-[transform,color] duration-300 hover:-translate-y-[1px] hover:text-[#04120C]"
                    >
                      <span>
                        Unlock All {scanData.stats.totalFound} Leads — $29/mo
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {(!scanData.sourcesUsed.serper || selectedReplyLeadId) && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] bg-[#09090C] px-4 py-2.5 sm:px-5">
                  {!scanData.sourcesUsed.serper ? (
                    <span className="text-[11px] text-zinc-400">
                      Showing public community discussions while extended web
                      search is offline.
                    </span>
                  ) : (
                    <span />
                  )}

                  {selectedReplyLeadId && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-[#10B981]"
                      />
                      <span>Drafting in Reply Studio</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {isIdle && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-16 bg-gradient-to-t from-[#09090B] via-[#09090B]/65 to-transparent"
          />
        )}
      </div>
    </section>
  );
}
