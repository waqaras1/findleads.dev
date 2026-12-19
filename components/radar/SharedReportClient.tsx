"use client";

import { useRef, useState } from "react";
import { getDisplayCompetitors } from "@/lib/radar/domain";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthUpgradeModal } from "@/components/auth/AuthUpgradeModal";
import {
  ArrowRightIcon,
  ExternalLinkIcon,
  FindLeadsMark,
  LockIcon,
  MessageSquareIcon,
  PlatformIcon,
  SearchTrendIcon,
} from "@/components/icons/PlatformIcons";
import { SiteFavicon } from "@/components/icons/SiteFavicon";
import { LeadSortControl } from "@/components/radar/LeadSortControl";
import { MarketSignalBrief } from "@/components/radar/MarketSignalBrief";
import { ReplyStudioDrawer } from "@/components/radar/ReplyStudioDrawer";
import { ShareReportButton } from "@/components/radar/ShareReportButton";
import { trackEvent } from "@/lib/analytics/posthog";
import { defaultIncludeLinkForPlatform } from "@/lib/radar/reply-safety";
import { sortPublicLeads, type LeadSortMode } from "@/lib/radar/sort";
import {
  ALL_PLATFORMS,
  PLATFORM_SHORT_NAMES,
  type Platform,
  type ReplyDraftResponse,
  type ReplyTone,
  type ScanResponse,
  type UnlockedPublicLead,
} from "@/lib/radar/types";

interface SharedReportClientProps {
  initialScan: ScanResponse;
  initialUser: { id: string; email: string } | null;
  initialIsPro: boolean;
}

