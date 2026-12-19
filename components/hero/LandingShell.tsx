"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AuthUpgradeModal } from "@/components/auth/AuthUpgradeModal";
import { ClosingCtaSection } from "@/components/hero/ClosingCtaSection";
import { Footer } from "@/components/hero/Footer";
import { HeroRadarArt } from "@/components/hero/HeroRadarArt";
import {
  HeroSection,
  normalizeProductUrl,
  type ParsedProductUrl,
} from "@/components/hero/HeroSection";
import { Navbar } from "@/components/hero/Navbar";
import {
  PeekingRadarFrame,
  type RadarStatus,
} from "@/components/hero/PeekingRadarFrame";
import { PricingSection } from "@/components/hero/PricingSection";
import { ReplyStudioSection } from "@/components/hero/ReplyStudioSection";
import { ContactAgentShowcase } from "@/components/landing/ContactAgentShowcase";
import { FaqSection } from "@/components/landing/FaqSection";
import { PlatformPillarsStrip } from "@/components/landing/PlatformPillarsStrip";
import {
  CheckIcon,
  ClaudeBurstIcon,
  GeminiSparkIcon,
  GoogleSearchIcon,
  OpenAIMarkIcon,
} from "@/components/icons/PlatformIcons";
import { ReplyStudioDrawer } from "@/components/radar/ReplyStudioDrawer";
import {
  identifyUser,
  resetAnalyticsUser,
  trackEvent,
} from "@/lib/analytics/posthog";
import {
  defaultIncludeLinkForPlatform,
  evaluateReplySafety,
} from "@/lib/radar/reply-safety";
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

const SAMPLE_PROFILE: ReplyProfileSummary = {
  productName: "Cal.com",
  host: "cal.com",
  oneLiner:
    "Open-source scheduling infrastructure with team round-robin and custom workflows.",
  category: "Scheduling Infrastructure",
  competitors: ["Calendly", "SavvyCal", "Chili Piper"],
  targetIcp: "SaaS teams and founders embedding booking flows",
  pricingSignal: "Free individual + Teams from $12/user/mo",
  differentiators: [
    "Open-source core and API-first embeddable widgets",
    "Team round-robin and routing forms",
  ],
};

const SAMPLE_PREVIEW_LEAD: UnlockedPublicLead = {
  id: "sample-reddit-saas",
  platform: "reddit",
  community: "r/SaaS",
  postedAt: "22m ago",
  score: 9.6,
  fitScore: 9.6,
  urgencyScore: 9.4,
  ranksOnGoogle: true,
  intentType: "Competitor Switch",
  buyerStage: "Evaluating Now",
  locked: false,
  author: null,
  title:
    "Looking for a Calendly alternative that handles team round-robin routing without paying $16/seat",
  snippet:
    "Our 8-person sales team is outgrowing basic scheduling links and needs CRM routing without enterprise tier pricing.",
  url: "",
  matchReason:
    "Direct competitor switch query matching Cal.com round-robin routing.",
  replyAngle:
    "Separate weighted round-robin needs from per-seat pricing before pointing to Cal.com.",
  supportingQuote:
    "Looking for a Calendly alternative that handles team round-robin routing without paying $16/seat",
};

const SAMPLE_REPLY_TEXTS: Record<string, string[]> = {
  "sample-reddit-saas": [
    "Round-robin seat pricing adds up fast once you cross 5 or 6 reps. Before switching, audit whether your team needs weighted distribution or strict timezone-aware availability — most teams overpay for calendar features they never turn on.\n\nIf you want to avoid per-seat bloat while keeping round-robin routing clean, Cal.com handles multi-rep round-robin and team queues well (plus an open-source core if you ever want self-hosted control).",
    "For an 8-person sales team, separating collective links from round-robin queues usually cuts scheduling friction right away. Watch out for tools that lock CRM webhook routing behind expensive enterprise tiers.\n\nCal.com works well if you want flexible round-robin routing without paying $16 per seat across every rep.",
  ],
  "sample-hn-ask": [
    "In production for sales demos, the biggest failure mode is usually calendar sync drift and timezone edge cases rather than UI polish. Whichever tool you pick, make sure webhook retries and idempotency around CRM handoffs are solid before pointing inbound traffic at it.\n\nCal.com is the most battle-tested open-source option for multi-rep round-robin routing, though self-hosting still requires keeping an eye on worker queues and OAuth token refresh.",
    "Running scheduling in production gets tricky once you layer in round-robin fairness, buffer times, and CRM sync. Checking how a tool handles stale Google/Microsoft calendar webhooks saves hours of debugging later.\n\nCal.com has held up well for open-source team scheduling, especially when you need customizable workflows alongside standard demo routing.",
  ],
};

