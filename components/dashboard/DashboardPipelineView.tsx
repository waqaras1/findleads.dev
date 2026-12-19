"use client";

import { useState } from "react";
import {
  ArrowRightIcon,
  ExternalLinkIcon,
  HackerNewsIcon,
  LockIcon,
  MessageSquareIcon,
  PlatformIcon,
  RedditIcon,
  SearchIcon,
  TrashIcon,
  UserSearchIcon,
} from "@/components/icons/PlatformIcons";
import { calculateSafeReplyRatio } from "@/lib/radar/brand-voice";
import { buildPipelineCsv } from "@/lib/radar/csv";
import { canResearchLeadAuthor } from "@/lib/research/handoff";
import {
  ALL_PLATFORMS,
  PLATFORM_SHORT_NAMES,
  type Platform,
  type PipelineStatus,
  type SavedLead,
  type UnlockedPublicLead,
} from "@/lib/radar/types";

const STAGE_OPTIONS: readonly { id: PipelineStatus; label: string }[] = [
  { id: "new", label: "New" },
  { id: "replied", label: "Replied" },
  { id: "won", label: "Won" },
];

const METRIC_CELLS: ReadonlyArray<{
  id: "all" | PipelineStatus;
  label: string;
}> = [
  { id: "all", label: "All Saved" },
  { id: "new", label: "01 New" },
  { id: "replied", label: "02 Replied" },
  { id: "won", label: "03 Won" },
];

const EXAMPLE_PREVIEW_CARDS = [
  {
    id: "example-reddit",
    community: "r/SaaS",
    score: "9.6",
    title: "Looking for a Calendly alternative for team routing...",
    note: "Sent helpful peer reply · awaiting DM",
    activeStage: "replied" as PipelineStatus,
    icon: "reddit" as const,
  },
  {
    id: "example-hn",
    community: "Ask HN",
    score: "9.2",
    title: "What lightweight issue tracker are teams moving to from Jira?",
    note: "Founder demo booked for Thu",
    activeStage: "won" as PipelineStatus,
    icon: "hn" as const,
  },
] as const;

interface DashboardPipelineViewProps {
  leads: SavedLead[];
  isPro: boolean;
  checkoutLoading: boolean;
  onUpdateStatus: (id: string, nextStatus: PipelineStatus) => Promise<void>;
  onUpdateNotes: (id: string, notes: string | null) => Promise<boolean>;
  onDeleteLead: (id: string) => Promise<void>;
  onDraftReply: (lead: UnlockedPublicLead) => void;
  onFindContact?: (lead: SavedLead) => void;
  onNavigateToSearch: () => void;
  onUpgradeCheckout: () => void;
}