export function SharedReportClient({
  initialScan,
  initialUser,
  initialIsPro,
}: SharedReportClientProps) {
  const router = useRouter();
  const [scanData, setScanData] = useState<ScanResponse>(initialScan);
  const [user, setUser] = useState<{ id: string; email: string } | null>(
    initialUser
  );
  const [isPro, setIsPro] = useState<boolean>(initialIsPro);

  const [platformFilter, setPlatformFilter] = useState<"all" | Platform>("all");
  const [sortMode, setSortMode] = useState<LeadSortMode>("intent");
  const [activePainId, setActivePainId] = useState<string | null>(null);

  const [activeReplyLead, setActiveReplyLead] =
    useState<UnlockedPublicLead | null>(null);
  const [activeReplyTone, setActiveReplyTone] =
    useState<ReplyTone>("helpful_peer");
  const [activeIncludeLink, setActiveIncludeLink] = useState<boolean>(false);
  const [activeCustomAngle, setActiveCustomAngle] = useState<string>("");
  const [cachedDrafts, setCachedDrafts] = useState<
    Record<string, ReplyDraftResponse>
  >({});
  const [isGeneratingDraft, setIsGeneratingDraft] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [quotaBlocked, setQuotaBlocked] = useState(false);
  const [freeRepliesRemaining, setFreeRepliesRemaining] = useState<
    number | null
  >(initialIsPro ? null : 1);
  const replyAbortRef = useRef<AbortController | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<"auth" | "upgrade">(
    "upgrade"
  );

  const activePainLeadIds =
    activePainId && scanData.marketBrief
      ? (scanData.marketBrief.topPains.find((p) => p.id === activePainId)
          ?.leadIds ?? null)
      : null;

  const filteredLeads = scanData.leads.filter((lead) => {
    if (platformFilter !== "all" && lead.platform !== platformFilter) {
      return false;
    }
    if (activePainLeadIds && !activePainLeadIds.includes(lead.id)) {
      return false;
    }
    return true;
  });
  const sortedLeads = sortPublicLeads(filteredLeads, sortMode);
  const unlockedLeads = sortedLeads.filter(
    (lead): lead is UnlockedPublicLead => !lead.locked
  );
  const redactedLeads = sortedLeads.filter((lead) => lead.locked);

  const getDraftCacheKey = (
    leadId: string,
    tone: ReplyTone,
    includeLink: boolean,
    customAngle: string
  ) => `${leadId}:${tone}:${includeLink ? "1" : "0"}:${customAngle.trim()}`;

  const fetchReplyDraft = async (
    lead: UnlockedPublicLead,
    tone: ReplyTone,
    options?: {
      forceRegenerate?: boolean;
      includeLink?: boolean;
      customAngle?: string;
    }
  ) => {
    const includeLink = options?.includeLink ?? activeIncludeLink;
    const customAngle = options?.customAngle ?? activeCustomAngle;
    const cacheKey = getDraftCacheKey(lead.id, tone, includeLink, customAngle);

    if (!options?.forceRegenerate && cachedDrafts[cacheKey]) {
      setQuotaBlocked(false);
      setReplyError(null);
      setIsGeneratingDraft(false);
      return;
    }

    replyAbortRef.current?.abort();
    const controller = new AbortController();
    replyAbortRef.current = controller;

    setIsGeneratingDraft(true);
    setReplyError(null);
    setQuotaBlocked(false);

    try {
      const response = await fetch("/api/reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          scanId: scanData.scanId,
          leadId: lead.id,
          tone,
          includeLink,
          customAngle: customAngle.trim() || undefined,
          lead: {
            platform: lead.platform,
            community: lead.community,
            title: lead.title,
            snippet: lead.snippet,
            url: lead.url,
            intentType: lead.intentType,
            buyerStage: lead.buyerStage,
            matchReason: lead.matchReason,
            replyAngle: lead.replyAngle,
          },
          profile: scanData.profile,
        }),
      });

      const payload = (await response.json()) as ReplyDraftResponse & {
        error?: string;
        freeRepliesRemaining?: number;
      };

      if (controller.signal.aborted) return;

      if (response.status === 402) {
        setFreeRepliesRemaining(
          typeof payload.freeRepliesRemaining === "number"
            ? payload.freeRepliesRemaining
            : 0
        );
        trackEvent("paywall_viewed", {
          scanId: scanData.scanId,
          leadId: lead.id,
          surface: "drawer_quota",
        });
        setQuotaBlocked(true);
        setIsGeneratingDraft(false);
        return;
      }

      if (!response.ok) {
        setReplyError(
          payload.error ?? "Unable to draft reply right now. Please try again."
        );
        setIsGeneratingDraft(false);
        return;
      }

      setCachedDrafts((prev) => ({ ...prev, [cacheKey]: payload }));
      if (payload.freeRepliesRemaining !== undefined) {
        setFreeRepliesRemaining(payload.freeRepliesRemaining);
      }
      setIsGeneratingDraft(false);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setReplyError("Network error while drafting reply. Please try again.");
      setIsGeneratingDraft(false);
    }
  };

  const handleOpenReplyStudio = (lead: UnlockedPublicLead) => {
    const defaultLink = defaultIncludeLinkForPlatform(lead.platform);
    setActiveReplyLead(lead);
    setActiveReplyTone("helpful_peer");
    setActiveIncludeLink(defaultLink);
    setActiveCustomAngle("");
    setReplyError(null);
    setQuotaBlocked(false);
    void fetchReplyDraft(lead, "helpful_peer", {
      includeLink: defaultLink,
      customAngle: "",
    });
  };

  const activeDraft = activeReplyLead
    ? (cachedDrafts[
        getDraftCacheKey(
          activeReplyLead.id,
          activeReplyTone,
          activeIncludeLink,
          activeCustomAngle
        )
      ] ?? null)
    : null;

  const refreshAfterAuth = async (flowMode: "auth" | "upgrade") => {
    const [meRes, scanRes] = await Promise.all([
      fetch("/api/me", { cache: "no-store" }),
      fetch(`/api/scan/${encodeURIComponent(scanData.scanId)}`, {
        cache: "no-store",
      }),
    ]);

    if (meRes.ok) {
      const meData = (await meRes.json()) as {
        user?: { id: string; email: string } | null;
        isPro?: boolean;
      };
      setUser(meData.user ?? null);
      setIsPro(Boolean(meData.isPro));
      if (meData.isPro) {
        setFreeRepliesRemaining(null);
      }
    }

    if (scanRes.ok) {
      const nextScan = (await scanRes.json()) as ScanResponse;
      setScanData(nextScan);
    }

    if (flowMode === "auth") {
      router.push(`/dashboard?scanId=${encodeURIComponent(scanData.scanId)}`);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA]">
      <header className="sticky top-0 z-40 h-16 border-b border-white/[0.07] bg-[#09090B]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-full max-w-[1040px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/"
              className="inline-flex shrink-0 items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
            >
              <FindLeadsMark className="h-6 w-6" />
              <span className="text-[15px] font-semibold tracking-[-0.02em] text-white">
                FindLeads
                <span className="font-mono font-normal text-zinc-500">.dev</span>
              </span>
            </Link>
            <span
              className="hidden h-3.5 w-px bg-white/[0.12] sm:inline-block"
              aria-hidden="true"
            />
            <span className="hidden truncate text-xs text-zinc-400 sm:inline">
              Shared Buyer Report
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <ShareReportButton
              scanId={scanData.scanId}
              host={scanData.profile.host}
              displayClass="hidden sm:inline-flex"
            />
            <Link
              href="/"
              className="group/scan fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold text-[#04120C] hover:text-[#04120C]"
            >
              <span>Scan Your Product</span>
              <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/scan:translate-x-0.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-[1040px] px-4 pt-10 pb-20 sm:px-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[260px]"
          style={{
            background:
              "radial-gradient(ellipse 65% 180px at 50% 0%, rgba(16, 185, 129, 0.12), transparent 72%)",
          }}
        />

        <div className="flex flex-col justify-between gap-6 pb-8 sm:flex-row sm:items-end">
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-zinc-400">
              <SiteFavicon
                urlOrDomain={scanData.profile.host}
                className="h-4 w-4"
              />
              <span className="font-mono text-zinc-200">
                {scanData.profile.host}
              </span>
              <span className="text-zinc-700" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[#10B981]"
                />
                <span>
                  {scanData.stats.totalFound} live buyer threads ·{" "}
                  {scanData.stats.unlockedCount} unlocked
                </span>
              </span>
            </div>

            <h1 className="fl-heading-group text-3xl font-semibold tracking-[-0.03em] sm:text-4xl">
              <span className="fl-silver-text">
                {scanData.profile.productName}
              </span>
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-zinc-400">
              {scanData.profile.oneLiner}
            </p>

            {(scanData.profile.targetIcp ||
              scanData.profile.pricingSignal ||
              scanData.profile.competitors.length > 0) && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11.5px] text-zinc-400">
                {scanData.profile.targetIcp && (
                  <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 py-1">
                    {scanData.profile.targetIcp}
                  </span>
                )}
                {scanData.profile.pricingSignal && (
                  <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 font-mono text-zinc-300">
                    {scanData.profile.pricingSignal}
                  </span>
                )}
                {getDisplayCompetitors(scanData.profile).length > 0 && (
                  <span className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2.5 py-1">
                    Comparing{" "}
                    {getDisplayCompetitors(scanData.profile).slice(0, 4).join(", ")}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <ShareReportButton
              scanId={scanData.scanId}
              host={scanData.profile.host}
              label="Copy report link"
              className="px-4 py-2 text-xs"
            />
          </div>
        </div>

        <div className="relative rounded-[22px] border border-white/[0.08] bg-white/[0.025] p-1.5 backdrop-blur-sm sm:p-2">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/55 to-transparent"
          />

          <div className="overflow-hidden rounded-[16px] border border-white/[0.09] bg-[#0E0E11]">
            <div className="flex flex-col gap-3 border-b border-white/[0.07] bg-[#0B0B0E] px-4 py-3.5 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
              <div
                role="tablist"
                aria-label="Filter buyer threads by platform"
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
                      onClick={() => setPlatformFilter(filter.id)}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                        isActive
                          ? "border-white/25 bg-white/[0.10] text-white"
                          : "border-white/[0.10] bg-white/[0.04] text-zinc-300 hover:border-white/25 hover:text-white"
                      }`}
                    >
                      {filter.id !== "all" && (
                        <PlatformIcon
                          platform={filter.id}
                          className="h-3 w-3 shrink-0"
                        />
                      )}
                      <span>{filter.label}</span>
                      <span className="font-mono text-[10.5px] tabular-nums text-zinc-400">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <LeadSortControl value={sortMode} onChange={setSortMode} />
            </div>

            {scanData.marketBrief && (
              <MarketSignalBrief
                brief={scanData.marketBrief}
                activePainId={activePainId}
                onSelectPainId={setActivePainId}
              />
            )}

            {sortedLeads.length === 0 ? (
              <div className="px-4 py-12 text-center sm:px-6">
                <p className="text-xs text-zinc-400">
                  No buyer threads matched this platform filter.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {unlockedLeads.map((lead) => (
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

                      <h2 className="text-[14px] font-medium leading-[1.45] text-white sm:text-[14.5px]">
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
                        onClick={() => handleOpenReplyStudio(lead)}
                        className="group/reply fl-sweep [--sweep-bg:#10B981] inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-[border-color,color] duration-300 hover:border-emerald-400 hover:text-[#04120C]"
                      >
                        <MessageSquareIcon className="h-3.5 w-3.5 text-zinc-400 transition-colors duration-300 group-hover/reply:text-[#04120C]" />
                        <span>Draft Reply</span>
                      </button>
                    </div>
                  </article>
                ))}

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

                      <div aria-hidden="true" className="space-y-1.5">
                        <div className="h-3.5 w-4/5 rounded bg-white/[0.06]" />
                        <div className="h-3 w-3/5 rounded bg-white/[0.04]" />
                      </div>

                      <p className="text-xs text-zinc-500">
                        {lead.redactedTitleHint}
                      </p>
                    </div>

                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/[0.08] px-3 py-1 text-[11.5px] font-medium text-amber-300">
                      <LockIcon className="h-3.5 w-3.5 shrink-0" />
                      <span>Locked</span>
                    </span>
                  </article>
                ))}
              </div>
            )}

            <div className="border-t border-white/[0.08] bg-[#0B0B0E] px-4 py-6 sm:px-6">
              <div className="flex flex-col gap-4 rounded-2xl border border-white/[0.12] bg-[#111114] p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1.5">
                  {scanData.stats.lockedCount > 0 ? (
                    <>
                      <div className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-amber-300">
                        <LockIcon className="h-3.5 w-3.5" />
                        <span>Pro access</span>
                      </div>
                      <h2 className="text-base font-semibold text-white">
                        Unlock all {scanData.stats.totalFound} live threads for{" "}
                        {scanData.profile.productName} — $29/mo
                      </h2>
                      <p className="max-w-[540px] text-xs leading-[1.55] text-zinc-400">
                        Reveal every buyer thread link, draft unlimited replies
                        across all 3 tones, and track conversations in your
                        pipeline.
                      </p>
                    </>
                  ) : (
                    <>
                      <h2 className="text-base font-semibold text-white">
                        Want live buyer leads for your own product?
                      </h2>
                      <p className="max-w-[540px] text-xs leading-[1.55] text-zinc-400">
                        Paste any URL to scan 8 founder and tech communities in
                        under 20 seconds.
                      </p>
                    </>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                  {scanData.stats.lockedCount > 0 && !isPro && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthModalMode("upgrade");
                        setAuthModalOpen(true);
                      }}
                      className="fl-cta-emerald fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center justify-center rounded-full px-5 py-2.5 text-xs font-semibold text-[#04120C] hover:text-[#04120C]"
                    >
                      <span>Unlock All {scanData.stats.totalFound} Leads</span>
                    </button>
                  )}
                  <Link
                    href="/"
                    className="group/own fl-sweep [--sweep-bg:#FAFAFA] inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-zinc-200 transition-[border-color,color] duration-300 hover:border-white/70 hover:text-[#09090B]"
                  >
                    <span>Scan your own URL free</span>
                    <ArrowRightIcon className="h-3.5 w-3.5 transition-transform duration-300 group-hover/own:translate-x-0.5" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      <ReplyStudioDrawer
        open={Boolean(activeReplyLead)}
        mode="live"
        scanId={scanData.scanId}
        lead={activeReplyLead}
        profile={scanData.profile}
        activeTone={activeReplyTone}
        includeLink={activeIncludeLink}
        customAngle={activeCustomAngle}
        draft={activeDraft}
        isLoading={isGeneratingDraft}
        quotaBlocked={quotaBlocked}
        errorMessage={replyError}
        isPro={isPro}
        freeRepliesRemaining={freeRepliesRemaining}
        onSelectTone={(tone) => {
          setActiveReplyTone(tone);
          if (activeReplyLead) {
            void fetchReplyDraft(activeReplyLead, tone);
          }
        }}
        onToggleIncludeLink={(next) => {
          setActiveIncludeLink(next);
          if (activeReplyLead) {
            void fetchReplyDraft(activeReplyLead, activeReplyTone, {
              forceRegenerate: true,
              includeLink: next,
            });
          }
        }}
        onApplyCustomAngle={(angle) => {
          setActiveCustomAngle(angle);
          if (activeReplyLead) {
            void fetchReplyDraft(activeReplyLead, activeReplyTone, {
              forceRegenerate: true,
              customAngle: angle,
            });
          }
        }}
        onRegenerate={() => {
          if (activeReplyLead) {
            void fetchReplyDraft(activeReplyLead, activeReplyTone, {
              forceRegenerate: true,
            });
          }
        }}
        onRetry={() => {
          if (activeReplyLead) {
            void fetchReplyDraft(activeReplyLead, activeReplyTone, {
              forceRegenerate: true,
            });
          }
        }}
        onClose={() => {
          replyAbortRef.current?.abort();
          setActiveReplyLead(null);
          setQuotaBlocked(false);
          setReplyError(null);
        }}
        onOpenUpgrade={() => {
          setActiveReplyLead(null);
          setAuthModalMode("upgrade");
          setAuthModalOpen(true);
        }}
      />

      <AuthUpgradeModal
        open={authModalOpen}
        mode={authModalMode}
        user={user}
        isPro={isPro}
        lockedCount={scanData.stats.lockedCount}
        activeScanId={scanData.scanId}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={refreshAfterAuth}
        onOpenDashboard={() =>
          router.push(`/dashboard?scanId=${encodeURIComponent(scanData.scanId)}`)
        }
      />
    </div>
  );
}
