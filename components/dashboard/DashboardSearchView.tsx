"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import {
  ArrowRightIcon,
  BookmarkIcon,
  CheckIcon,
  ExternalLinkIcon,
  GlobeIcon,
  LockIcon,
  MessageSquareIcon,
  PlatformIcon,
  SearchTrendIcon,
} from "@/components/icons/PlatformIcons";
import { normalizeProductUrl } from "@/components/hero/HeroSection";
import {
  ALL_PLATFORMS,
  PLATFORM_SHORT_NAMES,
  type Platform,
  type ScanResponse,
  type UnlockedPublicLead,
} from "@/lib/radar/types";

const QUICK_EXAMPLES = [
  { label: "Linear", domain: "linear.app", url: "https://linear.app" },
  { label: "Cal.com", domain: "cal.com", url: "https://cal.com" },
] as const;

const TELEMETRY_STEPS = [
  "1. Reading page",
  "2. Understanding product",
  "3. Searching discussions",
  "4. Ranking buyer intent",
] as const;

export type SearchStatus = "idle" | "scanning" | "loaded" | "error";

interface DashboardSearchViewProps {
  urlInput: string;
  onUrlInputChange: (value: string) => void;
  status: SearchStatus;
  scanStartedAt: number | null;
  scanData: ScanResponse | null;
  errorMessage: string | null;
  isPro: boolean;
  savedUrls: Set<string>;
  savingLeadId: string | null;
  selectedReplyLeadId: string | null;
  checkoutLoading: boolean;
  onStartScan: (normalizedUrl: string, host: string) => void;
  onRescan: () => void;
  onSelectLeadForReply: (lead: UnlockedPublicLead) => void;
  onSaveLead: (lead: UnlockedPublicLead) => void;
  onUpgradeCheckout: () => void;
}