export function DashboardPipelineView({
  leads,
  isPro,
  checkoutLoading,
  onUpdateStatus,
  onUpdateNotes,
  onDeleteLead,
  onDraftReply,
  onFindContact,
  onNavigateToSearch,
  onUpgradeCheckout,
}: DashboardPipelineViewProps) {
  const [statusFilter, setStatusFilter] = useState<"all" | PipelineStatus>(
    "all"
  );
  const [platformFilter, setPlatformFilter] = useState<"all" | Platform>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [savedNoteNoticeId, setSavedNoteNoticeId] = useState<string | null>(
    null
  );

  const counts = {
    all: leads.length,
    new: leads.filter((lead) => lead.status === "new").length,
    replied: leads.filter((lead) => lead.status === "replied").length,
    won: leads.filter((lead) => lead.status === "won").length,
  };
  const replyRatio = calculateSafeReplyRatio(leads);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleLeads = leads.filter((lead) => {
    if (statusFilter !== "all" && lead.status !== statusFilter) return false;
    if (platformFilter !== "all" && lead.platform !== platformFilter) return false;
    if (normalizedQuery) {
      const hay =
        `${lead.title} ${lead.community} ${lead.notes ?? ""} ${lead.lastReplyDraft ?? ""}`.toLowerCase();
      if (!hay.includes(normalizedQuery)) return false;
    }
    return true;
  });

  const presentPlatforms = ALL_PLATFORMS.filter((platform) =>
    leads.some((lead) => lead.platform === platform)
  );

  const handleStatusChange = async (id: string, nextStatus: PipelineStatus) => {
    setBusyId(id);
    try {
      await onUpdateStatus(id, nextStatus);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await onDeleteLead(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveNote = async (leadId: string) => {
    const raw = noteDrafts[leadId] ?? "";
    const trimmed = raw.trim().slice(0, 600);
    setSavingNoteId(leadId);
    try {
      const ok = await onUpdateNotes(leadId, trimmed || null);
      if (ok) {
        setEditingNoteId(null);
        setSavedNoteNoticeId(leadId);
        window.setTimeout(() => {
          setSavedNoteNoticeId((prev) => (prev === leadId ? null : prev));
        }, 2000);
      }
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleExportCsv = () => {
    const targetLeads = visibleLeads.length > 0 ? visibleLeads : leads;
    if (targetLeads.length === 0) return;

    const csv = buildPipelineCsv(targetLeads);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const today = new Date().toISOString().slice(0, 10);

    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `findleads-pipeline-${today}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto w-full max-w-[1080px] px-5 py-7 sm:px-8 sm:py-9">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="fl-heading-group text-[26px] font-semibold tracking-[-0.03em] sm:text-[30px]">
            <span className="fl-silver-text">Pipeline</span>
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs text-zinc-400">
            <p>
              Track high-intent conversations from discovery through closed
              deal.
            </p>
            {isPro && replyRatio.totalReplied >= 3 && (
              <>
                <span className="text-zinc-700" aria-hidden="true">
                  ·
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 ${
                    replyRatio.status === "watch"
                      ? "text-amber-300"
                      : "text-zinc-300"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      replyRatio.status === "watch"
                        ? "bg-amber-400"
                        : "bg-[#10B981]"
                    }`}
                  />
                  <span>
                    {replyRatio.status === "watch"
                      ? `${replyRatio.valuePercent}% value-only — Mix in a value-only reply to protect account trust`
                      : `${replyRatio.valuePercent}% value-only · Healthy ratio`}
                  </span>
                </span>
              </>
            )}
          </div>
        </div>

        {isPro && leads.length > 0 && (
          <button
            type="button"
            onClick={handleExportCsv}
            className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.04] px-4 py-1.5 text-xs font-medium text-zinc-200 transition-[border-color,color] duration-300 hover:border-white/70 hover:text-[#09090B]"
          >
            <span>Export CSV</span>
          </button>
        )}
      </div>

      <div
        role="tablist"
        aria-label="Filter pipeline by status"
        className="mt-6 grid grid-cols-2 overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0E0E11]/95 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] sm:grid-cols-4 [&>*:nth-child(odd)]:border-r [&>*:nth-child(odd)]:border-white/[0.07] sm:[&>*:not(:last-child)]:border-r sm:[&>*:not(:last-child)]:border-white/[0.07] [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(-n+2)]:border-white/[0.07] sm:[&>*:nth-child(-n+2)]:border-b-0"
      >
        {METRIC_CELLS.map((cell) => {
          const isSelected = statusFilter === cell.id;
          return (
            <button
              key={cell.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setStatusFilter(cell.id)}
              className={`relative flex cursor-pointer flex-col items-start justify-between px-5 py-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500/50 ${
                isSelected
                  ? "bg-white/[0.03] before:absolute before:inset-x-0 before:top-0 before:h-[2px] before:bg-[#10B981]"
                  : "hover:bg-white/[0.02]"
              }`}
            >
              <span
                className={`text-[11px] font-medium uppercase tracking-[0.1em] ${
                  isSelected ? "text-zinc-300" : "text-zinc-500"
                }`}
              >
                {cell.label}
              </span>
              <span className="mt-2 font-mono text-2xl font-semibold tabular-nums tracking-[-0.02em] text-white">
                {counts[cell.id]}
              </span>
            </button>
          );
        })}
      </div>

      {!isPro || leads.length === 0 ? (
        <div className="relative mt-6 rounded-[22px] border border-white/[0.08] bg-white/[0.025] p-1.5 backdrop-blur-sm sm:p-2">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/50 to-transparent"
          />

          <div className="grid grid-cols-1 overflow-hidden rounded-[16px] border border-white/[0.09] bg-[#0E0E11] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] lg:grid-cols-12">
            <div className="flex flex-col justify-between border-b border-white/[0.07] p-7 sm:p-9 lg:col-span-6 lg:border-r lg:border-b-0">
              <div>
                {!isPro ? (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
                    <LockIcon className="h-3.5 w-3.5" />
                    <span>Pro workspace</span>
                  </p>
                ) : (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full bg-[#10B981]"
                    />
                    <span>Ready to track</span>
                  </p>
                )}

                <h2 className="fl-heading-group mt-3 pb-0.5 text-xl font-semibold tracking-[-0.025em] sm:text-2xl">
                  <span className="fl-silver-text">
                    {!isPro
                      ? "Save threads and close buyers without spreadsheets."
                      : "Bookmark your first buyer thread."}
                  </span>
                </h2>

                <p className="mt-2.5 max-w-md text-[13.5px] leading-relaxed text-zinc-400">
                  {!isPro
                    ? "Bookmark high-intent conversations from any search, store replies and follow-up notes, export CSVs, and move deals from New to Won."
                    : "Save promising conversations from Live Search or mark copied replies in Reply Studio to track every follow-up here."}
                </p>

                <div className="mt-6">
                  {!isPro ? (
                    <button
                      type="button"
                      disabled={checkoutLoading}
                      onClick={onUpgradeCheckout}
                      className="fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center justify-center rounded-full px-5 py-2.5 text-xs font-semibold text-[#04120C] transition-colors hover:text-[#04120C] disabled:opacity-60"
                    >
                      <span>
                        {checkoutLoading
                          ? "Redirecting..."
                          : "Upgrade to Pro — $29/mo"}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onNavigateToSearch}
                      className="group/go fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-semibold text-[#04120C] transition-colors hover:text-[#04120C]"
                    >
                      <span>Open Live Search</span>
                      <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-200 group-hover/go:translate-x-0.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-3.5 gap-y-2 border-t border-white/[0.06] pt-5 text-[11.5px] text-zinc-400">
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-mono text-zinc-500">01</span>
                  <span className="font-medium text-zinc-200">Bookmark</span>
                </span>
                <ArrowRightIcon className="h-3 w-3 text-zinc-600" />
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-mono text-zinc-500">02</span>
                  <span className="font-medium text-zinc-200">
                    Draft &amp; Note
                  </span>
                </span>
                <ArrowRightIcon className="h-3 w-3 text-zinc-600" />
                <span className="inline-flex items-center gap-1.5">
                  <span className="font-mono text-zinc-500">03</span>
                  <span className="font-medium text-zinc-200">Won</span>
                </span>
              </div>
            </div>

            <div className="relative overflow-hidden bg-[#0B0B0E] p-6 sm:p-8 lg:col-span-6">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-[0.14]"
                style={{
                  backgroundImage:
                    "radial-gradient(rgba(255, 255, 255, 0.35) 1px, transparent 1px)",
                  backgroundSize: "20px 20px",
                  maskImage:
                    "radial-gradient(ellipse 85% 75% at 50% 45%, #000 20%, transparent 90%)",
                  WebkitMaskImage:
                    "radial-gradient(ellipse 85% 75% at 50% 45%, #000 20%, transparent 90%)",
                }}
              />

              <div className="relative z-10 flex items-center justify-between text-[11px] text-zinc-500">
                <span>Example pipeline view</span>
                <span className="font-mono">3 stages</span>
              </div>

              <div className="relative z-10 mt-4 space-y-3">
                {EXAMPLE_PREVIEW_CARDS.map((card) => (
                  <div
                    key={card.id}
                    className="rounded-xl border border-white/[0.08] bg-[#111114] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-mono text-[11px] text-zinc-400">
                        {card.icon === "reddit" ? (
                          <RedditIcon className="h-3.5 w-3.5" />
                        ) : (
                          <HackerNewsIcon className="h-3.5 w-3.5" />
                        )}
                        <span className="text-zinc-300">{card.community}</span>
                        <span className="text-zinc-600">·</span>
                        <span className="inline-flex items-center gap-1 text-zinc-200">
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 rounded-full bg-[#10B981]"
                          />
                          <span>{card.score}</span>
                        </span>
                      </div>

                      <div
                        aria-hidden="true"
                        className="inline-flex items-center rounded-md border border-white/[0.07] bg-[#09090B] p-0.5 text-[10.5px]"
                      >
                        {STAGE_OPTIONS.map((stage) => {
                          const isCurrent = card.activeStage === stage.id;
                          return (
                            <span
                              key={stage.id}
                              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 ${
                                isCurrent
                                  ? "bg-white/[0.11] font-medium text-white"
                                  : "text-zinc-500"
                              }`}
                            >
                              {isCurrent && stage.id === "won" && (
                                <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                              )}
                              <span>{stage.label}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    <p className="mt-2 text-[13px] font-medium leading-snug text-white">
                      {card.title}
                    </p>

                    <p className="mt-1.5 text-[11.5px] text-zinc-400">
                      <span className="text-zinc-500">Note:</span> {card.note}
                    </p>
                  </div>
                ))}
              </div>

              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#0B0B0E] to-transparent"
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="relative mt-6 rounded-[22px] border border-white/[0.08] bg-white/[0.025] p-1.5 backdrop-blur-sm sm:p-2">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/45 to-transparent"
          />

          <div className="overflow-hidden rounded-[16px] border border-white/[0.09] bg-[#0E0E11] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
            <div className="flex flex-col gap-3 border-b border-white/[0.07] bg-[#0B0B0E] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="relative flex flex-1 items-center sm:max-w-xs">
                <SearchIcon className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-zinc-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Filter saved threads or notes..."
                  aria-label="Filter saved threads"
                  className="w-full rounded-lg border border-white/[0.10] bg-[#09090B] py-1.5 pr-3 pl-8.5 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-white/25 focus:outline-none"
                />
              </div>

              {presentPlatforms.length > 0 && (
                <div
                  role="group"
                  aria-label="Filter pipeline by platform"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  <button
                    type="button"
                    onClick={() => setPlatformFilter("all")}
                    className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      platformFilter === "all"
                        ? "border-white/25 bg-white/[0.10] text-white"
                        : "border-white/[0.08] bg-white/[0.02] text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    All
                  </button>
                  {presentPlatforms.map((platform) => (
                    <button
                      key={platform}
                      type="button"
                      onClick={() => setPlatformFilter(platform)}
                      aria-label={`Filter by ${PLATFORM_SHORT_NAMES[platform]}`}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        platformFilter === platform
                          ? "border-white/25 bg-white/[0.10] text-white"
                          : "border-white/[0.08] bg-white/[0.02] text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      <PlatformIcon platform={platform} className="h-3 w-3" />
                      <span>{PLATFORM_SHORT_NAMES[platform]}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {visibleLeads.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <p className="text-sm font-medium text-white">
                  No threads match these filters
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Clear your search query or choose another stage or platform.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {visibleLeads.map((lead) => {
                  const isBusy = busyId === lead.id;
                  const isEditingNote = editingNoteId === lead.id;
                  const isSavingNote = savingNoteId === lead.id;
                  const noteDraftValue =
                    noteDrafts[lead.id] ?? lead.notes ?? "";

                  return (
                    <article key={lead.id} className="px-4 py-4 sm:px-5">
                      <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-[#18181B]">
                              <PlatformIcon platform={lead.platform} />
                            </span>
                            <span className="font-mono text-[11.5px] text-zinc-400">
                              {lead.community}
                            </span>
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
                            {lead.contactEmail && (
                              <>
                                <span
                                  className="text-zinc-700"
                                  aria-hidden="true"
                                >
                                  ·
                                </span>
                                <span className="font-mono text-[11px] text-zinc-300">
                                  {lead.contactEmail}
                                </span>
                              </>
                            )}
                            {savedNoteNoticeId === lead.id && (
                              <>
                                <span
                                  className="text-zinc-700"
                                  aria-hidden="true"
                                >
                                  ·
                                </span>
                                <span className="text-[11px] font-medium text-[#10B981]">
                                  Note saved
                                </span>
                              </>
                            )}
                          </div>

                          <h2 className="text-sm font-medium leading-[1.45] text-white">
                            {lead.title}
                          </h2>

                          {(lead.lastReplyDraft || lead.snippet) && (
                            <p className="line-clamp-1 text-xs text-zinc-400">
                              {lead.lastReplyDraft
                                ? `Reply draft: ${lead.lastReplyDraft}`
                                : lead.snippet}
                            </p>
                          )}

                          {!isEditingNote && lead.notes && (
                            <p className="text-xs text-zinc-300">
                              <span className="text-zinc-500">Note: </span>
                              {lead.notes}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <div
                            role="group"
                            aria-label={`Pipeline stage for ${lead.title}`}
                            className="inline-flex rounded-lg border border-white/[0.08] bg-[#09090B] p-0.5"
                          >
                            {STAGE_OPTIONS.map((stage) => {
                              const isStageActive = lead.status === stage.id;
                              return (
                                <button
                                  key={stage.id}
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    handleStatusChange(lead.id, stage.id)
                                  }
                                  className={`cursor-pointer rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors disabled:opacity-60 ${
                                    isStageActive
                                      ? "bg-white/[0.12] text-white"
                                      : "text-zinc-400 hover:text-zinc-200"
                                  }`}
                                >
                                  {stage.label}
                                </button>
                              );
                            })}
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              if (isEditingNote) {
                                setEditingNoteId(null);
                              } else {
                                setNoteDrafts((prev) => ({
                                  ...prev,
                                  [lead.id]: lead.notes ?? "",
                                }));
                                setEditingNoteId(lead.id);
                              }
                            }}
                            className="inline-flex cursor-pointer items-center rounded-lg border border-white/[0.10] bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                          >
                            {isEditingNote
                              ? "Cancel"
                              : lead.notes
                                ? "Edit note"
                                : "Add note"}
                          </button>

                          <a
                            href={lead.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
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
                            onClick={() =>
                              onDraftReply({
                                id: lead.leadId,
                                platform: lead.platform,
                                community: lead.community,
                                postedAt: "Saved",
                                score: lead.score,
                                fitScore: lead.score,
                                urgencyScore: lead.score,
                                ranksOnGoogle: false,
                                intentType: lead.intentType,
                                locked: false,
                                author: null,
                                title: lead.title,
                                snippet: lead.snippet ?? lead.title,
                                url: lead.url,
                                matchReason:
                                  "Saved to your workspace pipeline.",
                                supportingQuote: null,
                              })
                            }
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
                          >
                            <MessageSquareIcon className="h-3.5 w-3.5 text-zinc-400" />
                            <span>Draft Reply</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(lead.id)}
                            aria-label={`Remove ${lead.title}`}
                            className="inline-flex cursor-pointer items-center justify-center rounded-lg border border-white/[0.08] p-1.5 text-zinc-500 transition-colors hover:border-white/20 hover:text-zinc-200 disabled:opacity-50"
                          >
                            <TrashIcon className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {isEditingNote && (
                        <div className="mt-3 space-y-2 border-t border-white/[0.06] pt-3">
                          <label
                            htmlFor={`pipeline-note-${lead.id}`}
                            className="sr-only"
                          >
                            Lead note
                          </label>
                          <textarea
                            id={`pipeline-note-${lead.id}`}
                            rows={2}
                            maxLength={600}
                            value={noteDraftValue}
                            onChange={(event) =>
                              setNoteDrafts((prev) => ({
                                ...prev,
                                [lead.id]: event.target.value,
                              }))
                            }
                            placeholder="Add outreach context, DM follow-up timing, or deal notes..."
                            className="w-full resize-y rounded-lg border border-white/[0.10] bg-[#09090B] px-3 py-2 text-xs leading-relaxed text-zinc-200 placeholder:text-zinc-500 focus:border-white/25 focus:outline-none"
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={isSavingNote}
                              onClick={() => void handleSaveNote(lead.id)}
                              className="cursor-pointer rounded-lg border border-white/[0.12] bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:border-white/25 disabled:opacity-50"
                            >
                              {isSavingNote ? "Saving..." : "Save note"}
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