function buildSampleDraft(
  lead: UnlockedPublicLead,
  variantIndex = 0,
  includeLink = false,
  customAngle = ""
): ReplyDraftResponse {
  const options = SAMPLE_REPLY_TEXTS[lead.id] ?? [
    "Focusing on the two daily scheduling workflows causing the most friction usually makes tool comparison much faster. If you want an open-source option built for team round-robin routing, Cal.com is worth testing.",
  ];
  const baseText = options[variantIndex % options.length];
  const trimmedAngle = customAngle.trim();
  const domainText = includeLink ? `${baseText} (${SAMPLE_PROFILE.host})` : baseText;
  const replyText = trimmedAngle
    ? `${domainText}\n\nNote on ${trimmedAngle.replace(/\.+$/, "")}: worth checking upfront before migrating.`
    : domainText;

  const audit = evaluateReplySafety(
    replyText,
    lead.platform,
    SAMPLE_PROFILE.productName,
    { includeLink }
  );

  return {
    draftId: `sample-${lead.id}-${variantIndex}-${includeLink ? "1" : "0"}-${trimmedAngle}`,
    leadId: lead.id,
    tone: "helpful_peer",
    platform: lead.platform,
    replyText,
    wordCount: audit.wordCount,
    charCount: audit.charCount,
    safetyChecks: audit.checks,
    safetyPassed: audit.passed,
    provider: "template",
    threadContextUsed: false,
    threadReplyCount: null,
    includeLink,
    customAngleApplied: trimmedAngle || null,
    freeRepliesRemaining: null,
    isPro: false,
  };
}

interface MePayload {
  authenticated: boolean;
  user: { id: string; email: string } | null;
  plan: "free" | "pro";
  isPro: boolean;
}

