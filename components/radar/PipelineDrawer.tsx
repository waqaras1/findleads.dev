"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  BellIcon,
  ExternalLinkIcon,
  HackerNewsIcon,
  LinkedInIcon,
  MessageSquareIcon,
  RedditIcon,
  TrashIcon,
  XCloseIcon,
  XIcon,
} from "@/components/icons/PlatformIcons";
import type { AlertFrequency } from "@/lib/auth/plan";
import type {
  Platform,
  PipelineStatus,
  SavedLead,
  UnlockedPublicLead,
} from "@/lib/radar/types";

function renderPlatformIcon(platform: Platform): ReactNode {
  switch (platform) {
    case "reddit":
      return <RedditIcon className="h-3.5 w-3.5" />;
    case "hn":
      return <HackerNewsIcon className="h-3.5 w-3.5" />;
    case "x":
      return <XIcon tone="light" className="h-3.5 w-3.5" />;
    case "linkedin":
      return <LinkedInIcon className="h-3.5 w-3.5" />;
  }
}

const STATUS_BADGE_CLASSES: Record<PipelineStatus, string> = {
  new: "border-white/[0.12] bg-white/[0.04] text-zinc-300",
  replied: "border-emerald-500/30 bg-emerald-500/[0.10] text-emerald-300",
  won: "border-emerald-400/50 bg-emerald-500/[0.20] text-emerald-200",
};

const STATUS_LABELS: Record<PipelineStatus, string> = {
  new: "New",
  replied: "Replied",
  won: "Won",
};

const ALERT_PLATFORM_OPTIONS: readonly { id: Platform; label: string }[] = [
  { id: "reddit", label: "Reddit" },
  { id: "hn", label: "HN" },
  { id: "x", label: "X" },
  { id: "linkedin", label: "LinkedIn" },
];

interface PipelineDrawerProps {
  open: boolean;
  leads: SavedLead[];
  isPro: boolean;
  alertFrequency: AlertFrequency;
  alertPlatforms: Platform[];
  onUpdateStatus: (id: string, status: PipelineStatus) => Promise<void>;
  onDeleteLead: (id: string) => Promise<void>;
  onDraftReply: (lead: UnlockedPublicLead) => void;
  onSaveAlerts: (
    frequency: AlertFrequency,
    platforms: Platform[]
  ) => Promise<boolean>;
  onOpenUpgrade: () => void;
  onClose: () => void;
}

