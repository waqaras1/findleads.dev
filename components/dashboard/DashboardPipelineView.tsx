"use client";

import { useState } from "react";
import {
  ExternalLinkIcon,
  LockIcon,
  MessageSquareIcon,
  PlatformIcon,
  TrashIcon,
} from "@/components/icons/PlatformIcons";
import type {
  PipelineStatus,
  SavedLead,
  UnlockedPublicLead,
} from "@/lib/radar/types";

const STAGE_OPTIONS: readonly { id: PipelineStatus; label: string }[] = [
  { id: "new", label: "New" },
  { id: "replied", label: "Replied" },
  { id: "won", label: "Won" },
];

interface DashboardPipelineViewProps {
  leads: SavedLead[];
  isPro: boolean;
  checkoutLoading: boolean;
  onUpdateStatus: (id: string, nextStatus: PipelineStatus) => Promise<void>;
  onDeleteLead: (id: string) => Promise<void>;
  onDraftReply: (lead: UnlockedPublicLead) => void;
  onUpgradeCheckout: () => void;
}

export function DashboardPipelineView({
  leads,
  isPro,
  checkoutLoading,
  onUpdateStatus,
  onDeleteLead,
  onDraftReply,
  onUpgradeCheckout,
}: DashboardPipelineViewProps) {
  const [statusFilter, setStatusFilter] = useState<"all" | PipelineStatus>(
    "all"
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const counts = {
    all: leads.length,
    new: leads.filter((lead) => lead.status === "new").length,
    replied: leads.filter((lead) => lead.status === "replied").length,
    won: leads.filter((lead) => lead.status === "won").length,
  };

  const visibleLeads = leads.filter((lead) =>
    statusFilter === "all" ? true : lead.status === statusFilter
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

  return (
    <div className="flex flex-col">
      <div className="border-b border-white/[0.07] px-4 pt-5 sm:px-6">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold tracking-[-0.02em] text-white">
              Pipeline
            </h1>
            <p className="mt-0.5 text-xs text-zinc-400">
              Track high-intent conversations from discovery through closed deal.
            </p>
          </div>

          <div className="flex items-center gap-4 font-mono text-xs tabular-nums text-zinc-400">
            <span>New {counts.new}</span>
            <span>Replied {counts.replied}</span>
            <span>Won {counts.won}</span>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Filter pipeline by status"
          className="mt-4 flex items-center gap-5"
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
      </div>

      <div className="px-4 py-6 sm:px-6">
        {!isPro ? (
          <div className="max-w-xl rounded-xl border border-white/[0.08] bg-[#0E0E11] p-7">
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-300">
              <LockIcon className="h-3.5 w-3.5" />
              <span>Pro feature</span>
            </p>
            <h2 className="mt-2.5 text-base font-semibold text-white">
              Save threads and track deals from New to Won
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              Upgrade to Pro to bookmark high-intent conversations from any
              search, store your drafted replies, and move leads across New,
              Replied, and Won stages.
            </p>
            <button
              type="button"
              disabled={checkoutLoading}
              onClick={onUpgradeCheckout}
              className="fl-sweep [--sweep-bg:#FAFAFA] mt-5 inline-flex cursor-pointer items-center justify-center rounded-full bg-[#10B981] px-5 py-2.5 text-xs font-semibold text-[#04120C] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_-4px_rgba(16,185,129,0.40)] transition-colors hover:text-[#04120C] disabled:opacity-60"
            >
              <span>
                {checkoutLoading
                  ? "Redirecting..."
                  : "Upgrade to Pro — $29/mo"}
              </span>
            </button>
          </div>
        ) : visibleLeads.length === 0 ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#0E0E11] px-6 py-12 text-center">
            <p className="text-sm font-medium text-white">
              {leads.length === 0
                ? "No saved threads yet"
                : "No threads in this stage"}
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              Save promising threads from Live Search or mark copied drafts as
              Replied in Reply Studio.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.08] bg-[#0E0E11]">
            {visibleLeads.map((lead) => {
              const isBusy = busyId === lead.id;
              return (
                <article
                  key={lead.id}
                  className="flex flex-col gap-3.5 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between lg:gap-6"
                >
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
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
