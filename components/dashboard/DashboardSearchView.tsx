"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  BookmarkIcon,
  ExternalLinkIcon,
  LockIcon,
  MessageSquareIcon,
  PlatformIcon,
  RadarMonitorIcon,
  RefreshIcon,
  SearchIcon,
  SearchTrendIcon,
  UserSearchIcon,
  XCloseIcon,
} from "@/components/icons/PlatformIcons";
import { SiteFavicon } from "@/components/icons/SiteFavicon";
import { normalizeProductUrl } from "@/components/hero/HeroSection";
import { LeadSortControl } from "@/components/radar/LeadSortControl";
import { MarketSignalBrief } from "@/components/radar/MarketSignalBrief";
import { ShareReportButton } from "@/components/radar/ShareReportButton";
import { StreamingRadarProgress } from "@/components/radar/StreamingRadarProgress";
import type { AlertFrequency } from "@/lib/auth/plan";
import { formatBuyerContext } from "@/lib/radar/author-meta";
import { getDisplayCompetitors } from "@/lib/radar/domain";
import { sanitizeExcludeKeywords } from "@/lib/radar/filters";
import { sortPublicLeads, type LeadSortMode } from "@/lib/radar/sort";
import { canResearchLeadAuthor } from "@/lib/research/handoff";
import {
  ALL_PLATFORMS,
  PLATFORM_DISPLAY_NAMES,
  PLATFORM_SHORT_NAMES,
  type Platform,
  type ProductProfile,
  type ScanResponse,
  type TimeWindow,
  type UnlockedPublicLead,
} from "@/lib/radar/types";

const TIME_WINDOW_OPTIONS: ReadonlyArray<{ id: TimeWindow; label: string }> = [
  { id: "7d", label: "Past 7d" },
  { id: "30d", label: "Past 30d" },
  { id: "evergreen", label: "Evergreen GEO" },
];

const URL_EXAMPLES = [
  { label: "Linear", domain: "linear.app", url: "https://linear.app" },
  { label: "Cal.com", domain: "cal.com", url: "https://cal.com" },
  { label: "PostHog", domain: "posthog.com", url: "https://posthog.com" },
] as const;

const COMPETITOR_EXAMPLES = [
  { label: "Jira", query: "Jira" },
  { label: "Calendly", query: "Calendly" },
  { label: "Intercom", query: "Intercom" },
] as const;

const TELEMETRY_STEPS = [
  "1. Reading page",
  "2. Understanding product",
  "3. Searching discussions",
  "4. Ranking buyer intent",
] as const;

const CADENCE_LABELS: Record<AlertFrequency, string> = {
  instant: "Instant",
  daily: "Daily digest",
  off: "Paused",
};

export type SearchStatus = "idle" | "scanning" | "loaded" | "error";

export interface DashboardScanTrigger {
  mode: "url" | "competitor";
  normalizedUrl?: string;
  host: string;
  competitorQuery?: string;
  customCompetitors?: string[];
  timeWindow?: TimeWindow;
  excludeKeywords?: string[];
  diffAgainstPrevious?: boolean;
  bypassCache?: boolean;
}

interface DashboardSearchViewProps {
  urlInput: string;
  onUrlInputChange: (value: string) => void;
  status: SearchStatus;
  scanStartedAt: number | null;
  scanStage?: "reading" | "profiling" | "searching" | "scoring" | null;
  understoodProfile?: Omit<ProductProfile, "queries"> | null;
  platformCounts?: Partial<Record<Platform, number>>;
  scanData: ScanResponse | null;
  errorMessage: string | null;
  isPro: boolean;
  savedUrls: Set<string>;
  savingLeadId: string | null;
  selectedReplyLeadId: string | null;
  checkoutLoading: boolean;
  savedCount: number;
  repliedCount: number;
  alertFrequency: AlertFrequency;
  hasWebhook: boolean;
  keyboardShortcutsPaused?: boolean;
  dismissedBannerVisible?: boolean;
  isMonitoredTarget?: boolean;
  monitoringBusy?: boolean;
  focusSearchSignal?: number;
  pendingOnboardingSearch?: {
    id: number;
    mode: "url" | "competitor";
    query: string;
  } | null;
  onOnboardingSearchConsumed?: () => void;
  onNavigateTab: (
    tab: "search" | "research" | "monitors" | "pipeline" | "billing"
  ) => void;
  onStartScan: (params: DashboardScanTrigger) => void;
  onRescan: (options?: {
    customCompetitors?: string[];
    excludeKeywords?: string[];
    timeWindow?: TimeWindow;
    diffAgainstPrevious?: boolean;
  }) => void;
  onMonitorTarget?: () => void;
  onSelectLeadForReply: (lead: UnlockedPublicLead) => void;
  onFindContact?: (lead: UnlockedPublicLead) => void;
  onSaveLead: (lead: UnlockedPublicLead) => void;
  onDismissLead?: (lead: UnlockedPublicLead) => void;
  onUndoDismiss?: () => void;
  onUpgradeCheckout: () => void;
}

