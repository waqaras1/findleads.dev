"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import {
  ArrowRightIcon,
  BookmarkIcon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  GlobeIcon,
  LockIcon,
  MailIcon,
  PlatformIcon,
  RefreshIcon,
  UserSearchIcon,
} from "@/components/icons/PlatformIcons";
import { SiteFavicon } from "@/components/icons/SiteFavicon";
import type { Platform } from "@/lib/radar/types";
import type {
  BestEmailSummaryStatus,
  DiscoveredEmail,
  DossierHistoryRecord,
  LeadDossier,
  ResearchChatMessage,
  ResearchTraceStep,
} from "@/lib/research/types";

interface DashboardResearchViewProps {
  isPro: boolean;
  dossiers: DossierHistoryRecord[];
  activeDossier: LeadDossier | null;
  activeDossierId: string | null;
  messages: ResearchChatMessage[];
  activeSteps: ResearchTraceStep[];
  isStreaming: boolean;
  outreachBusy: boolean;
  streamError: { message: string; code?: string } | null;
  savedUrls: Set<string>;
  savingDossierId: string | null;
  onSubmitPrompt: (
    prompt: string,
    options?: { forceRefresh?: boolean }
  ) => void;
  onSelectDossier: (record: DossierHistoryRecord) => void;
  onNewResearch: () => void;
  onDraftOutreach: (
    channel: "cold_email" | "linkedin_note" | "x_dm"
  ) => Promise<void>;
  onSaveToPipeline: (dossier: LeadDossier) => Promise<void>;
  onUpgradeCheckout: () => void;
}

const EXAMPLE_PROMPTS = [
  { label: "Peer Richelsen · cal.com", query: "Peer Richelsen at cal.com" },
  { label: "@rauchg · vercel.com", query: "@rauchg vercel.com" },
  { label: "Karri Saarinen · linear.app", query: "Karri Saarinen at linear.app" },
];

function EmailVerificationReadout({
  status,
}: {
  status: DiscoveredEmail["status"] | BestEmailSummaryStatus;
}) {
  if (status === "verified") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-zinc-200">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
        <span>Verified</span>
      </span>
    );
  }
  if (status === "public") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-zinc-300">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-white" />
        <span>Publicly Listed</span>
      </span>
    );
  }
  if (status === "catch_all") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-amber-300">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-400" />
        <span>Catch-All · Verify</span>
      </span>
    );
  }
  if (status === "pattern") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-zinc-400">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
        <span>Best Match (MX OK)</span>
      </span>
    );
  }
  return (
    <span className="text-[11.5px] text-zinc-500">Not found</span>
  );
}