export function DashboardSearchView({
  urlInput,
  onUrlInputChange,
  status,
  scanStartedAt,
  scanData,
  errorMessage,
  isPro,
  savedUrls,
  savingLeadId,
  selectedReplyLeadId,
  checkoutLoading,
  onStartScan,
  onRescan,
  onSelectLeadForReply,
  onSaveLead,
  onUpgradeCheckout,
}: DashboardSearchViewProps) {
  const [validationError, setValidationError] = useState<string | null>(null);
  const [filterSelection, setFilterSelection] = useState<{
    scanId: string | null;
    filter: "all" | Platform;
  }>({ scanId: null, filter: "all" });
  const [nowMs, setNowMs] = useState(0);

  const currentScanId = scanData?.scanId ?? null;
  const platformFilter =
    filterSelection.scanId === currentScanId ? filterSelection.filter : "all";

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
  const activeStepIndex =
    elapsedMs < 750 ? 0 : elapsedMs < 1800 ? 1 : elapsedMs < 4200 ? 2 : 3;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = normalizeProductUrl(urlInput);
    if (!parsed.ok) {
      setValidationError(parsed.message);
      return;
    }
    setValidationError(null);
    onStartScan(parsed.data.normalizedUrl, parsed.data.host);
  };

  const handlePreset = (domain: string, url: string) => {
    setValidationError(null);
    onUrlInputChange(domain);
    const parsed = normalizeProductUrl(url);
    if (parsed.ok) {
      onStartScan(parsed.data.normalizedUrl, parsed.data.host);
    }
  };

  const filteredLeads = (scanData?.leads ?? []).filter((lead) =>
    platformFilter === "all" ? true : lead.platform === platformFilter
  );
  const unlockedLeads = filteredLeads.filter(
    (lead): lead is UnlockedPublicLead => !lead.locked
  );
  const redactedLeads = filteredLeads.filter((lead) => lead.locked);

  return (
    <div className="flex flex-col">
      <div className="border-b border-white/[0.07] px-4 py-4 sm:px-6">
        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-white/[0.12] bg-[#111114] p-1.5 transition-colors focus-within:border-emerald-500/50">
            <GlobeIcon className="ml-2.5 h-4 w-4 shrink-0 text-zinc-400" />
            <label htmlFor="dashboard-url-input" className="sr-only">
              Product URL
            </label>
            <input
              id="dashboard-url-input"
              type="text"
              inputMode="url"
              spellCheck={false}
              value={urlInput}
              onChange={(event) => {
                onUrlInputChange(event.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="Paste a product URL (e.g. linear.app)"
              className="min-w-0 flex-1 bg-transparent px-1.5 py-1.5 text-sm text-white placeholder:text-zinc-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={status === "scanning"}
              className="group/btn fl-sweep [--sweep-bg:#FAFAFA] inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#04120C] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_-4px_rgba(16,185,129,0.40)] transition-[transform,color] duration-300 hover:text-[#04120C] disabled:opacity-60"
            >
              <span>Find Buyers</span>
              <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/btn:translate-x-0.5" />
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {status === "idle" &&
              QUICK_EXAMPLES.map((example) => (
                <button
                  key={example.domain}
                  type="button"
                  onClick={() => handlePreset(example.domain, example.url)}
                  className="cursor-pointer rounded-full border border-white/[0.10] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
                >
                  {example.label}
                </button>
              ))}

            {status === "loaded" && (
              <button
                type="button"
                onClick={onRescan}
                className="cursor-pointer rounded-full border border-white/[0.10] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/25 hover:text-white"
              >
                Rescan
              </button>
            )}
          </div>
        </form>

        {validationError && (
          <p role="alert" className="mt-2 pl-2 text-xs text-amber-300">
            {validationError}
          </p>
        )}
      </div>

      {status === "idle" && (
        <div className="mx-auto flex w-full max-w-2xl flex-col items-start px-4 py-14 sm:px-6">
          <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-zinc-500">
            Live Search
          </p>
          <h1 className="mt-2.5 text-2xl font-semibold tracking-[-0.03em] text-white">
            Find people actively asking for tools like yours.
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            Enter any product domain above to scan live threads across Reddit,
            X, LinkedIn, and Hacker News, or launch a quick search below.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            {QUICK_EXAMPLES.map((example) => (
              <button
                key={example.domain}
                type="button"
                onClick={() => handlePreset(example.domain, example.url)}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/[0.12] bg-[#111114] px-4 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white"
              >
                <span>{example.label}</span>
                <span className="font-mono text-[11px] text-zinc-500">
                  {example.domain}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {status === "scanning" && (
        <div>
          <div className="flex flex-col gap-3 border-b border-white/[0.06] bg-[#0B0B0E] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {TELEMETRY_STEPS.map((label, idx) => {
                const isDone = idx < activeStepIndex;
                const isCurrent = idx === activeStepIndex;
                return (
                  <div
                    key={label}
                    className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                      isCurrent
                        ? "text-white"
                        : isDone
                          ? "text-zinc-300"
                          : "text-zinc-600"
                    }`}
                  >
                    {isDone ? (
                      <CheckIcon className="h-3.5 w-3.5 text-[#10B981]" />
                    ) : isCurrent ? (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-[#10B981]"
                        aria-hidden="true"
                      />
                    ) : (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-zinc-700"
                        aria-hidden="true"
                      />
                    )}
                    <span>{label}</span>
                  </div>
                );
              })}
            </div>

            <span className="shrink-0 font-mono text-xs tabular-nums text-zinc-400">
              {(elapsedMs / 1000).toFixed(1).padStart(4, "0")}s
            </span>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="space-y-2.5 px-4 py-4 sm:px-6">
                <div className="flex items-center gap-2">
                  <span className="h-5 w-5 animate-pulse rounded bg-white/[0.05]" />
                  <span className="h-3.5 w-32 animate-pulse rounded bg-white/[0.05]" />
                </div>
                <span className="block h-4 w-4/5 animate-pulse rounded bg-white/[0.04]" />
                <span className="block h-3.5 w-3/5 animate-pulse rounded bg-white/[0.03]" />
              </div>
            ))}
          </div>
        </div>
      )}

      {status === "error" && (
        <div className="mx-auto max-w-lg px-4 py-14 text-center sm:px-6">
          <p className="text-sm font-medium text-white">
            {errorMessage ?? "Unable to complete live search right now."}
          </p>
          <p className="mt-1.5 text-xs text-zinc-400">
            Check the product URL and try searching again.
          </p>
          <div className="mt-5 flex justify-center gap-2.5">
            <button
              type="button"
              onClick={onRescan}
              className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center rounded-full bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#04120C] hover:text-[#04120C]"
            >
              <span>Retry Search</span>
            </button>
          </div>
        </div>
      )}

      {status === "loaded" && scanData && (
        <div>
          <div className="flex flex-col gap-3.5 border-b border-white/[0.06] bg-[#0B0B0E] px-4 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-sm font-semibold text-white">
                  {scanData.profile.productName}
                </h1>
                <span className="text-xs text-zinc-500">
                  {scanData.profile.category}
                </span>
                {scanData.profile.competitors.length > 0 && (
                  <span className="text-xs text-zinc-500">
                    · Comparing:{" "}
                    <span className="text-zinc-300">
                      {scanData.profile.competitors.join(", ")}
                    </span>
                  </span>
                )}
              </div>
              <p className="text-xs leading-[1.5] text-zinc-400">
                {scanData.profile.oneLiner}
              </p>
            </div>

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
                      <PlatformIcon platform={tab.id} className="h-3 w-3 shrink-0" />
                    )}
                    <span>{tab.label}</span>
                    <span className="font-mono text-[10.5px] tabular-nums text-zinc-400">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {filteredLeads.length === 0 ? (
            <div className="px-4 py-12 text-center sm:px-6">
              <p className="text-xs text-zinc-400">
                No matching threads found for this filter.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {unlockedLeads.map((lead) => {
                const isSaved = savedUrls.has(lead.url);
                const isSaving = savingLeadId === lead.id;
                const isSelected = selectedReplyLeadId === lead.id;
                return (
                  <article
                    key={lead.id}
                    className="flex flex-col gap-3 px-4 py-4 transition-colors hover:bg-white/[0.02] sm:flex-row sm:items-start sm:justify-between sm:gap-5 sm:px-6"
                  >
                    <div className="min-w-0 flex-1 space-y-1.5">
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
                          {isSaving ? "Saving..." : isSaved ? "Saved" : "Save"}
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
                        <span>{isSelected ? "Selected" : "Draft Reply"}</span>
                      </button>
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
                    {scanData.stats.lockedCount} more high-intent threads found
                    for {scanData.profile.productName}
                  </p>
                  <p className="text-xs text-zinc-400">
                    Unlock every thread link, unlimited Reply Studio drafts, and
                    your saved pipeline.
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
        </div>
      )}
    </div>
  );
}