export function DashboardSearchView({
  urlInput,
  onUrlInputChange,
  status,
  scanStartedAt,
  scanStage = null,
  understoodProfile = null,
  platformCounts = {},
  scanData,
  errorMessage,
  isPro,
  savedUrls,
  savingLeadId,
  selectedReplyLeadId,
  checkoutLoading,
  savedCount,
  repliedCount,
  alertFrequency,
  hasWebhook,
  keyboardShortcutsPaused = false,
  dismissedBannerVisible = false,
  isMonitoredTarget = false,
  monitoringBusy = false,
  focusSearchSignal = 0,
  pendingOnboardingSearch = null,
  onOnboardingSearchConsumed,
  onNavigateTab,
  onStartScan,
  onRescan,
  onMonitorTarget,
  onSelectLeadForReply,
  onFindContact,
  onSaveLead,
  onDismissLead,
  onUndoDismiss,
  onUpgradeCheckout,
}: DashboardSearchViewProps) {
  const [searchMode, setSearchMode] = useState<"url" | "competitor">("url");
  const [timeWindow, setTimeWindow] = useState<TimeWindow>("30d");
  const [competitorInput, setCompetitorInput] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [filterSelection, setFilterSelection] = useState<{
    scanId: string | null;
    filter: "all" | Platform;
  }>({ scanId: null, filter: "all" });
  const [sortSelection, setSortSelection] = useState<{
    scanId: string | null;
    mode: LeadSortMode;
  }>({ scanId: null, mode: "intent" });
  const [activePainState, setActivePainState] = useState<{
    scanId: string | null;
    painId: string | null;
  }>({ scanId: null, painId: null });
  const [focusedLeadState, setFocusedLeadState] = useState<{
    scanId: string | null;
    leadId: string | null;
  }>({ scanId: null, leadId: null });
  const [refineState, setRefineState] = useState<{
    scanId: string | null;
    open: boolean;
    competitors: string[];
    excludeKeywords: string[];
  }>({ scanId: null, open: false, competitors: [], excludeKeywords: [] });
  const [newCompetitorInput, setNewCompetitorInput] = useState("");
  const [newExcludeInput, setNewExcludeInput] = useState("");
  const [nowMs, setNowMs] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const leadRefs = useRef<Record<string, HTMLElement | null>>({});

  const currentScanId = scanData?.scanId ?? null;
  const platformFilter =
    filterSelection.scanId === currentScanId ? filterSelection.filter : "all";
  const sortMode =
    sortSelection.scanId === currentScanId ? sortSelection.mode : "intent";
  const activePainId =
    activePainState.scanId === currentScanId ? activePainState.painId : null;
  const isRefineOpen =
    refineState.scanId === currentScanId && refineState.open;
  const draftCompetitors =
    refineState.scanId === currentScanId
      ? refineState.competitors
      : (scanData?.profile.competitors ?? []);
  const draftExcludeKeywords =
    refineState.scanId === currentScanId
      ? refineState.excludeKeywords
      : (scanData?.excludeKeywords ?? []);
  const effectiveTimeWindow: TimeWindow =
    status === "loaded" && scanData?.timeWindow
      ? scanData.timeWindow
      : timeWindow;

  useEffect(() => {
    if (focusSearchSignal <= 0) return;
    const id = window.requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [focusSearchSignal]);

  const lastOnboardingSearchIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!pendingOnboardingSearch) return;
    if (lastOnboardingSearchIdRef.current === pendingOnboardingSearch.id) {
      return;
    }
    lastOnboardingSearchIdRef.current = pendingOnboardingSearch.id;
    const signal = pendingOnboardingSearch;

    void Promise.resolve().then(() => {
      const trimmed = signal.query.trim();
      if (!trimmed) {
        onOnboardingSearchConsumed?.();
        return;
      }

      if (signal.mode === "competitor") {
        const cleaned = trimmed.replace(/\s+/g, " ");
        setValidationError(null);
        setSearchMode("competitor");
        setCompetitorInput(cleaned);
        const slug =
          cleaned
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "") || "competitor";
        onStartScan({
          mode: "competitor",
          host: slug,
          competitorQuery: cleaned,
          timeWindow,
        });
        onOnboardingSearchConsumed?.();
        return;
      }

      setSearchMode("url");
      onUrlInputChange(trimmed);
      const parsed = normalizeProductUrl(trimmed);
      if (parsed.ok) {
        setValidationError(null);
        onStartScan({
          mode: "url",
          normalizedUrl: parsed.data.normalizedUrl,
          host: parsed.data.host,
          timeWindow,
        });
      } else {
        setValidationError(parsed.message);
      }
      onOnboardingSearchConsumed?.();
    });
  }, [
    onOnboardingSearchConsumed,
    onStartScan,
    onUrlInputChange,
    pendingOnboardingSearch,
    timeWindow,
  ]);

  useEffect(() => {
    if (status !== "scanning" || !scanStartedAt) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => clearInterval(timer);
  }, [status, scanStartedAt]);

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

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (searchMode === "competitor") {
      const cleaned = competitorInput.trim().replace(/\s+/g, " ");
      if (cleaned.length < 2) {
        setValidationError(
          "Enter a competitor or tool name (at least 2 characters)."
        );
        return;
      }
      setValidationError(null);
      const slug =
        cleaned
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "") || "competitor";
      onStartScan({
        mode: "competitor",
        host: slug,
        competitorQuery: cleaned,
        timeWindow,
      });
      return;
    }

    const parsed = normalizeProductUrl(urlInput);
    if (!parsed.ok) {
      setValidationError(parsed.message);
      return;
    }
    setValidationError(null);
    onStartScan({
      mode: "url",
      normalizedUrl: parsed.data.normalizedUrl,
      host: parsed.data.host,
      timeWindow,
    });
  };

  const handleUrlPreset = (domain: string, url: string) => {
    setValidationError(null);
    setSearchMode("url");
    onUrlInputChange(domain);
    const parsed = normalizeProductUrl(url);
    if (parsed.ok) {
      onStartScan({
        mode: "url",
        normalizedUrl: parsed.data.normalizedUrl,
        host: parsed.data.host,
        timeWindow,
      });
    }
  };

  const handleCompetitorPreset = (query: string) => {
    setValidationError(null);
    setSearchMode("competitor");
    setCompetitorInput(query);
    const slug = query
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    onStartScan({
      mode: "competitor",
      host: slug || "competitor",
      competitorQuery: query,
      timeWindow,
    });
  };

  const handleToggleRefine = () => {
    if (!scanData) return;
    if (isRefineOpen) {
      setRefineState({
        scanId: currentScanId,
        open: false,
        competitors: scanData.profile.competitors,
        excludeKeywords: scanData.excludeKeywords ?? [],
      });
      return;
    }
    setRefineState({
      scanId: currentScanId,
      open: true,
      competitors: [...scanData.profile.competitors],
      excludeKeywords: [...(scanData.excludeKeywords ?? [])],
    });
    setNewCompetitorInput("");
    setNewExcludeInput("");
  };

  const handleAddDraftCompetitor = () => {
    const trimmed = newCompetitorInput.trim().replace(/\s+/g, " ").slice(0, 40);
    if (trimmed.length < 2) return;
    const exists = draftCompetitors.some(
      (c) => c.toLowerCase() === trimmed.toLowerCase()
    );
    if (exists || draftCompetitors.length >= 5) {
      setNewCompetitorInput("");
      return;
    }
    setRefineState({
      scanId: currentScanId,
      open: true,
      competitors: [...draftCompetitors, trimmed],
      excludeKeywords: draftExcludeKeywords,
    });
    setNewCompetitorInput("");
  };

  const handleRemoveDraftCompetitor = (target: string) => {
    setRefineState({
      scanId: currentScanId,
      open: true,
      competitors: draftCompetitors.filter((c) => c !== target),
      excludeKeywords: draftExcludeKeywords,
    });
  };

  const handleAddExcludeKeyword = () => {
    const cleaned = sanitizeExcludeKeywords([
      ...draftExcludeKeywords,
      newExcludeInput,
    ]);
    setRefineState({
      scanId: currentScanId,
      open: true,
      competitors: draftCompetitors,
      excludeKeywords: cleaned,
    });
    setNewExcludeInput("");
  };

  const handleRemoveExcludeKeyword = (target: string) => {
    setRefineState({
      scanId: currentScanId,
      open: true,
      competitors: draftCompetitors,
      excludeKeywords: draftExcludeKeywords.filter((k) => k !== target),
    });
  };

  const activePainCluster =
    activePainId && scanData?.marketBrief
      ? (scanData.marketBrief.topPains.find((p) => p.id === activePainId) ??
        null)
      : null;
  const activePainLeadIds = activePainCluster
    ? new Set(activePainCluster.leadIds)
    : null;

  const displayCompetitors = scanData
    ? getDisplayCompetitors(scanData.profile)
    : [];

  const filteredLeads = (scanData?.leads ?? []).filter((lead) => {
    if (platformFilter !== "all" && lead.platform !== platformFilter) {
      return false;
    }
    if (activePainLeadIds && !activePainLeadIds.has(lead.id)) {
      return false;
    }
    return true;
  });
  const sortedLeads = sortPublicLeads(filteredLeads, sortMode);
  const unlockedLeads = sortedLeads.filter(
    (lead): lead is UnlockedPublicLead => !lead.locked
  );
  const redactedLeads = sortedLeads.filter((lead) => lead.locked);

  const focusedLeadId =
    focusedLeadState.scanId === currentScanId &&
    focusedLeadState.leadId &&
    unlockedLeads.some((lead) => lead.id === focusedLeadState.leadId)
      ? focusedLeadState.leadId
      : null;

  useEffect(() => {
    if (status !== "loaded" || keyboardShortcutsPaused) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      const tagName = target?.tagName ?? "";
      if (
        tagName === "INPUT" ||
        tagName === "TEXTAREA" ||
        tagName === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }

      if (event.key === "/") {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      if (unlockedLeads.length === 0) return;

      const currentIdx = focusedLeadId
        ? unlockedLeads.findIndex((lead) => lead.id === focusedLeadId)
        : -1;

      if (event.key === "j" || event.key === "ArrowDown") {
        event.preventDefault();
        const nextIdx =
          currentIdx === -1
            ? 0
            : Math.min(unlockedLeads.length - 1, currentIdx + 1);
        const nextLead = unlockedLeads[nextIdx];
        if (nextLead) {
          setFocusedLeadState({ scanId: currentScanId, leadId: nextLead.id });
          leadRefs.current[nextLead.id]?.scrollIntoView({
            block: "nearest",
            behavior: "smooth",
          });
        }
        return;
      }

      if (event.key === "k" || event.key === "ArrowUp") {
        event.preventDefault();
        const prevIdx =
          currentIdx === -1 ? 0 : Math.max(0, currentIdx - 1);
        const prevLead = unlockedLeads[prevIdx];
        if (prevLead) {
          setFocusedLeadState({ scanId: currentScanId, leadId: prevLead.id });
          leadRefs.current[prevLead.id]?.scrollIntoView({
            block: "nearest",
            behavior: "smooth",
          });
        }
        return;
      }

      const activeLead =
        (focusedLeadId
          ? unlockedLeads.find((lead) => lead.id === focusedLeadId)
          : null) ?? unlockedLeads[0];
      if (!activeLead) return;

      if (event.key === "r") {
        event.preventDefault();
        setFocusedLeadState({ scanId: currentScanId, leadId: activeLead.id });
        onSelectLeadForReply(activeLead);
        return;
      }

      if (event.key === "o") {
        event.preventDefault();
        setFocusedLeadState({ scanId: currentScanId, leadId: activeLead.id });
        window.open(activeLead.url, "_blank", "noopener,noreferrer");
        return;
      }

      if (event.key === "s") {
        event.preventDefault();
        setFocusedLeadState({ scanId: currentScanId, leadId: activeLead.id });
        if (isPro) {
          onSaveLead(activeLead);
        } else {
          onUpgradeCheckout();
        }
        return;
      }

      if (event.key === "d" && onDismissLead) {
        event.preventDefault();
        setFocusedLeadState({ scanId: currentScanId, leadId: activeLead.id });
        onDismissLead(activeLead);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    currentScanId,
    focusedLeadId,
    isPro,
    keyboardShortcutsPaused,
    onDismissLead,
    onSaveLead,
    onSelectLeadForReply,
    onUpgradeCheckout,
    status,
    unlockedLeads,
  ]);

  if (status === "idle") {
    return (
      <div className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-[920px] flex-col justify-center px-5 py-12 sm:px-8 lg:min-h-screen">
        <div className="text-center">
          <div className="fl-rise-in inline-flex max-w-full flex-wrap items-center justify-center gap-2 rounded-full border border-white/[0.09] bg-[#111114]/90 px-3.5 py-1.5 text-[11.5px] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:gap-2.5 sm:text-xs">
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
              className="inline-flex shrink-0 items-center gap-1.5"
              aria-label="All 8 supported communities"
            >
              {ALL_PLATFORMS.map((platform) => (
                <PlatformIcon
                  key={platform}
                  platform={platform}
                  className="h-3.5 w-3.5"
                />
              ))}
            </span>
          </div>

          <h1
            style={{ animationDelay: "70ms" }}
            className="fl-rise-in mx-auto mt-5 max-w-[700px] text-balance bg-gradient-to-b from-white via-white to-zinc-400 bg-clip-text text-[30px] font-semibold leading-[1.1] tracking-[-0.036em] text-transparent sm:text-[40px]"
          >
            Find buyers asking for your product right now.
          </h1>

          <p
            style={{ animationDelay: "130ms" }}
            className="fl-rise-in mx-auto mt-3 max-w-[540px] text-balance text-[14.5px] leading-[1.6] text-zinc-400 sm:text-[15.5px]"
          >
            Scan any product domain or competitor across all 8 communities to
            uncover active buying threads and draft natural replies.
          </p>
        </div>

        <div
          style={{ animationDelay: "190ms" }}
          className="fl-rise-in mx-auto mt-7 w-full max-w-[660px]"
        >
          <div className="mb-3 flex flex-wrap items-center justify-center gap-2">
            <div
              role="tablist"
              aria-label="Search mode"
              className="inline-flex items-center rounded-full border border-white/[0.09] bg-[#111114] p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={searchMode === "url"}
                onClick={() => {
                  setSearchMode("url");
                  setValidationError(null);
                }}
                className={`cursor-pointer rounded-full px-3.5 py-1 text-xs font-medium transition-colors ${
                  searchMode === "url"
                    ? "bg-white/[0.10] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                By URL
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={searchMode === "competitor"}
                onClick={() => {
                  setSearchMode("competitor");
                  setValidationError(null);
                }}
                className={`cursor-pointer rounded-full px-3.5 py-1 text-xs font-medium transition-colors ${
                  searchMode === "competitor"
                    ? "bg-white/[0.10] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                By Competitor
              </button>
            </div>

            <div
              role="tablist"
              aria-label="Time window"
              className="inline-flex items-center rounded-full border border-white/[0.09] bg-[#111114] p-1"
            >
              {TIME_WINDOW_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="tab"
                  aria-selected={timeWindow === option.id}
                  onClick={() => setTimeWindow(option.id)}
                  className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    timeWindow === option.id
                      ? "bg-white/[0.10] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSubmit} noValidate>
            <div className="relative flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#141418] p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_20px_50px_-16px_rgba(0,0,0,0.85)] transition-all focus-within:border-emerald-500/50 focus-within:ring-4 focus-within:ring-emerald-500/[0.10] sm:gap-2 sm:p-2">
              {searchMode === "url" ? (
                <SiteFavicon
                  urlOrDomain={urlInput}
                  className="ml-2.5 h-4 w-4 sm:ml-3"
                />
              ) : (
                <SearchIcon className="ml-2.5 h-4 w-4 shrink-0 text-zinc-400 sm:ml-3" />
              )}

              <label htmlFor="dashboard-url-input" className="sr-only">
                {searchMode === "url" ? "Product URL" : "Competitor or tool"}
              </label>

              <input
                ref={searchInputRef}
                id="dashboard-url-input"
                type="text"
                inputMode={searchMode === "url" ? "url" : "text"}
                spellCheck={false}
                value={searchMode === "url" ? urlInput : competitorInput}
                onChange={(event) => {
                  if (searchMode === "url") {
                    onUrlInputChange(event.target.value);
                  } else {
                    setCompetitorInput(event.target.value);
                  }
                  if (validationError) setValidationError(null);
                }}
                placeholder={
                  searchMode === "url"
                    ? "Paste a product URL (e.g. linear.app)"
                    : "Enter a competitor or tool (e.g. Jira, Calendly, Intercom...)"
                }
                aria-invalid={validationError ? "true" : "false"}
                aria-describedby={
                  validationError ? "dashboard-url-error" : undefined
                }
                className="min-w-0 flex-1 bg-transparent px-1.5 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none sm:px-2 sm:text-[15px]"
              />

              <button
                type="submit"
                className="group/cta fl-sweep [--sweep-bg:#FAFAFA] inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#10B981] px-4 py-2 text-[13px] font-semibold text-[#04120C] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_-4px_rgba(16,185,129,0.40)] transition-[transform,color,box-shadow] duration-300 hover:-translate-y-[1px] hover:text-[#04120C] hover:shadow-[0_8px_28px_-6px_rgba(255,255,255,0.28)] sm:px-5 sm:py-2.5"
              >
                <span>Find Buyers</span>
                <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/cta:translate-x-1" />
              </button>
            </div>

            {validationError && (
              <p
                id="dashboard-url-error"
                role="alert"
                className="mt-2.5 text-center text-xs text-amber-300"
              >
                {validationError}
              </p>
            )}
          </form>

          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
            {searchMode === "url"
              ? URL_EXAMPLES.map((example) => (
                  <button
                    key={example.domain}
                    type="button"
                    onClick={() => handleUrlPreset(example.domain, example.url)}
                    className="group/preset fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-zinc-200 transition-[border-color,color] duration-300 hover:border-white/40 hover:text-[#09090B]"
                  >
                    <SiteFavicon
                      urlOrDomain={example.domain}
                      className="h-3.5 w-3.5"
                    />
                    <span>{example.label}</span>
                    <span className="font-mono text-[11px] text-zinc-500 transition-colors duration-300 group-hover/preset:text-zinc-600">
                      {example.domain}
                    </span>
                    <ArrowUpRightIcon className="h-3 w-3 text-zinc-500 transition-transform duration-300 group-hover/preset:translate-x-0.5 group-hover/preset:-translate-y-0.5 group-hover/preset:text-[#09090B]" />
                  </button>
                ))
              : COMPETITOR_EXAMPLES.map((example) => (
                  <button
                    key={example.query}
                    type="button"
                    onClick={() => handleCompetitorPreset(example.query)}
                    className="group/preset fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-zinc-200 transition-[border-color,color] duration-300 hover:border-white/40 hover:text-[#09090B]"
                  >
                    <SearchIcon className="h-3.5 w-3.5 text-zinc-400 transition-colors duration-300 group-hover/preset:text-[#09090B]" />
                    <span>{example.label}</span>
                    <ArrowUpRightIcon className="h-3 w-3 text-zinc-500 transition-transform duration-300 group-hover/preset:translate-x-0.5 group-hover/preset:-translate-y-0.5 group-hover/preset:text-[#09090B]" />
                  </button>
                ))}
          </div>
        </div>

        <div
          style={{ animationDelay: "260ms" }}
          className="fl-rise-in mt-12 grid grid-cols-1 divide-y divide-white/[0.07] overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0E0E11]/90 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] backdrop-blur-sm md:grid-cols-3 md:divide-x md:divide-y-0"
        >
          <div className="p-5">
            <p className="text-[10.5px] font-medium uppercase tracking-[0.13em] text-zinc-500">
              Communities
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {ALL_PLATFORMS.map((platform) => (
                <span
                  key={platform}
                  title={PLATFORM_DISPLAY_NAMES[platform]}
                  className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-md border border-white/[0.08] bg-[#141418]"
                >
                  <PlatformIcon platform={platform} className="h-3.5 w-3.5" />
                </span>
              ))}
            </div>
            <p className="mt-3 text-xs text-zinc-400">
              8 live sources · direct links
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab("pipeline")}
            className="group/tile flex cursor-pointer flex-col justify-between p-5 text-left transition-colors hover:bg-white/[0.025]"
          >
            <div>
              <p className="text-[10.5px] font-medium uppercase tracking-[0.13em] text-zinc-500">
                Pipeline
              </p>
              <p className="mt-2.5 font-mono text-sm font-medium tabular-nums text-white">
                {savedCount} saved · {repliedCount} replied
              </p>
            </div>
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-zinc-400 transition-colors group-hover/tile:text-white">
              <span>Open Pipeline</span>
              <ArrowRightIcon className="h-3 w-3 transition-transform duration-200 group-hover/tile:translate-x-0.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab("billing")}
            className="group/tile flex cursor-pointer flex-col justify-between p-5 text-left transition-colors hover:bg-white/[0.025]"
          >
            <div>
              <p className="text-[10.5px] font-medium uppercase tracking-[0.13em] text-zinc-500">
                Alerts
              </p>
              <p className="mt-2.5 text-sm font-medium text-white">
                {CADENCE_LABELS[alertFrequency]} cadence
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">
                {hasWebhook
                  ? "Webhook connected"
                  : "Connect Slack or Discord"}
              </p>
            </div>
            <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-zinc-400 transition-colors group-hover/tile:text-white">
              <span>Configure</span>
              <ArrowRightIcon className="h-3 w-3 transition-transform duration-200 group-hover/tile:translate-x-0.5" />
            </span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
      <div className="sticky top-0 z-20 border-b border-white/[0.07] bg-[#09090B]/90 px-5 py-3 backdrop-blur-xl sm:px-7">
        <div className="mx-auto max-w-[1040px]">
          <form
            onSubmit={handleSubmit}
            noValidate
            className="flex flex-wrap items-center gap-2.5 sm:flex-nowrap sm:gap-3"
          >
            <div
              role="tablist"
              aria-label="Search mode"
              className="inline-flex shrink-0 items-center rounded-full border border-white/[0.09] bg-[#111114] p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={searchMode === "url"}
                onClick={() => {
                  setSearchMode("url");
                  setValidationError(null);
                }}
                className={`cursor-pointer rounded-full px-3 py-1 text-[11.5px] font-medium transition-colors ${
                  searchMode === "url"
                    ? "bg-white/[0.10] text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                URL
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={searchMode === "competitor"}
                onClick={() => {
                  setSearchMode("competitor");
                  setValidationError(null);
                }}
                className={`cursor-pointer rounded-full px-3 py-1 text-[11.5px] font-medium transition-colors ${
                  searchMode === "competitor"
                    ? "bg-white/[0.10] text-white"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Competitor
              </button>
            </div>

            <div
              role="tablist"
              aria-label="Time window"
              className="inline-flex shrink-0 items-center rounded-full border border-white/[0.09] bg-[#111114] p-0.5"
            >
              {TIME_WINDOW_OPTIONS.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  role="tab"
                  aria-selected={effectiveTimeWindow === option.id}
                  onClick={() => {
                    setTimeWindow(option.id);
                    if (status === "loaded" && scanData) {
                      onRescan({
                        customCompetitors: scanData.profile.competitors,
                        excludeKeywords: scanData.excludeKeywords,
                        timeWindow: option.id,
                        diffAgainstPrevious: false,
                      });
                    }
                  }}
                  className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    effectiveTimeWindow === option.id
                      ? "bg-white/[0.10] text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div className="flex w-full min-w-0 items-center gap-2 rounded-full border border-white/[0.14] bg-[#141418] p-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition-colors focus-within:border-emerald-500/50 sm:w-auto sm:flex-1">
              {searchMode === "url" ? (
                <SiteFavicon urlOrDomain={urlInput} className="ml-2.5 h-4 w-4" />
              ) : (
                <SearchIcon className="ml-2.5 h-4 w-4 shrink-0 text-zinc-400" />
              )}
              <label htmlFor="dashboard-url-input" className="sr-only">
                {searchMode === "url" ? "Product URL" : "Competitor or tool"}
              </label>
              <input
                ref={searchInputRef}
                id="dashboard-url-input"
                type="text"
                inputMode={searchMode === "url" ? "url" : "text"}
                spellCheck={false}
                value={searchMode === "url" ? urlInput : competitorInput}
                onChange={(event) => {
                  if (searchMode === "url") {
                    onUrlInputChange(event.target.value);
                  } else {
                    setCompetitorInput(event.target.value);
                  }
                  if (validationError) setValidationError(null);
                }}
                placeholder={
                  searchMode === "url"
                    ? "Paste a product URL (e.g. linear.app)"
                    : "Enter a competitor or tool (e.g. Jira, Calendly, Intercom...)"
                }
                className="min-w-0 flex-1 bg-transparent px-1.5 py-1.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={status === "scanning"}
                className="group/btn fl-sweep [--sweep-bg:#FAFAFA] inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#10B981] px-4 py-1.5 text-xs font-semibold text-[#04120C] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_-4px_rgba(16,185,129,0.40)] transition-[transform,color] duration-300 hover:text-[#04120C] disabled:opacity-60"
              >
                <span>Find Buyers</span>
                <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/btn:translate-x-0.5" />
              </button>
            </div>
          </form>

          {validationError && (
            <p role="alert" className="mt-2 text-xs text-amber-300">
              {validationError}
            </p>
          )}
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1040px] px-5 py-6 sm:px-7">
        <div className="relative rounded-[22px] border border-white/[0.08] bg-white/[0.025] p-1.5 backdrop-blur-sm sm:p-2">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/50 to-transparent"
          />

          <div className="relative overflow-hidden rounded-[16px] border border-white/[0.09] bg-[#0E0E11]">
            {status === "scanning" && (
              <>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[2px] overflow-hidden"
                >
                  <div className="animate-scan-sweep h-full w-1/3 bg-gradient-to-r from-transparent via-[#10B981] to-transparent" />
                </div>
                <StreamingRadarProgress
                  steps={TELEMETRY_STEPS}
                  activeStepIndex={activeStepIndex}
                  elapsedMs={elapsedMs}
                  understoodProfile={understoodProfile}
                  platformCounts={platformCounts}
                  horizontalPaddingClass="px-4 sm:px-6"
                />
              </>
            )}

            {status === "error" && (
              <div className="mx-auto max-w-lg px-4 py-14 text-center sm:px-6">
                <p className="text-sm font-medium text-white">
                  {errorMessage ?? "Unable to complete live search right now."}
                </p>
                <p className="mt-1.5 text-xs text-zinc-400">
                  Check the product URL or competitor name and try searching again.
                </p>
                <div className="mt-5 flex justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onRescan({ diffAgainstPrevious: true })}
                    className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center rounded-full bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#04120C] hover:text-[#04120C]"
                  >
                    <span>Retry Search</span>
                  </button>
                </div>
              </div>
            )}

            {status === "loaded" && scanData && (
              <div>
                <div className="border-b border-white/[0.06] bg-[#0B0B0E] px-4 py-4 sm:px-6">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h1 className="text-sm font-semibold text-white">
                          {scanData.profile.productName}
                        </h1>
                        <span className="text-xs text-zinc-500">
                          {scanData.profile.category}
                        </span>
                        {displayCompetitors.length > 0 && (
                          <span className="text-xs text-zinc-500">
                            · Comparing:{" "}
                            <span className="text-zinc-300">
                              {displayCompetitors.join(", ")}
                            </span>
                          </span>
                        )}
                        {typeof scanData.stats.newSinceLastScanCount ===
                          "number" && (
                          <span className="text-xs text-zinc-400">
                            ·{" "}
                            <span className="font-medium text-zinc-200">
                              {scanData.stats.newSinceLastScanCount > 0
                                ? `+${scanData.stats.newSinceLastScanCount} new since last scan`
                                : "0 new since last scan"}
                            </span>
                          </span>
                        )}
                      </div>
                      <p className="line-clamp-2 max-w-[560px] text-xs leading-[1.5] text-zinc-400">
                        {scanData.profile.oneLiner}
                      </p>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <ShareReportButton
                        scanId={scanData.scanId}
                        host={scanData.profile.host}
                        className="py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleToggleRefine}
                        className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                          isRefineOpen
                            ? "border-white/25 bg-white/[0.09] text-white"
                            : "border-white/[0.10] bg-white/[0.03] text-zinc-300 hover:border-white/25 hover:text-white"
                        }`}
                      >
                        Refine target
                      </button>
                      <button
                        type="button"
                        onClick={() => onRescan({ diffAgainstPrevious: true })}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.10] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                      >
                        <RefreshIcon className="h-3 w-3" />
                        <span>Refresh &amp; Find New</span>
                      </button>
                      {onMonitorTarget && (
                        <button
                          type="button"
                          disabled={monitoringBusy}
                          onClick={onMonitorTarget}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-55 ${
                            isMonitoredTarget
                              ? "border-white/25 bg-white/[0.08] text-white"
                              : "border-white/[0.10] bg-white/[0.03] text-zinc-300 hover:border-white/25 hover:text-white"
                          }`}
                        >
                          <RadarMonitorIcon
                            className={`h-3 w-3 ${isMonitoredTarget ? "text-[#10B981]" : ""}`}
                          />
                          <span>
                            {monitoringBusy
                              ? "Saving..."
                              : isMonitoredTarget
                                ? "Monitoring"
                                : "Monitor target"}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5">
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
                      ).map((tab) => {
                        const count =
                          tab.id === "all"
                            ? scanData.stats.totalFound
                            : (scanData.stats.byPlatform[tab.id] ?? 0);
                        const isActive = platformFilter === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            onClick={() =>
                              setFilterSelection({
                                scanId: currentScanId,
                                filter: tab.id,
                              })
                            }
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                              isActive
                                ? "border-white/25 bg-white/[0.10] text-white"
                                : "border-white/[0.10] bg-white/[0.03] text-zinc-300 hover:border-white/25 hover:text-white"
                            }`}
                          >
                            {tab.id !== "all" && (
                              <PlatformIcon
                                platform={tab.id}
                                className="h-3 w-3 shrink-0"
                              />
                            )}
                            <span>{tab.label}</span>
                            <span className="font-mono text-[10.5px] tabular-nums text-zinc-400">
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

                  {effectiveTimeWindow === "7d" &&
                    (() => {
                      const activePlatforms = ALL_PLATFORMS.filter(
                        (p) => (scanData.stats.byPlatform[p] ?? 0) > 0
                      );
                      if (activePlatforms.length !== 1) return null;
                      const onlyPlatform =
                        PLATFORM_DISPLAY_NAMES[activePlatforms[0]];
                      return (
                        <div className="mt-2.5 flex items-center gap-1.5 text-[12px] text-zinc-400">
                          <span>
                            Only {onlyPlatform} matched in the past 7 days
                          </span>
                          <span aria-hidden="true" className="text-zinc-600">
                            ·
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setTimeWindow("30d");
                              onRescan({
                                timeWindow: "30d",
                                excludeKeywords: draftExcludeKeywords,
                                diffAgainstPrevious: false,
                              });
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 font-medium text-zinc-200 underline decoration-white/25 underline-offset-2 transition-colors hover:text-white hover:decoration-white/60"
                          >
                            <span>
                              Switch to Past 30d for X, LinkedIn &amp; more
                            </span>
                            <ArrowRightIcon className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })()}
                </div>

                {isRefineOpen && (
                  <div className="flex flex-col gap-3.5 border-b border-white/[0.06] bg-[#0D0D10] px-4 py-4 sm:px-6">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="mr-1 text-[11px] font-medium text-zinc-500">
                            Competitors
                          </span>
                          {draftCompetitors.map((comp) => (
                            <span
                              key={comp}
                              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.10] bg-[#141418] px-2.5 py-1 text-xs text-zinc-200"
                            >
                              <span>{comp}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveDraftCompetitor(comp)}
                                aria-label={`Remove ${comp}`}
                                className="cursor-pointer text-zinc-500 transition-colors hover:text-white"
                              >
                                <XCloseIcon className="h-3 w-3" />
                              </button>
                            </span>
                          ))}

                          {draftCompetitors.length < 5 && (
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="text"
                                maxLength={40}
                                value={newCompetitorInput}
                                onChange={(event) =>
                                  setNewCompetitorInput(event.target.value)
                                }
                                onKeyDown={(event) => {
                                  if (event.key === "Enter") {
                                    event.preventDefault();
                                    handleAddDraftCompetitor();
                                  }
                                }}
                                placeholder="Add competitor..."
                                aria-label="Add competitor"
                                className="w-36 rounded-md border border-white/[0.10] bg-[#09090B] px-2.5 py-1 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-white/25 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={handleAddDraftCompetitor}
                                className="cursor-pointer rounded-md border border-white/[0.10] bg-white/[0.04] px-2 py-1 text-[11.5px] font-medium text-zinc-300 transition-colors hover:text-white"
                              >
                                Add
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="mr-1 text-[11px] font-medium text-zinc-500">
                            Exclude words
                          </span>
                          {draftExcludeKeywords.map((word) => (
                            <span
                              key={word}
                              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.10] bg-[#141418] px-2.5 py-1 text-xs text-zinc-200"
                            >
                              <span>-{word}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveExcludeKeyword(word)}
                                aria-label={`Remove excluded keyword ${word}`}
                                className="cursor-pointer text-zinc-500 transition-colors hover:text-white"
                              >
                                <XCloseIcon className="h-3 w-3" />
                              </button>
                            </span>
                          ))}

                          {draftExcludeKeywords.length < 10 && (
                            <div className="inline-flex items-center gap-1.5">
                              <input
                                type="text"
                                maxLength={32}
                                value={newExcludeInput}
                                onChange={(event) =>
                                  setNewExcludeInput(event.target.value)
                                }
                                onKeyDown={(event) => {
                                  if (event.key === "Enter") {
                                    event.preventDefault();
                                    handleAddExcludeKeyword();
                                  }
                                }}
                                placeholder="e.g. jobs, hiring..."
                                aria-label="Exclude keyword"
                                className="w-36 rounded-md border border-white/[0.10] bg-[#09090B] px-2.5 py-1 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-white/25 focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={handleAddExcludeKeyword}
                                className="cursor-pointer rounded-md border border-white/[0.10] bg-white/[0.04] px-2 py-1 text-[11.5px] font-medium text-zinc-300 transition-colors hover:text-white"
                              >
                                Exclude
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={
                          draftCompetitors.length === 0 &&
                          scanData.profile.scanMode === "competitor"
                        }
                        onClick={() => {
                          setRefineState((prev) => ({ ...prev, open: false }));
                          onRescan({
                            customCompetitors: draftCompetitors,
                            excludeKeywords: draftExcludeKeywords,
                            timeWindow: effectiveTimeWindow,
                            diffAgainstPrevious: true,
                          });
                        }}
                        className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#10B981] px-4 py-1.5 text-xs font-semibold text-[#04120C] transition-colors hover:text-[#04120C] disabled:opacity-45"
                      >
                        <span>Re-scan</span>
                      </button>
                    </div>
                  </div>
                )}

                {dismissedBannerVisible && (
                  <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] bg-[#0B0B0E] px-4 py-2 text-xs text-zinc-400 sm:px-6">
                    <span>Thread dismissed from future searches.</span>
                    {onUndoDismiss && (
                      <button
                        type="button"
                        onClick={onUndoDismiss}
                        className="cursor-pointer font-medium text-zinc-200 underline underline-offset-2 transition-colors hover:text-white"
                      >
                        Undo
                      </button>
                    )}
                  </div>
                )}

                {scanData.marketBrief &&
                  (scanData.marketBrief.topPains.length > 0 ||
                    scanData.marketBrief.switchingCatalyst) && (
                    <div className="border-b border-white/[0.06] bg-[#0B0B0E]/80 px-4 py-3 sm:px-6">
                      <MarketSignalBrief
                        brief={scanData.marketBrief}
                        activePainId={activePainId}
                        onSelectPainId={(painId) =>
                          setActivePainState({ scanId: currentScanId, painId })
                        }
                      />
                    </div>
                  )}

                {filteredLeads.length === 0 ? (
                  (scanData.stats.totalFound ?? 0) === 0 ? (
                    <div className="px-4 py-12 text-center sm:px-6">
                      <p className="mx-auto max-w-md text-xs leading-relaxed text-zinc-300">
                        No high-intent threads matched within{" "}
                        {effectiveTimeWindow === "30d"
                          ? "Past 30d"
                          : effectiveTimeWindow === "7d"
                            ? "Past 7d"
                            : "Evergreen GEO"}
                        . Try switching to Evergreen GEO or clicking Refine
                        target.
                      </p>
                      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                        {effectiveTimeWindow !== "evergreen" && (
                          <button
                            type="button"
                            onClick={() => {
                              setTimeWindow("evergreen");
                              onRescan({
                                customCompetitors: scanData.profile.competitors,
                                excludeKeywords: scanData.excludeKeywords,
                                timeWindow: "evergreen",
                                diffAgainstPrevious: false,
                              });
                            }}
                            className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#10B981] px-4 py-1.5 text-xs font-semibold text-[#04120C] hover:text-[#04120C]"
                          >
                            <span>Re-run with Evergreen GEO</span>
                            <ArrowRightIcon className="h-3 w-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleToggleRefine}
                          className="inline-flex cursor-pointer items-center rounded-full border border-white/[0.12] bg-white/[0.03] px-4 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
                        >
                          <span>Refine target</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="px-4 py-12 text-center sm:px-6">
                      <p className="text-xs text-zinc-400">
                        No matching threads found for this filter.
                      </p>
                    </div>
                  )
                ) : (
                  <div className="divide-y divide-white/[0.06]">
                    {unlockedLeads.map((lead) => {
                      const isSaved = savedUrls.has(lead.url);
                      const isSaving = savingLeadId === lead.id;
                      const isSelected = selectedReplyLeadId === lead.id;
                      const isFocused = focusedLeadId === lead.id;
                      return (
                        <article
                          key={lead.id}
                          ref={(node) => {
                            leadRefs.current[lead.id] = node;
                          }}
                          onMouseEnter={() =>
                            setFocusedLeadState({
                              scanId: currentScanId,
                              leadId: lead.id,
                            })
                          }
                          className={`relative flex flex-col gap-3 px-4 py-4 transition-colors before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-[2px] before:bg-[#10B981] before:transition-opacity before:duration-200 sm:flex-row sm:items-start sm:justify-between sm:gap-5 sm:px-6 ${
                            isFocused
                              ? "bg-white/[0.03] before:opacity-100"
                              : "before:opacity-0 hover:bg-white/[0.025] hover:before:opacity-100"
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-[#18181B]">
                                <PlatformIcon platform={lead.platform} />
                              </span>
                              <span className="font-mono text-[11.5px] text-zinc-400">
                                {lead.community} · {lead.postedAt}
                              </span>
                              {(() => {
                                const buyerContext = formatBuyerContext(lead, {
                                  includeAuthor: true,
                                  maxHeadlineChars: 44,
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
                                    <span className="max-w-[280px] truncate text-[11.5px] text-zinc-500">
                                      {buyerContext}
                                    </span>
                                  </>
                                );
                              })()}
                              <span className="text-zinc-700" aria-hidden="true">
                                ·
                              </span>
                              <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] font-medium tabular-nums text-zinc-200">
                                <span
                                  aria-hidden="true"
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    lead.score >= 8.5
                                      ? "bg-[#10B981]"
                                      : "bg-amber-400"
                                  }`}
                                />
                                <span>{lead.score.toFixed(1)}</span>
                              </span>
                              <span className="text-zinc-700" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-[11.5px] font-medium text-zinc-400">
                                {lead.intentType}
                              </span>
                              {lead.buyerStage && (
                                <>
                                  <span
                                    className="text-zinc-700"
                                    aria-hidden="true"
                                  >
                                    ·
                                  </span>
                                  <span className="text-[11.5px] text-zinc-500">
                                    {lead.buyerStage}
                                  </span>
                                </>
                              )}
                              {lead.isNew && (
                                <>
                                  <span
                                    className="text-zinc-700"
                                    aria-hidden="true"
                                  >
                                    ·
                                  </span>
                                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-200">
                                    <span
                                      aria-hidden="true"
                                      className="h-[5px] w-[5px] rounded-full bg-[#10B981]"
                                    />
                                    <span>New</span>
                                  </span>
                                </>
                              )}
                              {lead.ranksOnGoogle && (
                                <>
                                  <span
                                    className="text-zinc-700"
                                    aria-hidden="true"
                                  >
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
                                  <span
                                    className="text-zinc-700"
                                    aria-hidden="true"
                                  >
                                    ·
                                  </span>
                                  <span className="text-[11px] font-medium text-zinc-300">
                                    AI Citation Fit
                                  </span>
                                </>
                              )}
                            </div>

                            <h2 className="text-[14px] font-medium leading-[1.45] text-white">
                              {lead.title}
                            </h2>

                            {lead.supportingQuote &&
                            lead.supportingQuote.toLowerCase() !==
                              lead.title.toLowerCase() ? (
                              <blockquote className="border-l-2 border-white/[0.12] pl-3 text-[12.5px] leading-[1.5] text-zinc-300">
                                &ldquo;{lead.supportingQuote}&rdquo;
                              </blockquote>
                            ) : (
                              <p className="line-clamp-2 text-[13px] leading-[1.55] text-zinc-400">
                                {lead.snippet}
                              </p>
                            )}

                            <p className="text-xs leading-[1.5] text-zinc-500">
                              <span className="text-zinc-400">
                                Why they&apos;re buying:{" "}
                              </span>
                              {lead.matchReason}
                            </p>
                          </div>

                          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:pt-1">
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() =>
                                isPro ? onSaveLead(lead) : onUpgradeCheckout()
                              }
                              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${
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
                                {isSaving
                                  ? "Saving..."
                                  : isSaved
                                    ? "Saved"
                                    : "Save"}
                              </span>
                            </button>

                            <a
                              href={lead.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                            >
                              <span>Open Thread</span>
                              <ExternalLinkIcon className="h-3.5 w-3.5" />
                            </a>

                            {onFindContact && canResearchLeadAuthor(lead) && (
                              <button
                                type="button"
                                onClick={() => onFindContact(lead)}
                                title="Research this person's email and profiles"
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                              >
                                <UserSearchIcon className="h-3.5 w-3.5 text-zinc-400" />
                                <span>Find Contact</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => onSelectLeadForReply(lead)}
                              className={`group/reply fl-sweep [--sweep-bg:#10B981] inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-[border-color,color] duration-300 hover:border-emerald-400 hover:text-[#04120C] ${
                                isSelected
                                  ? "border-white/25 bg-white/[0.08] text-white"
                                  : "border-white/[0.10] bg-white/[0.03] text-zinc-200"
                              }`}
                            >
                              <MessageSquareIcon className="h-3.5 w-3.5 text-zinc-400 transition-colors duration-300 group-hover/reply:text-[#04120C]" />
                              <span>
                                {isSelected ? "Selected" : "Draft Reply"}
                              </span>
                            </button>

                            {onDismissLead && (
                              <button
                                type="button"
                                onClick={() => onDismissLead(lead)}
                                title="Dismiss thread (d)"
                                aria-label="Dismiss thread"
                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/[0.08] bg-transparent px-2.5 py-1.5 text-xs text-zinc-400 transition-colors hover:border-white/20 hover:text-zinc-200"
                              >
                                <XCloseIcon className="h-3.5 w-3.5" />
                                <span>Dismiss</span>
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}

                    {redactedLeads.map((lead) => (
                      <article
                        key={lead.id}
                        className="flex flex-col gap-2.5 bg-[#0B0B0E] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:px-6"
                      >
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-[#18181B]">
                              <PlatformIcon platform={lead.platform} />
                            </span>
                            <span className="font-mono text-[11.5px] text-zinc-400">
                              {lead.community} · {lead.postedAt}
                            </span>
                            <span className="text-zinc-700" aria-hidden="true">
                              ·
                            </span>
                            <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] font-medium tabular-nums text-zinc-200">
                              <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 rounded-full bg-amber-400"
                              />
                              <span>{lead.score.toFixed(1)}</span>
                            </span>
                            <span className="text-zinc-700" aria-hidden="true">
                              ·
                            </span>
                            <span className="text-[11.5px] font-medium text-zinc-400">
                              {lead.intentType}
                            </span>
                            {lead.isNew && (
                              <>
                                <span
                                  className="text-zinc-700"
                                  aria-hidden="true"
                                >
                                  ·
                                </span>
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-200">
                                  <span
                                    aria-hidden="true"
                                    className="h-[5px] w-[5px] rounded-full bg-[#10B981]"
                                  />
                                  <span>New</span>
                                </span>
                              </>
                            )}
                            {lead.ranksOnGoogle && (
                              <>
                                <span
                                  className="text-zinc-700"
                                  aria-hidden="true"
                                >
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
                                <span
                                  className="text-zinc-700"
                                  aria-hidden="true"
                                >
                                  ·
                                </span>
                                <span className="text-[11px] font-medium text-zinc-300">
                                  AI Citation Fit
                                </span>
                              </>
                            )}
                          </div>

                          <div aria-hidden="true" className="space-y-1.5">
                            <div className="h-3.5 w-4/5 rounded bg-white/[0.06]" />
                            <div className="h-3 w-3/5 rounded bg-white/[0.04]" />
                          </div>

                          <p className="text-xs text-zinc-500">
                            {lead.redactedTitleHint}
                          </p>
                        </div>

                        <span className="inline-flex shrink-0 items-center gap-1.5 text-[11.5px] font-medium text-amber-300">
                          <LockIcon className="h-3.5 w-3.5" />
                          <span>Locked</span>
                        </span>
                      </article>
                    ))}
                  </div>
                )}

                {scanData.stats.lockedCount > 0 && (
                  <div className="border-t border-white/[0.08] bg-[#0B0B0E] px-4 py-6 sm:px-6">
                    <div className="flex flex-col gap-4 rounded-xl border border-white/[0.10] bg-[#111114] p-5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-1">
                        <p className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-amber-300">
                          <LockIcon className="h-3.5 w-3.5" />
                          <span>Pro access</span>
                        </p>
                        <p className="text-sm font-semibold text-white">
                          {scanData.stats.lockedCount} more high-intent threads
                          found for {scanData.profile.productName}
                        </p>
                        <p className="text-xs text-zinc-400">
                          Unlock every thread link, unlimited Reply Studio
                          drafts, and your saved pipeline.
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={checkoutLoading}
                        onClick={onUpgradeCheckout}
                        className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#10B981] px-5 py-2.5 text-xs font-semibold text-[#04120C] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_-4px_rgba(16,185,129,0.40)] transition-colors hover:text-[#04120C] disabled:opacity-60"
                      >
                        <span>
                          {checkoutLoading
                            ? "Redirecting..."
                            : `Unlock all ${scanData.stats.totalFound} live threads — $29/mo`}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
                {unlockedLeads.length > 0 && (
                  <div className="hidden items-center justify-between border-t border-white/[0.06] bg-[#0B0B0E] px-5 py-2.5 font-mono text-[11px] text-zinc-500 lg:flex">
                    <div className="flex items-center gap-4">
                      <span className="inline-flex items-center gap-1.5">
                        <kbd className="rounded border border-white/[0.12] bg-[#141418] px-1.5 py-0.5 text-[10px] text-zinc-300">
                          j/k
                        </kbd>
                        <span>navigate</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <kbd className="rounded border border-white/[0.12] bg-[#141418] px-1.5 py-0.5 text-[10px] text-zinc-300">
                          r
                        </kbd>
                        <span>draft</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <kbd className="rounded border border-white/[0.12] bg-[#141418] px-1.5 py-0.5 text-[10px] text-zinc-300">
                          o
                        </kbd>
                        <span>open</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <kbd className="rounded border border-white/[0.12] bg-[#141418] px-1.5 py-0.5 text-[10px] text-zinc-300">
                          s
                        </kbd>
                        <span>save</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <kbd className="rounded border border-white/[0.12] bg-[#141418] px-1.5 py-0.5 text-[10px] text-zinc-300">
                          d
                        </kbd>
                        <span>dismiss</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <kbd className="rounded border border-white/[0.12] bg-[#141418] px-1.5 py-0.5 text-[10px] text-zinc-300">
                          /
                        </kbd>
                        <span>search</span>
                      </span>
                    </div>
                    <span>{unlockedLeads.length} unlocked</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
