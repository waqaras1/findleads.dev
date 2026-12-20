"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DashboardBillingView } from "@/components/dashboard/DashboardBillingView";
import {
  type CreateMonitorPayload,
  DashboardMonitorsView,
} from "@/components/dashboard/DashboardMonitorsView";
import { DashboardPipelineView } from "@/components/dashboard/DashboardPipelineView";
import { DashboardRadarArt } from "@/components/dashboard/DashboardRadarArt";
import { DashboardResearchView } from "@/components/dashboard/DashboardResearchView";
import {
  type DashboardScanTrigger,
  DashboardSearchView,
  type SearchStatus,
} from "@/components/dashboard/DashboardSearchView";
import { ProWelcomeModal } from "@/components/dashboard/ProWelcomeModal";
import {
  type OnboardingCompletePayload,
  OnboardingWelcomeModal,
} from "@/components/dashboard/OnboardingWelcomeModal";
import {
  ArrowRightIcon,
  BellIcon,
  BookmarkIcon,
  CheckIcon,
  FindLeadsMark,
  MenuIcon,
  PlatformIcon,
  RadarMonitorIcon,
  SearchIcon,
  UserSearchIcon,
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
import {
  getOnboardingStorageKey,
  type OnboardingGoal,
  shouldAutoOpenOnboarding,
} from "@/lib/radar/onboarding";
import { defaultIncludeLinkForPlatform } from "@/lib/radar/reply-safety";
import {
  normalizeResearchModelChoice,
  type ResearchModelChoice,
} from "@/lib/radar/llm-models";
import type { RecentScanSummary } from "@/lib/radar/store";
import { runStreamingScan } from "@/lib/radar/stream-client";
import { extractAuthorFromLeadContext } from "@/lib/research/handoff";
import {
  isDossierIdentityCompatible,
  isDossierRecordIdentityConsistent,
  sanitizeDossierEmailAttribution,
} from "@/lib/research/utils";
import type {
  DossierHistoryRecord,
  LeadDossier,
  OutreachDraftPayload,
  ResearchAgentStreamEvent,
  ResearchChatMessage,
  ResearchLeadContext,
  ResearchTraceStep,
  SelectedCandidateContext,
} from "@/lib/research/types";
import {
  ALL_PLATFORMS,
  type BrandVoiceProfile,
  type MonitorHitRecord,
  type MonitorRecord,
  type MonitorRunSummary,
  type Platform,
  type PipelineStatus,
  type ProductProfile,
  type ReplyDraftResponse,
  type ReplyProfileSummary,
  type ReplyTone,
  type SavedLead,
  type ScanResponse,
  type UnlockedPublicLead,
} from "@/lib/radar/types";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

function doesDossierMatchCurrentTarget(
  dossier: LeadDossier,
  targetLabel: string
): boolean {
  const cleanLabel = targetLabel.split(/\s*[·|]\s*/)[0]?.trim() ?? "";
  if (!cleanLabel) return true;
  return isDossierIdentityCompatible({
    record: {
      fullName: dossier.fullName,
      inputQuery: cleanLabel,
      dossier,
    },
    targetQuery: cleanLabel,
  });
}

export type DashboardViewTab =
  | "search"
  | "research"
  | "monitors"
  | "pipeline"
  | "billing";

interface MePayload {
  authenticated: boolean;
  user: {
    id: string;
    email: string;
    displayName?: string | null;
    onboardingCompleted?: boolean;
    onboardingGoal?: OnboardingGoal | null;
  } | null;
  plan: "free" | "pro";
  isPro: boolean;
  alertFrequency: AlertFrequency;
  alertPlatforms: Platform[];
  alertWebhookUrl?: string | null;
  emailDigestEnabled?: boolean;
  brandVoice?: BrandVoiceProfile | null;
  onboardingCompleted?: boolean;
  onboardingGoal?: OnboardingGoal | null;
  availableModels?: Record<ResearchModelChoice, boolean>;
}

interface DashboardShellProps {
  xSearchConfigured?: boolean;
  initialUser: {
    id: string;
    email: string;
    displayName?: string | null;
    onboardingCompleted?: boolean;
    onboardingGoal?: OnboardingGoal | null;
  };
  initialIsPro: boolean;
  initialAlertFrequency: AlertFrequency;
  initialAlertPlatforms: Platform[];
  initialAlertWebhookUrl: string | null;
  initialEmailDigestEnabled: boolean;
  initialBrandVoice: BrandVoiceProfile | null;
  initialRecentScans: RecentScanSummary[];
  initialRecentDossiers?: DossierHistoryRecord[];
  initialAvailableModels?: Record<ResearchModelChoice, boolean>;
  initialView: DashboardViewTab;
  initialScanId: string | null;
  initialUpgraded?: boolean;
  initialSessionId?: string | null;
}

const DEFAULT_REPLY_PROFILE: ReplyProfileSummary = {
  productName: "Your Product",
  host: "example.com",
  oneLiner: "",
  category: "Software",
  competitors: [],
};

export function DashboardShell({
  xSearchConfigured = true,
  initialUser,
  initialIsPro,
  initialAlertFrequency,
  initialAlertPlatforms,
  initialAlertWebhookUrl,
  initialEmailDigestEnabled,
  initialBrandVoice,
  initialRecentScans,
  initialRecentDossiers = [],
  initialAvailableModels,
  initialView,
  initialScanId,
  initialUpgraded = false,
  initialSessionId = null,
}: DashboardShellProps) {
  const router = useRouter();
  const [user, setUser] = useState(initialUser);
  const [isPro, setIsPro] = useState(initialIsPro);
  const [pendingUpgradeCelebration, setPendingUpgradeCelebration] = useState(
    Boolean(initialUpgraded)
  );
  const [upgradeSyncStatus, setUpgradeSyncStatus] = useState<
    "idle" | "syncing"
  >(Boolean(initialUpgraded && !initialIsPro) ? "syncing" : "idle");
  const [proWelcomeOpen, setProWelcomeOpen] = useState(
    Boolean(initialUpgraded && initialIsPro)
  );
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [pendingOnboardingSearch, setPendingOnboardingSearch] = useState<{
    id: number;
    mode: "url" | "competitor";
    query: string;
  } | null>(null);
  const [pendingOnboardingPrompt, setPendingOnboardingPrompt] = useState<{
    id: number;
    prompt: string;
  } | null>(null);
  const [focusSearchSignal, setFocusSearchSignal] = useState(0);
  const [alertFrequency, setAlertFrequency] = useState(initialAlertFrequency);
  const [alertPlatforms, setAlertPlatforms] = useState(initialAlertPlatforms);
  const [alertWebhookUrl, setAlertWebhookUrl] = useState<string | null>(
    initialAlertWebhookUrl
  );
  const [emailDigestEnabled, setEmailDigestEnabled] = useState(
    initialEmailDigestEnabled
  );
  const [brandVoice, setBrandVoice] = useState<BrandVoiceProfile | null>(
    initialBrandVoice
  );
  const [recentScans, setRecentScans] = useState(initialRecentScans);

  const [dossiers, setDossiers] = useState<DossierHistoryRecord[]>(
    initialRecentDossiers
  );
  const [activeDossierId, setActiveDossierId] = useState<string | null>(null);
  const [activeDossier, setActiveDossier] = useState<LeadDossier | null>(null);
  const [researchMessages, setResearchMessages] = useState<
    ResearchChatMessage[]
  >([]);
  const [researchSteps, setResearchSteps] = useState<ResearchTraceStep[]>([]);
  const [researchStreaming, setResearchStreaming] = useState(false);
  const [researchSending, setResearchSending] = useState(false);
  const [isArtifactOpen, setIsArtifactOpen] = useState(false);
  const [researchTargetLabel, setResearchTargetLabel] = useState<string | null>(
    null
  );
  const [researchComposerInput, setResearchComposerInput] = useState("");
  const [outreachBusy, setOutreachBusy] = useState(false);
  const [researchError, setResearchError] = useState<{
    message: string;
    code?: string;
  } | null>(null);
  const [savingDossierId, setSavingDossierId] = useState<string | null>(null);
  const [researchModelChoice, setResearchModelChoice] =
    useState<ResearchModelChoice>("auto");
  const [availableModels, setAvailableModels] = useState<
    Record<ResearchModelChoice, boolean>
  >(
    initialAvailableModels ?? {
      auto: true,
      gemini: true,
      claude: false,
      openai: true,
    }
  );
  const researchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const saved = window.localStorage.getItem("fl_research_model");
        if (saved) {
          setResearchModelChoice(normalizeResearchModelChoice(saved));
        }
      } catch {
        // Ignore storage errors
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleChangeResearchModel = useCallback(
    (next: ResearchModelChoice) => {
      setResearchModelChoice(next);
      try {
        window.localStorage.setItem("fl_research_model", next);
      } catch {
        // Ignore storage errors
      }
    },
    []
  );

  const [monitors, setMonitors] = useState<MonitorRecord[]>([]);
  const [monitorHits, setMonitorHits] = useState<MonitorHitRecord[]>([]);
  const [monitoringBusy, setMonitoringBusy] = useState(false);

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
  const [replyProfileOverride, setReplyProfileOverride] =
    useState<ReplyProfileSummary | null>(null);
  const [activeReplyTone, setActiveReplyTone] =
    useState<ReplyTone>("helpful_peer");
  const [activeIncludeLink, setActiveIncludeLink] = useState(false);
  const [activeValueOnly, setActiveValueOnly] = useState(false);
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
  const [lastDismissed, setLastDismissed] = useState<{
    lead: UnlockedPublicLead;
    index: number;
  } | null>(null);

  const scanAbortRef = useRef<AbortController | null>(null);
  const replyAbortRef = useRef<AbortController | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const proWelcomeDismissedRef = useRef(false);
  const upgradeTrackedRef = useRef(false);
  const activeScanIdRef = useRef<string | null>(initialScanId);

  useEffect(() => {
    activeScanIdRef.current = scanData?.scanId ?? initialScanId;
  }, [initialScanId, scanData?.scanId]);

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

  const monitorsFetchedRef = useRef(false);
  const monitorsDeferredRef = useRef(false);

  const fetchMonitors = useCallback(async () => {
    monitorsFetchedRef.current = true;
    try {
      const response = await fetch("/api/monitors", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as {
        monitors?: MonitorRecord[];
        hits?: MonitorHitRecord[];
      };
      if (Array.isArray(data.monitors)) {
        setMonitors(data.monitors);
      }
      if (Array.isArray(data.hits)) {
        setMonitorHits(data.hits);
      }
    } catch {
      // Non-blocking
    }
  }, []);

  const scheduleDeferredMonitorsFetch = useCallback(() => {
    if (monitorsFetchedRef.current || monitorsDeferredRef.current) return;
    monitorsDeferredRef.current = true;
    const run = () => {
      if (!monitorsFetchedRef.current) {
        void fetchMonitors();
      }
    };
    const idleWindow = window as Window & {
      requestIdleCallback?: (
        callback: () => void,
        options?: { timeout: number }
      ) => number;
    };
    if (typeof idleWindow.requestIdleCallback === "function") {
      idleWindow.requestIdleCallback(run, { timeout: 1500 });
    } else {
      window.setTimeout(run, 350);
    }
  }, [fetchMonitors]);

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

  const refreshMe = useCallback(
    async (opts?: { skipSideFetches?: boolean }) => {
      try {
        const response = await fetch("/api/me", { cache: "no-store" });
        if (!response.ok) return null;
        const me = (await response.json()) as MePayload;
        if (me.user) {
          setUser({
            ...me.user,
            displayName: me.user.displayName ?? null,
            onboardingCompleted:
              me.onboardingCompleted ?? me.user.onboardingCompleted ?? false,
            onboardingGoal: me.onboardingGoal ?? me.user.onboardingGoal ?? null,
          });
          identifyUser(me.user.id, { plan: me.plan, email: me.user.email });
        }
        setIsPro(me.isPro);
        setAlertFrequency(me.alertFrequency);
        setAlertPlatforms(me.alertPlatforms);
        if (me.alertWebhookUrl !== undefined) {
          setAlertWebhookUrl(me.alertWebhookUrl);
        }
        if (typeof me.emailDigestEnabled === "boolean") {
          setEmailDigestEnabled(me.emailDigestEnabled);
        }
        if (me.brandVoice !== undefined) {
          setBrandVoice(me.brandVoice);
        }
        if (me.availableModels) {
          setAvailableModels(me.availableModels);
        }
        if (me.isPro) {
          setFreeRepliesRemaining(null);
          setQuotaBlocked(false);
          if (!opts?.skipSideFetches) {
            await Promise.all([fetchPipeline(), fetchMonitors()]);
          }
        }
        return me;
      } catch {
        return null;
      }
    },
    [fetchMonitors, fetchPipeline]
  );

  useEffect(() => {
    identifyUser(initialUser.id, {
      plan: initialIsPro ? "pro" : "free",
      email: initialUser.email,
    });
  }, [initialUser.id, initialUser.email, initialIsPro]);

  useEffect(() => {
    if (
      !pendingUpgradeCelebration ||
      !isPro ||
      proWelcomeDismissedRef.current
    ) {
      return;
    }

    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled || proWelcomeDismissedRef.current) return;
      setUpgradeSyncStatus("idle");
      setBannerNotice(null);
      setProWelcomeOpen(true);
      setPendingUpgradeCelebration(false);

      if (!upgradeTrackedRef.current) {
        upgradeTrackedRef.current = true;
        trackEvent("upgraded", { scanId: activeScanIdRef.current ?? null });
      }

      const targetScanId = activeScanIdRef.current;
      if (targetScanId) {
        void loadScanById(targetScanId);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isPro, loadScanById, pendingUpgradeCelebration]);

  const welcomeEmailAttemptedRef = useRef(false);

  useEffect(() => {
    if (welcomeEmailAttemptedRef.current) return;
    welcomeEmailAttemptedRef.current = true;
    void (async () => {
      try {
        await fetch("/api/me/welcome-email", {
          method: "POST",
          cache: "no-store",
        });
      } catch {
        // Non-blocking: welcome email is best-effort
      }
    })();
  }, []);

  const bootstrapStartedRef = useRef(false);

  useEffect(() => {
    if (bootstrapStartedRef.current) return;
    bootstrapStartedRef.current = true;
    let active = true;

    const bootstrap = async () => {
      const params = new URLSearchParams(window.location.search);
      const urlCanceled = params.get("checkout_canceled") === "true";
      const urlWantsUpgrade = params.get("upgrade") === "1";
      const urlUpgradedReturn =
        params.has("upgraded") || params.has("session_id");
      const scanIdParam = params.get("scanId") ?? initialScanId;

      if (
        params.has("upgraded") ||
        params.has("session_id") ||
        urlCanceled ||
        urlWantsUpgrade
      ) {
        const cleanParams = new URLSearchParams();
        const viewParam = params.get("view");
        if (viewParam) {
          cleanParams.set("view", viewParam);
        }
        const nextQuery = cleanParams.toString()
          ? `?${cleanParams.toString()}`
          : "";
        window.history.replaceState({}, "", `/dashboard${nextQuery}`);
      }

      if (urlCanceled && active) {
        setBannerNotice(
          "Checkout canceled — your Free workspace remains ready."
        );
      }

      const initialTasks: Array<Promise<unknown>> = [
        ...(scanIdParam ? [loadScanById(scanIdParam)] : []),
        ...(initialIsPro ? [fetchPipeline()] : []),
      ];

      let currentMe: MePayload | null = null;
      if (initialUpgraded && !initialIsPro) {
        await Promise.all([...initialTasks, fetchRecentScans()]);
        if (initialSessionId && active) {
          try {
            const confirmRes = await fetch("/api/stripe/confirm", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ sessionId: initialSessionId }),
            });
            if (confirmRes.ok && active) {
              currentMe = await refreshMe({ skipSideFetches: true });
            }
          } catch {
            // Fall through to webhook /api/me polling loop
          }
        }

        if ((!currentMe || !currentMe.isPro) && active) {
          for (let attempt = 0; attempt < 12; attempt++) {
            if (!active) break;
            currentMe = await refreshMe({ skipSideFetches: true });
            if (currentMe?.isPro) break;
            await new Promise((resolve) => setTimeout(resolve, 1000));
          }
        }

        if (active && (!currentMe || !currentMe.isPro)) {
          setUpgradeSyncStatus("idle");
        }
        if (active && currentMe?.isPro) {
          await Promise.all([fetchPipeline(), fetchMonitors()]);
        }
      } else if (initialUpgraded || urlUpgradedReturn) {
        const [, meResult] = await Promise.all([
          Promise.all([...initialTasks, fetchRecentScans()]),
          refreshMe({ skipSideFetches: true }),
        ]);
        currentMe = meResult;
        if (active && currentMe?.isPro && !initialIsPro) {
          await Promise.all([fetchPipeline(), fetchMonitors()]);
        }
      } else {
        await Promise.all(initialTasks);
      }

      const effectiveIsPro = currentMe?.isPro ?? initialIsPro;
      if (active && effectiveIsPro && !monitorsFetchedRef.current) {
        scheduleDeferredMonitorsFetch();
      }
      if (urlWantsUpgrade && !effectiveIsPro && active) {
        setActiveView("billing");
        setBannerNotice("Signed in — ready to unlock Pro below.");
      }
    };

    void bootstrap();

    return () => {
      active = false;
    };
  }, [
    fetchMonitors,
    fetchPipeline,
    fetchRecentScans,
    initialIsPro,
    initialScanId,
    initialSessionId,
    initialUpgraded,
    loadScanById,
    refreshMe,
    scheduleDeferredMonitorsFetch,
  ]);

  useEffect(() => {
    if (activeView === "monitors" && !monitorsFetchedRef.current) {
      monitorsFetchedRef.current = true;
      void fetchMonitors();
    }
  }, [activeView, fetchMonitors]);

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
    setLastDismissed(null);
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }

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
          timeWindow: params.timeWindow ?? "30d",
          ...(params.excludeKeywords?.length
            ? { excludeKeywords: params.excludeKeywords }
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
    angle: string,
    valueOnly: boolean
  ) =>
    `${leadId}:${tone}:${includeLink ? "1" : "0"}:${valueOnly ? "1" : "0"}:${angle.trim()}`;

  const fetchLiveReplyDraft = async (
    lead: UnlockedPublicLead,
    tone: ReplyTone,
    options?: {
      forceRegenerate?: boolean;
      includeLink?: boolean;
      valueOnly?: boolean;
      customAngle?: string;
      profileOverride?: ReplyProfileSummary | null;
    }
  ) => {
    const valueOnly = options?.valueOnly ?? activeValueOnly;
    const includeLink = valueOnly
      ? false
      : (options?.includeLink ?? activeIncludeLink);
    const customAngle = options?.customAngle ?? activeCustomAngle;
    const resolvedProfileForCall =
      options?.profileOverride ?? replyProfileOverride ?? scanData?.profile;
    const cacheKey = getDraftCacheKey(
      lead.id,
      tone,
      includeLink,
      customAngle,
      valueOnly
    );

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
          valueOnly,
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
          profile: resolvedProfileForCall,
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

  const handleOpenReplyStudio = (
    lead: UnlockedPublicLead,
    profileOverride?: ReplyProfileSummary | null
  ) => {
    const defaultLink = defaultIncludeLinkForPlatform(lead.platform);
    setActiveReplyLead(lead);
    setReplyProfileOverride(profileOverride ?? null);
    setActiveReplyTone("helpful_peer");
    setActiveIncludeLink(defaultLink);
    setActiveValueOnly(false);
    setActiveCustomAngle("");
    setReplyError(null);
    setQuotaBlocked(false);
    setDrawerOpen(true);
    void fetchLiveReplyDraft(lead, "helpful_peer", {
      includeLink: defaultLink,
      valueOnly: false,
      customAngle: "",
      profileOverride: profileOverride ?? null,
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
      valueOnly: activeValueOnly,
      customAngle: activeCustomAngle,
    });
  };

  const handleToggleValueOnly = (nextValueOnly: boolean) => {
    setActiveValueOnly(nextValueOnly);
    const nextInclude = nextValueOnly ? false : activeIncludeLink;
    if (nextValueOnly) {
      setActiveIncludeLink(false);
    }
    if (!activeReplyLead) return;
    void fetchLiveReplyDraft(activeReplyLead, activeReplyTone, {
      includeLink: nextInclude,
      valueOnly: nextValueOnly,
      customAngle: activeCustomAngle,
    });
  };

  const handleApplyCustomAngle = (nextAngle: string) => {
    setActiveCustomAngle(nextAngle);
    if (!activeReplyLead) return;
    void fetchLiveReplyDraft(activeReplyLead, activeReplyTone, {
      includeLink: activeIncludeLink,
      valueOnly: activeValueOnly,
      customAngle: nextAngle,
    });
  };

  const handleRegenerateReply = () => {
    if (!activeReplyLead) return;
    void fetchLiveReplyDraft(activeReplyLead, activeReplyTone, {
      forceRegenerate: true,
      includeLink: activeIncludeLink,
      valueOnly: activeValueOnly,
      customAngle: activeCustomAngle,
    });
  };

  const handleSaveLead = async (
    lead: UnlockedPublicLead,
    options?: {
      status?: PipelineStatus;
      lastReplyDraft?: string;
      mentionedProduct?: boolean;
    }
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
          ...(typeof options?.mentionedProduct === "boolean"
            ? { mentionedProduct: options.mentionedProduct }
            : {}),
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

  const handleDismissLead = async (lead: UnlockedPublicLead) => {
    if (!scanData) return;
    const idx = scanData.leads.findIndex((item) => item.id === lead.id);
    if (idx === -1) return;

    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
    }

    setLastDismissed({ lead, index: idx });
    setScanData((prev) => {
      if (!prev) return prev;
      const nextLeads = prev.leads.filter((item) => item.id !== lead.id);
      return {
        ...prev,
        leads: nextLeads,
        stats: {
          ...prev.stats,
          totalFound: Math.max(0, prev.stats.totalFound - 1),
          unlockedCount: nextLeads.filter((item) => !item.locked).length,
          lockedCount: nextLeads.filter((item) => item.locked).length,
        },
      };
    });

    if (activeReplyLead?.id === lead.id) {
      setDrawerOpen(false);
      setActiveReplyLead(null);
    }

    dismissTimerRef.current = setTimeout(() => {
      setLastDismissed(null);
      dismissTimerRef.current = null;
    }, 5500);

    try {
      await fetch("/api/dismissed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: lead.url,
          host: scanData.profile.host,
        }),
      });
    } catch {
      // Non-fatal optimistic dismiss
    }
  };

  const handleUndoDismiss = async () => {
    if (!lastDismissed) return;
    const { lead, index } = lastDismissed;
    if (dismissTimerRef.current) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
    setLastDismissed(null);

    setScanData((prev) => {
      if (!prev) return prev;
      if (prev.leads.some((item) => item.id === lead.id)) return prev;
      const nextLeads = [...prev.leads];
      const insertAt = Math.min(Math.max(0, index), nextLeads.length);
      nextLeads.splice(insertAt, 0, lead);
      return {
        ...prev,
        leads: nextLeads,
        stats: {
          ...prev.stats,
          totalFound: prev.stats.totalFound + 1,
          unlockedCount: nextLeads.filter((item) => !item.locked).length,
          lockedCount: nextLeads.filter((item) => item.locked).length,
        },
      };
    });

    try {
      await fetch(`/api/dismissed?url=${encodeURIComponent(lead.url)}`, {
        method: "DELETE",
      });
    } catch {
      // Non-fatal undo
    }
  };

  const handleSaveAlerts = async (
    frequency: AlertFrequency,
    platforms: Platform[],
    options?: { webhookUrl?: string | null; emailDigestEnabled?: boolean }
  ): Promise<{ ok: boolean; error?: string }> => {
    const response = await fetch("/api/me/alerts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        alertFrequency: frequency,
        alertPlatforms: platforms,
        ...(options?.webhookUrl !== undefined
          ? { alertWebhookUrl: options.webhookUrl }
          : {}),
        ...(options?.emailDigestEnabled !== undefined
          ? { emailDigestEnabled: options.emailDigestEnabled }
          : {}),
      }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      alertWebhookUrl?: string | null;
      emailDigestEnabled?: boolean;
      error?: string;
    };
    if (!response.ok) {
      return { ok: false, error: data.error };
    }
    setAlertFrequency(frequency);
    setAlertPlatforms(platforms);
    if (data.alertWebhookUrl !== undefined) {
      setAlertWebhookUrl(data.alertWebhookUrl);
    } else if (options?.webhookUrl !== undefined) {
      setAlertWebhookUrl(options.webhookUrl);
    }
    if (typeof data.emailDigestEnabled === "boolean") {
      setEmailDigestEnabled(data.emailDigestEnabled);
    } else if (typeof options?.emailDigestEnabled === "boolean") {
      setEmailDigestEnabled(options.emailDigestEnabled);
    }
    return { ok: true };
  };

  const handleSaveBrandVoice = async (
    voice: BrandVoiceProfile
  ): Promise<{
    ok: boolean;
    error?: string;
    brandVoice?: BrandVoiceProfile | null;
  }> => {
    const response = await fetch("/api/me/voice", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ brandVoice: voice }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      brandVoice?: BrandVoiceProfile | null;
      error?: string;
    };
    if (!response.ok) {
      return { ok: false, error: data.error };
    }
    setBrandVoice(data.brandVoice ?? null);
    setCachedDrafts({});
    return { ok: true, brandVoice: data.brandVoice ?? null };
  };

  const handleCreateMonitor = async (
    payload: CreateMonitorPayload & {
      customCompetitors?: string[];
      excludeKeywords?: string[];
    }
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!isPro) {
      void handleUpgradeCheckout();
      return { ok: false, error: "Pro plan required." };
    }

    const response = await fetch("/api/monitors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await response.json().catch(() => ({}))) as {
      monitor?: MonitorRecord;
      error?: string;
    };
    if (!response.ok || !data.monitor) {
      return { ok: false, error: data.error ?? "Unable to create monitor." };
    }
    const created = data.monitor;
    setMonitors((prev) => [
      created,
      ...prev.filter((item) => item.id !== created.id),
    ]);
    return { ok: true };
  };

  const handleMonitorCurrentScan = async () => {
    if (!scanData) return;
    if (!isPro) {
      void handleUpgradeCheckout();
      return;
    }

    setMonitoringBusy(true);
    const isCompetitor = scanData.profile.scanMode === "competitor";
    const target = isCompetitor
      ? (scanData.profile.competitors[0] ?? scanData.profile.productName)
      : scanData.profile.url;
    const res = await handleCreateMonitor({
      mode: isCompetitor ? "competitor" : "url",
      target,
      productName: scanData.profile.productName,
      timeWindow: scanData.timeWindow ?? "7d",
      minScore: 7.5,
      customCompetitors: scanData.profile.competitors,
      excludeKeywords: scanData.excludeKeywords,
    });
    setMonitoringBusy(false);
    if (res.ok) {
      setBannerNotice(
        `Monitoring ${scanData.profile.host} — recurring matches will appear in Monitors.`
      );
    } else if (res.error) {
      setBannerNotice(res.error);
    }
  };

  const handleToggleMonitorActive = async (id: string, active: boolean) => {
    const response = await fetch(`/api/monitors/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      monitor?: MonitorRecord;
      error?: string;
    };
    if (!response.ok || !data.monitor) {
      if (data.error) setBannerNotice(data.error);
      return;
    }
    const updated = data.monitor;
    setMonitors((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
  };

  const handleRunMonitorNow = async (
    id: string
  ): Promise<{ ok: boolean; summary?: MonitorRunSummary; error?: string }> => {
    const response = await fetch(
      `/api/monitors/${encodeURIComponent(id)}/run`,
      { method: "POST" }
    );
    const data = (await response.json().catch(() => ({}))) as {
      summary?: MonitorRunSummary;
      error?: string;
    };
    if (!response.ok || !data.summary) {
      return { ok: false, error: data.error ?? "Monitor check failed." };
    }
    await fetchMonitors();
    return { ok: true, summary: data.summary };
  };

  const handleDeleteMonitor = async (id: string) => {
    const response = await fetch(`/api/monitors/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!response.ok) return;
    setMonitors((prev) => prev.filter((item) => item.id !== id));
    setMonitorHits((prev) => prev.filter((item) => item.monitorId !== id));
  };

  const fetchDossiers = useCallback(async () => {
    try {
      const response = await fetch("/api/research/dossiers", {
        cache: "no-store",
      });
      if (!response.ok) return;
      const data = (await response.json()) as {
        dossiers?: DossierHistoryRecord[];
      };
      if (Array.isArray(data.dossiers)) {
        setDossiers(data.dossiers);
      }
    } catch {
      // Non-blocking
    }
  }, []);

  const handleMarkHitsRead = async (hitIds?: string[]) => {
    const idSet =
      Array.isArray(hitIds) && hitIds.length > 0 ? new Set(hitIds) : null;
    setMonitorHits((prev) =>
      prev.map((hit) =>
        !idSet || idSet.has(hit.id) ? { ...hit, isRead: true } : hit
      )
    );
    try {
      await fetch("/api/monitors/hits/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(hitIds ? { hitIds } : {}),
      });
    } catch {
      // Non-blocking
    }
  };

  const runResearchAgent = useCallback(
    async (
      prompt: string,
      options?: {
        dossierId?: string | null;
        leadContext?: ResearchLeadContext;
        selectedCandidate?: SelectedCandidateContext;
        forceRefresh?: boolean;
      }
    ) => {
      const cleanPrompt = prompt.trim();
      if (!cleanPrompt) return;

      setResearchComposerInput("");

      researchAbortRef.current?.abort();
      const controller = new AbortController();
      researchAbortRef.current = controller;

      const optimisticUserMsg: ResearchChatMessage = {
        id: `user-${Date.now()}`,
        role: "user",
        content: cleanPrompt,
        createdAt: new Date().toISOString(),
      };

      const historyPayload = researchMessages.slice(-8).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      setResearchMessages((prev) => [...prev, optimisticUserMsg]);
      setResearchSteps([]);
      setResearchError(null);
      setResearchSending(true);
      setResearchStreaming(false);

      let completedDossierId: string | null = options?.dossierId ?? null;
      let startedResearchTurn = false;
      let receivedDossier = false;
      let currentTargetLabel: string | null =
        options?.selectedCandidate?.fullName ?? null;

      const isUpgradeErrorCode = (code?: string) =>
        code === "PRO_REQUIRED" ||
        code === "MONTHLY_QUOTA_REACHED" ||
        code === "RESEARCH_QUOTA_EXCEEDED";

      const pushErrorTurn = (rawReason: string, code?: string) => {
        const reason =
          rawReason.trim() ||
          "Live sources didn't respond cleanly for this lookup.";
        setResearchError(null);
        setIsArtifactOpen(false);
        setResearchMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            role: "assistant",
            kind: "error",
            content: reason,
            errorMeta: {
              code,
              retryPrompt: cleanPrompt,
              targetLabel: currentTargetLabel || cleanPrompt,
              reason,
            },
            createdAt: new Date().toISOString(),
          },
        ]);
      };

      try {
        const response = await fetch("/api/research/agent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            prompt: cleanPrompt,
            history: historyPayload,
            ...(options?.dossierId ? { dossierId: options.dossierId } : {}),
            ...(options?.leadContext ? { leadContext: options.leadContext } : {}),
            ...(options?.selectedCandidate
              ? { selectedCandidate: options.selectedCandidate }
              : {}),
            ...(options?.forceRefresh ? { forceRefresh: true } : {}),
            modelChoice: researchModelChoice,
          }),
        });

        if (!response.ok || !response.body) {
          const errData = (await response.json().catch(() => ({}))) as {
            error?: string;
            message?: string;
            code?: string;
          };
          const errMsg =
            errData.message ||
            errData.error ||
            "Live sources didn't respond cleanly for this lookup.";
          if (isUpgradeErrorCode(errData.code)) {
            setResearchError({ message: errMsg, code: errData.code });
          } else {
            pushErrorTurn(errMsg, errData.code ?? "upstream");
          }
          setResearchSending(false);
          setResearchStreaming(false);
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        const handleEvent = (line: string) => {
          if (!line.trim()) return;
          let event: ResearchAgentStreamEvent;
          try {
            event = JSON.parse(line) as ResearchAgentStreamEvent;
          } catch {
            return;
          }

          if (event.type === "mode") {
            if (event.mode === "research") {
              startedResearchTurn = true;
              if (!options?.forceRefresh) {
                setActiveDossier(null);
                setActiveDossierId(null);
              }
              setResearchStreaming(true);
              setIsArtifactOpen(true);
              currentTargetLabel = event.targetLabel || currentTargetLabel;
              setResearchTargetLabel(event.targetLabel || null);
            } else {
              setResearchStreaming(false);
              if (startedResearchTurn && !receivedDossier) {
                setIsArtifactOpen(false);
              }
            }
          } else if (event.type === "step") {
            setResearchSteps((prev) => {
              const idx = prev.findIndex((s) => s.id === event.step.id);
              if (idx >= 0) {
                const next = [...prev];
                next[idx] = event.step;
                return next;
              }
              return [...prev, event.step];
            });
          } else if (event.type === "dossier") {
            receivedDossier = true;
            const safeIncoming = sanitizeDossierEmailAttribution(event.dossier);
            if (
              currentTargetLabel &&
              !doesDossierMatchCurrentTarget(safeIncoming, currentTargetLabel)
            ) {
              // Reject a mismatched dossier hydration (another person's record)
              setIsArtifactOpen(false);
            } else {
              setActiveDossier(safeIncoming);
            }
            if (event.dossier.id) {
              setActiveDossierId(event.dossier.id);
              completedDossierId = event.dossier.id;
            }
          } else if (event.type === "message") {
            if (event.message.kind === "not_found") {
              setIsArtifactOpen(false);
            }
            setResearchMessages((prev) => [...prev, event.message]);
          } else if (event.type === "done") {
            if (startedResearchTurn && !receivedDossier && !event.dossierId) {
              setIsArtifactOpen(false);
            }
            if (event.dossierId) {
              completedDossierId = event.dossierId;
              setActiveDossierId(event.dossierId);
            }
          } else if (event.type === "error") {
            if (startedResearchTurn && !receivedDossier) {
              setIsArtifactOpen(false);
            }
            const errMsg =
              event.message ||
              event.error ||
              "Live sources didn't respond cleanly for this lookup.";
            if (isUpgradeErrorCode(event.code)) {
              setResearchError({ message: errMsg, code: event.code });
            } else {
              pushErrorTurn(errMsg, event.code ?? "upstream");
            }
          }
        };

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) handleEvent(line);
        }
        if (buffer.trim()) handleEvent(buffer);

        await fetchDossiers();
        if (completedDossierId) {
          setActiveDossierId(completedDossierId);
        }
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        pushErrorTurn(
          "Connection was interrupted while checking public sources.",
          "network"
        );
      } finally {
        setResearchSending(false);
        setResearchStreaming(false);
        setResearchSteps([]);
      }
    },
    [fetchDossiers, researchMessages, researchModelChoice]
  );

  const handleRetryFailedTurn = useCallback(
    (messageId: string, retryPrompt: string) => {
      const clean = retryPrompt.trim();
      if (!clean) return;
      setResearchMessages((prev) => {
        const idx = prev.findIndex((m) => m.id === messageId);
        if (idx < 0) return prev;
        const next = [...prev];
        const removePrevUser =
          idx > 0 &&
          next[idx - 1].role === "user" &&
          next[idx - 1].content.trim() === clean;
        if (removePrevUser) {
          next.splice(idx - 1, 2);
        } else {
          next.splice(idx, 1);
        }
        return next;
      });
      setResearchError(null);
      void runResearchAgent(clean, { dossierId: null });
    },
    [runResearchAgent]
  );

  const handleFindContactFromLead = (lead: UnlockedPublicLead) => {
    const handoff = extractAuthorFromLeadContext({
      platform: lead.platform,
      author: lead.author ?? null,
      authorHeadline: lead.authorHeadline ?? null,
      community: lead.community,
      title: lead.title,
      snippet: lead.snippet,
      url: lead.url,
    });

    setActiveView("research");
    setResearchComposerInput("");
    setActiveDossier(null);
    setActiveDossierId(null);
    setResearchMessages([]);
    setResearchError(null);
    setIsArtifactOpen(false);
    setMobileNavOpen(false);
    void runResearchAgent(handoff.displayPrompt, {
      leadContext: {
        platform: lead.platform,
        author: lead.author ?? null,
        authorHeadline: lead.authorHeadline ?? null,
        community: lead.community,
        title: lead.title,
        url: lead.url,
        extractedFullName: handoff.fullName,
        derivedProfileUrl: handoff.derivedProfileUrl,
      },
    });
  };

  const handleFindContactFromSavedLead = (lead: SavedLead) => {
    const handoff = extractAuthorFromLeadContext({
      platform: lead.platform,
      community: lead.community,
      title: lead.title,
      url: lead.url,
    });

    setActiveView("research");
    setResearchComposerInput("");
    setActiveDossier(null);
    setActiveDossierId(null);
    setResearchMessages([]);
    setResearchError(null);
    setIsArtifactOpen(false);
    setMobileNavOpen(false);
    void runResearchAgent(handoff.displayPrompt, {
      leadContext: {
        platform: lead.platform,
        community: lead.community,
        title: lead.title,
        url: lead.url,
        extractedFullName: handoff.fullName,
        derivedProfileUrl: handoff.derivedProfileUrl,
      },
    });
  };

  const handleDraftOutreachFromResearch = async (
    channel: "cold_email" | "linkedin_note" | "x_dm",
    customAngle?: string
  ) => {
    if (!activeDossierId || outreachBusy) return;
    setOutreachBusy(true);
    setResearchError(null);
    try {
      const response = await fetch("/api/research/outreach", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dossierId: activeDossierId,
          channel,
          modelChoice: researchModelChoice,
          ...(customAngle ? { customAngle } : {}),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        messageText?: string;
        draft?: OutreachDraftPayload | null;
        modelUsedLabel?: string | null;
        error?: string;
        code?: string;
      };
      if (!response.ok || !data.messageText) {
        setResearchError({
          message: data.error || "Unable to generate outreach draft.",
          code: data.code,
        });
        return;
      }
      setResearchMessages((prev) => [
        ...prev,
        {
          id: `outreach-${Date.now()}`,
          role: "assistant",
          kind: "draft",
          content: data.messageText!,
          modelUsedLabel: data.modelUsedLabel ?? null,
          ...(data.draft ? { draft: data.draft } : {}),
          createdAt: new Date().toISOString(),
        },
      ]);
      void fetchDossiers();
    } finally {
      setOutreachBusy(false);
    }
  };

  const handleDeleteDossier = async (id: string) => {
    try {
      const res = await fetch(`/api/research/dossiers/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) return;
      setDossiers((prev) => prev.filter((item) => item.id !== id));
      if (activeDossierId === id) {
        setActiveDossierId(null);
        setActiveDossier(null);
        setResearchMessages([]);
        setResearchSteps([]);
        setResearchError(null);
      }
    } catch {
      // Ignore network errors silently
    }
  };

  const handleSaveDossierToPipeline = async (dossier: LeadDossier) => {
    if (!isPro) {
      void handleUpgradeCheckout();
      return;
    }

    const anchorUrl =
      dossier.socials.linkedin ||
      dossier.socials.x ||
      dossier.socials.github ||
      dossier.socials.website ||
      (dossier.companyDomain ? `https://${dossier.companyDomain}` : null);
    if (!anchorUrl) return;

    const platform: Platform = dossier.socials.linkedin
      ? "linkedin"
      : dossier.socials.x
        ? "x"
        : dossier.socials.github
          ? "github"
          : "linkedin";

    setSavingDossierId(dossier.cacheKey);
    try {
      const response = await fetch("/api/pipeline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leadId: dossier.cacheKey,
          platform,
          community:
            dossier.companyName || dossier.companyDomain || "Lead Research",
          title: `${
            dossier.fullName || dossier.companyDomain || "Contact"
          }${dossier.headline ? ` — ${dossier.headline}` : ""}`.slice(0, 140),
          snippet: dossier.bioSummary,
          url: anchorUrl,
          score: 9.0,
          intentType: "Tool Request",
          status: "new",
          contactEmail: dossier.bestEmail?.email ?? undefined,
          researchDossierId: dossier.id ?? undefined,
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
      setSavingDossierId(null);
    }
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

  const persistOnboardingCompletion = useCallback(
    (goal: OnboardingGoal | null) => {
      try {
        window.localStorage.setItem(
          getOnboardingStorageKey(user.id),
          "1"
        );
      } catch {
        // Ignore storage errors
      }
      setUser((prev) => ({
        ...prev,
        onboardingCompleted: true,
        onboardingGoal: goal ?? prev.onboardingGoal ?? null,
      }));
      const supabase = createBrowserSupabaseClient();
      if (supabase) {
        void (async () => {
          try {
            await supabase.auth.updateUser({
              data: {
                onboarding_completed: true,
                ...(goal ? { onboarding_goal: goal } : {}),
              },
            });
          } catch {
            // Fail-safe: local persistence already succeeded
          }
        })();
      }
    },
    [user.id]
  );

  const handleOnboardingSkip = useCallback(
    (atStep: 1 | 2 | 3) => {
      trackEvent("onboarding_skipped", { at_step: atStep });
      setOnboardingOpen(false);
      persistOnboardingCompletion(null);
    },
    [persistOnboardingCompletion]
  );

  const handleOnboardingComplete = useCallback(
    (payload: OnboardingCompletePayload) => {
      trackEvent("onboarding_completed", {
        goal: payload.goal,
        launched_action: payload.launchedAction,
      });
      setOnboardingOpen(false);
      persistOnboardingCompletion(payload.goal);

      if (!payload.launchedAction) return;

      if (payload.goal === "contact") {
        setActiveView("research");
        setPendingOnboardingPrompt({
          id: Date.now(),
          prompt: payload.value,
        });
      } else {
        setActiveView("search");
        setPendingOnboardingSearch({
          id: Date.now(),
          mode: payload.goal === "competitor" ? "competitor" : "url",
          query: payload.value,
        });
      }
    },
    [persistOnboardingCompletion]
  );

  const onboardingAutoCheckedRef = useRef(false);

  useEffect(() => {
    if (onboardingAutoCheckedRef.current) return;
    onboardingAutoCheckedRef.current = true;

    let localDismissed = false;
    try {
      localDismissed =
        window.localStorage.getItem(
          getOnboardingStorageKey(initialUser.id)
        ) === "1";
    } catch {
      // Ignore storage errors
    }

    const params = new URLSearchParams(window.location.search);
    const isUpgradedReturn =
      Boolean(initialUpgraded) ||
      params.has("upgraded") ||
      params.has("session_id");

    const shouldOpen = shouldAutoOpenOnboarding({
      onboardingCompleted: Boolean(initialUser.onboardingCompleted),
      localDismissed,
      isUpgradedReturn,
      proWelcomeOpen,
      hasInitialScanId: Boolean(initialScanId),
      recentScansCount: initialRecentScans.length,
      savedLeadsCount: 0,
      dossiersCount: initialRecentDossiers.length,
    });

    if (shouldOpen) {
      setOnboardingOpen(true);
    }
  }, [
    initialUser.id,
    initialUser.onboardingCompleted,
    initialUpgraded,
    initialScanId,
    initialRecentScans.length,
    initialRecentDossiers.length,
    proWelcomeOpen,
  ]);

  const uniqueRecentScans = recentScans.filter((scan, index, arr) => {
    const key = scan.host.trim().toLowerCase();
    return (
      arr.findIndex((item) => item.host.trim().toLowerCase() === key) === index
    );
  });

  const savedUrls = new Set(savedLeads.map((lead) => lead.url));
  const unreadHitsCount = monitorHits.filter((hit) => !hit.isRead).length;
  const activeMonitorsCount = monitors.filter((m) => m.active).length;
  const isCurrentScanMonitored = Boolean(
    scanData &&
      monitors.some(
        (m) =>
          m.active &&
          m.host === scanData.profile.host &&
          m.mode === (scanData.profile.scanMode === "competitor" ? "competitor" : "url")
      )
  );
  const repliedOrWonCount = savedLeads.filter(
    (lead) => lead.status === "replied" || lead.status === "won"
  ).length;
  const userInitial = (user.email.trim().charAt(0) || "U").toUpperCase();
  const activeDraft = activeReplyLead
    ? (cachedDrafts[
        getDraftCacheKey(
          activeReplyLead.id,
          activeReplyTone,
          activeIncludeLink,
          activeCustomAngle,
          activeValueOnly
        )
      ] ?? null)
    : null;
  const replyProfile: ReplyProfileSummary =
    replyProfileOverride ?? scanData?.profile ?? DEFAULT_REPLY_PROFILE;

  const renderSidebarBody = (showMobileClose = false) => (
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

        <div className="flex items-center gap-2">
          {isPro ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-zinc-100 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
              <span className="relative flex h-[5.5px] w-[5.5px]" aria-hidden="true">
                <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
                <span className="relative inline-flex h-[5.5px] w-[5.5px] rounded-full bg-[#10B981]" />
              </span>
              <span>Pro</span>
            </span>
          ) : (
            <span className="text-[11px] font-medium text-zinc-500">Free</span>
          )}

          {showMobileClose && (
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close workspace navigation"
              className="rounded-md p-1 text-zinc-400 hover:text-white lg:hidden"
            >
              <XCloseIcon className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <nav aria-label="Workspace navigation" className="space-y-1 px-3 py-3.5">
        <button
          type="button"
          onClick={() => {
            setActiveView("search");
            setMobileNavOpen(false);
          }}
          className={`relative flex w-full cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-[13px] font-medium transition-colors ${
            activeView === "search"
              ? "border-white/[0.08] bg-white/[0.06] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] before:absolute before:top-2 before:bottom-2 before:left-0 before:w-[2px] before:rounded-full before:bg-[#10B981]"
              : "border-transparent text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-100"
          }`}
        >
          <SearchIcon className="h-3.5 w-3.5 shrink-0" />
          <span>Live Search</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveView("research");
            setMobileNavOpen(false);
          }}
          className={`relative flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[13px] font-medium transition-colors ${
            activeView === "research"
              ? "border-white/[0.08] bg-white/[0.06] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] before:absolute before:top-2 before:bottom-2 before:left-0 before:w-[2px] before:rounded-full before:bg-[#10B981]"
              : "border-transparent text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-100"
          }`}
        >
          <span className="inline-flex items-center gap-2.5">
            <UserSearchIcon className="h-3.5 w-3.5 shrink-0" />
            <span>Research Agent</span>
          </span>
          {dossiers.length > 0 && (
            <span className="font-mono text-[11px] tabular-nums text-zinc-500">
              {dossiers.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveView("monitors");
            setMobileNavOpen(false);
          }}
          className={`relative flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[13px] font-medium transition-colors ${
            activeView === "monitors"
              ? "border-white/[0.08] bg-white/[0.06] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] before:absolute before:top-2 before:bottom-2 before:left-0 before:w-[2px] before:rounded-full before:bg-[#10B981]"
              : "border-transparent text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-100"
          }`}
        >
          <span className="inline-flex items-center gap-2.5">
            <RadarMonitorIcon className="h-3.5 w-3.5 shrink-0" />
            <span>Monitors</span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[11px] tabular-nums text-zinc-500">
            {unreadHitsCount > 0 && (
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-[#10B981]"
              />
            )}
            <span>{unreadHitsCount}</span>
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveView("pipeline");
            setMobileNavOpen(false);
          }}
          className={`relative flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[13px] font-medium transition-colors ${
            activeView === "pipeline"
              ? "border-white/[0.08] bg-white/[0.06] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] before:absolute before:top-2 before:bottom-2 before:left-0 before:w-[2px] before:rounded-full before:bg-[#10B981]"
              : "border-transparent text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-100"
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
          className={`relative flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2 text-[13px] font-medium transition-colors ${
            activeView === "billing"
              ? "border-white/[0.08] bg-white/[0.06] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] before:absolute before:top-2 before:bottom-2 before:left-0 before:w-[2px] before:rounded-full before:bg-[#10B981]"
              : "border-transparent text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-100"
          }`}
        >
          <span className="inline-flex items-center gap-2.5">
            <BellIcon className="h-3.5 w-3.5 shrink-0" />
            <span>Alerts &amp; Billing</span>
          </span>
          {Boolean(alertWebhookUrl) && (
            <span
              aria-label="Webhook active"
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]"
            />
          )}
        </button>
      </nav>

      <div className="mt-1 flex-1 overflow-y-auto border-t border-white/[0.06] px-3 pt-4">
        <p className="mb-2 px-2 text-[10.5px] font-medium uppercase tracking-[0.12em] text-zinc-500">
          Recent Searches
        </p>

        {uniqueRecentScans.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/[0.08] bg-white/[0.015] p-3.5 text-[12px] leading-relaxed text-zinc-500">
            Scanned domains and competitors appear here for 1-click refresh.
          </div>
        ) : (
          <div className="space-y-0.5 pb-3">
            {uniqueRecentScans.map((scan) => {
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
                  className={`relative flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                    isSelectedScan
                      ? "bg-white/[0.06] text-white before:absolute before:top-1.5 before:bottom-1.5 before:left-0 before:w-[2px] before:rounded-full before:bg-[#10B981]"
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

      <div className="space-y-3 border-t border-white/[0.06] p-3 pb-3.5">
        {isPro ? (
          <div className="relative overflow-hidden rounded-xl border border-white/[0.10] bg-gradient-to-b from-[#141418] to-[#0D0D10] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/55 to-transparent"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "radial-gradient(circle at 100% 0%, rgba(16, 185, 129, 0.12), transparent 62%)",
              }}
            />

            <div className="relative flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-white">
                <span className="relative flex h-1.5 w-1.5 shrink-0" aria-hidden="true">
                  <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981] opacity-75" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                </span>
                <span>Pro Radar Active</span>
              </span>
              <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                {xSearchConfigured ? "8/8" : "7/8"}
              </span>
            </div>

            <p className="relative mt-1.5 text-[11.5px] leading-relaxed text-zinc-400">
              {activeMonitorsCount}{" "}
              {activeMonitorsCount === 1 ? "monitor" : "monitors"} ·{" "}
              {savedLeads.length} saved
            </p>

            <div
              className="relative mt-2 flex items-center gap-1.5 opacity-80"
              aria-label="All 8 supported communities"
            >
              {ALL_PLATFORMS.map((platform) => (
                <PlatformIcon
                  key={platform}
                  platform={platform}
                  className="h-[11px] w-[11px]"
                />
              ))}
            </div>

            <div className="relative mt-2.5 border-t border-white/[0.07] pt-2.5">
              {monitors.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveView("monitors");
                    setMobileNavOpen(false);
                  }}
                  className="group/side flex w-full cursor-pointer items-center justify-between text-[11.5px] font-medium text-zinc-200 transition-colors hover:text-white"
                >
                  <span>Arm a 24/7 monitor</span>
                  <ArrowRightIcon className="h-3 w-3 text-zinc-400 transition-transform duration-200 group-hover/side:translate-x-0.5 group-hover/side:text-white" />
                </button>
              ) : !brandVoice?.persona ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveView("billing");
                    setMobileNavOpen(false);
                  }}
                  className="group/side flex w-full cursor-pointer items-center justify-between text-[11.5px] font-medium text-zinc-200 transition-colors hover:text-white"
                >
                  <span>Set your brand voice</span>
                  <ArrowRightIcon className="h-3 w-3 text-zinc-400 transition-transform duration-200 group-hover/side:translate-x-0.5 group-hover/side:text-white" />
                </button>
              ) : (
                <div className="flex items-center justify-between text-[11.5px] text-zinc-300">
                  <span>All systems armed · Full radar</span>
                  <CheckIcon className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-xl border border-white/[0.11] bg-gradient-to-b from-[#151519] to-[#0E0E11] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/50 to-transparent"
            />
            <p className="text-xs font-semibold text-white">
              Unlock full radar
            </p>
            <p className="mt-1 text-[11.5px] leading-[1.45] text-zinc-400">
              Every hidden thread, unlimited replies &amp; alerts.
            </p>
            <button
              type="button"
              disabled={checkoutLoading}
              onClick={() => void handleUpgradeCheckout()}
              className="fl-sweep [--sweep-bg:#FAFAFA] mt-3 inline-flex w-full cursor-pointer items-center justify-center rounded-full bg-[#10B981] px-3.5 py-2 text-xs font-semibold text-[#04120C] shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_16px_-4px_rgba(16,185,129,0.40)] transition-colors hover:text-[#04120C] disabled:opacity-60"
            >
              <span>
                {checkoutLoading ? "Redirecting..." : "Upgrade · $29/mo"}
              </span>
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-2.5 px-1 pt-0.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/[0.12] bg-[#141418] text-[11px] font-semibold text-zinc-200"
            >
              {userInitial}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[12px] text-zinc-300">{user.email}</p>
              <p className="text-[11px] text-zinc-500">
                {isPro ? "Pro plan" : "Free plan"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setOnboardingOpen(true);
                setMobileNavOpen(false);
              }}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/[0.16] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50"
            >
              <span>Quick guide</span>
            </button>

            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="shrink-0 cursor-pointer text-[11.5px] font-medium text-zinc-500 transition-colors hover:text-white"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen bg-[#09090B] text-[#FAFAFA]">
      <aside className="hidden h-screen sticky top-0 w-[252px] shrink-0 flex-col overflow-hidden border-r border-white/[0.07] bg-[#0B0B0E] lg:flex">
        {renderSidebarBody()}
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            aria-hidden="true"
            onClick={() => setMobileNavOpen(false)}
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
          />
          <aside className="relative z-10 flex h-full w-[264px] flex-col border-r border-white/[0.08] bg-[#0B0B0E]">
            {renderSidebarBody(true)}
          </aside>
        </div>
      )}

      <div
        className={`relative flex min-w-0 flex-1 flex-col overflow-x-clip ${
          activeView === "research" ? "lg:h-dvh lg:overflow-hidden" : ""
        }`}
      >
        <DashboardRadarArt
          variant={
            activeView === "search" && scanStatus === "idle"
              ? "launchpad"
              : "ambient"
          }
        />

        <header className="relative z-10 flex h-14 shrink-0 items-center justify-between border-b border-white/[0.07] bg-[#0B0B0E]/90 px-4 backdrop-blur-xl lg:hidden">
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
                : activeView === "research"
                  ? "Research Agent"
                  : activeView === "monitors"
                    ? "Monitors"
                    : activeView === "pipeline"
                      ? "Pipeline"
                      : "Alerts & Billing"}
            </span>
          </button>
        </header>

        {upgradeSyncStatus === "syncing" && !isPro && (
          <div
            role="status"
            className="flex shrink-0 items-center gap-2.5 border-b border-white/[0.08] bg-[#111114] px-4 py-2.5 text-xs text-zinc-200 sm:px-6"
          >
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[#10B981]"
            />
            <span>Confirming your Pro subscription...</span>
          </div>
        )}

        {bannerNotice && (
          <div
            role="status"
            className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-[#111114] px-4 py-2.5 text-xs text-zinc-200 sm:px-6"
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

        <main
          className={`relative z-10 flex-1 ${
            activeView === "research"
              ? "flex min-h-0 flex-col lg:overflow-hidden"
              : ""
          }`}
        >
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
              savedCount={savedLeads.length}
              repliedCount={repliedOrWonCount}
              alertFrequency={alertFrequency}
              hasWebhook={Boolean(alertWebhookUrl)}
              keyboardShortcutsPaused={Boolean(
                activeReplyLead || proWelcomeOpen || onboardingOpen
              )}
              dismissedBannerVisible={Boolean(lastDismissed)}
              isMonitoredTarget={isCurrentScanMonitored}
              monitoringBusy={monitoringBusy}
              focusSearchSignal={focusSearchSignal}
              pendingOnboardingSearch={pendingOnboardingSearch}
              onOnboardingSearchConsumed={() => setPendingOnboardingSearch(null)}
              onNavigateTab={(tab) => setActiveView(tab)}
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
                    timeWindow: options?.timeWindow ?? scanData.timeWindow ?? "30d",
                    excludeKeywords:
                      options?.excludeKeywords ?? scanData.excludeKeywords,
                    diffAgainstPrevious: options?.diffAgainstPrevious ?? true,
                    bypassCache: true,
                  });
                }
              }}
              onMonitorTarget={() => void handleMonitorCurrentScan()}
              onSelectLeadForReply={(lead) => handleOpenReplyStudio(lead)}
              onFindContact={handleFindContactFromLead}
              onSaveLead={(lead) => void handleSaveLead(lead)}
              onDismissLead={(lead) => void handleDismissLead(lead)}
              onUndoDismiss={() => void handleUndoDismiss()}
              onUpgradeCheckout={() => void handleUpgradeCheckout()}
            />
          )}

          {activeView === "research" && (
            <DashboardResearchView
              isPro={isPro}
              dossiers={dossiers}
              activeDossier={activeDossier}
              activeDossierId={activeDossierId}
              activeTargetLabelOverride={researchTargetLabel}
              composerValue={researchComposerInput}
              onComposerValueChange={setResearchComposerInput}
              messages={researchMessages}
              activeSteps={researchSteps}
              isStreaming={researchStreaming}
              isSending={researchSending}
              isArtifactOpen={isArtifactOpen}
              onOpenArtifact={(dossier) => {
                setActiveDossier(dossier);
                if (dossier.id) setActiveDossierId(dossier.id);
                setIsArtifactOpen(true);
              }}
              onCloseArtifact={() => setIsArtifactOpen(false)}
              outreachBusy={outreachBusy}
              streamError={researchError}
              savedUrls={savedUrls}
              savingDossierId={savingDossierId}
              pendingOnboardingPrompt={pendingOnboardingPrompt}
              onOnboardingPromptConsumed={() => setPendingOnboardingPrompt(null)}
              onSubmitPrompt={(prompt, options) => {
                void runResearchAgent(prompt, {
                  dossierId:
                    options?.forceRefresh || options?.selectedCandidate
                      ? null
                      : activeDossierId,
                  selectedCandidate: options?.selectedCandidate,
                  forceRefresh: options?.forceRefresh,
                });
              }}
              onSelectDossier={(record) => {
                if (
                  !isDossierRecordIdentityConsistent(record) ||
                  !isDossierIdentityCompatible({
                    record,
                    targetQuery: record.inputQuery,
                  })
                ) {
                  return;
                }
                const safeRecordDossier = sanitizeDossierEmailAttribution(
                  record.dossier
                );
                setActiveDossierId(record.id);
                setActiveDossier(safeRecordDossier);
                setResearchMessages(record.messages);
                setResearchSteps([]);
                setResearchError(null);
                setResearchComposerInput("");
                setResearchTargetLabel(null);
                setIsArtifactOpen(true);
              }}
              onNewResearch={() => {
                researchAbortRef.current?.abort();
                setResearchSending(false);
                setResearchStreaming(false);
                setIsArtifactOpen(false);
                setResearchTargetLabel(null);
                setResearchComposerInput("");
                setActiveDossierId(null);
                setActiveDossier(null);
                setResearchMessages([]);
                setResearchSteps([]);
                setResearchError(null);
              }}
              onDraftOutreach={handleDraftOutreachFromResearch}
              onDeleteDossier={handleDeleteDossier}
              onSaveToPipeline={handleSaveDossierToPipeline}
              onRetryFailedTurn={handleRetryFailedTurn}
              modelChoice={researchModelChoice}
              onChangeModelChoice={handleChangeResearchModel}
              availableModels={availableModels}
              onStopResearch={() => {
                researchAbortRef.current?.abort();
                setResearchSending(false);
                setResearchStreaming(false);
                setResearchSteps([]);
              }}
              onUpgradeCheckout={() => void handleUpgradeCheckout()}
            />
          )}

          {activeView === "monitors" && (
            <DashboardMonitorsView
              monitors={monitors}
              hits={monitorHits}
              isPro={isPro}
              checkoutLoading={checkoutLoading}
              savedUrls={savedUrls}
              savingLeadId={savingLeadId}
              onCreateMonitor={handleCreateMonitor}
              onToggleMonitorActive={handleToggleMonitorActive}
              onRunMonitorNow={handleRunMonitorNow}
              onDeleteMonitor={handleDeleteMonitor}
              onMarkHitsRead={handleMarkHitsRead}
              onDraftReply={(lead) => {
                const hitId = lead.id.startsWith("hit-")
                  ? lead.id.slice(4)
                  : "";
                const matchedHit = monitorHits.find((h) => h.id === hitId);
                const matchedMonitor = matchedHit
                  ? monitors.find((m) => m.id === matchedHit.monitorId)
                  : undefined;
                const override: ReplyProfileSummary | null = matchedMonitor
                  ? {
                      productName: matchedMonitor.productName,
                      host: matchedMonitor.host,
                      oneLiner: `${matchedMonitor.productName} helps teams replace legacy friction.`,
                      category: "Software",
                      competitors: matchedMonitor.customCompetitors,
                    }
                  : null;
                handleOpenReplyStudio(lead, override);
              }}
              onFindContact={handleFindContactFromLead}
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
              onDraftReply={(lead) => handleOpenReplyStudio(lead)}
              onFindContact={handleFindContactFromSavedLead}
              onNavigateToSearch={() => setActiveView("search")}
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
              emailDigestEnabled={emailDigestEnabled}
              brandVoice={brandVoice}
              checkoutLoading={checkoutLoading}
              onSaveAlerts={handleSaveAlerts}
              onSaveBrandVoice={handleSaveBrandVoice}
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
        valueOnly={activeValueOnly}
        hasBrandVoice={Boolean(brandVoice)}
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
        onToggleValueOnly={handleToggleValueOnly}
        onApplyCustomAngle={handleApplyCustomAngle}
        onRegenerate={handleRegenerateReply}
        onRetry={handleRegenerateReply}
        onSaveAndMarkReplied={(replyText, mentionedProduct = true) => {
          if (activeReplyLead) {
            void handleSaveLead(activeReplyLead, {
              status: "replied",
              lastReplyDraft: replyText,
              mentionedProduct,
            });
          }
        }}
        onClose={() => setDrawerOpen(false)}
        onOpenUpgrade={() => void handleUpgradeCheckout()}
      />

      <OnboardingWelcomeModal
        open={onboardingOpen}
        userId={user.id}
        email={user.email}
        displayName={user.displayName ?? null}
        initialGoal={user.onboardingGoal ?? null}
        onSkip={handleOnboardingSkip}
        onComplete={handleOnboardingComplete}
      />

      <ProWelcomeModal
        open={proWelcomeOpen}
        hasActiveScan={Boolean(scanData)}
        activeScanHost={scanData?.profile.host ?? null}
        onPrimaryAction={() => {
          proWelcomeDismissedRef.current = true;
          setProWelcomeOpen(false);
          setActiveView("search");
          if (!scanData) {
            setFocusSearchSignal((n) => n + 1);
          }
        }}
        onSetupMonitor={() => {
          proWelcomeDismissedRef.current = true;
          setProWelcomeOpen(false);
          setActiveView("monitors");
        }}
        onClose={() => {
          proWelcomeDismissedRef.current = true;
          setProWelcomeOpen(false);
        }}
      />
    </div>
  );
}