export function PipelineDrawer({
  open,
  leads,
  isPro,
  alertFrequency,
  alertPlatforms,
  onUpdateStatus,
  onDeleteLead,
  onDraftReply,
  onSaveAlerts,
  onOpenUpgrade,
  onClose,
}: PipelineDrawerProps) {
  const [statusFilter, setStatusFilter] = useState<"all" | PipelineStatus>(
    "all"
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [savingAlerts, setSavingAlerts] = useState(false);
  const [alertSavedNote, setAlertSavedNote] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const counts = {
    all: leads.length,
    new: leads.filter((l) => l.status === "new").length,
    replied: leads.filter((l) => l.status === "replied").length,
    won: leads.filter((l) => l.status === "won").length,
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

  const handleFrequencyChange = async (nextFrequency: AlertFrequency) => {
    setSavingAlerts(true);
    setAlertSavedNote(null);
    const ok = await onSaveAlerts(nextFrequency, alertPlatforms);
    setSavingAlerts(false);
    if (ok) {
      setAlertSavedNote("Preferences saved");
      window.setTimeout(() => setAlertSavedNote(null), 2000);
    }
  };

  const handleTogglePlatform = async (platform: Platform) => {
    const exists = alertPlatforms.includes(platform);
    const nextPlatforms = exists
      ? alertPlatforms.filter((p) => p !== platform)
      : [...alertPlatforms, platform];
    if (nextPlatforms.length === 0) return;

    setSavingAlerts(true);
    setAlertSavedNote(null);
    const ok = await onSaveAlerts(alertFrequency, nextPlatforms);
    setSavingAlerts(false);
    if (ok) {
      setAlertSavedNote("Preferences saved");
      window.setTimeout(() => setAlertSavedNote(null), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-black/65 backdrop-blur-xs"
      />

      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="pipeline-drawer-title"
        className="relative z-10 flex h-full w-full max-w-[580px] flex-col border-l border-white/[0.09] bg-[#0D0D10] shadow-[-24px_0_80px_-20px_rgba(0,0,0,0.9)]"
      >
        <header className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <span className="h-2 w-2 rounded-full bg-[#10B981]" aria-hidden="true" />
            <h2
              id="pipeline-drawer-title"
              className="text-sm font-semibold tracking-[-0.01em] text-white"
            >
              Saved Pipeline
            </h2>
            <span className="rounded-full border border-white/[0.10] bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10.5px] text-zinc-300">
              {leads.length} leads
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Saved Pipeline"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.03] px-2.5 py-1 font-mono text-[11px] text-zinc-400 transition-colors hover:border-white/25 hover:text-white"
          >
            <span>Esc</span>
            <XCloseIcon className="h-3.5 w-3.5" />
          </button>
        </header>

        <div className="border-b border-white/[0.06] bg-[#0B0B0E] px-4 py-2.5 sm:px-5">
          <div
            role="tablist"
            aria-label="Filter pipeline by status"
            className="flex flex-wrap gap-1.5"
          >
            {(["all", "new", "replied", "won"] as const).map((tab) => {
              const isSelected = statusFilter === tab;
              const label = tab === "all" ? "All" : STATUS_LABELS[tab];
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setStatusFilter(tab)}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    isSelected
                      ? "border-emerald-500/45 bg-emerald-500/[0.12] text-emerald-200"
                      : "border-white/[0.10] bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <span>{label}</span>
                  <span className="font-mono text-[10.5px]">
                    {counts[tab]}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5">
          {!isPro && (
            <div className="flex flex-col gap-3 rounded-xl border border-amber-500/30 bg-[#141418] p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-amber-200">
                  Upgrade to Pro to save and track pipeline leads
                </p>
                <p className="text-[11.5px] text-zinc-400">
                  Track buyer conversations from New to Replied to Won with alert
                  notifications.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenUpgrade}
                className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#04120C] hover:text-[#04120C]"
              >
                <span>Upgrade — $29/mo</span>
              </button>
            </div>
          )}

          {visibleLeads.length === 0 ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#111114] px-4 py-10 text-center">
              <p className="text-sm font-medium text-white">
                No saved leads in this stage yet
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                Click Save on any live buyer thread to track outreach from New
                to Replied to Won.
              </p>
            </div>
          ) : (
            visibleLeads.map((lead) => {
              const isBusy = busyId === lead.id;
              return (
                <article
                  key={lead.id}
                  className="space-y-3 rounded-xl border border-white/[0.08] bg-[#111114] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-[#18181B]">
                        {renderPlatformIcon(lead.platform)}
                      </span>
                      <span className="font-mono text-[11.5px] text-zinc-400">
                        {lead.community}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-medium ${
                          lead.score >= 8.5
                            ? "border-emerald-500/25 bg-emerald-500/[0.10] text-emerald-300"
                            : "border-amber-500/25 bg-amber-500/[0.10] text-amber-300"
                        }`}
                      >
                        {lead.score.toFixed(1)}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${STATUS_BADGE_CLASSES[lead.status]}`}
                      >
                        {STATUS_LABELS[lead.status]}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDelete(lead.id)}
                      aria-label={`Remove ${lead.title}`}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.02] px-2 py-1 text-[11px] text-zinc-400 transition-colors hover:border-amber-500/40 hover:text-amber-300 disabled:opacity-50"
                    >
                      <TrashIcon className="h-3 w-3" />
                      <span>Remove</span>
                    </button>
                  </div>

                  <div>
                    <h3 className="text-[13.5px] font-medium leading-[1.45] text-white">
                      {lead.title}
                    </h3>
                    {lead.snippet && (
                      <p className="mt-1 line-clamp-2 text-xs leading-[1.55] text-zinc-400">
                        {lead.snippet}
                      </p>
                    )}
                    {lead.lastReplyDraft && (
                      <p className="mt-1.5 font-mono text-[11px] text-emerald-400">
                        Reply draft attached
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(["new", "replied", "won"] as const).map((nextStatus) => {
                        const active = lead.status === nextStatus;
                        return (
                          <button
                            key={nextStatus}
                            type="button"
                            disabled={isBusy || active || !isPro}
                            onClick={() =>
                              void handleStatusChange(lead.id, nextStatus)
                            }
                            className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:cursor-default ${
                              active
                                ? "border-emerald-500/45 bg-emerald-500/[0.12] text-emerald-200"
                                : "border-white/[0.10] bg-white/[0.03] text-zinc-400 hover:border-white/25 hover:text-white disabled:opacity-50"
                            }`}
                          >
                            {nextStatus === "new"
                              ? "New"
                              : nextStatus === "replied"
                                ? "Mark Replied"
                                : "Mark Won"}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2">
                      <a
                        href={lead.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-white/[0.10] bg-white/[0.03] px-2.5 py-1 text-[11.5px] font-medium text-zinc-300 hover:border-white/25 hover:text-white"
                      >
                        <span>Open</span>
                        <ExternalLinkIcon className="h-3 w-3" />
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
                            intentType: lead.intentType,
                            locked: false,
                            author: null,
                            title: lead.title,
                            snippet: lead.snippet ?? lead.title,
                            url: lead.url,
                            matchReason:
                              "Saved lead in your buying-intent pipeline.",
                          })
                        }
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/[0.10] bg-white/[0.04] px-2.5 py-1 text-[11.5px] font-medium text-zinc-200 hover:border-emerald-500/40 hover:text-emerald-200"
                      >
                        <MessageSquareIcon className="h-3 w-3" />
                        <span>Draft</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>

        <footer className="border-t border-white/[0.08] bg-[#0B0B0E] p-4 sm:px-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BellIcon className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-xs font-medium text-zinc-200">
                  High-Intent Radar Alerts
                </span>
              </div>
              {savingAlerts ? (
                <span className="font-mono text-[10.5px] text-zinc-400">
                  Saving...
                </span>
              ) : alertSavedNote ? (
                <span className="font-mono text-[10.5px] text-emerald-300">
                  {alertSavedNote}
                </span>
              ) : !isPro ? (
                <span className="font-mono text-[10.5px] text-amber-300">
                  Pro only
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: "instant", label: "Instant 9.0+" },
                    { id: "daily", label: "Daily Digest" },
                    { id: "off", label: "Off" },
                  ] as const
                ).map((item) => {
                  const active = alertFrequency === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!isPro || savingAlerts}
                      onClick={() => void handleFrequencyChange(item.id)}
                      className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        active
                          ? "border-emerald-500/45 bg-emerald-500/[0.12] text-emerald-200"
                          : "border-white/[0.10] bg-white/[0.03] text-zinc-400 hover:text-white"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-1">
                {ALERT_PLATFORM_OPTIONS.map((p) => {
                  const enabled = alertPlatforms.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={!isPro || savingAlerts}
                      onClick={() => void handleTogglePlatform(p.id)}
                      className={`cursor-pointer rounded-md border px-2 py-0.5 font-mono text-[10.5px] transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        enabled
                          ? "border-white/[0.18] bg-white/[0.08] text-zinc-200"
                          : "border-white/[0.06] bg-transparent text-zinc-500"
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </footer>
      </section>
    </div>
  );
}
