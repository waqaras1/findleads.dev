"use client";

import { useState } from "react";
import {
  ArrowRightIcon,
  ExternalLinkIcon,
  LockIcon,
  MessageSquareIcon,
  PlatformIcon,
  SearchIcon,
  TrashIcon,
} from "@/components/icons/PlatformIcons";
import { buildPipelineCsv } from "@/lib/radar/csv";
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

const WORKFLOW_PREVIEW = [
  {
    step: "01",
    stage: "New",
    summary: "Bookmark high-intent buyer threads directly from Live Search.",
  },
  {
    step: "02",
    stage: "Replied",
    summary: "Store drafted replies and notes right alongside each thread.",
  },
  {
    step: "03",
    stage: "Won",
    summary: "Track every conversation through closed customer revenue.",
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
    <div className="flex flex-col">
      <div className="border-b border-white/[0.07] px-5 pt-6 sm:px-7">
        <div className="mx-auto max-w-[1040px]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="bg-gradient-to-b from-white to-zinc-400 bg-clip-text text-xl font-semibold tracking-[-0.025em] text-transparent sm:text-2xl">
                Pipeline
              </h1>
              <p className="mt-1 text-xs text-zinc-400">
                Track high-intent conversations from discovery through closed deal.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-3 font-mono text-xs tabular-nums text-zinc-400">
                <span>New {counts.new}</span>
                <span>Replied {counts.replied}</span>
                <span>Won {counts.won}</span>
              </div>

              {isPro && (
                <button
                  type="button"
                  disabled={leads.length === 0}
                  onClick={handleExportCsv}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span>Export CSV</span>
                </button>
              )}
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div
            role="tablist"
            aria-label="Filter pipeline by status"
            className="flex items-center gap-5"
          >
            {(["all", "new", "replied", "won"] as const).map((tab) => {
              const isSelected = statusFilter === tab;
              const label =
                tab === "all"
                  ? "All"
                  : STAGE_OPTIONS.find((s) => s.id === tab)?.label ?? tab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setStatusFilter(tab)}
                  className={`relative cursor-pointer pb-2.5 text-xs font-medium transition-colors ${
                    isSelected
                      ? "text-white after:absolute after:inset-x-0 after:bottom-0 after:h-[2px] after:bg-[#10B981]"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <span>{label}</span>{" "}
                  <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                    {counts[tab]}
                  </span>
                </button>
              );
            })}
          </div>

          {isPro && leads.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pb-2.5">
              <div className="relative flex items-center">
                <SearchIcon className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Filter saved threads..."
                  aria-label="Filter saved threads"
                  className="w-48 rounded-lg border border-white/[0.10] bg-[#09090B] py-1 pr-2.5 pl-8 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-white/25 focus:outline-none sm:w-56"
                />
              </div>

              {presentPlatforms.length > 1 && (
                <div
                  role="group"
                  aria-label="Filter pipeline by platform"
                  className="flex flex-wrap items-center gap-1"
                >
                  <button
                    type="button"
                    onClick={() => setPlatformFilter("all")}
                    className={`cursor-pointer rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                      platformFilter === "all"
                        ? "border-white/25 bg-white/[0.08] text-white"
                        : "border-white/[0.08] text-zinc-400 hover:text-zinc-200"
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
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                        platformFilter === platform
                          ? "border-white/25 bg-white/[0.08] text-white"
                          : "border-white/[0.08] text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      <PlatformIcon platform={platform} className="h-3 w-3" />
                      <span>{PLATFORM_SHORT_NAMES[platform]}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1040px] px-5 py-6 sm:px-7">
        {!isPro || leads.length === 0 ? (
          <div className="relative rounded-[22px] border border-white/[0.08] bg-white/[0.025] p-1.5 backdrop-blur-sm sm:p-2">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/45 to-transparent"
            />
            <div className="overflow-hidden rounded-[16px] border border-white/[0.09] bg-[#0E0E11] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
              <div className="border-b border-white/[0.06] px-6 py-6">
                {!isPro && (
                  <p className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
                    <LockIcon className="h-3.5 w-3.5" />
                    <span>Pro feature</span>
                  </p>
                )}
                <h2 className="mt-2 text-base font-semibold text-white">
                  {!isPro
                    ? "Save threads and track deals from New to Won"
                    : "Your buyer pipeline is ready"}
                </h2>
                <p className="mt-1 max-w-xl text-xs leading-relaxed text-zinc-400">
                  {!isPro
                    ? "Upgrade to Pro to bookmark high-intent conversations from any search, store notes and drafted replies, export CSVs, and move leads across stages."
                    : "Save promising buyer threads from Live Search or mark copied drafts as Replied in Reply Studio to track them here."}
                </p>

                <div className="mt-5">
                  {!isPro ? (
                    <button
                      type="button"
                      disabled={checkoutLoading}
                      onClick={onUpgradeCheckout}
                      className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center justify-center rounded-full bg-[#10B981] px-5 py-2.5 text-xs font-semibold text-[#04120C] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_-4px_rgba(16,185,129,0.40)] transition-colors hover:text-[#04120C] disabled:opacity-60"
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
                      className="group/go fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#10B981] px-5 py-2.5 text-xs font-semibold text-[#04120C] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_-4px_rgba(16,185,129,0.40)] transition-colors hover:text-[#04120C]"
                    >
                      <span>Run a Live Search</span>
                      <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-200 group-hover/go:translate-x-0.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 divide-y divide-white/[0.06] bg-[#0B0B0E] md:grid-cols-3 md:divide-x md:divide-y-0">
                {WORKFLOW_PREVIEW.map((item) => (
                  <div key={item.step} className="p-5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-zinc-500">
                        {item.step}
                      </span>
                      <span className="text-xs font-semibold text-white">
                        {item.stage}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                      {item.summary}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : visibleLeads.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.09] bg-[#0E0E11] px-6 py-12 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
            <p className="text-sm font-medium text-white">
              No threads match these filters
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              Clear your search query or select another stage or platform filter.
            </p>
          </div>
        ) : (
          <div className="relative rounded-[22px] border border-white/[0.08] bg-white/[0.025] p-1.5 backdrop-blur-sm sm:p-2">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/40 to-transparent"
            />
            <div className="divide-y divide-white/[0.06] overflow-hidden rounded-[16px] border border-white/[0.09] bg-[#0E0E11] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
            {visibleLeads.map((lead) => {
              const isBusy = busyId === lead.id;
              const isEditingNote = editingNoteId === lead.id;
              const isSavingNote = savingNoteId === lead.id;
              const noteDraftValue = noteDrafts[lead.id] ?? lead.notes ?? "";

              return (
                <article
                  key={lead.id}
                  className="px-4 py-4 sm:px-5"
                >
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
                        {savedNoteNoticeId === lead.id && (
                          <>
                            <span className="text-zinc-700" aria-hidden="true">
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
                              onClick={() => handleStatusChange(lead.id, stage.id)}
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
                            matchReason: "Saved to your workspace pipeline.",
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
                      <label htmlFor={`pipeline-note-${lead.id}`} className="sr-only">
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
          </div>
        )}
      </div>
    </div>
  );
}
