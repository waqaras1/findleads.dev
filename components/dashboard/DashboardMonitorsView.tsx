"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import {
  ArrowRightIcon,
  BookmarkIcon,
  CheckIcon,
  ExternalLinkIcon,
  HackerNewsIcon,
  LockIcon,
  MessageSquareIcon,
  PauseIcon,
  PlatformIcon,
  PlayIcon,
  RadarMonitorIcon,
  RedditIcon,
  RefreshIcon,
  SearchIcon,
  SearchTrendIcon,
  TrashIcon,
  UserSearchIcon,
  XCloseIcon,
} from "@/components/icons/PlatformIcons";
import { SiteFavicon } from "@/components/icons/SiteFavicon";
import { normalizeProductUrl } from "@/components/hero/HeroSection";
import { canResearchLeadAuthor } from "@/lib/research/handoff";
import {
  PLATFORM_DISPLAY_NAMES,
  type MonitorHitRecord,
  type MonitorRecord,
  type MonitorRunSummary,
  type TimeWindow,
  type UnlockedPublicLead,
} from "@/lib/radar/types";

const EXAMPLE_MONITOR_HITS = [
  {
    id: "example-monitor-1",
    community: "r/SaaS",
    postedAt: "18m ago",
    score: 9.6,
    intentType: "Competitor Switch",
    title: "Moving 15 engineers off Jira — what stayed lightweight?",
    icon: "reddit" as const,
  },
  {
    id: "example-monitor-2",
    community: "Ask HN",
    postedAt: "1h ago",
    score: 9.1,
    intentType: "Tool Request",
    title: "Ask HN: Best issue tracker with keyboard-first workflows?",
    icon: "hn" as const,
  },
] as const;

const WINDOW_LABELS: Record<TimeWindow, string> = {
  "7d": "Past 7d",
  "30d": "Past 30d",
  evergreen: "Evergreen GEO",
};

