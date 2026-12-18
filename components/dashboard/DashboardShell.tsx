"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DashboardBillingView } from "@/components/dashboard/DashboardBillingView";
import { DashboardPipelineView } from "@/components/dashboard/DashboardPipelineView";
import {
  type DashboardScanTrigger,
  DashboardSearchView,
  type SearchStatus,
} from "@/components/dashboard/DashboardSearchView";
import {
  BellIcon,
  BookmarkIcon,
  FindLeadsMark,
  MenuIcon,
  SearchIcon,
  XCloseIcon,
} from "@/components/icons/PlatformIcons";
import { SiteFavicon } from "@/components/icons/SiteFavicon";
import { ReplyStudioDrawer } from "@/components/radar/ReplyStudioDrawer";
import {
  identifyUser,
  resetAnalyticsUser,
  trackEvent,
} from "@/lib/analytics/posthog";
import type { AlertFrequency } from "@/lib/auth/plan";
import { defaultIncludeLinkForPlatform } from "@/lib/radar/reply-safety";
import type { RecentScanSummary } from "@/lib/radar/store";
import { runStreamingScan } from "@/lib/radar/stream-client";
import type {
  Platform,
  PipelineStatus,
  ProductProfile,
  ReplyDraftResponse,
  ReplyProfileSummary,
  ReplyTone,
  SavedLead,
  ScanResponse,
  UnlockedPublicLead,
} from "@/lib/radar/types";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

export type DashboardViewTab = "search" | "pipeline" | "billing";

interface MePayload {
  authenticated: boolean;
  user: { id: string; email: string } | null;
  plan: "free" | "pro";
  isPro: boolean;
  alertFrequency: AlertFrequency;
  alertPlatforms: Platform[];
  alertWebhookUrl?: string | null;
}

interface DashboardShellProps {
  initialUser: { id: string; email: string };
  initialIsPro: boolean;
  initialAlertFrequency: AlertFrequency;
  initialAlertPlatforms: Platform[];
  initialAlertWebhookUrl: string | null;
  initialRecentScans: RecentScanSummary[];
  initialView: DashboardViewTab;
  initialScanId: string | null;
}

const DEFAULT_REPLY_PROFILE: ReplyProfileSummary = {
  productName: "Your Product",
  host: "example.com",
  oneLiner: "",
  category: "Software",
  competitors: [],
};

