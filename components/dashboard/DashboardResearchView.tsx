"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { DashboardRadarArt } from "@/components/dashboard/DashboardRadarArt";
import { ResearchMarkdown } from "@/components/dashboard/ResearchMarkdown";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  BlueskyIcon,
  BookmarkIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  ExternalLinkIcon,
  FacebookIcon,
  GitHubIcon,
  GlobeIcon,
  InstagramIcon,
  LinkedInIcon,
  LockIcon,
  MailIcon,
  RedditIcon,
  RefreshIcon,
  SpotifyIcon,
  TrashIcon,
  UserSearchIcon,
  XIcon,
  YouTubeIcon,
} from "@/components/icons/PlatformIcons";
import { SiteFavicon } from "@/components/icons/SiteFavicon";
import type {
  BestEmailSummaryStatus,
  DiscoveredEmail,
  DossierHistoryRecord,
  LeadDossier,
  OutreachDraftPayload,
  ResearchChatMessage,
  ResearchTraceStep,
} from "@/lib/research/types";
import {
  buildStructuredOutreachDraft,
  detectResearchInputPreview,
  extractExecutiveBriefOnly,
  formatEmailStatusLabel,
  formatSafeDossierTitle,
  isFreeEmailDomain,
  looksLikeNewResearchTarget,
  type ResearchInputPreview,
} from "@/lib/research/utils";

interface DashboardResearchViewProps {
  isPro: boolean;
  dossiers: DossierHistoryRecord[];
  activeDossier: LeadDossier | null;
  activeDossierId: string | null;
  activeTargetLabelOverride?: string | null;
  composerValue?: string;
  onComposerValueChange?: (value: string) => void;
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
  onDeleteDossier?: (id: string) => void | Promise<void>;
  onNewResearch: () => void;
  onStopResearch?: () => void;
  onDraftOutreach: (
    channel: "cold_email" | "linkedin_note" | "x_dm",
    customAngle?: string
  ) => Promise<void>;
  onSaveToPipeline: (dossier: LeadDossier) => Promise<void>;
  onUpgradeCheckout: () => void;
}

const LAUNCHPAD_EXAMPLES = [
  {
    label: "linkedin.com/in/peer-richelsen",
    query: "https://linkedin.com/in/peer-richelsen",
  },
  {
    label: "@levelsio",
    query: "@levelsio",
  },
  {
    label: "Guillermo Rauch at Vercel",
    query: "Guillermo Rauch at Vercel",
  },
];

const PIPELINE_STEPS: Array<{
  id: string;
  label: string;
  activeSubLabel: string;
}> = [
  {
    id: "profiles",
    label: "Checking public profiles",
    activeSubLabel: "Inspecting public profile signals",
  },
  {
    id: "company",
    label: "Resolving identity & company",
    activeSubLabel: "Scanning domain metadata & links",
  },
  {
    id: "email",
    label: "Scanning domain & mailbox",
    activeSubLabel: "Checking public records & delivery status",
  },
  {
    id: "synthesize",
    label: "Preparing brief & angles",
    activeSubLabel: "Writing executive summary & outreach hooks",
  },
];

const DRAFT_REFINEMENT_CHIPS = [
  {
    label: "Shorter",
    prompt:
      "Rewrite the last outreach draft to be tighter and under 60 words while keeping the exact personalization hook.",
  },
  {
    label: "More direct",
    prompt:
      "Rewrite the last outreach draft with a sharper, more direct opening and zero fluff.",
  },
  {
    label: "Softer",
    prompt:
      "Rewrite the last outreach draft with a calmer, peer-level tone and a lower-friction closing.",
  },
];

function OmniboxLeadingIcon({ preview }: { preview: ResearchInputPreview }) {
  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] transition-all duration-200">
      {preview.kind === "linkedin" ? (
        <LinkedInIcon className="h-3.5 w-3.5" />
      ) : preview.kind === "x" ? (
        <XIcon tone="light" className="h-3.5 w-3.5" />
      ) : preview.kind === "github" ? (
        <GitHubIcon className="h-3.5 w-3.5 text-zinc-100" />
      ) : preview.kind === "reddit" ? (
        <RedditIcon className="h-3.5 w-3.5" />
      ) : preview.kind === "bluesky" ? (
        <BlueskyIcon className="h-3.5 w-3.5" />
      ) : (preview.kind === "website" || preview.kind === "email") &&
        preview.domain ? (
        <SiteFavicon urlOrDomain={preview.domain} className="h-4 w-4" />
      ) : (
        <UserSearchIcon className="h-3.5 w-3.5 text-zinc-400" />
      )}
    </span>
  );
}

function MediaSourceIcon({
  source,
  url,
}: {
  source: string;
  url?: string | null;
}) {
  const lower = `${source} ${url ?? ""}`.toLowerCase();
  if (
    lower.includes("youtube.com") ||
    lower.includes("youtu.be") ||
    lower === "youtube"
  ) {
    return <YouTubeIcon className="h-3.5 w-3.5 shrink-0" />;
  }
  if (lower.includes("spotify.com") || lower === "spotify") {
    return <SpotifyIcon className="h-3.5 w-3.5 shrink-0" />;
  }
  if (lower.includes("linkedin.com") || lower.includes("linkedin")) {
    return <LinkedInIcon className="h-3.5 w-3.5 shrink-0" />;
  }
  if (lower.includes("x.com") || lower.includes("twitter.com")) {
    return <XIcon tone="light" className="h-3 w-3 shrink-0" />;
  }
  if (url) {
    return (
      <SiteFavicon
        urlOrDomain={extractDomainFromUrl(url)}
        className="h-3.5 w-3.5"
      />
    );
  }
  return <GlobeIcon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />;
}

function formatRelativeDate(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function getDossierDisplayName(dossier: LeadDossier): string {
  return formatSafeDossierTitle(dossier);
}

function getFirstName(name: string): string {
  const clean = name.trim().replace(/^@+/, "");
  return clean.split(/\s+/)[0] || "contact";
}

function getInitials(name: string): string {
  const clean = name.replace(/^@+/, "").trim();
  if (!clean) return "FL";
  const parts = clean.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function normalizeHostUrl(url: string | null | undefined): string {
  if (!url) return "";
  return url
    .replace(/^https?:\/\/(www\.)?/i, "")
    .replace(/\/+$/, "")
    .toLowerCase();
}

function extractDomainFromUrl(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./i, "");
  } catch {
    return rawUrl;
  }
}

function EmailVerificationReadout({
  status,
}: {
  status: DiscoveredEmail["status"] | BestEmailSummaryStatus;
}) {
  const label = formatEmailStatusLabel(status);
  const dotClass =
    status === "verified"
      ? "bg-[#10B981]"
      : status === "public"
        ? "bg-white"
        : status === "catch_all"
          ? "bg-amber-400"
          : status === "pattern"
            ? "bg-zinc-400"
            : "bg-zinc-600";
  const textClass =
    status === "verified"
      ? "text-zinc-100"
      : status === "public"
        ? "text-zinc-200"
        : status === "catch_all"
          ? "text-amber-300"
          : "text-zinc-400";

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-[11.5px] font-medium ${textClass}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${dotClass}`}
      />
      <span>{label}</span>
    </span>
  );
}

function ChannelLabel({
  channel,
}: {
  channel: OutreachDraftPayload["channel"];
}) {
  if (channel === "cold_email") return <>Cold Email</>;
  if (channel === "linkedin_note") return <>LinkedIn Note</>;
  return <>X DM</>;
}

function getDossierAnchorUrl(dossier: LeadDossier | null): string | null {
  if (!dossier) return null;
  return (
    dossier.socials.linkedin ||
    dossier.socials.x ||
    dossier.socials.github ||
    dossier.socials.website ||
    (dossier.companyDomain ? `https://${dossier.companyDomain}` : null)
  );
}

function getEmailRoleLabel(email: string): "DIRECT EMAIL" | "WORK EMAIL" {
  return isFreeEmailDomain(email) ? "DIRECT EMAIL" : "WORK EMAIL";
}

function resolveDraftFromMessage(
  msg: ResearchChatMessage
): OutreachDraftPayload | null {
  if (msg.role !== "assistant") return null;
  if (msg.draft && msg.draft.body) return msg.draft;
  if (/^Subject:\s*.+/im.test(msg.content)) {
    return buildStructuredOutreachDraft("cold_email", msg.content);
  }
  return null;
}