export function LandingShell() {
  const router = useRouter();
  const [urlInput, setUrlInput] = useState("");
  const [activeScan, setActiveScan] = useState<ParsedProductUrl | null>(null);
  const [scanStatus, setScanStatus] = useState<RadarStatus>("idle");
  const [scanStartedAt, setScanStartedAt] = useState<number | null>(null);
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

  const [user, setUser] = useState<{ id: string; email: string } | null>(null);
  const [isPro, setIsPro] = useState(false);
  const [savedLeads, setSavedLeads] = useState<SavedLead[]>([]);
  const [savingLeadId, setSavingLeadId] = useState<string | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<"auth" | "upgrade">(
    "auth"
  );

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMode, setDrawerMode] = useState<"live" | "sample">("sample");
  const [activeReplyLead, setActiveReplyLead] =
    useState<UnlockedPublicLead | null>(null);
  const [activeReplyTone, setActiveReplyTone] =
    useState<ReplyTone>("helpful_peer");
  const [activeIncludeLink, setActiveIncludeLink] = useState(false);
  const [activeCustomAngle, setActiveCustomAngle] = useState("");
  const [cachedDrafts, setCachedDrafts] = useState<
    Record<string, ReplyDraftResponse>
  >({});
  const [sampleVariantByLead, setSampleVariantByLead] = useState<
    Record<string, number>
  >({});
  const [isGeneratingDraft, setIsGeneratingDraft] = useState(false);
  const [quotaBlocked, setQuotaBlocked] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);
  const [freeRepliesRemaining, setFreeRepliesRemaining] = useState<number | null>(
    1
  );

  const [upgradeBannerVisible, setUpgradeBannerVisible] = useState(false);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const replyAbortRef = useRef<AbortController | null>(null);
  const activeScanIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeScanIdRef.current = scanData?.scanId ?? null;
  }, [scanData?.scanId]);

  const fetchPipeline = useCallback(async () => {
    try {
      const response = await fetch("/api/pipeline", { cache: "no-store" });
      if (!response.ok) {
        if (response.status === 401) setSavedLeads([]);
        return;
      }
      const data = (await response.json()) as { leads?: SavedLead[] };
      if (Array.isArray(data.leads)) {
        setSavedLeads(data.leads);
      }
    } catch {
      // Ignore transient load error
    }
  }, []);

  const refreshScanById = useCallback(async (scanId: string) => {
    try {
      const response = await fetch(`/api/scan/${encodeURIComponent(scanId)}`, {
        cache: "no-store",
      });
      if (!response.ok) return;
      const data = (await response.json()) as ScanResponse;
      setScanData(data);
      setScanStatus("loaded");
      setActiveScan({
        normalizedUrl: data.profile.url,
        host: data.profile.host,
      });
      setUrlInput(data.profile.host);
    } catch {
      // Keep current scan state on network error
    }
  }, []);

  const refreshUserContext = useCallback(async () => {
    try {
      const response = await fetch("/api/me", { cache: "no-store" });
      if (!response.ok) return null;
      const me = (await response.json()) as MePayload;
      setUser(me.user);
      setIsPro(me.isPro);

      if (me.user) {
        identifyUser(me.user.id, { plan: me.plan, email: me.user.email });
      }

      if (me.isPro) {
        setFreeRepliesRemaining(null);
        setQuotaBlocked(false);
        await fetchPipeline();
      } else if (!me.user) {
        setSavedLeads([]);
      }
      return me;
    } catch {
      return null;
    }
  }, [fetchPipeline]);

  useEffect(() => {
    let active = true;

    const bootstrap = async () => {
      const params = new URLSearchParams(window.location.search);
      const upgraded = params.get("upgraded") === "true";
      const sessionId = params.get("session_id");
      const scanIdParam = params.get("scanId");
      const canceled = params.get("checkout_canceled") === "true";

      if (upgraded && sessionId) {
        try {
          const verifyRes = await fetch(
            `/api/stripe/verify-session?session_id=${encodeURIComponent(sessionId)}`,
            { cache: "no-store" }
          );
          if (verifyRes.ok && active) {
            trackEvent("upgraded", { scanId: scanIdParam ?? null });
            setStatusToast(
              "Pro unlocked — all live buyer threads and Reply Studio tones are now active."
            );
          }
        } catch {
          // Webhook may still upgrade asynchronously
        }
      } else if (canceled && active) {
        setStatusToast(
          "Checkout canceled — your scan and free preview remain ready below."
        );
      }

      const me = await refreshUserContext();

      if (scanIdParam && active) {
        await refreshScanById(scanIdParam);
      } else if (me?.isPro && activeScanIdRef.current && active) {
        await refreshScanById(activeScanIdRef.current);
      }

      if (upgraded || canceled || sessionId || scanIdParam) {
        const cleanUrl = `${window.location.pathname}${window.location.hash}`;
        window.history.replaceState({}, "", cleanUrl);
      }
    };

    void bootstrap();

    return () => {
      active = false;
    };
  }, [refreshScanById, refreshUserContext]);

  const runLiveScan = async (
    parsed: ParsedProductUrl,
    options?: { bypassCache?: boolean; trigger?: "form" | "preset" | "rescan" }
  ) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    trackEvent("scan_started", {
      host: parsed.host,
      trigger: options?.trigger ?? "form",
    });

    setActiveScan(parsed);
    setScanStartedAt(Date.now());
    setScanStatus("scanning");
    setScanStage("reading");
    setUnderstoodProfile(null);
    setPlatformCounts({});
    setScanError(null);
    setDrawerOpen(false);
    setActiveReplyLead(null);
    setUpgradeBannerVisible(false);

    const radarEl = document.getElementById("radar");
    if (radarEl) {
      const prefersReduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      radarEl.scrollIntoView({
        behavior: prefersReduced ? "auto" : "smooth",
        block: "start",
      });
    }

    try {
      const payload = await runStreamingScan(
        {
          url: parsed.normalizedUrl,
          bypassCache: options?.bypassCache === true,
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

      trackEvent("leads_loaded", {
        scanId: payload.scanId,
        host: payload.profile.host,
        totalFound: payload.stats.totalFound,
        unlockedCount: payload.stats.unlockedCount,
        lockedCount: payload.stats.lockedCount,
        durationMs: payload.durationMs,
        isPro: payload.isPro,
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      setScanError(
        error instanceof Error
          ? error.message
          : "Network error while scanning. Please try again."
      );
      setScanStatus("error");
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
      return;
    }

    replyAbortRef.current?.abort();
    const controller = new AbortController();
    replyAbortRef.current = controller;

    setIsGeneratingDraft(true);
    setQuotaBlocked(false);
    setReplyError(null);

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
        code?: string;
        freeRepliesRemaining?: number;
      };

      if (controller.signal.aborted) return;

      if (response.status === 402) {
        if (typeof payload.freeRepliesRemaining === "number") {
          setFreeRepliesRemaining(payload.freeRepliesRemaining);
        } else {
          setFreeRepliesRemaining(0);
        }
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
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      setReplyError("Network error while drafting reply. Please try again.");
      setIsGeneratingDraft(false);
    }
  };

  const handleOpenReplyStudio = (lead: UnlockedPublicLead) => {
    const isSample = lead.id.startsWith("sample-");
    const mode: "live" | "sample" = isSample ? "sample" : "live";
    const defaultLink = defaultIncludeLinkForPlatform(lead.platform);

    setActiveReplyLead(lead);
    setDrawerMode(mode);
    setActiveReplyTone("helpful_peer");
    setActiveIncludeLink(defaultLink);
    setActiveCustomAngle("");
    setDrawerOpen(true);
    setReplyError(null);

    if (mode === "sample") {
      setQuotaBlocked(false);
      setIsGeneratingDraft(false);
      const cacheKey = getDraftCacheKey(lead.id, "helpful_peer", defaultLink, "");
      if (!cachedDrafts[cacheKey]) {
        const draft = buildSampleDraft(
          lead,
          sampleVariantByLead[lead.id] ?? 0,
          defaultLink,
          ""
        );
        setCachedDrafts((prev) => ({ ...prev, [cacheKey]: draft }));
      }
      return;
    }

    void fetchLiveReplyDraft(lead, "helpful_peer", {
      includeLink: defaultLink,
      customAngle: "",
    });
  };

  const handleSelectTone = (tone: ReplyTone) => {
    setActiveReplyTone(tone);
    if (!activeReplyLead || drawerMode === "sample") return;
    void fetchLiveReplyDraft(activeReplyLead, tone);
  };

  const handleToggleIncludeLink = (nextIncludeLink: boolean) => {
    setActiveIncludeLink(nextIncludeLink);
    if (!activeReplyLead) return;

    if (drawerMode === "sample") {
      const cacheKey = getDraftCacheKey(
        activeReplyLead.id,
        activeReplyTone,
        nextIncludeLink,
        activeCustomAngle
      );
      const draft = buildSampleDraft(
        activeReplyLead,
        sampleVariantByLead[activeReplyLead.id] ?? 0,
        nextIncludeLink,
        activeCustomAngle
      );
      setCachedDrafts((prev) => ({ ...prev, [cacheKey]: draft }));
      return;
    }

    void fetchLiveReplyDraft(activeReplyLead, activeReplyTone, {
      includeLink: nextIncludeLink,
      customAngle: activeCustomAngle,
    });
  };

  const handleApplyCustomAngle = (nextAngle: string) => {
    setActiveCustomAngle(nextAngle);
    if (!activeReplyLead) return;

    if (drawerMode === "sample") {
      const cacheKey = getDraftCacheKey(
        activeReplyLead.id,
        activeReplyTone,
        activeIncludeLink,
        nextAngle
      );
      const draft = buildSampleDraft(
        activeReplyLead,
        sampleVariantByLead[activeReplyLead.id] ?? 0,
        activeIncludeLink,
        nextAngle
      );
      setCachedDrafts((prev) => ({ ...prev, [cacheKey]: draft }));
      return;
    }

    void fetchLiveReplyDraft(activeReplyLead, activeReplyTone, {
      includeLink: activeIncludeLink,
      customAngle: nextAngle,
    });
  };

  const handleRegenerateReply = () => {
    if (!activeReplyLead) return;

    if (drawerMode === "sample") {
      const nextVariant = (sampleVariantByLead[activeReplyLead.id] ?? 0) + 1;
      setSampleVariantByLead((prev) => ({
        ...prev,
        [activeReplyLead.id]: nextVariant,
      }));
      const draft = buildSampleDraft(
        activeReplyLead,
        nextVariant,
        activeIncludeLink,
        activeCustomAngle
      );
      const cacheKey = getDraftCacheKey(
        activeReplyLead.id,
        activeReplyTone,
        activeIncludeLink,
        activeCustomAngle
      );
      setCachedDrafts((prev) => ({
        ...prev,
        [cacheKey]: draft,
      }));
      return;
    }

    void fetchLiveReplyDraft(activeReplyLead, activeReplyTone, {
      forceRegenerate: true,
      includeLink: activeIncludeLink,
      customAngle: activeCustomAngle,
    });
  };

  const handleRetryReply = () => {
    if (!activeReplyLead || drawerMode === "sample") return;
    void fetchLiveReplyDraft(activeReplyLead, activeReplyTone, {
      forceRegenerate: true,
    });
  };

  const handleSaveLead = async (
    lead: UnlockedPublicLead,
    options?: { status?: PipelineStatus; lastReplyDraft?: string }
  ) => {
    if (!isPro) {
      setAuthModalMode("upgrade");
      setAuthModalOpen(true);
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

      if (response.status === 401 || response.status === 402) {
        setAuthModalMode("upgrade");
        setAuthModalOpen(true);
        return;
      }

      if (!response.ok) return;
      const data = (await response.json()) as { lead?: SavedLead };
      if (data.lead) {
        const saved = data.lead;
        setSavedLeads((prev) => {
          const without = prev.filter((item) => item.id !== saved.id);
          return [saved, ...without];
        });
        setStatusToast(
          options?.status === "replied"
            ? "Lead saved to Pipeline and marked Replied."
            : "Lead saved to your Pro Pipeline."
        );
      }
    } finally {
      setSavingLeadId(null);
    }
  };

  const handleSignOut = async () => {
    const supabase = createBrowserSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    trackEvent("user_signed_out");
    resetAnalyticsUser();
    setUser(null);
    setIsPro(false);
    setSavedLeads([]);
    setFreeRepliesRemaining(1);
    if (scanData?.scanId) {
      await refreshScanById(scanData.scanId);
    }
    setStatusToast("Signed out.");
  };

  const handleOpenUpgrade = () => {
    setUpgradeBannerVisible(true);
    setAuthModalMode("upgrade");
    setAuthModalOpen(true);
  };

  const handleStartScan = (
    parsed: ParsedProductUrl,
    trigger: "form" | "preset" = "form"
  ) => {
    void runLiveScan(parsed, { trigger });
  };

  const handleRescan = () => {
    if (!activeScan) return;
    void runLiveScan(activeScan, { bypassCache: true, trigger: "rescan" });
  };

  const handleQuickPreset = (rawUrl: string) => {
    const parsed = normalizeProductUrl(rawUrl);
    if (!parsed.ok) return;
    setUrlInput(parsed.data.host);
    void runLiveScan(parsed.data, { trigger: "preset" });
  };

  const handlePreviewReplyStudio = () => {
    handleOpenReplyStudio(SAMPLE_PREVIEW_LEAD);
  };

  const handleFocusCommandBar = () => {
    inputRef.current?.focus();
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    inputRef.current?.scrollIntoView({
      behavior: prefersReduced ? "auto" : "smooth",
      block: "center",
    });
  };

  const currentProfile: ReplyProfileSummary =
    drawerMode === "sample"
      ? SAMPLE_PROFILE
      : (scanData?.profile ?? SAMPLE_PROFILE);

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

  const savedUrls = new Set(savedLeads.map((lead) => lead.url));

  return (
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA]">
      <Navbar
        user={user}
        activeScanId={scanData?.scanId ?? null}
        onOpenUpgrade={handleOpenUpgrade}
        onSignOut={() => void handleSignOut()}
      />
      <main className="relative overflow-hidden">
        <HeroRadarArt />
        <HeroSection
          urlInput={urlInput}
          onUrlInputChange={setUrlInput}
          onStartScan={handleStartScan}
          inputRef={inputRef}
        />
        <PeekingRadarFrame
          status={scanStatus}
          scanStartedAt={scanStartedAt}
          scanStage={scanStage}
          understoodProfile={understoodProfile}
          platformCounts={platformCounts}
          activeHost={activeScan?.host ?? null}
          scanData={scanData}
          errorMessage={scanError}
          selectedReplyLeadId={activeReplyLead?.id ?? null}
          upgradeBannerVisible={upgradeBannerVisible}
          isPro={isPro}
          savedUrls={savedUrls}
          savingLeadId={savingLeadId}
          pipelineCount={savedLeads.length}
          onFocusCommandBar={handleFocusCommandBar}
          onRescan={handleRescan}
          onQuickPreset={handleQuickPreset}
          onSelectLeadForReply={handleOpenReplyStudio}
          onSaveLead={(lead) => void handleSaveLead(lead)}
          onOpenPipeline={() => router.push("/dashboard?view=pipeline")}
          onOpenUpgrade={handleOpenUpgrade}
        />
        <div className="relative mx-auto max-w-[1120px] lg:border-x border-white/[0.075]">
          {/* Frontier Engine Trust Bar */}
          <div className="mx-auto mt-5 max-w-[1040px] px-4 sm:px-6">
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 rounded-2xl border border-white/[0.07] bg-[#0B0B0F]/80 px-5 py-3 text-[12.5px]">
              <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-zinc-500">
                Multi-Model Engine
              </span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <GeminiSparkIcon className="h-4 w-4 shrink-0" />
                <span>Gemini 4</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <ClaudeBurstIcon className="h-4 w-4 shrink-0" />
                <span>Opus 5.5</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <OpenAIMarkIcon className="h-4 w-4 shrink-0" />
                <span>GPT-6.2</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <GoogleSearchIcon className="h-4 w-4 shrink-0" />
                <span>Live Google Search</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-zinc-300">
                <CheckIcon className="h-4 w-4 shrink-0 text-[#10B981]" />
                <span>Live Mailbox Checks</span>
              </span>
            </div>
          </div>

          <div className="relative mt-6 border-t border-white/[0.06]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[300px]"
              style={{
                background:
                  "radial-gradient(ellipse 65% 260px at 50% 4%, rgba(16, 185, 129, 0.045), transparent 72%)",
              }}
            />
            <ContactAgentShowcase isAuthenticated={Boolean(user)} />
          </div>

          <div className="relative border-t border-white/[0.06]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[280px]"
              style={{
                background:
                  "radial-gradient(ellipse 65% 260px at 50% 4%, rgba(255, 255, 255, 0.025), transparent 72%)",
              }}
            />
            <ReplyStudioSection onPreviewReplyStudio={handlePreviewReplyStudio} />
            <PlatformPillarsStrip />
          </div>

          <div className="relative border-t border-white/[0.06]">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[300px]"
              style={{
                background:
                  "radial-gradient(ellipse 65% 280px at 50% 6%, rgba(16, 185, 129, 0.055), transparent 72%)",
              }}
            />
            <PricingSection
              isPro={isPro}
              onFocusScanBar={handleFocusCommandBar}
              onUpgradeClick={handleOpenUpgrade}
            />
          </div>

          <div className="relative border-t border-white/[0.06]">
            <FaqSection />
          </div>

          <div className="border-t border-white/[0.06]">
            <ClosingCtaSection
              isPro={isPro}
              onFocusScanBar={handleFocusCommandBar}
              onUpgradeClick={handleOpenUpgrade}
            />
          </div>
        </div>
      </main>
      <Footer onOpenUpgrade={handleOpenUpgrade} />

      <ReplyStudioDrawer
        open={drawerOpen}
        mode={drawerMode}
        scanId={scanData?.scanId ?? null}
        lead={activeReplyLead}
        profile={currentProfile}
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
        onRetry={handleRetryReply}
        onSaveAndMarkReplied={(replyText) => {
          if (activeReplyLead) {
            void handleSaveLead(activeReplyLead, {
              status: "replied",
              lastReplyDraft: replyText,
            });
          }
        }}
        onClose={() => setDrawerOpen(false)}
        onOpenUpgrade={handleOpenUpgrade}
      />

      <AuthUpgradeModal
        open={authModalOpen}
        mode={authModalMode}
        user={user}
        isPro={isPro}
        lockedCount={scanData?.stats.lockedCount ?? 0}
        activeScanId={scanData?.scanId ?? null}
        onClose={() => setAuthModalOpen(false)}
        onOpenDashboard={() => {
          const target = scanData?.scanId
            ? `/dashboard?scanId=${encodeURIComponent(scanData.scanId)}`
            : "/dashboard";
          router.push(target);
        }}
        onAuthSuccess={async (flowMode) => {
          const me = await refreshUserContext();
          if (flowMode === "auth") {
            const target = scanData?.scanId
              ? `/dashboard?scanId=${encodeURIComponent(scanData.scanId)}`
              : "/dashboard";
            router.push(target);
            router.refresh();
            return;
          }
          if (scanData?.scanId && me?.isPro) {
            await refreshScanById(scanData.scanId);
          }
        }}
      />

      {statusToast && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-[60] flex w-[calc(100%-2rem)] max-w-[480px] -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-emerald-500/35 bg-[#141418]/95 px-4 py-3 text-xs text-zinc-200 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.9)] backdrop-blur-md"
        >
          <span>{statusToast}</span>
          <button
            type="button"
            onClick={() => setStatusToast(null)}
            className="shrink-0 cursor-pointer rounded-md border border-white/[0.10] bg-white/[0.04] px-2 py-1 font-mono text-[10.5px] text-zinc-300 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