function getInitials(name: string | null, domain: string | null): string {
  const source = (name || domain || "FL").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function DashboardResearchView({
  isPro,
  dossiers,
  activeDossier,
  activeDossierId,
  messages,
  activeSteps,
  isStreaming,
  outreachBusy,
  streamError,
  savedUrls,
  savingDossierId,
  onSubmitPrompt,
  onSelectDossier,
  onNewResearch,
  onDraftOutreach,
  onSaveToPipeline,
  onUpgradeCheckout,
}: DashboardResearchViewProps) {
  const [composerValue, setComposerValue] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showAllEmails, setShowAllEmails] = useState(false);
  const [expandedTraceIds, setExpandedTraceIds] = useState<
    Record<string, boolean>
  >({});

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, activeSteps.length, isStreaming]);

  const handleCopy = async (key: string, text: string) => {
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 1500);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback safely ignored
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = composerValue.trim();
    if (!trimmed || isStreaming) return;
    setComposerValue("");
    onSubmitPrompt(trimmed);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      const trimmed = composerValue.trim();
      if (!trimmed || isStreaming) return;
      setComposerValue("");
      onSubmitPrompt(trimmed);
    }
  };

  const dossierUrlAnchor =
    activeDossier?.socials.linkedin ||
    activeDossier?.socials.x ||
    activeDossier?.socials.github ||
    activeDossier?.socials.website ||
    (activeDossier?.companyDomain ? `https://${activeDossier.companyDomain}` : null);
  const isSavedPipeline = Boolean(
    dossierUrlAnchor && savedUrls.has(dossierUrlAnchor)
  );
  const isSavingPipeline = Boolean(
    activeDossier && savingDossierId === activeDossier.cacheKey
  );

  const profileLinks: Array<{
    key: string;
    label: string;
    url: string;
    platform?: Platform;
  }> = activeDossier
    ? [
        ...(activeDossier.socials.linkedin
          ? [
              {
                key: "linkedin",
                label: "LinkedIn",
                url: activeDossier.socials.linkedin,
                platform: "linkedin" as Platform,
              },
            ]
          : []),
        ...(activeDossier.socials.x
          ? [
              {
                key: "x",
                label: "X",
                url: activeDossier.socials.x,
                platform: "x" as Platform,
              },
            ]
          : []),
        ...(activeDossier.socials.github
          ? [
              {
                key: "github",
                label: "GitHub",
                url: activeDossier.socials.github,
                platform: "github" as Platform,
              },
            ]
          : []),
        ...(activeDossier.socials.reddit
          ? [
              {
                key: "reddit",
                label: "Reddit",
                url: activeDossier.socials.reddit,
                platform: "reddit" as Platform,
              },
            ]
          : []),
        ...(activeDossier.socials.bluesky
          ? [
              {
                key: "bluesky",
                label: "Bluesky",
                url: activeDossier.socials.bluesky,
                platform: "bluesky" as Platform,
              },
            ]
          : []),
        ...(activeDossier.socials.website
          ? [
              {
                key: "website",
                label: activeDossier.companyDomain || "Website",
                url: activeDossier.socials.website,
              },
            ]
          : []),
      ]
    : [];

  const extraEmails = activeDossier
    ? activeDossier.emails.filter(
        (item) => item.email !== activeDossier.bestEmail?.email
      )
    : [];

  return (
    <div className="mx-auto max-w-[1160px] px-4 py-6 sm:px-8 sm:py-7">
      <div className="flex flex-col gap-4 border-b border-white/[0.07] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="fl-silver-text text-[26px] font-semibold tracking-[-0.03em] sm:text-[30px]">
            Lead Research Agent
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Drop a LinkedIn URL, handle, or name + company to uncover verified work emails, profiles, and outreach hooks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {dossiers.length > 0 && (
            <label className="sr-only" htmlFor="recent-dossiers-select">
              Recent dossiers
            </label>
          )}
          {dossiers.length > 0 && (
            <select
              id="recent-dossiers-select"
              value={activeDossierId ?? ""}
              onChange={(event) => {
                const picked = dossiers.find(
                  (item) => item.id === event.target.value
                );
                if (picked) onSelectDossier(picked);
              }}
              aria-label="Switch recent lead dossier"
              className="max-w-[220px] cursor-pointer rounded-lg border border-white/[0.10] bg-[#0E0E11] px-3 py-1.5 text-xs text-zinc-200 focus:border-white/25 focus:outline-none"
            >
              <option value="">Recent lookups ({dossiers.length})</option>
              {dossiers.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.fullName || item.companyDomain || item.inputQuery}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={onNewResearch}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
          >
            <UserSearchIcon className="h-3.5 w-3.5 text-zinc-400" />
            <span>New Research</span>
          </button>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Pane: Conversational Research Copilot */}
        <section
          aria-label="Lead research chat"
          className="flex min-h-[540px] flex-col overflow-hidden rounded-[20px] border border-white/[0.08] bg-[#0E0E11] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] lg:col-span-7 lg:max-h-[calc(100vh-190px)]"
        >
          <div className="flex items-center justify-between border-b border-white/[0.07] bg-[#0B0B0E] px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  isStreaming ? "animate-pulse bg-[#10B981]" : "bg-[#10B981]"
                }`}
              />
              <span>Research Console</span>
            </div>
            <span className="font-mono text-[11px] text-zinc-500">
              {isPro ? "100 verified lookups/mo" : "1 free trial lookup"}
            </span>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-5">
            {messages.length === 0 && activeSteps.length === 0 && (
              <div className="flex h-full min-h-[340px] flex-col items-center justify-center text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/[0.10] bg-[#141418]">
                  <UserSearchIcon className="h-5 w-5 text-[#10B981]" />
                </div>
                <h2 className="mt-4 text-base font-semibold text-white">
                  Start with any buyer or decision-maker
                </h2>
                <p className="mt-1.5 max-w-[400px] text-xs leading-relaxed text-zinc-400">
                  Paste a LinkedIn profile URL, X handle, GitHub username, or a name and company domain. Every email and profile link is sourced and checked in real time.
                </p>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                  {EXAMPLE_PROMPTS.map((sample) => (
                    <button
                      key={sample.query}
                      type="button"
                      onClick={() => onSubmitPrompt(sample.query)}
                      className="cursor-pointer rounded-full border border-white/[0.10] bg-[#141418] px-3 py-1.5 text-xs text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => {
              const isUser = msg.role === "user";
              const msgSteps = msg.steps ?? [];
              const traceOpen = expandedTraceIds[msg.id] ?? false;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
                >
                  {isUser ? (
                    <div className="max-w-[85%] rounded-2xl border border-white/[0.10] bg-[#141418] px-3.5 py-2.5 text-[13px] leading-relaxed text-zinc-100">
                      {msg.content}
                    </div>
                  ) : (
                    <div className="w-full space-y-2.5 rounded-2xl border border-white/[0.08] bg-[#111114] p-4">
                      {msgSteps.length > 0 && (
                        <div className="border-b border-white/[0.06] pb-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedTraceIds((prev) => ({
                                ...prev,
                                [msg.id]: !traceOpen,
                              }))
                            }
                            className="inline-flex cursor-pointer items-center gap-2 text-[11px] font-medium text-zinc-400 transition-colors hover:text-zinc-200"
                          >
                            <CheckIcon className="h-3 w-3 text-[#10B981]" />
                            <span>
                              Completed {msgSteps.length} verification{" "}
                              {msgSteps.length === 1 ? "step" : "steps"}
                            </span>
                            <span className="text-zinc-600">
                              {traceOpen ? "Hide" : "Show"}
                            </span>
                          </button>

                          {traceOpen && (
                            <ul className="mt-2 space-y-1.5 pl-1">
                              {msgSteps.map((step) => (
                                <li
                                  key={step.id}
                                  className="flex items-center justify-between gap-2 text-[11.5px] text-zinc-400"
                                >
                                  <span className="inline-flex items-center gap-2">
                                    {step.status === "done" ? (
                                      <CheckIcon className="h-3 w-3 shrink-0 text-[#10B981]" />
                                    ) : (
                                      <span
                                        aria-hidden="true"
                                        className="h-1.5 w-1.5 rounded-full bg-zinc-600"
                                      />
                                    )}
                                    <span>{step.label}</span>
                                  </span>
                                  {step.detail && (
                                    <span className="truncate font-mono text-[10.5px] text-zinc-500">
                                      {step.detail}
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}

                      <div className="whitespace-pre-wrap text-[13px] leading-[1.6] text-zinc-200">
                        {msg.content}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleCopy(msg.id, msg.content)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/[0.08] bg-[#09090B] px-2 py-1 text-[11px] font-medium text-zinc-400 transition-colors hover:border-white/20 hover:text-zinc-200"
                        >
                          {copiedKey === msg.id ? (
                            <CheckIcon className="h-3 w-3 text-[#10B981]" />
                          ) : (
                            <CopyIcon className="h-3 w-3" />
                          )}
                          <span>{copiedKey === msg.id ? "Copied" : "Copy"}</span>
                        </button>

                        {activeDossier && activeDossierId && (
                          <>
                            <button
                              type="button"
                              disabled={isStreaming || outreachBusy}
                              onClick={() => void onDraftOutreach("cold_email")}
                              className="cursor-pointer rounded-md border border-white/[0.08] bg-[#09090B] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-white disabled:opacity-50"
                            >
                              Draft Cold Email
                            </button>
                            <button
                              type="button"
                              disabled={isStreaming || outreachBusy}
                              onClick={() => void onDraftOutreach("linkedin_note")}
                              className="cursor-pointer rounded-md border border-white/[0.08] bg-[#09090B] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/20 hover:text-white disabled:opacity-50"
                            >
                              LinkedIn Note
                            </button>
                            <button
                              type="button"
                              disabled={isStreaming}
                              onClick={() =>
                                onSubmitPrompt(
                                  activeDossier.socials.linkedin ||
                                    activeDossier.fullName ||
                                    activeDossier.companyDomain ||
                                    msg.content,
                                  { forceRefresh: true }
                                )
                              }
                              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/[0.08] bg-[#09090B] px-2.5 py-1 text-[11px] font-medium text-zinc-400 transition-colors hover:border-white/20 hover:text-zinc-200 disabled:opacity-50"
                            >
                              <RefreshIcon className="h-3 w-3" />
                              <span>Refresh</span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {isStreaming && activeSteps.length > 0 && (
              <div className="rounded-2xl border border-white/[0.08] bg-[#111114] p-4">
                <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500">
                  Live Research Progress
                </p>
                <ul className="mt-2.5 space-y-2">
                  {activeSteps.map((step) => (
                    <li
                      key={step.id}
                      className="flex items-center justify-between gap-3 text-xs"
                    >
                      <span className="inline-flex items-center gap-2 text-zinc-200">
                        {step.status === "running" ? (
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]"
                          />
                        ) : step.status === "done" ? (
                          <CheckIcon className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 rounded-full bg-zinc-600"
                          />
                        )}
                        <span
                          className={
                            step.status === "skipped" ? "text-zinc-500" : ""
                          }
                        >
                          {step.label}
                        </span>
                      </span>
                      {step.detail && (
                        <span className="truncate font-mono text-[11px] text-zinc-500">
                          {step.detail}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {streamError && (
              <div
                role="alert"
                className="rounded-2xl border border-amber-500/30 bg-[#141418] p-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    {streamError.code === "PRO_REQUIRED" && (
                      <div className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-amber-300">
                        <LockIcon className="h-3.5 w-3.5" />
                        <span>Pro plan required</span>
                      </div>
                    )}
                    <p className="text-xs leading-relaxed text-zinc-200">
                      {streamError.message}
                    </p>
                  </div>
                  {streamError.code === "PRO_REQUIRED" && (
                    <button
                      type="button"
                      onClick={onUpgradeCheckout}
                      className="fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full px-4 py-2 text-xs font-semibold text-[#04120C]"
                    >
                      <span>Upgrade · $29/mo</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          <form
            onSubmit={handleSubmit}
            className="border-t border-white/[0.07] bg-[#09090B] p-3.5"
          >
            <div className="flex items-end gap-2.5 rounded-xl border border-white/[0.10] bg-[#141418] p-2 focus-within:border-emerald-500/45">
              <label htmlFor="research-prompt-input" className="sr-only">
                Research prompt
              </label>
              <textarea
                id="research-prompt-input"
                rows={1}
                maxLength={500}
                value={composerValue}
                onChange={(event) => setComposerValue(event.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  activeDossier
                    ? "Ask a follow-up (e.g. Draft a shorter email, check their pricing page)..."
                    : "Paste LinkedIn URL, @handle, or Name at Company..."
                }
                className="max-h-28 min-h-[36px] flex-1 resize-none bg-transparent px-2 py-1.5 text-[13px] text-white placeholder:text-zinc-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isStreaming || !composerValue.trim()}
                className="group/btn fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-[#04120C] transition-[transform,color] duration-300 hover:text-[#04120C] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span>{isStreaming ? "Researching..." : "Research"}</span>
                <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-200 group-hover/btn:translate-x-0.5" />
              </button>
            </div>
          </form>
        </section>

        {/* Right Pane: Structured Lead Dossier */}
        <aside
          aria-label="Structured Lead Dossier"
          className="flex flex-col justify-between overflow-y-auto rounded-[20px] border border-white/[0.08] bg-[#0E0E11] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] sm:p-6 lg:col-span-5 lg:max-h-[calc(100vh-190px)]"
        >
          {!activeDossier ? (
            <div className="flex h-full min-h-[340px] flex-col justify-between space-y-5">
              <div>
                <p className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-zinc-500">
                  Live Contact Dossier
                </p>
                <h2 className="mt-2 text-lg font-semibold text-white">
                  Verified profile &amp; contact sheet
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                  When you research a buyer or click Find Contact from any thread row, verified details appear here with source provenance.
                </p>

                <div className="mt-5 space-y-3">
                  <div className="rounded-xl border border-white/[0.07] bg-[#0B0B0E] p-3.5">
                    <p className="text-xs font-medium text-zinc-200">
                      1. Identity &amp; Role Resolution
                    </p>
                    <p className="mt-1 text-[11.5px] text-zinc-500">
                      Full name, title, current company domain, and location.
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/[0.07] bg-[#0B0B0E] p-3.5">
                    <p className="text-xs font-medium text-zinc-200">
                      2. Work Email Waterfall
                    </p>
                    <p className="mt-1 text-[11.5px] text-zinc-500">
                      Scans public web pages, structured markup, MX records, and live mailbox verification.
                    </p>
                  </div>
                  <div className="rounded-xl border border-white/[0.07] bg-[#0B0B0E] p-3.5">
                    <p className="text-xs font-medium text-zinc-200">
                      3. Grounded Outreach Hooks
                    </p>
                    <p className="mt-1 text-[11.5px] text-zinc-500">
                      Concrete talking points tied to real threads, saved voice, and clickable sources.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex h-full flex-col justify-between gap-5">
              <div className="space-y-4">
                {/* Identity Header */}
                <div className="flex items-start gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/[0.12] bg-[#141418] text-xs font-semibold text-zinc-200">
                    {activeDossier.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={activeDossier.avatarUrl}
                        alt={activeDossier.fullName || "Contact avatar"}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      getInitials(
                        activeDossier.fullName,
                        activeDossier.companyDomain
                      )
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-[16px] font-semibold text-white">
                      {activeDossier.fullName ||
                        activeDossier.companyName ||
                        activeDossier.companyDomain ||
                        "Resolved Contact"}
                    </h2>
                    {activeDossier.headline && (
                      <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-zinc-400">
                        {activeDossier.headline}
                      </p>
                    )}

                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px] text-zinc-400">
                      {activeDossier.companyDomain && (
                        <a
                          href={`https://${activeDossier.companyDomain}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-zinc-200 transition-colors hover:text-white"
                        >
                          <SiteFavicon
                            urlOrDomain={activeDossier.companyDomain}
                            className="h-3.5 w-3.5"
                          />
                          <span>
                            {activeDossier.companyName ||
                              activeDossier.companyDomain}
                          </span>
                        </a>
                      )}
                      {!activeDossier.companyDomain &&
                        activeDossier.companyName && (
                          <span className="text-zinc-300">
                            {activeDossier.companyName}
                          </span>
                        )}
                      {activeDossier.location && (
                        <>
                          <span className="text-zinc-700" aria-hidden="true">
                            ·
                          </span>
                          <span className="truncate text-zinc-500">
                            {activeDossier.location}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Verified Contact Card */}
                <div className="rounded-xl border border-white/[0.08] bg-[#0B0B0E] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] uppercase tracking-[0.12em] text-zinc-500">
                      <MailIcon className="h-3 w-3" />
                      <span>Work Email</span>
                    </span>
                    <EmailVerificationReadout
                      status={activeDossier.bestEmail?.status ?? "not_found"}
                    />
                  </div>

                  {activeDossier.bestEmail ? (
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[13px] font-medium text-white">
                        {activeDossier.bestEmail.email}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopy(
                            "best-email",
                            activeDossier.bestEmail!.email
                          )
                        }
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-white/[0.10] bg-[#141418] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
                      >
                        {copiedKey === "best-email" ? (
                          <CheckIcon className="h-3 w-3 text-[#10B981]" />
                        ) : (
                          <CopyIcon className="h-3 w-3" />
                        )}
                        <span>
                          {copiedKey === "best-email" ? "Copied" : "Copy"}
                        </span>
                      </button>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                      No verified work email found — use direct profile below.
                    </p>
                  )}

                  {activeDossier.bestEmail?.source && (
                    <p className="mt-1.5 text-[11px] text-zinc-500">
                      Source: {activeDossier.bestEmail.source}
                    </p>
                  )}

                  {extraEmails.length > 0 && (
                    <div className="mt-3 border-t border-white/[0.06] pt-2.5">
                      <button
                        type="button"
                        onClick={() => setShowAllEmails((prev) => !prev)}
                        className="cursor-pointer text-[11px] font-medium text-zinc-400 hover:text-zinc-200"
                      >
                        {showAllEmails
                          ? "Hide additional emails"
                          : `+${extraEmails.length} more candidate ${
                              extraEmails.length === 1 ? "email" : "emails"
                            }`}
                      </button>
                      {showAllEmails && (
                        <ul className="mt-2 space-y-1.5">
                          {extraEmails.map((entry) => (
                            <li
                              key={entry.email}
                              className="flex items-center justify-between gap-2 text-[11.5px]"
                            >
                              <span className="truncate font-mono text-zinc-300">
                                {entry.email}
                              </span>
                              <div className="flex shrink-0 items-center gap-2">
                                <EmailVerificationReadout status={entry.status} />
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopy(entry.email, entry.email)
                                  }
                                  className="cursor-pointer text-[10.5px] text-zinc-500 hover:text-white"
                                >
                                  {copiedKey === entry.email ? "Copied" : "Copy"}
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {activeDossier.phone && (
                    <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-xs">
                      <span className="font-mono text-zinc-300">
                        {activeDossier.phone}
                      </span>
                      {activeDossier.whatsappUrl && (
                        <a
                          href={activeDossier.whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-medium text-zinc-400 hover:text-white"
                        >
                          WhatsApp
                        </a>
                      )}
                    </div>
                  )}
                </div>

                {/* Verified Profiles Rail */}
                {profileLinks.length > 0 && (
                  <div className="space-y-2">
                    <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-zinc-500">
                      Verified Profiles
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {profileLinks.map((profile) => (
                        <a
                          key={profile.key}
                          href={profile.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#141418] px-2.5 py-1.5 text-[11.5px] font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
                        >
                          {profile.platform ? (
                            <PlatformIcon
                              platform={profile.platform}
                              className="h-3.5 w-3.5"
                            />
                          ) : (
                            <GlobeIcon className="h-3.5 w-3.5 text-zinc-400" />
                          )}
                          <span className="max-w-[130px] truncate">
                            {profile.label}
                          </span>
                          <ExternalLinkIcon className="h-3 w-3 text-zinc-500" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Outreach Hooks */}
                {activeDossier.outreachHooks.length > 0 && (
                  <div className="space-y-2">
                    <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-zinc-500">
                      Outreach Hooks
                    </p>
                    <ul className="space-y-1.5">
                      {activeDossier.outreachHooks.map((hook, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-xs leading-relaxed text-zinc-300"
                        >
                          <span
                            aria-hidden="true"
                            className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]"
                          />
                          <span>{hook}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Provenance Sources */}
                {activeDossier.sources.length > 0 && (
                  <div className="space-y-2">
                    <p className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-zinc-500">
                      Sources
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {activeDossier.sources.slice(0, 6).map((src) => {
                        let hostLabel = src.url;
                        try {
                          hostLabel = new URL(src.url).hostname.replace(
                            /^www\./,
                            ""
                          );
                        } catch {
                          // keep url
                        }
                        return (
                          <a
                            key={src.url}
                            href={src.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={src.title}
                            className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-[#0B0B0E] px-2 py-1 font-mono text-[10.5px] text-zinc-400 transition-colors hover:border-white/20 hover:text-zinc-200"
                          >
                            <span>{hostLabel}</span>
                            <ExternalLinkIcon className="h-2.5 w-2.5" />
                          </a>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Bottom Action Bar */}
              <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-4">
                <button
                  type="button"
                  disabled={isStreaming || outreachBusy || !activeDossierId}
                  onClick={() => void onDraftOutreach("cold_email")}
                  className="fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-[#04120C] transition-[transform,color] duration-300 hover:text-[#04120C] disabled:opacity-50"
                >
                  <MailIcon className="h-3.5 w-3.5" />
                  <span>{outreachBusy ? "Drafting..." : "Draft Cold Email"}</span>
                </button>

                <button
                  type="button"
                  disabled={isSavingPipeline || !dossierUrlAnchor}
                  onClick={() =>
                    isPro
                      ? void onSaveToPipeline(activeDossier)
                      : onUpgradeCheckout()
                  }
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-medium transition-colors disabled:opacity-50 ${
                    isSavedPipeline
                      ? "border-white/[0.20] bg-white/[0.08] text-white"
                      : "border-white/[0.12] bg-white/[0.03] text-zinc-200 hover:border-white/25 hover:text-white"
                  }`}
                >
                  <BookmarkIcon
                    filled={isSavedPipeline}
                    className={`h-3.5 w-3.5 ${
                      isSavedPipeline ? "text-[#10B981]" : ""
                    }`}
                  />
                  <span>
                    {isSavingPipeline
                      ? "Saving..."
                      : isSavedPipeline
                        ? "Saved"
                        : "Save to Pipeline"}
                  </span>
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