export function DashboardResearchView({
  isPro,
  dossiers,
  activeDossier,
  activeDossierId,
  activeTargetLabelOverride,
  composerValue,
  onComposerValueChange,
  messages,
  activeSteps,
  isStreaming,
  outreachBusy,
  streamError,
  savedUrls,
  savingDossierId,
  onSubmitPrompt,
  onSelectDossier,
  onDeleteDossier,
  onNewResearch,
  onStopResearch,
  onDraftOutreach,
  onSaveToPipeline,
  onUpgradeCheckout,
}: DashboardResearchViewProps) {
  const [launchpadInput, setLaunchpadInput] = useState("");
  const [localComposerInput, setLocalComposerInput] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [historyMenuOpen, setHistoryMenuOpen] = useState(false);
  const [expandedTraceKey, setExpandedTraceKey] = useState<string | null>(null);
  const [expandedEmailsKey, setExpandedEmailsKey] = useState<string | null>(null);
  const [lastCompletedDuration, setLastCompletedDuration] = useState<
    number | null
  >(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const composerInput =
    composerValue !== undefined ? composerValue : localComposerInput;
  const setComposerInput = (next: string) => {
    if (onComposerValueChange) {
      onComposerValueChange(next);
    } else {
      setLocalComposerInput(next);
    }
  };

  const streamStartRef = useRef<number | null>(null);
  const copilotEndRef = useRef<HTMLDivElement | null>(null);
  const historyMenuRef = useRef<HTMLDivElement | null>(null);
  const composerInputRef = useRef<HTMLInputElement | null>(null);

  const currentScopeKey = activeDossierId ?? "live";
  const traceExpanded = expandedTraceKey === currentScopeKey;
  const showOtherEmails = expandedEmailsKey === currentScopeKey;
  const isModeA = !activeDossier && !isStreaming && messages.length === 0;

  const launchpadPreview = useMemo(
    () => detectResearchInputPreview(launchpadInput),
    [launchpadInput]
  );
  const composerPreview = useMemo(
    () => detectResearchInputPreview(composerInput),
    [composerInput]
  );

  useEffect(() => {
    if (isStreaming) {
      if (streamStartRef.current === null) {
        streamStartRef.current = Date.now();
      }
      const timer = window.setInterval(() => {
        if (streamStartRef.current !== null) {
          setElapsedSeconds((Date.now() - streamStartRef.current) / 1000);
        }
      }, 100);
      return () => window.clearInterval(timer);
    }

    if (streamStartRef.current !== null) {
      const elapsed = Math.max(
        0.4,
        (Date.now() - streamStartRef.current) / 1000
      );
      streamStartRef.current = null;
      const doneTimer = window.setTimeout(() => {
        setLastCompletedDuration(elapsed);
        setElapsedSeconds(0);
      }, 0);
      return () => window.clearTimeout(doneTimer);
    }
    return undefined;
  }, [isStreaming]);

  useEffect(() => {
    if (!historyMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (
        historyMenuRef.current &&
        !historyMenuRef.current.contains(event.target as Node)
      ) {
        setHistoryMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [historyMenuOpen]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleLaunchpadSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = launchpadInput.trim();
    if (!trimmed || isStreaming) return;
    setLaunchpadInput("");
    onSubmitPrompt(trimmed);
  };

  const handleComposerSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isStreaming) {
      onStopResearch?.();
      return;
    }
    const trimmed = composerInput.trim();
    if (!trimmed) return;
    const startsNew = looksLikeNewResearchTarget(trimmed);
    setComposerInput("");
    onSubmitPrompt(trimmed, startsNew ? { forceRefresh: false } : undefined);
  };

  const anchorUrl = getDossierAnchorUrl(activeDossier);
  const isSaved = anchorUrl ? savedUrls.has(anchorUrl) : false;
  const isSaving =
    Boolean(activeDossier?.cacheKey) &&
    savingDossierId === activeDossier?.cacheKey;

  const isUpgradeError =
    streamError?.code === "PRO_REQUIRED" ||
    streamError?.code === "RESEARCH_QUOTA_EXCEEDED";

  const bestEmailAddress = activeDossier?.bestEmail?.email ?? null;
  const secondaryEmails = activeDossier?.emails?.length
    ? activeDossier.emails.filter(
        (item) =>
          item.email.toLowerCase() !== (bestEmailAddress ?? "").toLowerCase()
      )
    : [];

  const profileLinks = useMemo(() => {
    if (!activeDossier) return [];
    const companyHostNorm = normalizeHostUrl(activeDossier.companyDomain);
    const items: Array<{
      id: string;
      label: string;
      href: string;
    }> = [];

    if (activeDossier.socials.linkedin) {
      items.push({
        id: "linkedin",
        label: "LinkedIn",
        href: activeDossier.socials.linkedin,
      });
    }
    if (activeDossier.socials.x) {
      const xHandle = activeDossier.socials.x
        .replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, "")
        .replace(/\/+$/, "");
      items.push({
        id: "x",
        label: xHandle ? `@${xHandle}` : "X",
        href: activeDossier.socials.x,
      });
    }
    if (activeDossier.socials.github) {
      const ghHandle = activeDossier.socials.github
        .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
        .replace(/\/+$/, "");
      items.push({
        id: "github",
        label: ghHandle ? `github/${ghHandle}` : "GitHub",
        href: activeDossier.socials.github,
      });
    }
    if (activeDossier.socials.website) {
      const siteNorm = normalizeHostUrl(activeDossier.socials.website);
      if (!companyHostNorm || siteNorm !== companyHostNorm) {
        items.push({
          id: "website",
          label: siteNorm || "Website",
          href: activeDossier.socials.website,
        });
      }
    }
    if (activeDossier.socials.instagram) {
      const igHandle = activeDossier.socials.instagram
        .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
        .replace(/\/+$/, "");
      items.push({
        id: "instagram",
        label: igHandle ? `@${igHandle}` : "Instagram",
        href: activeDossier.socials.instagram,
      });
    }
    if (activeDossier.socials.facebook) {
      items.push({
        id: "facebook",
        label: "Facebook",
        href: activeDossier.socials.facebook,
      });
    }
    if (activeDossier.socials.reddit) {
      items.push({
        id: "reddit",
        label: "Reddit",
        href: activeDossier.socials.reddit,
      });
    }
    if (activeDossier.socials.bluesky) {
      items.push({
        id: "bluesky",
        label: "Bluesky",
        href: activeDossier.socials.bluesky,
      });
    }
    return items;
  }, [activeDossier]);

  const activeRefreshPrompt = useMemo(() => {
    const matched = dossiers.find((d) => d.id === activeDossierId);
    if (matched?.inputQuery) return matched.inputQuery;
    const firstUserMsg = messages.find((m) => m.role === "user")?.content;
    if (firstUserMsg) return firstUserMsg;
    if (activeDossier) {
      return (
        [
          activeDossier.fullName,
          activeDossier.companyDomain || activeDossier.companyName,
        ]
          .filter(Boolean)
          .join(" at ") || activeDossier.cacheKey
      );
    }
    return "";
  }, [activeDossier, activeDossierId, dossiers, messages]);

  // Separate primary brief (owned by Left Editorial Dossier) from Co-Pilot thread (drafts + follow-ups + clarifications)
  const briefMessage = useMemo(() => {
    if (!activeDossier) return null;
    const explicit = [...messages]
      .reverse()
      .find((m) => m.role === "assistant" && m.kind === "brief");
    if (explicit) return explicit;
    return (
      messages.find(
        (m) =>
          m.role === "assistant" &&
          m.kind !== "clarification" &&
          m.kind !== "not_found" &&
          m.kind !== "draft" &&
          !resolveDraftFromMessage(m)
      ) ?? null
    );
  }, [activeDossier, messages]);

  const copilotMessages = useMemo(() => {
    if (!activeDossier) return messages;
    const briefId = briefMessage?.id ?? null;
    const briefUserIdx = briefId
      ? messages.findIndex((m) => m.id === briefId) - 1
      : -1;
    const briefUserId =
      briefUserIdx >= 0 && messages[briefUserIdx]?.role === "user"
        ? messages[briefUserIdx].id
        : null;

    return messages.filter((m) => m.id !== briefId && m.id !== briefUserId);
  }, [activeDossier, briefMessage, messages]);

  const hasAnyDraft = copilotMessages.some((m) =>
    Boolean(resolveDraftFromMessage(m))
  );

  useEffect(() => {
    if (!isModeA && copilotMessages.length > 0) {
      copilotEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [copilotMessages.length, outreachBusy, isModeA]);

  // Clean sources list (filter out noisy "Domain registry" entries unless zero other sources exist)
  const cleanSources = useMemo(() => {
    const raw = activeDossier?.sources ?? [];
    const nonRdap = raw.filter(
      (s) => s.kind !== "rdap" && !/^domain registry/i.test(s.title)
    );
    return (nonRdap.length > 0 ? nonRdap : raw).slice(0, 8);
  }, [activeDossier?.sources]);

  // Conversation starters combining outreachHooks (max 3) + unique recentSignals
  const conversationStarters = useMemo(() => {
    if (!activeDossier) return [];
    const items: Array<{
      id: string;
      text: string;
      source?: string;
      url?: string | null;
      anglePrompt: string;
    }> = [];
    const seen = new Set<string>();

    for (const hook of activeDossier.outreachHooks.slice(0, 3)) {
      const key = hook.toLowerCase().slice(0, 32);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        id: `hook-${items.length}`,
        text: hook,
        anglePrompt: hook,
      });
    }

    for (const sig of activeDossier.recentSignals.slice(0, 3)) {
      if (items.length >= 4) break;
      const key = sig.text.toLowerCase().slice(0, 32);
      if (seen.has(key)) continue;
      seen.add(key);
      items.push({
        id: `sig-${items.length}`,
        text: sig.text,
        source: sig.source,
        url: sig.url,
        anglePrompt: `Reference their recent ${sig.source} post/appearance: "${sig.text}"`,
      });
    }

    return items;
  }, [activeDossier]);

  const composerStartsNew = looksLikeNewResearchTarget(composerInput);

  // =========================================================================
  // MODE A: CENTERED RESEARCH LAUNCHPAD (Preserved intact!)
  // =========================================================================
  if (isModeA) {
    const singleRecent = dossiers.length === 1;
    const dossierGridClass =
      dossiers.length === 2
        ? "grid grid-cols-1 gap-3 sm:grid-cols-2"
        : "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3";

    return (
      <div className="relative min-h-[calc(100vh-56px)] overflow-hidden px-4 py-8 sm:px-8 sm:py-12">
        <DashboardRadarArt />

        <div className="relative mx-auto flex max-w-[780px] flex-col items-center pt-4 text-center sm:pt-8">
          <div className="inline-flex flex-wrap items-center justify-center gap-2.5 rounded-full border border-white/[0.08] bg-[#111114]/90 px-3.5 py-1.5 text-[11.5px] font-medium text-zinc-300">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-[#10B981]"
              />
              <span>Lead Research Agent</span>
            </span>
            <span aria-hidden="true" className="h-3 w-px bg-white/[0.12]" />
            <span className="inline-flex items-center gap-1.5 text-zinc-400">
              <LinkedInIcon className="h-3 w-3" />
              <XIcon tone="light" className="h-3 w-3" />
              <GitHubIcon className="h-3 w-3 text-zinc-200" />
              <GlobeIcon className="h-3 w-3 text-zinc-400" />
            </span>
            <span aria-hidden="true" className="h-3 w-px bg-white/[0.12]" />
            <span className="font-mono text-[11px] tabular-nums text-zinc-400">
              {isPro ? "100 verified lookups/mo" : "1 free trial lookup"}
            </span>
          </div>

          <h1 className="fl-silver-text mt-5 text-balance text-[30px] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[42px]">
            Research any buyer in seconds.
          </h1>
          <p className="mt-3 max-w-[560px] text-balance text-[14px] leading-relaxed text-zinc-400">
            Drop a LinkedIn URL, X handle, name + company, or product domain to
            verify work and direct emails, map social profiles, and draft
            tailored outreach.
          </p>

          {streamError && (
            <div className="mt-5 flex w-full max-w-[680px] flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-[#141210] px-4 py-3 text-left text-[13px] text-amber-200">
              <span>{streamError.message}</span>
              {isUpgradeError && (
                <button
                  type="button"
                  onClick={onUpgradeCheckout}
                  className="fl-cta-emerald fl-sweep [--sweep-bg:#059669] inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold text-[#04140D]"
                >
                  <LockIcon className="h-3 w-3" />
                  <span>Upgrade to Pro</span>
                </button>
              )}
            </div>
          )}

          <form
            onSubmit={handleLaunchpadSubmit}
            className="mt-6 w-full max-w-[720px]"
          >
            <div className="flex flex-col gap-2 rounded-2xl border border-white/[0.10] bg-[#0E0E11] p-2 shadow-[0_24px_60px_rgba(0,0,0,0.55)] transition-colors focus-within:border-[#10B981]/50 sm:flex-row sm:items-center sm:rounded-full">
              <div className="flex min-w-0 flex-1 items-center gap-2.5 pl-1.5 pr-2 py-1 sm:py-0">
                <OmniboxLeadingIcon preview={launchpadPreview} />
                <input
                  type="text"
                  value={launchpadInput}
                  onChange={(e) => setLaunchpadInput(e.target.value)}
                  placeholder="Paste LinkedIn URL, @handle, or name + company (e.g. Peer Richelsen at cal.com)"
                  aria-label="Research target prompt"
                  className="w-full min-w-0 bg-transparent text-[14px] text-[#FAFAFA] placeholder:text-zinc-500 focus:outline-none"
                />
                {launchpadPreview.label && (
                  <span className="hidden shrink-0 items-center gap-1.5 rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 font-mono text-[11px] text-zinc-300 sm:inline-flex">
                    <span>{launchpadPreview.label}</span>
                  </span>
                )}
              </div>
              <button
                type="submit"
                disabled={!launchpadInput.trim() || isStreaming}
                className={
                  launchpadInput.trim()
                    ? "fl-cta-emerald fl-sweep [--sweep-bg:#059669] inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-[13.5px] font-semibold text-[#04140D] sm:rounded-full"
                    : "inline-flex shrink-0 cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.07] px-5 py-2.5 text-[13.5px] font-medium text-zinc-400 sm:rounded-full"
                }
              >
                <span>Research</span>
                <ArrowRightIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>

          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
            {LAUNCHPAD_EXAMPLES.map((item) => (
              <button
                key={item.query}
                type="button"
                onClick={() => onSubmitPrompt(item.query)}
                className="fl-sweep [--sweep-bg:#FAFAFA] group inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#111114] px-3 py-1.5 font-mono text-[11.5px] text-zinc-300 transition-colors hover:border-white/30 hover:text-[#09090B]"
              >
                <span>{item.label}</span>
                <ArrowUpRightIcon className="h-3 w-3 text-zinc-500 transition-colors group-hover:text-[#09090B]" />
              </button>
            ))}
          </div>

          {dossiers.length > 0 ? (
            <div className="mt-10 w-full text-left">
              <div className="mb-3 flex items-center justify-between px-1">
                <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500">
                  Recent Dossiers
                </span>
                <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                  {dossiers.length} saved
                </span>
              </div>

              {singleRecent ? (
                (() => {
                  const record = dossiers[0];
                  const name = getDossierDisplayName(record.dossier);
                  const bestStatus =
                    record.dossier.bestEmail?.status ?? "none";
                  const dotClass =
                    bestStatus === "verified"
                      ? "bg-[#10B981]"
                      : bestStatus === "public"
                        ? "bg-white"
                        : bestStatus === "catch_all"
                          ? "bg-amber-400"
                          : "bg-zinc-600";

                  return (
                    <div className="group relative flex w-full max-w-[780px] items-center justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#0E0E11] px-4 py-3.5 transition-colors hover:border-white/[0.16] hover:bg-[#111114]">
                      <button
                        type="button"
                        onClick={() => onSelectDossier(record)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 text-left focus:outline-none"
                      >
                        <div className="relative h-10 w-10 shrink-0">
                          <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.10] bg-gradient-to-b from-[#1C1C22] to-[#121216] font-mono text-[12px] font-semibold text-white">
                            {getInitials(name)}
                          </div>
                          {record.dossier.companyDomain && (
                            <div className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#0E0E11] ring-2 ring-[#0E0E11]">
                              <SiteFavicon
                                urlOrDomain={record.dossier.companyDomain}
                                className="h-3 w-3"
                              />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-[14px] font-semibold text-zinc-100 group-hover:text-white">
                              {name}
                            </p>
                            {record.dossier.companyDomain && (
                              <span className="font-mono text-[11px] text-zinc-500">
                                {record.dossier.companyDomain}
                              </span>
                            )}
                          </div>
                          <p className="truncate text-[12px] text-zinc-400">
                            {[
                              record.dossier.headline,
                              record.dossier.companyName,
                            ]
                              .filter(Boolean)
                              .join(" · ") ||
                              record.dossier.companyDomain ||
                              record.inputQuery}
                          </p>
                        </div>
                        <div className="hidden shrink-0 items-center gap-4 sm:flex">
                          <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-zinc-300">
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 rounded-full ${dotClass}`}
                            />
                            <span>
                              {record.dossier.bestEmail?.email ??
                                "Social routes"}
                            </span>
                          </span>
                          <span className="font-mono text-[11px] text-zinc-500">
                            {formatRelativeDate(record.updatedAt)}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[12px] font-medium text-zinc-300 group-hover:text-[#10B981]">
                            <span>Open</span>
                            <ArrowRightIcon className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </button>

                      {onDeleteDossier && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onDeleteDossier(record.id);
                          }}
                          title="Delete dossier"
                          aria-label={`Delete dossier ${name}`}
                          className="shrink-0 cursor-pointer rounded-md p-1.5 text-zinc-600 transition-colors hover:bg-white/[0.06] hover:text-zinc-200"
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div className={dossierGridClass}>
                  {dossiers.slice(0, 9).map((record) => {
                    const name = getDossierDisplayName(record.dossier);
                    const bestStatus =
                      record.dossier.bestEmail?.status ?? "none";
                    const dotClass =
                      bestStatus === "verified"
                        ? "bg-[#10B981]"
                        : bestStatus === "public"
                          ? "bg-white"
                          : bestStatus === "catch_all"
                            ? "bg-amber-400"
                            : "bg-zinc-600";

                    return (
                      <div
                        key={record.id}
                        className="group relative flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0E0E11] p-4 transition-colors hover:border-white/[0.16] hover:bg-[#111114]"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectDossier(record)}
                          className="block w-full cursor-pointer text-left focus:outline-none"
                        >
                          <div className="flex items-start gap-2.5 pr-6">
                            <div className="relative h-8 w-8 shrink-0">
                              <div className="flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.08] bg-[#141418] font-mono text-[11px] font-semibold text-zinc-200">
                                {getInitials(name)}
                              </div>
                              {record.dossier.companyDomain && (
                                <div className="absolute -bottom-0.5 -right-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#0E0E11] ring-1 ring-[#0E0E11]">
                                  <SiteFavicon
                                    urlOrDomain={record.dossier.companyDomain}
                                    className="h-2.5 w-2.5"
                                  />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[13.5px] font-semibold text-zinc-100 group-hover:text-white">
                                {name}
                              </p>
                              <p className="truncate text-[11.5px] text-zinc-400">
                                {[
                                  record.dossier.headline,
                                  record.dossier.companyName,
                                ]
                                  .filter(Boolean)
                                  .join(" · ") ||
                                  record.dossier.companyDomain ||
                                  record.inputQuery}
                              </p>
                            </div>
                          </div>

                          <div className="mt-3.5 flex items-center justify-between border-t border-white/[0.06] pt-2.5">
                            <span className="inline-flex min-w-0 items-center gap-1.5 font-mono text-[11px] text-zinc-400">
                              <span
                                aria-hidden="true"
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`}
                              />
                              <span className="truncate">
                                {record.dossier.bestEmail?.email ??
                                  "Social routes"}
                              </span>
                            </span>
                            <span className="ml-2 shrink-0 font-mono text-[10.5px] text-zinc-500">
                              {formatRelativeDate(record.updatedAt)}
                            </span>
                          </div>
                        </button>

                        {onDeleteDossier && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onDeleteDossier(record.id);
                            }}
                            title="Delete dossier"
                            aria-label={`Delete dossier ${name}`}
                            className="absolute right-3 top-3 cursor-pointer rounded-md p-1 text-zinc-600 opacity-0 transition-all hover:bg-white/[0.06] hover:text-zinc-200 group-hover:opacity-100 focus:opacity-100"
                          >
                            <TrashIcon className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="mt-10 grid w-full grid-cols-1 divide-y divide-white/[0.07] overflow-hidden rounded-xl border border-white/[0.08] bg-[#0E0E11]/90 text-left sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="p-4">
                <p className="text-[12.5px] font-medium text-zinc-100">
                  Cross-Profile Mapping
                </p>
                <p className="mt-1 text-[12px] leading-relaxed text-zinc-400">
                  Links public LinkedIn, X, GitHub repositories, and personal
                  sites into one contact sheet.
                </p>
              </div>
              <div className="p-4">
                <p className="text-[12.5px] font-medium text-zinc-100">
                  Live Mailbox Verification
                </p>
                <p className="mt-1 text-[12px] leading-relaxed text-zinc-400">
                  Separates direct addresses from company work domains with live
                  delivery status.
                </p>
              </div>
              <div className="p-4">
                <p className="text-[12.5px] font-medium text-zinc-100">
                  Grounded Outreach Cards
                </p>
                <p className="mt-1 text-[12px] leading-relaxed text-zinc-400">
                  Drafts subject lines, cold emails, and social notes anchored in
                  real product and bio facts.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // MODE B: EDITORIAL CONTACT DOSSIER (LEFT 62%) + OUTREACH CO-PILOT (RIGHT 38%)
  // =========================================================================
  const activeTargetLabel = activeDossier
    ? getDossierDisplayName(activeDossier)
    : activeTargetLabelOverride || "New Research";
  const firstName = activeDossier ? getFirstName(activeTargetLabel) : "contact";

  const doneCount = activeSteps.filter((s) => s.status === "done").length;
  const laserPercent = isStreaming
    ? doneCount === 0
      ? 22
      : doneCount === 1
        ? 50
        : doneCount === 2
          ? 76
          : 92
    : 100;

  const briefTrace = briefMessage?.trace ?? null;
  const briefDurationSec = briefTrace
    ? (briefTrace.durationMs / 1000).toFixed(1)
    : lastCompletedDuration !== null
      ? lastCompletedDuration.toFixed(1)
      : null;

  const copilotStarterPrompts = activeDossier
    ? [
        {
          label: "Draft a 55-word cold email",
          action: () =>
            void onDraftOutreach(
              "cold_email",
              "Keep it strictly under 55 words, peer-to-peer, one low-friction question."
            ),
        },
        {
          label: "Write a LinkedIn connection note",
          action: () => void onDraftOutreach("linkedin_note"),
        },
        {
          label: `Summarize what ${
            activeDossier.companyDomain ||
            activeDossier.companyName ||
            "their company"
          } sells`,
          action: () =>
            onSubmitPrompt(
              `Summarize what ${
                activeDossier.companyDomain ||
                activeDossier.companyName ||
                activeTargetLabel
              } sells and who buys it.`
            ),
        },
        {
          label: "Find who else leads growth there",
          action: () =>
            onSubmitPrompt(
              `Who else at ${
                activeDossier.companyName ||
                activeDossier.companyDomain ||
                "this company"
              } would be a relevant peer contact?`
            ),
        },
      ]
    : [];

  return (
    <div className="min-h-[calc(100vh-56px)] bg-[#09090B]">
      {/* Top Calm Utility Bar */}
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 pb-4 pt-5 sm:px-8">
        <div className="flex min-w-0 items-center gap-2.5 text-[13px]">
          <button
            type="button"
            onClick={onNewResearch}
            className="shrink-0 cursor-pointer text-zinc-400 transition-colors hover:text-zinc-100"
          >
            All Research
          </button>
          <span aria-hidden="true" className="text-zinc-600">
            /
          </span>
          <span className="truncate font-medium text-zinc-100">
            {activeTargetLabel}
          </span>
          {activeDossier?.companyName && (
            <span className="hidden truncate text-zinc-500 sm:inline">
              · {activeDossier.companyName}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {dossiers.length > 0 && (
            <div ref={historyMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setHistoryMenuOpen((prev) => !prev)}
                className="fl-sweep [--sweep-bg:#18181D] inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#111114] px-3 py-1.5 text-[12px] font-medium text-zinc-200 transition-colors hover:border-white/[0.16]"
              >
                <span>Recent ({dossiers.length})</span>
                <ChevronDownIcon className="h-3.5 w-3.5 text-zinc-400" />
              </button>

              {historyMenuOpen && (
                <div className="absolute right-0 z-30 mt-2 w-[300px] overflow-hidden rounded-xl border border-white/[0.10] bg-[#111114] shadow-[0_24px_60px_rgba(0,0,0,0.75)]">
                  <div className="border-b border-white/[0.07] px-3 py-2 text-[10.5px] font-medium uppercase tracking-[0.1em] text-zinc-500">
                    Saved Lookups
                  </div>
                  <div className="max-h-[300px] overflow-y-auto py-1">
                    {dossiers.map((record) => {
                      const label = getDossierDisplayName(record.dossier);
                      const isCurrent = record.id === activeDossierId;
                      return (
                        <div
                          key={record.id}
                          className={`flex items-center justify-between gap-2 px-3 py-2 transition-colors ${
                            isCurrent
                              ? "bg-white/[0.06] text-white"
                              : "text-zinc-300 hover:bg-white/[0.04]"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSelectDossier(record);
                              setHistoryMenuOpen(false);
                            }}
                            className="min-w-0 flex-1 cursor-pointer text-left"
                          >
                            <p className="truncate text-[12.5px] font-medium">
                              {label}
                            </p>
                            <p className="truncate font-mono text-[10.5px] text-zinc-500">
                              {record.dossier.bestEmail?.email ??
                                record.dossier.companyDomain ??
                                formatRelativeDate(record.updatedAt)}
                            </p>
                          </button>
                          {onDeleteDossier && (
                            <button
                              type="button"
                              onClick={() => void onDeleteDossier(record.id)}
                              title="Delete dossier"
                              aria-label={`Delete ${label}`}
                              className="cursor-pointer rounded p-1 text-zinc-500 hover:bg-white/[0.07] hover:text-zinc-200"
                            >
                              <TrashIcon className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onNewResearch}
            className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.10] bg-[#141418] px-3 py-1.5 text-[12px] font-medium text-zinc-200 transition-colors hover:text-[#09090B]"
          >
            <span>+ New Research</span>
          </button>
        </div>
      </div>

      {/* Inline Error Banner */}
      {streamError && (
        <div className="mx-auto max-w-[1240px] px-5 pt-4 sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-[#141210] px-4 py-2.5 text-[12.5px] text-amber-200">
            <span>{streamError.message}</span>
            {isUpgradeError && (
              <button
                type="button"
                onClick={onUpgradeCheckout}
                className="fl-cta-emerald fl-sweep [--sweep-bg:#059669] inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1 text-[12px] font-semibold text-[#04140D]"
              >
                <LockIcon className="h-3 w-3" />
                <span>Upgrade to Pro</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main 12-Column Asymmetric Grid: Editorial Dossier (Left) + Co-Pilot (Right) */}
      <div className="mx-auto grid max-w-[1240px] grid-cols-1 items-start gap-8 px-5 py-6 sm:px-8 min-[900px]:grid-cols-12">
        {/* =============================================================== */}
        {/* LEFT STAGE: OPEN EDITORIAL CONTACT DOSSIER (No outer box!)       */}
        {/* =============================================================== */}
        <section className="space-y-7 min-[900px]:col-span-7 xl:col-span-8">
          {isStreaming && !activeDossier ? (
            // Calm Open Live Telemetry Stage
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div
                    aria-hidden="true"
                    className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/[0.12] bg-[#0D0D10]"
                  >
                    <div
                      className="fl-radar-sweep-mini absolute inset-0 rounded-full"
                      style={{
                        background:
                          "conic-gradient(from 0deg, transparent 0deg, rgba(16,185,129,0.5) 75deg, transparent 85deg)",
                      }}
                    />
                    <div className="relative z-10 h-2 w-2 rounded-full bg-[#10B981]" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate text-[20px] font-semibold tracking-[-0.02em] text-white sm:text-[22px]">
                      Researching {activeTargetLabel}
                    </h2>
                    <p className="font-mono text-[11.5px] text-zinc-400">
                      Live multi-source lookup · {elapsedSeconds.toFixed(1)}s
                    </p>
                  </div>
                </div>

                {onStopResearch && (
                  <button
                    type="button"
                    onClick={onStopResearch}
                    className="fl-sweep [--sweep-bg:#1F1F26] inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#111114] px-3.5 py-1.5 text-[12px] font-medium text-zinc-200 transition-colors hover:border-white/[0.22]"
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-[2px] bg-zinc-200"
                    />
                    <span>Stop</span>
                  </button>
                )}
              </div>

              {/* Laser Progress Track */}
              <div className="relative h-[3px] w-full overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className="relative h-full overflow-hidden bg-[#10B981] transition-[width] duration-500 ease-out"
                  style={{ width: `${laserPercent}%` }}
                >
                  <div className="fl-scan-beam absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/60 to-transparent" />
                </div>
              </div>

              {/* Connected Vertical 4-Step Trace */}
              <div className="relative space-y-3 py-1">
                <div
                  aria-hidden="true"
                  className="absolute bottom-5 left-[9px] top-5 w-px bg-white/[0.10]"
                />
                {PIPELINE_STEPS.map((stage, idx) => {
                  const matched = activeSteps.find(
                    (s) =>
                      s.id === stage.id ||
                      s.label
                        .toLowerCase()
                        .includes(stage.label.slice(0, 12).toLowerCase())
                  );
                  const isDone =
                    matched?.status === "done" || matched?.status === "skipped";
                  const firstIncompleteIdx = PIPELINE_STEPS.findIndex(
                    (candidate) => {
                      const m = activeSteps.find(
                        (s) =>
                          s.id === candidate.id ||
                          s.label
                            .toLowerCase()
                            .includes(candidate.label.slice(0, 12).toLowerCase())
                      );
                      return !m || m.status === "running";
                    }
                  );
                  const isActive =
                    !isDone &&
                    (matched?.status === "running" ||
                      idx === firstIncompleteIdx);

                  return (
                    <div
                      key={stage.id}
                      className="relative flex items-start justify-between gap-4 py-1"
                    >
                      <div className="flex min-w-0 items-start gap-3.5">
                        <div className="relative z-10 mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#09090B]">
                          {isDone ? (
                            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#10B981] text-[#04140D]">
                              <CheckIcon className="h-2.5 w-2.5" />
                            </span>
                          ) : isActive ? (
                            <span className="flex h-4 w-4 items-center justify-center rounded-full border border-[#10B981]/60 bg-[#09090B]">
                              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]" />
                            </span>
                          ) : (
                            <span className="h-3 w-3 rounded-full border border-white/[0.16] bg-[#09090B]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p
                            className={`text-[13.5px] leading-tight ${
                              isDone
                                ? "font-medium text-zinc-100"
                                : isActive
                                  ? "font-medium text-white"
                                  : "text-zinc-500"
                            }`}
                          >
                            {idx + 1}. {matched?.label || stage.label}
                          </p>
                          {isActive && (
                            <p className="mt-1 text-[12px] text-zinc-400">
                              {matched?.detail || stage.activeSubLabel}
                            </p>
                          )}
                        </div>
                      </div>
                      {isDone && matched?.detail && (
                        <span className="fl-step-enter max-w-[240px] shrink-0 truncate rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[11px] text-zinc-300">
                          {matched.detail}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Subtle Editorial Shimmer Placeholders */}
              <div className="space-y-5 border-t border-white/[0.06] pt-6">
                <div className="fl-shimmer-sweep h-[76px] w-full rounded-2xl border border-white/[0.06] bg-[#0F0F13]" />
                <div className="space-y-2.5">
                  <div className="fl-shimmer-sweep h-3.5 w-3/4 rounded bg-white/[0.04]" />
                  <div className="fl-shimmer-sweep h-3.5 w-full rounded bg-white/[0.03]" />
                  <div className="fl-shimmer-sweep h-3.5 w-2/3 rounded bg-white/[0.03]" />
                </div>
              </div>
            </div>
          ) : !activeDossier ? (
            // Clean Open Ready / Recovery State
            <div className="py-10 sm:py-14">
              <div className="max-w-[540px] space-y-4">
                <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-zinc-500">
                  Contact Dossier
                </p>
                <h2 className="text-[24px] font-semibold tracking-[-0.025em] text-white sm:text-[28px]">
                  Drop a verified target to assemble a dossier.
                </h2>
                <p className="text-[14.5px] leading-relaxed text-zinc-400">
                  Paste an exact LinkedIn{" "}
                  <code className="rounded border border-white/[0.08] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[12px] text-zinc-200">
                    /in/
                  </code>{" "}
                  URL, an X handle, a domain, or{" "}
                  <code className="rounded border border-white/[0.08] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[12px] text-zinc-200">
                    Name, Company
                  </code>{" "}
                  in the Co-Pilot composer on the right.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* ── BLOCK 1: EDITORIAL PERSON HERO (Unboxed) ── */}
              <div className="space-y-4">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 items-start gap-4">
                    {/* 52px Dual Monogram Avatar + Docked Company Favicon */}
                    <div className="relative h-[52px] w-[52px] shrink-0">
                      <div className="flex h-[52px] w-[52px] items-center justify-center rounded-full border border-white/[0.12] bg-gradient-to-b from-[#1E1E24] to-[#111115] font-mono text-[17px] font-semibold tracking-tight text-white">
                        {getInitials(activeTargetLabel)}
                      </div>
                      {activeDossier.companyDomain && (
                        <div className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border border-white/[0.10] bg-[#09090B] ring-2 ring-[#09090B]">
                          <SiteFavicon
                            urlOrDomain={activeDossier.companyDomain}
                            className="h-3.5 w-3.5"
                          />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0">
                      <h1 className="text-[24px] font-semibold leading-[1.15] tracking-[-0.03em] text-white sm:text-[28px]">
                        {activeTargetLabel}
                      </h1>
                      {(activeDossier.headline ||
                        activeDossier.companyName) && (
                        <p className="mt-1 text-[14.5px] leading-snug text-zinc-300">
                          {activeDossier.headline ||
                            activeDossier.companyName}
                        </p>
                      )}
                      {activeDossier.location && (
                        <p className="mt-1 text-[12.5px] text-zinc-500">
                          {activeDossier.location}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Hero Actions: Save to Pipeline + Icon-only Refresh */}
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={isSaved || isSaving || !anchorUrl}
                      onClick={() => void onSaveToPipeline(activeDossier)}
                      className="fl-sweep [--sweep-bg:#1F1F26] inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.10] bg-[#111114] px-3.5 py-2 text-[12.5px] font-medium text-zinc-200 transition-colors hover:border-white/[0.20] disabled:cursor-default disabled:opacity-75"
                    >
                      {isSaved ? (
                        <>
                          <CheckIcon className="h-3.5 w-3.5 text-[#10B981]" />
                          <span>Saved</span>
                        </>
                      ) : (
                        <>
                          <BookmarkIcon className="h-3.5 w-3.5" />
                          <span>
                            {isSaving ? "Saving..." : "Save to Pipeline"}
                          </span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled={isStreaming || !activeRefreshPrompt}
                      onClick={() =>
                        onSubmitPrompt(activeRefreshPrompt, {
                          forceRefresh: true,
                        })
                      }
                      title="Re-run live lookup"
                      aria-label="Re-run live lookup"
                      className="fl-sweep [--sweep-bg:#1F1F26] inline-flex h-[36px] w-[36px] cursor-pointer items-center justify-center rounded-lg border border-white/[0.08] bg-[#111114] text-zinc-400 transition-colors hover:border-white/[0.18] hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <RefreshIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Inline Personal Social & Company Row */}
                {(profileLinks.length > 0 || activeDossier.companyDomain) && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {profileLinks.map((profile) => (
                      <a
                        key={profile.id}
                        href={profile.href}
                        target="_blank"
                        rel="noreferrer"
                        title={profile.href}
                        className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#0F0F13] px-3 py-1 text-[12px] font-medium text-zinc-300 transition-colors hover:border-white/[0.18] hover:text-white"
                      >
                        {profile.id === "linkedin" ? (
                          <LinkedInIcon className="h-3 w-3" />
                        ) : profile.id === "x" ? (
                          <XIcon tone="light" className="h-3 w-3" />
                        ) : profile.id === "github" ? (
                          <GitHubIcon className="h-3 w-3 text-zinc-200" />
                        ) : profile.id === "instagram" ? (
                          <InstagramIcon className="h-3 w-3 text-zinc-200" />
                        ) : profile.id === "facebook" ? (
                          <FacebookIcon className="h-3 w-3 text-zinc-200" />
                        ) : profile.id === "reddit" ? (
                          <RedditIcon className="h-3 w-3" />
                        ) : profile.id === "bluesky" ? (
                          <BlueskyIcon className="h-3 w-3" />
                        ) : (
                          <GlobeIcon className="h-3 w-3 text-zinc-300" />
                        )}
                        <span>{profile.label}</span>
                      </a>
                    ))}

                    {profileLinks.length > 0 && activeDossier.companyDomain && (
                      <span
                        aria-hidden="true"
                        className="mx-0.5 h-3.5 w-px bg-white/[0.10]"
                      />
                    )}

                    {activeDossier.companyDomain && (
                      <a
                        href={`https://${activeDossier.companyDomain}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#0F0F13] px-3 py-1 font-mono text-[11.5px] text-zinc-300 transition-colors hover:border-white/[0.18] hover:text-white"
                      >
                        <SiteFavicon
                          urlOrDomain={activeDossier.companyDomain}
                          className="h-3.5 w-3.5"
                        />
                        <span>{activeDossier.companyDomain}</span>
                      </a>
                    )}

                    {activeDossier.companySocials?.x && (
                      <a
                        href={activeDossier.companySocials.x}
                        target="_blank"
                        rel="noreferrer"
                        title="Company X"
                        aria-label="Company X"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/[0.07] bg-[#0F0F13] text-zinc-400 transition-colors hover:border-white/[0.18] hover:text-white"
                      >
                        <XIcon tone="light" className="h-3 w-3" />
                      </a>
                    )}
                    {activeDossier.companySocials?.instagram && (
                      <a
                        href={activeDossier.companySocials.instagram}
                        target="_blank"
                        rel="noreferrer"
                        title="Company Instagram"
                        aria-label="Company Instagram"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/[0.07] bg-[#0F0F13] text-zinc-400 transition-colors hover:border-white/[0.18] hover:text-white"
                      >
                        <InstagramIcon className="h-3 w-3" />
                      </a>
                    )}
                    {activeDossier.companySocials?.facebook && (
                      <a
                        href={activeDossier.companySocials.facebook}
                        target="_blank"
                        rel="noreferrer"
                        title="Company Facebook"
                        aria-label="Company Facebook"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/[0.07] bg-[#0F0F13] text-zinc-400 transition-colors hover:border-white/[0.18] hover:text-white"
                      >
                        <FacebookIcon className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                )}
              </div>

              {/* ── BLOCK 2: UNMISSABLE PRIMARY CONTACT BAR (Single Hero Card) ── */}
              <div className="rounded-2xl border border-white/[0.10] bg-[#0F0F13] p-4 shadow-[0_12px_40px_-20px_rgba(0,0,0,0.85)] sm:p-5">
                {bestEmailAddress ? (
                  <>
                    <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-zinc-500">
                            {getEmailRoleLabel(bestEmailAddress)}
                          </span>
                          {activeDossier.bestEmail && (
                            <EmailVerificationReadout
                              status={activeDossier.bestEmail.status}
                            />
                          )}
                        </div>
                        <p className="mt-1.5 select-all break-all font-mono text-[17px] font-medium tracking-[-0.01em] text-white sm:text-[18px]">
                          {bestEmailAddress}
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void copyText("best-email", bestEmailAddress)
                          }
                          className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#16161B] px-3.5 py-2 text-[12.5px] font-medium text-zinc-100 transition-colors hover:text-[#09090B]"
                        >
                          {copiedKey === "best-email" ? (
                            <>
                              <CheckIcon className="h-3.5 w-3.5 text-[#10B981]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <CopyIcon className="h-3.5 w-3.5" />
                              <span>Copy Email</span>
                            </>
                          )}
                        </button>

                        <a
                          href={`mailto:${encodeURIComponent(bestEmailAddress)}`}
                          title="Open in mail client"
                          aria-label={`Open mail for ${bestEmailAddress}`}
                          className="fl-sweep [--sweep-bg:#1F1F26] inline-flex h-[36px] w-[36px] items-center justify-center rounded-lg border border-white/[0.10] bg-[#16161B] text-zinc-300 transition-colors hover:border-white/[0.20] hover:text-white"
                        >
                          <MailIcon className="h-4 w-4" />
                        </a>

                        {secondaryEmails.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedEmailsKey((prev) =>
                                prev === currentScopeKey
                                  ? null
                                  : currentScopeKey
                              )
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/[0.08] bg-transparent px-2.5 py-2 text-[12px] font-medium text-zinc-400 transition-colors hover:border-white/[0.16] hover:text-zinc-100"
                          >
                            <span>+{secondaryEmails.length} more</span>
                            <ChevronDownIcon
                              className={`h-3 w-3 transition-transform ${
                                showOtherEmails ? "rotate-180" : ""
                              }`}
                            />
                          </button>
                        )}
                      </div>
                    </div>

                    {showOtherEmails && secondaryEmails.length > 0 && (
                      <div className="mt-4 space-y-1.5 border-t border-white/[0.07] pt-3.5">
                        {secondaryEmails.map((candidate) => (
                          <div
                            key={candidate.email}
                            className="flex items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 transition-colors hover:bg-white/[0.03]"
                          >
                            <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                              <span className="truncate font-mono text-[12.5px] text-zinc-200">
                                {candidate.email}
                              </span>
                              <EmailVerificationReadout
                                status={candidate.status}
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void copyText(
                                  `alt-${candidate.email}`,
                                  candidate.email
                                )
                              }
                              className="shrink-0 cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white"
                            >
                              {copiedKey === `alt-${candidate.email}`
                                ? "Copied"
                                : "Copy"}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex items-center gap-3 text-[13.5px] text-zinc-400">
                    <MailIcon className="h-4 w-4 shrink-0 text-zinc-500" />
                    <span>
                      No direct mailbox confirmed yet — reach out via{" "}
                      {profileLinks[0]?.label || "their social profile"} above.
                    </span>
                  </div>
                )}
              </div>

              {/* ── BLOCK 3: EXECUTIVE BRIEF (Pure Open Typography) ── */}
              <div className="space-y-3">
                <div className="max-w-[68ch] text-[14.5px] leading-[1.72] text-zinc-200 sm:text-[15px]">
                  <ResearchMarkdown
                    content={extractExecutiveBriefOnly(
                      briefMessage?.content || activeDossier.bioSummary
                    )}
                  />
                </div>

                {(briefTrace || briefDurationSec) && (
                  <div>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTraceKey((prev) =>
                          prev === currentScopeKey ? null : currentScopeKey
                        )
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-zinc-500 transition-colors hover:text-zinc-300"
                    >
                      <CheckIcon className="h-3.5 w-3.5 text-[#10B981]" />
                      <span>
                        Verified across {cleanSources.length}{" "}
                        {cleanSources.length === 1 ? "source" : "sources"}
                        {briefDurationSec ? ` in ${briefDurationSec}s` : ""} ·
                        View steps
                      </span>
                      <ChevronDownIcon
                        className={`h-3 w-3 transition-transform duration-200 ${
                          traceExpanded ? "rotate-180" : ""
                        }`}
                      />
                    </button>

                    {traceExpanded && (
                      <div className="mt-2.5 max-w-[540px] space-y-1.5 border-l border-white/[0.08] pl-3.5">
                        {(
                          briefTrace?.steps ??
                          PIPELINE_STEPS.map(
                            (s): ResearchTraceStep => ({
                              id: s.id,
                              label: s.label,
                              status: "done",
                            })
                          )
                        ).map(
                          (step) => (
                            <div
                              key={step.id}
                              className="flex items-center justify-between gap-3 text-[12px] text-zinc-400"
                            >
                              <span className="inline-flex items-center gap-2">
                                <CheckIcon className="h-3 w-3 shrink-0 text-[#10B981]" />
                                <span>{step.label}</span>
                              </span>
                              {step.detail && (
                                <span className="max-w-[200px] truncate text-[11px] text-zinc-500">
                                  {step.detail}
                                </span>
                              )}
                            </div>
                          )
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* ── BLOCK 4: CONVERSATION STARTERS & RECENT ACTIVITY ── */}
              {conversationStarters.length > 0 && (
                <div className="space-y-3 border-t border-white/[0.06] pt-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-zinc-500">
                      Conversation Starters
                    </h2>
                    <span className="text-[11.5px] text-zinc-500">
                      Click any angle to draft in Co-Pilot
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {conversationStarters.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        disabled={outreachBusy || isStreaming}
                        onClick={() =>
                          void onDraftOutreach("cold_email", item.anglePrompt)
                        }
                        className="group flex cursor-pointer flex-col justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0E0E11] p-4 text-left transition-all hover:border-white/[0.18] hover:bg-[#121217] disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <div className="space-y-2">
                          {item.source && (
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
                              <MediaSourceIcon
                                source={item.source}
                                url={item.url}
                              />
                              <span>{item.source}</span>
                            </span>
                          )}
                          <p className="text-[13.5px] leading-[1.55] text-zinc-200 group-hover:text-white">
                            {item.text}
                          </p>
                        </div>

                        <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-zinc-500 transition-colors group-hover:text-[#10B981]">
                          <span>Draft email with this</span>
                          <ArrowRightIcon className="h-3 w-3" />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* ── BLOCK 5: VERIFIED SOURCES (Quiet Footer Row) ── */}
              {cleanSources.length > 0 && (
                <div className="space-y-2.5 border-t border-white/[0.06] pt-5">
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-zinc-500">
                    Sources
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {cleanSources.map((source) => (
                      <a
                        key={source.url}
                        href={source.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex max-w-[240px] items-center gap-1.5 rounded-full border border-white/[0.07] bg-transparent px-3 py-1 text-[11.5px] text-zinc-400 transition-colors hover:border-white/[0.16] hover:text-zinc-200"
                      >
                        <MediaSourceIcon
                          source={source.kind}
                          url={source.url}
                        />
                        <span className="truncate">{source.title}</span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        {/* =============================================================== */}
        {/* RIGHT RAIL: STICKY OUTREACH & FOLLOW-UP CO-PILOT                 */}
        {/* =============================================================== */}
        <aside className="min-[900px]:sticky min-[900px]:top-6 min-[900px]:col-span-5 xl:col-span-4">
          <div className="flex min-h-[540px] flex-col overflow-hidden rounded-[20px] border border-white/[0.09] bg-[#0D0D10] min-[900px]:h-[calc(100vh-148px)]">
            {/* Co-Pilot Header + 1-Click Channel Strip */}
            <div className="shrink-0 border-b border-white/[0.07] px-4 py-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      outreachBusy || isStreaming
                        ? "animate-pulse bg-[#10B981]"
                        : "bg-[#10B981]"
                    }`}
                  />
                  <span className="text-[13px] font-semibold text-zinc-100">
                    Outreach Co-Pilot
                  </span>
                </div>
                <span className="truncate text-[11.5px] text-zinc-500">
                  {activeDossier ? `for ${firstName}` : "Standby"}
                </span>
              </div>

              {activeDossier && (
                <div className="mt-3 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={outreachBusy || isStreaming}
                    onClick={() => void onDraftOutreach("cold_email")}
                    className={
                      !hasAnyDraft
                        ? "fl-cta-emerald fl-sweep [--sweep-bg:#059669] inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-[12px] font-semibold text-[#04140D] disabled:cursor-not-allowed disabled:opacity-50"
                        : "fl-sweep [--sweep-bg:#1F1F26] inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/[0.10] bg-[#141418] px-3 py-2 text-[12px] font-medium text-zinc-200 transition-colors hover:border-white/[0.20] disabled:cursor-not-allowed disabled:opacity-50"
                    }
                  >
                    <MailIcon className="h-3.5 w-3.5" />
                    <span>{outreachBusy ? "Drafting..." : "Cold Email"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={outreachBusy || isStreaming}
                    onClick={() => void onDraftOutreach("linkedin_note")}
                    className="fl-sweep [--sweep-bg:#1F1F26] inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/[0.10] bg-[#141418] px-3 py-2 text-[12px] font-medium text-zinc-200 transition-colors hover:border-white/[0.20] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <LinkedInIcon className="h-3.5 w-3.5" />
                    <span>LinkedIn Note</span>
                  </button>

                  {activeDossier.socials.x ? (
                    <button
                      type="button"
                      disabled={outreachBusy || isStreaming}
                      onClick={() => void onDraftOutreach("x_dm")}
                      className="fl-sweep [--sweep-bg:#1F1F26] inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/[0.10] bg-[#141418] px-3 py-2 text-[12px] font-medium text-zinc-200 transition-colors hover:border-white/[0.20] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <XIcon tone="light" className="h-3 w-3" />
                      <span>X DM</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={() =>
                        onSubmitPrompt(
                          `Audit ${
                            activeDossier.companyDomain ||
                            activeDossier.companyName ||
                            activeTargetLabel
                          } positioning and suggest a sharper outbound angle.`
                        )
                      }
                      className="fl-sweep [--sweep-bg:#1F1F26] inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/[0.10] bg-[#141418] px-3 py-2 text-[12px] font-medium text-zinc-200 transition-colors hover:border-white/[0.20] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span>Audit Company</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isStreaming}
                    onClick={() =>
                      onSubmitPrompt(
                        `Prepare a crisp pre-call brief for ${activeTargetLabel}: 3 talking points, likely priorities, and 3 sharp discovery questions grounded in this dossier.`
                      )
                    }
                    className="fl-sweep [--sweep-bg:#1F1F26] inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/[0.10] bg-[#141418] px-3 py-2 text-[12px] font-medium text-zinc-200 transition-colors hover:border-white/[0.20] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span>Pre-Call Brief</span>
                  </button>
                </div>
              )}
            </div>

            {/* Co-Pilot Thread Body */}
            <div className="flex-1 min-h-0 space-y-3.5 overflow-y-auto px-4 py-4">
              {copilotMessages.length === 0 && !outreachBusy ? (
                <div className="flex h-full flex-col justify-center space-y-4">
                  <p className="text-[13px] leading-relaxed text-zinc-400">
                    {activeDossier
                      ? `Generate a tailored message for ${firstName}, or click any conversation starter in the dossier.`
                      : "Start a conversation or drop a new prospect target below."}
                  </p>
                  {copilotStarterPrompts.length > 0 && (
                    <div className="space-y-2">
                      {copilotStarterPrompts.map((item) => (
                        <button
                          key={item.label}
                          type="button"
                          onClick={item.action}
                          className="fl-sweep [--sweep-bg:#18181D] flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#111114] px-3.5 py-2.5 text-left text-[12.5px] text-zinc-300 transition-colors hover:border-white/[0.16] hover:text-white"
                        >
                          <span className="truncate">{item.label}</span>
                          <ArrowRightIcon className="h-3 w-3 shrink-0 text-zinc-500" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                copilotMessages.map((msg) => {
                  if (msg.role === "user") {
                    return (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-[88%] break-words [overflow-wrap:anywhere] rounded-2xl border border-white/[0.08] bg-[#16161B] px-3.5 py-2 text-[12.5px] leading-relaxed text-zinc-100">
                          {msg.content}
                        </div>
                      </div>
                    );
                  }

                  const structuredDraft = resolveDraftFromMessage(msg);
                  if (structuredDraft) {
                    const fullCopyText = structuredDraft.subject
                      ? `Subject: ${structuredDraft.subject}\n\n${structuredDraft.body}`
                      : structuredDraft.body;
                    const mailtoHref =
                      structuredDraft.channel === "cold_email" &&
                      bestEmailAddress
                        ? `mailto:${encodeURIComponent(bestEmailAddress)}?${
                            structuredDraft.subject
                              ? `subject=${encodeURIComponent(
                                  structuredDraft.subject
                                )}&`
                              : ""
                          }body=${encodeURIComponent(structuredDraft.body)}`
                        : null;
                    const countLabel =
                      structuredDraft.channel === "cold_email"
                        ? `${structuredDraft.wordCount} words`
                        : `${structuredDraft.charCount} / 280 chars`;

                    return (
                      <div
                        key={msg.id}
                        className="fl-step-enter overflow-hidden rounded-2xl border border-white/[0.09] bg-[#121216]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-3.5 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="text-[12px] font-semibold text-white">
                              <ChannelLabel channel={structuredDraft.channel} />
                            </span>
                            <span className="font-mono text-[10.5px] tabular-nums text-zinc-500">
                              {countLabel}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void copyText(`draft-${msg.id}`, fullCopyText)
                              }
                              className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/[0.10] bg-[#0D0D10] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition-colors hover:text-[#09090B]"
                            >
                              {copiedKey === `draft-${msg.id}` ? (
                                <>
                                  <CheckIcon className="h-3 w-3 text-[#10B981]" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <CopyIcon className="h-3 w-3" />
                                  <span>Copy Draft</span>
                                </>
                              )}
                            </button>
                            {mailtoHref && (
                              <a
                                href={mailtoHref}
                                title="Open Mail"
                                aria-label="Open Mail"
                                className="inline-flex h-[26px] w-[26px] items-center justify-center rounded-md border border-white/[0.10] bg-[#0D0D10] text-zinc-300 transition-colors hover:border-white/[0.20] hover:text-white"
                              >
                                <ExternalLinkIcon className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        </div>

                        {structuredDraft.subject && (
                          <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] bg-[#0D0D10]/50 px-3.5 py-2 text-[12px]">
                            <div className="min-w-0 flex-1">
                              <span className="mr-1.5 font-mono text-[10px] uppercase tracking-[0.06em] text-zinc-500">
                                Subject
                              </span>
                              <span className="font-medium text-zinc-100">
                                {structuredDraft.subject}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                void copyText(
                                  `subject-${msg.id}`,
                                  structuredDraft.subject!
                                )
                              }
                              className="shrink-0 cursor-pointer rounded px-1.5 py-0.5 text-[10.5px] text-zinc-400 hover:bg-white/[0.06] hover:text-white"
                            >
                              {copiedKey === `subject-${msg.id}`
                                ? "Copied"
                                : "Copy"}
                            </button>
                          </div>
                        )}

                        <div className="whitespace-pre-wrap px-3.5 py-3.5 text-[13.5px] leading-[1.65] text-zinc-100">
                          {structuredDraft.body}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] px-3.5 py-2">
                          {DRAFT_REFINEMENT_CHIPS.map((chip) => (
                            <button
                              key={chip.label}
                              type="button"
                              disabled={isStreaming || outreachBusy}
                              onClick={() => onSubmitPrompt(chip.prompt)}
                              className="fl-sweep [--sweep-bg:#1F1F26] cursor-pointer rounded-full border border-white/[0.08] bg-[#0D0D10] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/[0.18] disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <span>{chip.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={msg.id}
                      className={`fl-step-enter rounded-2xl border p-3.5 text-[13px] leading-relaxed ${
                        msg.kind === "not_found"
                          ? "border-amber-500/25 bg-[#141210] text-zinc-200"
                          : "border-white/[0.08] bg-[#121216] text-zinc-200"
                      }`}
                    >
                      <ResearchMarkdown content={msg.content} />
                    </div>
                  );
                })
              )}

              {outreachBusy && (
                <div className="space-y-2 rounded-2xl border border-white/[0.07] bg-[#121216] p-3.5">
                  <div className="fl-shimmer-sweep h-3 w-24 rounded bg-white/[0.05]" />
                  <div className="fl-shimmer-sweep h-3.5 w-full rounded bg-white/[0.04]" />
                  <div className="fl-shimmer-sweep h-3.5 w-4/5 rounded bg-white/[0.04]" />
                </div>
              )}

              <div ref={copilotEndRef} />
            </div>

            {/* Single Clean Smart Composer */}
            <form
              onSubmit={handleComposerSubmit}
              className="shrink-0 border-t border-white/[0.07] bg-[#09090B] p-3"
            >
              <div className="flex items-center gap-2 rounded-xl border border-white/[0.09] bg-[#121216] p-1.5 transition-colors focus-within:border-[#10B981]/50">
                <OmniboxLeadingIcon preview={composerPreview} />
                <input
                  ref={composerInputRef}
                  type="text"
                  value={composerInput}
                  disabled={isStreaming}
                  onChange={(e) => setComposerInput(e.target.value)}
                  placeholder={
                    isStreaming
                      ? "Researching live sources..."
                      : activeDossier
                        ? `Ask about ${firstName}, tweak a draft, or paste a URL...`
                        : "Paste LinkedIn URL, @handle, or Name, Company..."
                  }
                  aria-label="Co-Pilot message or new research prompt"
                  className="min-w-0 flex-1 bg-transparent py-1 text-[13px] text-[#FAFAFA] placeholder:text-zinc-500 focus:outline-none disabled:cursor-not-allowed disabled:text-zinc-500"
                />
                {isStreaming ? (
                  <button
                    type="submit"
                    className="fl-sweep [--sweep-bg:#1F1F26] inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#0E0E11] px-3 py-1.5 text-[12px] font-medium text-zinc-200"
                  >
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-[2px] bg-zinc-200"
                    />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!composerInput.trim()}
                    className={
                      composerInput.trim()
                        ? "fl-cta-emerald fl-sweep [--sweep-bg:#059669] inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-semibold text-[#04140D]"
                        : "inline-flex shrink-0 cursor-not-allowed items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.06] px-3 py-1.5 text-[12px] font-medium text-zinc-400"
                    }
                  >
                    <span>{composerStartsNew ? "Lookup" : "Send"}</span>
                    <ArrowRightIcon className="h-3 w-3" />
                  </button>
                )}
              </div>
            </form>
          </div>
        </aside>
      </div>
    </div>
  );
}