function formatRelativeTime(iso: string | null): string {
  if (!iso) return "Never checked";
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "Checked recently";
  const diffMins = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

export interface CreateMonitorPayload {
  mode: "url" | "competitor";
  target: string;
  productName?: string;
  timeWindow: TimeWindow;
  minScore: number;
}

interface DashboardMonitorsViewProps {
  monitors: MonitorRecord[];
  hits: MonitorHitRecord[];
  isPro: boolean;
  checkoutLoading: boolean;
  savedUrls: Set<string>;
  savingLeadId: string | null;
  onCreateMonitor: (
    payload: CreateMonitorPayload
  ) => Promise<{ ok: boolean; error?: string }>;
  onToggleMonitorActive: (id: string, active: boolean) => Promise<void>;
  onRunMonitorNow: (
    id: string
  ) => Promise<{ ok: boolean; summary?: MonitorRunSummary; error?: string }>;
  onDeleteMonitor: (id: string) => Promise<void>;
  onMarkHitsRead: (hitIds?: string[]) => Promise<void>;
  onDraftReply: (lead: UnlockedPublicLead) => void;
  onFindContact?: (lead: UnlockedPublicLead) => void;
  onSaveLead: (lead: UnlockedPublicLead) => void;
  onUpgradeCheckout: () => void;
}

function hitToUnlockedLead(hit: MonitorHitRecord): UnlockedPublicLead {
  return {
    id: `hit-${hit.id}`,
    platform: hit.platform,
    community: hit.community,
    postedAt: formatRelativeTime(hit.discoveredAt),
    postedTimestamp: Date.parse(hit.discoveredAt) || null,
    score: hit.score,
    fitScore: hit.score,
    urgencyScore: hit.score,
    ranksOnGoogle: hit.ranksOnGoogle,
    intentType: hit.intentType,
    buyerStage: hit.buyerStage ?? undefined,
    isNew: !hit.isRead,
    locked: false,
    author: null,
    title: hit.title,
    snippet: hit.snippet,
    url: hit.url,
    matchReason: `Matched recurring monitor (${hit.intentType.toLowerCase()}).`,
    replyAngle: hit.replyAngle ?? null,
    supportingQuote: hit.supportingQuote ?? null,
    geoCandidate: hit.geoCandidate,
    geoReason: null,
  };
}

export function DashboardMonitorsView({
  monitors,
  hits,
  isPro,
  checkoutLoading,
  savedUrls,
  savingLeadId,
  onCreateMonitor,
  onToggleMonitorActive,
  onRunMonitorNow,
  onDeleteMonitor,
  onMarkHitsRead,
  onDraftReply,
  onFindContact,
  onSaveLead,
  onUpgradeCheckout,
}: DashboardMonitorsViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [mode, setMode] = useState<"url" | "competitor">("url");
  const [targetInput, setTargetInput] = useState("");
  const [timeWindow, setTimeWindow] = useState<TimeWindow>("7d");
  const [minScore, setMinScore] = useState<number>(7.5);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [runningId, setRunningId] = useState<string | null>(null);
  const [runFeedbackById, setRunFeedbackById] = useState<
    Record<string, { text: string; isError?: boolean }>
  >({});
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [inboxFilter, setInboxFilter] = useState<"unread" | "all">("unread");
  const [markingRead, setMarkingRead] = useState(false);

  const unreadHits = hits.filter((hit) => !hit.isRead);
  const visibleHits = inboxFilter === "unread" ? unreadHits : hits;

  const handleCreateSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isPro || creating) return;
    setFormError(null);

    let finalTarget = targetInput.trim();
    if (mode === "url") {
      const parsed = normalizeProductUrl(finalTarget);
      if (!parsed.ok) {
        setFormError(parsed.message);
        return;
      }
      finalTarget = parsed.data.normalizedUrl;
    } else if (finalTarget.length < 2) {
      setFormError("Enter a competitor or tool name (at least 2 characters).");
      return;
    }

    setCreating(true);
    const result = await onCreateMonitor({
      mode,
      target: finalTarget,
      timeWindow,
      minScore,
    });
    setCreating(false);

    if (!result.ok) {
      setFormError(result.error ?? "Unable to create monitor.");
      return;
    }

    setTargetInput("");
    setFormOpen(false);
  };

  const handleRunNow = async (monitorId: string) => {
    if (runningId) return;
    setRunningId(monitorId);
    setRunFeedbackById((prev) => {
      const next = { ...prev };
      delete next[monitorId];
      return next;
    });

    const result = await onRunMonitorNow(monitorId);
    setRunningId(null);

    if (!result.ok || !result.summary) {
      setRunFeedbackById((prev) => ({
        ...prev,
        [monitorId]: {
          text: result.error ?? "Check failed",
          isError: true,
        },
      }));
      return;
    }

    const { newHitsCount, scannedTotal } = result.summary;
    setRunFeedbackById((prev) => ({
      ...prev,
      [monitorId]: {
        text:
          newHitsCount > 0
            ? `+${newHitsCount} new`
            : `Checked ${scannedTotal} · 0 new`,
      },
    }));
  };

  const handleToggleActive = async (monitor: MonitorRecord) => {
    if (togglingId) return;
    setTogglingId(monitor.id);
    try {
      await onToggleMonitorActive(monitor.id, !monitor.active);
    } finally {
      setTogglingId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (markingRead || unreadHits.length === 0) return;
    setMarkingRead(true);
    try {
      await onMarkHitsRead();
    } finally {
      setMarkingRead(false);
    }
  };

  const showShowcase = !isPro || (monitors.length === 0 && !formOpen);

  return (
    <div className="mx-auto w-full max-w-[1080px] px-5 py-7 sm:px-8 sm:py-9">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="fl-heading-group text-[26px] font-semibold tracking-[-0.03em] sm:text-[30px]">
            <span className="fl-silver-text">Monitors</span>
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Run recurring background scans and collect fresh high-intent threads
            automatically.
          </p>
        </div>

        {isPro && (
          <button
            type="button"
            onClick={() => {
              setFormOpen((prev) => !prev);
              setFormError(null);
            }}
            className="fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-[#04120C] transition-[transform,color] duration-300 hover:text-[#04120C]"
          >
            <span>{formOpen ? "Close" : "New Monitor"}</span>
          </button>
        )}
      </div>

      {isPro && formOpen && (
        <form
          onSubmit={handleCreateSubmit}
          noValidate
          className="relative mt-6 rounded-[22px] border border-white/[0.08] bg-white/[0.025] p-1.5 backdrop-blur-sm sm:p-2"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/50 to-transparent"
          />
          <div className="rounded-[16px] border border-white/[0.09] bg-[#0E0E11] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Create background monitor
                </h2>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Checks all 8 communities daily and alerts you only on fresh
                  matches.
                </p>
              </div>

              <div
                role="tablist"
                aria-label="Monitor target type"
                className="inline-flex items-center rounded-full border border-white/[0.09] bg-[#09090B] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "url"}
                  onClick={() => {
                    setMode("url");
                    setFormError(null);
                  }}
                  className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    mode === "url"
                      ? "bg-white/[0.10] text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Product URL
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "competitor"}
                  onClick={() => {
                    setMode("competitor");
                    setFormError(null);
                  }}
                  className={`cursor-pointer rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    mode === "competitor"
                      ? "bg-white/[0.10] text-white"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  Competitor
                </button>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-6">
                <label
                  htmlFor="monitor-target-input"
                  className="mb-1.5 block text-[11.5px] font-medium text-zinc-400"
                >
                  {mode === "url" ? "Product URL" : "Competitor name"}
                </label>
                <input
                  id="monitor-target-input"
                  type="text"
                  value={targetInput}
                  onChange={(event) => {
                    setTargetInput(event.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder={
                    mode === "url" ? "https://linear.app" : "Calendly"
                  }
                  className="w-full rounded-xl border border-white/[0.10] bg-[#09090B] px-3.5 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500/50 focus:outline-none"
                />
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="monitor-window-select"
                  className="mb-1.5 block text-[11.5px] font-medium text-zinc-400"
                >
                  Window
                </label>
                <select
                  id="monitor-window-select"
                  value={timeWindow}
                  onChange={(event) =>
                    setTimeWindow(event.target.value as TimeWindow)
                  }
                  className="w-full rounded-xl border border-white/[0.10] bg-[#09090B] px-3 py-2 text-xs text-zinc-200 focus:border-emerald-500/50 focus:outline-none"
                >
                  <option value="7d">Past 7d</option>
                  <option value="30d">Past 30d</option>
                  <option value="evergreen">Evergreen GEO</option>
                </select>
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="monitor-min-score"
                  className="mb-1.5 block text-[11.5px] font-medium text-zinc-400"
                >
                  Alert threshold
                </label>
                <select
                  id="monitor-min-score"
                  value={String(minScore)}
                  onChange={(event) =>
                    setMinScore(Number(event.target.value))
                  }
                  className="w-full rounded-xl border border-white/[0.10] bg-[#09090B] px-3 py-2 text-xs text-zinc-200 focus:border-emerald-500/50 focus:outline-none"
                >
                  <option value="7">7.0+ intent</option>
                  <option value="7.5">7.5+ intent</option>
                  <option value="8.5">8.5+ high-intent</option>
                </select>
              </div>
            </div>

            {formError && (
              <p role="alert" className="mt-2.5 text-xs text-amber-300">
                {formError}
              </p>
            )}

            <div className="mt-4 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="cursor-pointer rounded-full border border-white/[0.10] bg-transparent px-4 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating}
                className="fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold text-[#04120C] transition-colors hover:text-[#04120C] disabled:opacity-60"
              >
                <span>{creating ? "Creating..." : "Start Monitor"}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {showShowcase ? (
        <div className="relative mt-6 rounded-[22px] border border-white/[0.08] bg-white/[0.025] p-1.5 backdrop-blur-sm sm:p-2">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/50 to-transparent"
          />

          <div className="grid grid-cols-1 overflow-hidden rounded-[16px] border border-white/[0.09] bg-[#0E0E11] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] lg:grid-cols-12">
            <div className="flex flex-col justify-between border-b border-white/[0.07] p-6 sm:p-8 lg:col-span-6 lg:border-r lg:border-b-0">
              <div>
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/[0.10] bg-[#141418] text-zinc-200">
                  {isPro ? (
                    <RadarMonitorIcon className="h-4.5 w-4.5 text-[#10B981]" />
                  ) : (
                    <LockIcon className="h-4 w-4 text-amber-300" />
                  )}
                </div>

                <h2 className="mt-5 text-lg font-semibold tracking-[-0.02em] text-white sm:text-xl">
                  {isPro
                    ? "No background monitors active yet"
                    : "Always-on buyer monitoring"}
                </h2>

                <p className="mt-2 max-w-md text-[13px] leading-[1.6] text-zinc-400">
                  Watch your product URL or top competitors automatically. New
                  high-intent threads appear right in your inbox and deliver via
                  Slack, Discord, or email digest.
                </p>

                <ul className="mt-5 space-y-2 text-xs text-zinc-300">
                  <li className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]" />
                    <span>Up to 5 recurring monitors across all 8 communities</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]" />
                    <span>Deduplicated match inbox — never see the same post twice</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]" />
                    <span>Automated email digests and team webhook alerts</span>
                  </li>
                </ul>
              </div>

              <div className="mt-7">
                {isPro ? (
                  <button
                    type="button"
                    onClick={() => setFormOpen(true)}
                    className="fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold text-[#04120C] transition-[transform,color] duration-300 hover:text-[#04120C]"
                  >
                    <span>Create first monitor</span>
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={checkoutLoading}
                    onClick={onUpgradeCheckout}
                    className="fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold text-[#04120C] transition-[transform,color] duration-300 hover:text-[#04120C] disabled:opacity-60"
                  >
                    <span>
                      {checkoutLoading
                        ? "Redirecting..."
                        : "Unlock Monitors — $29/mo"}
                    </span>
                    <ArrowRightIcon className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="relative flex flex-col justify-center overflow-hidden bg-[#0B0B0E] p-6 sm:p-8 lg:col-span-6">
              <div className="mb-3 flex items-center justify-between text-[11px] font-medium text-zinc-500">
                <span>Example monitor inbox</span>
                <span className="font-mono text-zinc-400">
                  linear.app · Checked 2h ago · +2 new
                </span>
              </div>

              <div className="space-y-3">
                {EXAMPLE_MONITOR_HITS.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-white/[0.08] bg-[#111114]/95 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                      <div className="flex items-center gap-2">
                        {item.icon === "reddit" ? (
                          <RedditIcon className="h-3.5 w-3.5" />
                        ) : (
                          <HackerNewsIcon className="h-3.5 w-3.5" />
                        )}
                        <span className="text-zinc-300">{item.community}</span>
                        <span className="text-zinc-600">·</span>
                        <span className="text-zinc-500">{item.postedAt}</span>
                      </div>
                      <span className="inline-flex items-center gap-1.5 text-zinc-200">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                        <span>{item.score.toFixed(1)}</span>
                      </span>
                    </div>
                    <p className="mt-2 text-[13px] font-medium text-white">
                      {item.title}
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-500">
                      {item.intentType}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          <section
            aria-label="Active background monitors"
            className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0E0E11] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
          >
            <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#0B0B0E] px-5 py-3">
              <h2 className="text-xs font-medium text-zinc-300">
                Active Monitors ({monitors.filter((m) => m.active).length}/5)
              </h2>
              <span className="text-[11px] text-zinc-500">
                Daily checks run automatically
              </span>
            </div>

            <div className="divide-y divide-white/[0.06]">
              {monitors.map((monitor) => {
                const isRunning = runningId === monitor.id;
                const feedback = runFeedbackById[monitor.id];
                const isToggling = togglingId === monitor.id;

                return (
                  <div
                    key={monitor.id}
                    className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {monitor.mode === "url" ? (
                          <SiteFavicon
                            urlOrDomain={monitor.host}
                            className="h-4 w-4 shrink-0"
                          />
                        ) : (
                          <SearchIcon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                        )}
                        <span className="text-sm font-medium text-white">
                          {monitor.productName}
                        </span>
                        <span className="truncate font-mono text-[11.5px] text-zinc-500">
                          {monitor.host}
                        </span>
                        <span className="text-zinc-700" aria-hidden="true">
                          ·
                        </span>
                        <span
                          className={`inline-flex items-center gap-1.5 text-[11.5px] font-medium ${
                            monitor.active ? "text-zinc-300" : "text-zinc-500"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              monitor.active ? "bg-[#10B981]" : "bg-zinc-600"
                            }`}
                          />
                          <span>{monitor.active ? "Active" : "Paused"}</span>
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-zinc-400">
                        <span className="inline-flex items-center gap-1">
                          {monitor.platforms.slice(0, 5).map((p) => (
                            <PlatformIcon
                              key={p}
                              platform={p}
                              className="h-3 w-3"
                            />
                          ))}
                          {monitor.platforms.length > 5 && (
                            <span className="font-mono text-[10.5px] text-zinc-500">
                              +{monitor.platforms.length - 5}
                            </span>
                          )}
                        </span>
                        <span className="text-zinc-700" aria-hidden="true">
                          ·
                        </span>
                        <span>{WINDOW_LABELS[monitor.timeWindow]}</span>
                        <span className="text-zinc-700" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-mono tabular-nums">
                          {monitor.minScore.toFixed(1)}+
                        </span>
                        <span className="text-zinc-700" aria-hidden="true">
                          ·
                        </span>
                        <span>{formatRelativeTime(monitor.lastRunAt)}</span>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      {feedback && (
                        <span
                          className={`text-[11.5px] font-medium ${
                            feedback.isError
                              ? "text-amber-300"
                              : "text-zinc-300"
                          }`}
                        >
                          {feedback.text}
                        </span>
                      )}

                      <button
                        type="button"
                        disabled={isToggling}
                        onClick={() => void handleToggleActive(monitor)}
                        aria-label={
                          monitor.active ? "Pause monitor" : "Resume monitor"
                        }
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.10] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white disabled:opacity-50"
                      >
                        {monitor.active ? (
                          <>
                            <PauseIcon className="h-3 w-3" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <PlayIcon className="h-3 w-3" />
                            <span>Resume</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isRunning || !monitor.active}
                        onClick={() => void handleRunNow(monitor.id)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <RefreshIcon
                          className={`h-3 w-3 ${isRunning ? "animate-spin" : ""}`}
                        />
                        <span>{isRunning ? "Checking..." : "Run Now"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void onDeleteMonitor(monitor.id)}
                        aria-label={`Delete ${monitor.productName} monitor`}
                        className="inline-flex cursor-pointer items-center rounded-full border border-white/[0.08] p-1.5 text-zinc-500 transition-colors hover:border-white/20 hover:text-zinc-200"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section
            aria-label="Monitor match inbox"
            className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0E0E11] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] bg-[#0B0B0E] px-5 py-3">
              <div className="flex items-center gap-2">
                <h2 className="text-xs font-medium text-zinc-300">
                  Fresh Buyer Matches
                </h2>
                <div
                  role="tablist"
                  aria-label="Filter monitor matches"
                  className="inline-flex items-center rounded-full border border-white/[0.08] bg-[#09090B] p-0.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={inboxFilter === "unread"}
                    onClick={() => setInboxFilter("unread")}
                    className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                      inboxFilter === "unread"
                        ? "bg-white/[0.10] text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    Unread ({unreadHits.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={inboxFilter === "all"}
                    onClick={() => setInboxFilter("all")}
                    className={`cursor-pointer rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                      inboxFilter === "all"
                        ? "bg-white/[0.10] text-white"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    All ({hits.length})
                  </button>
                </div>
              </div>

              {unreadHits.length > 0 && (
                <button
                  type="button"
                  disabled={markingRead}
                  onClick={() => void handleMarkAllRead()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.10] bg-white/[0.03] px-3 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white disabled:opacity-50"
                >
                  <CheckIcon className="h-3 w-3 text-[#10B981]" />
                  <span>{markingRead ? "Updating..." : "Mark all read"}</span>
                </button>
              )}
            </div>

            {visibleHits.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-medium text-white">
                  {inboxFilter === "unread"
                    ? "All caught up on buyer matches"
                    : "No matches recorded yet"}
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Click Run Now on any active monitor above or wait for the next
                  daily check.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {visibleHits.map((hit) => {
                  const unlockedLead = hitToUnlockedLead(hit);
                  const isSaved = savedUrls.has(hit.url);
                  const isSaving = savingLeadId === unlockedLead.id;

                  return (
                    <article
                      key={hit.id}
                      className="flex flex-col gap-4 px-5 py-4 transition-colors hover:bg-white/[0.015] sm:flex-row sm:items-start sm:justify-between"
                    >
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
                          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-[#18181B]">
                            <PlatformIcon platform={hit.platform} />
                          </span>
                          <span className="font-mono text-zinc-400">
                            {PLATFORM_DISPLAY_NAMES[hit.platform]} ·{" "}
                            {hit.community} ·{" "}
                            {formatRelativeTime(hit.discoveredAt)}
                          </span>
                          <span className="text-zinc-700" aria-hidden="true">
                            ·
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-mono font-medium tabular-nums text-zinc-200">
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                hit.score >= 8.5
                                  ? "bg-[#10B981]"
                                  : "bg-amber-400"
                              }`}
                            />
                            <span>{hit.score.toFixed(1)}</span>
                          </span>
                          <span className="text-zinc-700" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-medium text-zinc-400">
                            {hit.intentType}
                          </span>
                          {!hit.isRead && (
                            <>
                              <span
                                className="text-zinc-700"
                                aria-hidden="true"
                              >
                                ·
                              </span>
                              <span className="font-medium text-zinc-200">
                                New
                              </span>
                            </>
                          )}
                          {hit.ranksOnGoogle && (
                            <>
                              <span
                                className="text-zinc-700"
                                aria-hidden="true"
                              >
                                ·
                              </span>
                              <span className="inline-flex items-center gap-1 text-zinc-400">
                                <SearchTrendIcon className="h-3 w-3 shrink-0" />
                                <span>Ranks on Google</span>
                              </span>
                            </>
                          )}
                          {hit.geoCandidate && (
                            <>
                              <span
                                className="text-zinc-700"
                                aria-hidden="true"
                              >
                                ·
                              </span>
                              <span className="text-zinc-300">
                                AI Citation Fit
                              </span>
                            </>
                          )}
                        </div>

                        <h3 className="text-[14px] font-medium leading-[1.45] text-white">
                          {hit.title}
                        </h3>

                        <p className="line-clamp-2 text-[13px] leading-[1.55] text-zinc-400">
                          {hit.snippet}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:pt-1">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => onSaveLead(unlockedLead)}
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
                          <span>{isSaved ? "Saved" : "Save"}</span>
                        </button>

                        <a
                          href={hit.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => {
                            if (!hit.isRead) void onMarkHitsRead([hit.id]);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                        >
                          <span>Open Thread</span>
                          <ExternalLinkIcon className="h-3.5 w-3.5" />
                        </a>

                        {onFindContact && canResearchLeadAuthor(unlockedLead) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!hit.isRead) void onMarkHitsRead([hit.id]);
                              onFindContact(unlockedLead);
                            }}
                            title="Research this person's email and profiles"
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                          >
                            <UserSearchIcon className="h-3.5 w-3.5 text-zinc-400" />
                            <span>Find Contact</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            if (!hit.isRead) void onMarkHitsRead([hit.id]);
                            onDraftReply(unlockedLead);
                          }}
                          className="group/reply fl-sweep [--sweep-bg:#10B981] inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-[border-color,color] duration-300 hover:border-emerald-400 hover:text-[#04120C]"
                        >
                          <MessageSquareIcon className="h-3.5 w-3.5 text-zinc-400 transition-colors duration-300 group-hover/reply:text-[#04120C]" />
                          <span>Draft Reply</span>
                        </button>

                        {!hit.isRead && (
                          <button
                            type="button"
                            onClick={() => void onMarkHitsRead([hit.id])}
                            title="Mark read"
                            aria-label="Mark match read"
                            className="inline-flex cursor-pointer items-center rounded-lg border border-white/[0.08] p-1.5 text-zinc-500 transition-colors hover:border-white/20 hover:text-zinc-200"
                          >
                            <XCloseIcon className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