export function DashboardShell({
  initialUser,
  initialIsPro,
  initialAlertFrequency,
  initialAlertPlatforms,
  initialAlertWebhookUrl,
  initialRecentScans,
  initialView,
  initialScanId,
}: DashboardShellProps) {
  const router = useRouter();
  const [user, setUser] = useState(initialUser);
  const [isPro, setIsPro] = useState(initialIsPro);
  const [alertFrequency, setAlertFrequency] = useState(initialAlertFrequency);
  const [alertPlatforms, setAlertPlatforms] = useState(initialAlertPlatforms);
  const [alertWebhookUrl, setAlertWebhookUrl] = useState<string | null>(
    initialAlertWebhookUrl
  );
  const [recentScans, setRecentScans] = useState(initialRecentScans);

  const [activeView, setActiveView] = useState<DashboardViewTab>(initialView);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [urlInput, setUrlInput] = useState("");
  const [scanStatus, setScanStatus] = useState<SearchStatus>(
    initialScanId ? "scanning" : "idle"
  );
  const [scanStartedAt, setScanStartedAt] = useState<number | null>(
    initialScanId ? 0 : null
  );
  const [scanStage, setScanStage] = useState<
    "reading" | "profiling" | "searching" | "scoring" | null
  >(null);
  const [understoodProfile, setUnderstoodProfile] = useState<Omit<
    ProductProfile,
    "queries"
  > | null>(null);
  const [platformCounts, setPlatformCounts] = useState<
    Partial<Record<Platform, number>>
  >({});
  const [scanData, setScanData] = useState<ScanResponse | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const [savedLeads, setSavedLeads] = useState<SavedLead[]>([]);
  const [savingLeadId, setSavingLeadId] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [activeReplyLead, setActiveReplyLead] =
    useState<UnlockedPublicLead | null>(null);
  const [activeReplyTone, setActiveReplyTone] =
    useState<ReplyTone>("helpful_peer");
  const [activeIncludeLink, setActiveIncludeLink] = useState(false);
  const [activeCustomAngle, setActiveCustomAngle] = useState("");
  const [cachedDrafts, setCachedDrafts] = useState<
    Record<string, ReplyDraftResponse>
  >({});
  const [isGeneratingDraft, setIsGeneratingDraft] = useState(false);
  const [quotaBlocked, setQuotaBlocked] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [freeRepliesRemaining, setFreeRepliesRemaining] = useState<
    number | null
  >(initialIsPro ? null : 1);

  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  const scanAbortRef = useRef<AbortController | null>(null);
  const replyAbortRef = useRef<AbortController | null>(null);

  const fetchPipeline = useCallback(async () => {
    try {
      const response = await fetch("/api/pipeline", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { leads?: SavedLead[] };
      if (Array.isArray(data.leads)) {
        setSavedLeads(data.leads);
      }
    } catch {
      // Non-blocking
    }
  }, []);

  const fetchRecentScans = useCallback(async () => {
    try {
      const response = await fetch("/api/scans", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { scans?: RecentScanSummary[] };
      if (Array.isArray(data.scans)) {
        setRecentScans(data.scans);
      }
    } catch {
      // Non-blocking
    }
  }, []);

  const loadScanById = useCallback(async (scanId: string) => {
    setScanStartedAt(Date.now());
    setScanStatus("scanning");
    setScanError(null);

    try {
      const response = await fetch(`/api/scan/${encodeURIComponent(scanId)}`, {
        cache: "no-store",
      });
      if (!response.ok) {
        setScanStatus("idle");
        return;
      }
      const payload = (await response.json()) as ScanResponse;
      setScanData(payload);
      setScanStatus("loaded");
      setIsPro(payload.isPro);
      setUrlInput(payload.profile.host);
    } catch {
      setScanError("Unable to load saved search.");
      setScanStatus("error");
    }
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const response = await fetch("/api/me", { cache: "no-store" });
      if (!response.ok) return null;
      const me = (await response.json()) as MePayload;
      if (me.user) {
        setUser(me.user);
        identifyUser(me.user.id, { plan: me.plan, email: me.user.email });
      }
      setIsPro(me.isPro);
      setAlertFrequency(me.alertFrequency);
      setAlertPlatforms(me.alertPlatforms);
      if (me.alertWebhookUrl !== undefined) {
        setAlertWebhookUrl(me.alertWebhookUrl);
      }
      if (me.isPro) {
        setFreeRepliesRemaining(null);
        setQuotaBlocked(false);
        await fetchPipeline();
      }
      return me;
    } catch {
      return null;
    }
  }, [fetchPipeline]);

  useEffect(() => {
    identifyUser(initialUser.id, {
      plan: initialIsPro ? "pro" : "free",
      email: initialUser.email,
    });
  }, [initialUser.id, initialUser.email, initialIsPro]);

  useEffect(() => {
    let active = true;

    const bootstrap = async () => {
      const params = new URLSearchParams(window.location.search);
      const upgraded = params.get("upgraded") === "true";
      const sessionId = params.get("session_id");
      const scanIdParam = params.get("scanId") ?? initialScanId;
      const canceled = params.get("checkout_canceled") === "true";

      if (upgraded && sessionId) {
        try {
          const verifyRes = await fetch(
            `/api/stripe/verify-session?session_id=${encodeURIComponent(sessionId)}`,
            { cache: "no-store" }
          );
          if (verifyRes.ok && active) {
            trackEvent("upgraded", { scanId: scanIdParam ?? null });
            setBannerNotice(
              "Pro plan active — all live threads and Reply Studio tones are unlocked."
            );
          } else if (active) {
            const verifyErr = (await verifyRes.json().catch(() => ({}))) as {
              error?: string;
            };
            if (verifyErr.error) {
              setBannerNotice(verifyErr.error);
            }
          }
        } catch {
          // Webhook may complete asynchronously
        }
      } else if (canceled && active) {
        setBannerNotice(
          "Checkout canceled — your Free workspace remains ready."
        );
      }

      const me = await refreshMe();
      if (scanIdParam && active) {
        await loadScanById(scanIdParam);
      }
      if (active) {
        await fetchRecentScans();
        if (me?.isPro || initialIsPro) {
          await fetchPipeline();
        }
      }

      if (upgraded || canceled || sessionId) {
        const nextQuery = params.get("view")
          ? `?view=${encodeURIComponent(params.get("view") as string)}`
          : "";
        window.history.replaceState({}, "", `/dashboard${nextQuery}`);
      }
    };

    void bootstrap();

    return () => {
      active = false;
    };
  }, [
    fetchPipeline,
    fetchRecentScans,
    initialIsPro,
    initialScanId,
    loadScanById,
    refreshMe,
  ]);

  const runLiveScan = async (params: DashboardScanTrigger) => {
    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;

    trackEvent("scan_started", {
      host: params.host,
      mode: params.mode,
      trigger: "dashboard",
    });
    setActiveView("search");
    setMobileNavOpen(false);
    setScanStartedAt(Date.now());
    setScanStatus("scanning");
    setScanStage(params.mode === "competitor" ? "profiling" : "reading");
    setUnderstoodProfile(null);
    setPlatformCounts({});
    setScanError(null);
    setDrawerOpen(false);
    setActiveReplyLead(null);

    try {
      const payload = await runStreamingScan(
        {
          mode: params.mode,
          ...(params.mode === "competitor"
            ? { query: params.competitorQuery }
            : { url: params.normalizedUrl }),
          ...(params.customCompetitors?.length
            ? { customCompetitors: params.customCompetitors }
            : {}),
          diffAgainstPrevious: Boolean(params.diffAgainstPrevious),
          bypassCache: Boolean(params.bypassCache || params.diffAgainstPrevious),
        },
        controller.signal,
        {
          onStage: (stage) => {
            if (!controller.signal.aborted) {
              setScanStage(stage);
            }
          },
          onProductUnderstood: (profile) => {
            if (!controller.signal.aborted) {
              setUnderstoodProfile(profile);
            }
          },
          onPlatformDone: (platform, count) => {
            if (!controller.signal.aborted) {
              setPlatformCounts((prev) => ({ ...prev, [platform]: count }));
            }
          },
        }
      );

      if (controller.signal.aborted) return;

      setScanData(payload);
      setScanStatus("loaded");
      setIsPro(payload.isPro);
      if (payload.profile.scanMode === "url") {
        setUrlInput(payload.profile.host);
      }
      trackEvent("leads_loaded", {
        scanId: payload.scanId,
        host: payload.profile.host,
        totalFound: payload.stats.totalFound,
        unlockedCount: payload.stats.unlockedCount,
        lockedCount: payload.stats.lockedCount,
        durationMs: payload.durationMs,
        isPro: payload.isPro,
      });
      void fetchRecentScans();
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setScanError(
        error instanceof Error
          ? error.message
          : "Network error while searching. Please try again."
      );
      setScanStatus("error");
    }
  };

  const handleUpgradeCheckout = async () => {
    setCheckoutLoading(true);
    try {
      const activeId = scanData?.scanId ?? undefined;
      const response = await fetch("/api/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scanId: activeId }),
      });

      const payload = (await response.json()) as {
        url?: string;
        error?: string;
      };

      if (!response.ok || !payload.url) {
        setBannerNotice(
          payload.error ?? "Unable to start Stripe Checkout right now."
        );
        setCheckoutLoading(false);
        return;
      }

      trackEvent("checkout_started", { scanId: activeId ?? null });
      window.location.assign(payload.url);
    } catch {
      setBannerNotice("Network error connecting to Stripe Checkout.");
      setCheckoutLoading(false);
    }
  };

  const getDraftCacheKey = (
    leadId: string,
    tone: ReplyTone,
    includeLink: boolean,
    angle: string
  ) => `${leadId}:${tone}:${includeLink ? "1" : "0"}:${angle.trim()}`;

  const fetchLiveReplyDraft = async (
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
          scanId: scanData?.scanId,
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
          profile: scanData?.profile,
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
          scanId: scanData?.scanId ?? null,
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
    setDrawerOpen(true);
    void fetchLiveReplyDraft(lead, "helpful_peer", {
      includeLink: defaultLink,
      customAngle: "",
    });
  };

  const handleSelectTone = (tone: ReplyTone) => {
    setActiveReplyTone(tone);
    if (!activeReplyLead) return;
    void fetchLiveReplyDraft(activeReplyLead, tone);
  };

  const handleToggleIncludeLink = (nextIncludeLink: boolean) => {
    setActiveIncludeLink(nextIncludeLink);
    if (!activeReplyLead) return;
    void fetchLiveReplyDraft(activeReplyLead, activeReplyTone, {
      includeLink: nextIncludeLink,
      customAngle: activeCustomAngle,
    });
  };

  const handleApplyCustomAngle = (nextAngle: string) => {
    setActiveCustomAngle(nextAngle);
    if (!activeReplyLead) return;
    void fetchLiveReplyDraft(activeReplyLead, activeReplyTone, {
      includeLink: activeIncludeLink,
      customAngle: nextAngle,
    });
  };

  const handleRegenerateReply = () => {
    if (!activeReplyLead) return;
    void fetchLiveReplyDraft(activeReplyLead, activeReplyTone, {
      forceRegenerate: true,
      includeLink: activeIncludeLink,
      customAngle: activeCustomAngle,
    });
  };

  const handleSaveLead = async (
    lead: UnlockedPublicLead,
    options?: { status?: PipelineStatus; lastReplyDraft?: string }
  ) => {
    if (!isPro) {
      void handleUpgradeCheckout();
      return;
    }

    setSavingLeadId(lead.id);
    try {
      const response = await fetch("/api/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scanId: scanData?.scanId ?? null,
          leadId: lead.id,
          platform: lead.platform,
          community: lead.community,
          title: lead.title,
          snippet: lead.snippet,
          url: lead.url,
          score: lead.score,
          intentType: lead.intentType,
          status: options?.status ?? "new",
          lastReplyDraft: options?.lastReplyDraft,
        }),
      });

      if (!response.ok) return;
      const data = (await response.json()) as { lead?: SavedLead };
      if (data.lead) {
        const saved = data.lead;
        setSavedLeads((prev) => [
          saved,
          ...prev.filter((item) => item.id !== saved.id),
        ]);
      }
    } finally {
      setSavingLeadId(null);
    }
  };

  const handleUpdatePipelineStatus = async (
    id: string,
    nextStatus: PipelineStatus
  ) => {
    const response = await fetch(`/api/pipeline/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!response.ok) return;
    const data = (await response.json()) as { lead?: SavedLead };
    if (data.lead) {
      const updated = data.lead;
      setSavedLeads((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
    }
  };

  const handleUpdatePipelineNotes = async (
    id: string,
    notes: string | null
  ): Promise<boolean> => {
    const response = await fetch(`/api/pipeline/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes }),
    });
    if (!response.ok) return false;
    const data = (await response.json()) as { lead?: SavedLead };
    if (data.lead) {
      const updated = data.lead;
      setSavedLeads((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
    }
    return true;
  };

  const handleDeletePipelineLead = async (id: string) => {
    const response = await fetch(`/api/pipeline/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!response.ok) return;
    setSavedLeads((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSaveAlerts = async (
    frequency: AlertFrequency,
    platforms: Platform[],
    webhookUrl?: string | null
  ): Promise<{ ok: boolean; error?: string }> => {
    const response = await fetch("/api/me/alerts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        alertFrequency: frequency,
        alertPlatforms: platforms,
        ...(webhookUrl !== undefined ? { alertWebhookUrl: webhookUrl } : {}),
      }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      alertWebhookUrl?: string | null;
      error?: string;
    };
    if (!response.ok) {
      return { ok: false, error: data.error };
    }
    setAlertFrequency(frequency);
    setAlertPlatforms(platforms);
    if (data.alertWebhookUrl !== undefined) {
      setAlertWebhookUrl(data.alertWebhookUrl);
    } else if (webhookUrl !== undefined) {
      setAlertWebhookUrl(webhookUrl);
    }
    return { ok: true };
  };

  const handleSignOut = async () => {
    const supabase = createBrowserSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    trackEvent("user_signed_out");
    resetAnalyticsUser();
    router.push("/");
    router.refresh();
  };

  const savedUrls = new Set(savedLeads.map((lead) => lead.url));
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
  const replyProfile: ReplyProfileSummary =
    scanData?.profile ?? DEFAULT_REPLY_PROFILE;

  const renderSidebarBody = () => (
    <>
      <div className="flex h-14 items-center justify-between border-b border-white/[0.06] px-4">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
        >
          <FindLeadsMark className="h-5 w-5 shrink-0" />
          <span className="text-sm font-semibold tracking-[-0.02em] text-white">
            FindLeads
            <span className="font-mono font-normal text-zinc-500">.dev</span>
          </span>
        </Link>

        {isPro ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-200">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-[#10B981]"
            />
            <span>Pro</span>
          </span>
        ) : (
          <span className="text-[11px] font-medium text-zinc-500">Free</span>
        )}
      </div>

      <nav aria-label="Workspace navigation" className="space-y-0.5 px-2.5 py-3">
        <button
          type="button"
          onClick={() => {
            setActiveView("search");
            setMobileNavOpen(false);
          }}
          className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
            activeView === "search"
              ? "bg-white/[0.07] text-white"
              : "text-zinc-400 hover:bg-white/[0.03] hover:text-white"
          }`}
        >
          <SearchIcon className="h-3.5 w-3.5 shrink-0" />
          <span>Live Search</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveView("pipeline");
            setMobileNavOpen(false);
          }}
          className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
            activeView === "pipeline"
              ? "bg-white/[0.07] text-white"
              : "text-zinc-400 hover:bg-white/[0.03] hover:text-white"
          }`}
        >
          <span className="inline-flex items-center gap-2.5">
            <BookmarkIcon className="h-3.5 w-3.5 shrink-0" />
            <span>Pipeline</span>
          </span>
          <span className="font-mono text-[11px] tabular-nums text-zinc-500">
            {savedLeads.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveView("billing");
            setMobileNavOpen(false);
          }}
          className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
            activeView === "billing"
              ? "bg-white/[0.07] text-white"
              : "text-zinc-400 hover:bg-white/[0.03] hover:text-white"
          }`}
        >
          <BellIcon className="h-3.5 w-3.5 shrink-0" />
          <span>Alerts &amp; Billing</span>
        </button>
      </nav>

      <div className="mt-2 flex-1 overflow-y-auto border-t border-white/[0.06] px-2.5 pt-3">
        <p className="mb-1.5 px-2 text-[10.5px] font-medium uppercase tracking-[0.12em] text-zinc-500">
          Recent Searches
        </p>

        {recentScans.length === 0 ? (
          <p className="px-2 py-2 text-xs text-zinc-600">No searches yet</p>
        ) : (
          <div className="space-y-0.5 pb-3">
            {recentScans.map((scan) => {
              const isSelectedScan =
                activeView === "search" && scanData?.scanId === scan.scanId;
              return (
                <button
                  key={scan.scanId}
                  type="button"
                  onClick={() => {
                    setActiveView("search");
                    setMobileNavOpen(false);
                    void loadScanById(scan.scanId);
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                    isSelectedScan
                      ? "bg-white/[0.07] text-white"
                      : "text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-200"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {scan.host.includes(".") ? (
                      <SiteFavicon
                        urlOrDomain={scan.host}
                        className="h-3.5 w-3.5"
                      />
                    ) : (
                      <SearchIcon className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    )}
                    <span className="truncate font-medium">{scan.host}</span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-zinc-500">
                    {scan.totalFound}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="space-y-2.5 border-t border-white/[0.06] p-3">
        {!isPro && (
          <button
            type="button"
            disabled={checkoutLoading}
            onClick={() => void handleUpgradeCheckout()}
            className="w-full cursor-pointer rounded-lg border border-white/[0.12] bg-white/[0.04] px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-white/25 hover:text-white disabled:opacity-60"
          >
            {checkoutLoading ? "Redirecting..." : "Upgrade to Pro · $29/mo"}
          </button>
        )}

        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-[12px] text-zinc-400">
            {user.email}
          </span>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="shrink-0 cursor-pointer text-[12px] font-medium text-zinc-400 transition-colors hover:text-white"
          >
            Sign out
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen bg-[#09090B] text-[#FAFAFA]">
      <aside className="hidden w-[236px] shrink-0 flex-col border-r border-white/[0.07] bg-[#0C0C0F] lg:flex">
        {renderSidebarBody()}
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            aria-hidden="true"
            onClick={() => setMobileNavOpen(false)}
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
          />
          <aside className="relative z-10 flex h-full w-[260px] flex-col border-r border-white/[0.08] bg-[#0C0C0F]">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close workspace navigation"
              className="absolute top-3.5 right-3 rounded-md p-1 text-zinc-400 hover:text-white lg:hidden"
            >
              <XCloseIcon className="h-4 w-4" />
            </button>
            {renderSidebarBody()}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-white/[0.07] bg-[#0C0C0F] px-4 lg:hidden">
          <Link href="/" className="inline-flex items-center gap-2">
            <FindLeadsMark className="h-5 w-5 shrink-0" />
            <span className="text-sm font-semibold tracking-[-0.02em] text-white">
              FindLeads
              <span className="font-mono font-normal text-zinc-500">.dev</span>
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open workspace menu"
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.10] bg-white/[0.03] px-2.5 py-1.5 text-xs font-medium text-zinc-200"
          >
            <MenuIcon className="h-4 w-4" />
            <span>
              {activeView === "search"
                ? "Live Search"
                : activeView === "pipeline"
                  ? "Pipeline"
                  : "Alerts & Billing"}
            </span>
          </button>
        </header>

        {bannerNotice && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 border-b border-white/[0.08] bg-[#111114] px-4 py-2.5 text-xs text-zinc-200 sm:px-6"
          >
            <span>{bannerNotice}</span>
            <button
              type="button"
              onClick={() => setBannerNotice(null)}
              className="shrink-0 cursor-pointer text-[11px] font-medium text-zinc-400 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        <main className="flex-1">
          {activeView === "search" && (
            <DashboardSearchView
              urlInput={urlInput}
              onUrlInputChange={setUrlInput}
              status={scanStatus}
              scanStartedAt={scanStartedAt}
              scanStage={scanStage}
              understoodProfile={understoodProfile}
              platformCounts={platformCounts}
              scanData={scanData}
              errorMessage={scanError}
              isPro={isPro}
              savedUrls={savedUrls}
              savingLeadId={savingLeadId}
              selectedReplyLeadId={activeReplyLead?.id ?? null}
              checkoutLoading={checkoutLoading}
              onStartScan={(params) => void runLiveScan(params)}
              onRescan={(options) => {
                if (scanData?.profile) {
                  const isCompetitor =
                    scanData.profile.scanMode === "competitor";
                  void runLiveScan({
                    mode: isCompetitor ? "competitor" : "url",
                    ...(isCompetitor
                      ? {
                          competitorQuery:
                            scanData.profile.competitors[0] ??
                            scanData.profile.host,
                        }
                      : { normalizedUrl: scanData.profile.url }),
                    host: scanData.profile.host,
                    customCompetitors: options?.customCompetitors,
                    diffAgainstPrevious: options?.diffAgainstPrevious ?? true,
                    bypassCache: true,
                  });
                }
              }}
              onSelectLeadForReply={handleOpenReplyStudio}
              onSaveLead={(lead) => void handleSaveLead(lead)}
              onUpgradeCheckout={() => void handleUpgradeCheckout()}
            />
          )}

          {activeView === "pipeline" && (
            <DashboardPipelineView
              leads={savedLeads}
              isPro={isPro}
              checkoutLoading={checkoutLoading}
              onUpdateStatus={handleUpdatePipelineStatus}
              onUpdateNotes={handleUpdatePipelineNotes}
              onDeleteLead={handleDeletePipelineLead}
              onDraftReply={handleOpenReplyStudio}
              onUpgradeCheckout={() => void handleUpgradeCheckout()}
            />
          )}

          {activeView === "billing" && (
            <DashboardBillingView
              userEmail={user.email}
              isPro={isPro}
              alertFrequency={alertFrequency}
              alertPlatforms={alertPlatforms}
              alertWebhookUrl={alertWebhookUrl}
              checkoutLoading={checkoutLoading}
              onSaveAlerts={handleSaveAlerts}
              onUpgradeCheckout={() => void handleUpgradeCheckout()}
            />
          )}
        </main>
      </div>

      <ReplyStudioDrawer
        open={drawerOpen}
        mode="live"
        scanId={scanData?.scanId ?? null}
        lead={activeReplyLead}
        profile={replyProfile}
        activeTone={activeReplyTone}
        includeLink={activeIncludeLink}
        customAngle={activeCustomAngle}
        draft={activeDraft}
        isLoading={isGeneratingDraft}
        quotaBlocked={quotaBlocked}
        errorMessage={replyError}
        isPro={isPro}
        freeRepliesRemaining={freeRepliesRemaining}
        isSavedPipeline={
          activeReplyLead ? savedUrls.has(activeReplyLead.url) : false
        }
        isSavingPipeline={
          activeReplyLead ? savingLeadId === activeReplyLead.id : false
        }
        onSelectTone={handleSelectTone}
        onToggleIncludeLink={handleToggleIncludeLink}
        onApplyCustomAngle={handleApplyCustomAngle}
        onRegenerate={handleRegenerateReply}
        onRetry={handleRegenerateReply}
        onSaveAndMarkReplied={(replyText) => {
          if (activeReplyLead) {
            void handleSaveLead(activeReplyLead, {
              status: "replied",
              lastReplyDraft: replyText,
            });
          }
        }}
        onClose={() => setDrawerOpen(false)}
        onOpenUpgrade={() => void handleUpgradeCheckout()}
      />
    </div>
  );
}
