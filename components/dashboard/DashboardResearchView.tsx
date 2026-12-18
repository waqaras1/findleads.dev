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
  classifyPromptForUi,
  detectResearchInputPreview,
  formatSafeDossierTitle,
  isFreeEmailDomain,
  looksLikeNewResearchTarget,
  type ResearchInputPreview,
} from "@/lib/research/utils";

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

function MediaSourceIcon({ source, url }: { source: string; url?: string | null }) {
  const lower = `${source} ${url ?? ""}`.toLowerCase();
  if (lower.includes("youtube.com") || lower.includes("youtu.be") || lower === "youtube") {
    return <YouTubeIcon className="h-4 w-4 shrink-0" />;
  }
  if (lower.includes("spotify.com") || lower === "spotify") {
    return <SpotifyIcon className="h-4 w-4 shrink-0" />;
  }
  if (lower.includes("linkedin.com") || lower.includes("linkedin")) {
    return <LinkedInIcon className="h-3.5 w-3.5 shrink-0" />;
  }
  if (lower.includes("x.com") || lower.includes("twitter.com")) {
    return <XIcon tone="light" className="h-3.5 w-3.5 shrink-0" />;
  }
  if (url) {
    return <SiteFavicon urlOrDomain={extractDomainFromUrl(url)} className="h-3.5 w-3.5" />;
  }
  return <GlobeIcon className="h-3.5 w-3.5 shrink-0 text-zinc-400" />;
}

interface DashboardResearchViewProps {
  isPro: boolean;
  dossiers: DossierHistoryRecord[];
  activeDossier: LeadDossier | null;
  activeDossierId: string | null;
  activeTargetLabelOverride?: string | null;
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
    channel: "cold_email" | "linkedin_note" | "x_dm"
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
    label: "Cross-referencing web & socials",
    activeSubLabel: "Scanning domain metadata & links",
  },
  {
    id: "email",
    label: "Scanning domain & verifying mailbox",
    activeSubLabel: "Checking public records & delivery status",
  },
  {
    id: "synthesize",
    label: "Synthesizing dossier & hooks",
    activeSubLabel: "Writing executive brief & tailored angles",
  },
];

const DRAFT_REFINEMENT_CHIPS = [
  {
    label: "Make shorter",
    prompt:
      "Rewrite the last outreach draft to be tighter and under 65 words while keeping the exact personalization hook.",
  },
  {
    label: "More direct",
    prompt:
      "Rewrite the last outreach draft with a sharper, more direct opening and zero fluff.",
  },
  {
    label: "Softer tone",
    prompt:
      "Rewrite the last outreach draft with a calmer, peer-level tone and a lower-friction closing.",
  },
];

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

function extractTargetLabel(rawPrompt: string | null | undefined): string {
  if (!rawPrompt) return "target";
  const trimmed = rawPrompt.trim();
  const liMatch = trimmed.match(/linkedin\.com\/in\/([a-zA-Z0-9\-_%]+)/i);
  if (liMatch?.[1]) return `linkedin.com/in/${liMatch[1]}`;
  const xMatch = trimmed.match(/(?:x|twitter)\.com\/([a-zA-Z0-9_]+)/i);
  if (xMatch?.[1]) return `@${xMatch[1]}`;
  const ghMatch = trimmed.match(/github\.com\/([a-zA-Z0-9-]+)/i);
  if (ghMatch?.[1]) return `github.com/${ghMatch[1]}`;
  const urlMatch = trimmed.match(/https?:\/\/(?:www\.)?([^/\s]+)/i);
  if (urlMatch?.[1]) return urlMatch[1];
  return trimmed
    .replace(
      /^(?:tell me about|research|find|lookup|look up|who is|enrich)\s+/i,
      ""
    )
    .slice(0, 44);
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
  if (status === "verified") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-zinc-200">
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 rounded-full bg-[#10B981]"
        />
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
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 rounded-full bg-amber-400"
        />
        <span>Catch-All</span>
      </span>
    );
  }
  if (status === "pattern") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-zinc-400">
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 rounded-full bg-zinc-400"
        />
        <span>Likely Pattern</span>
      </span>
    );
  }
  return <span className="text-[11.5px] text-zinc-500">Unconfirmed</span>;
}

function ChannelLabel({
  channel,
}: {
  channel: OutreachDraftPayload["channel"];
}) {
  if (channel === "cold_email") return <>Cold Email Draft</>;
  if (channel === "linkedin_note") return <>LinkedIn Note</>;
  return <>X DM Draft</>;
}

function computeBestOutreachRoute(dossier: LeadDossier): string {
  const email = dossier.bestEmail;
  if (email && (email.status === "verified" || email.status === "public")) {
    return `Cold email to ${email.email} (${
      email.status === "verified" ? "verified mailbox" : "publicly listed"
    }), paired with a short reference to ${
      dossier.companyName || dossier.companyDomain || "their active work"
    }.`;
  }
  if (dossier.socials.linkedin) {
    return `LinkedIn connection note first${
      email ? ` (follow up at ${email.email})` : ""
    } — keep it under 300 characters and lead with a peer observation.`;
  }
  if (dossier.socials.x) {
    return "Short X DM or public thread reply first to earn familiarity before asking for time.";
  }
  if (email) {
    return `Email ${email.email} (${
      email.status === "catch_all"
        ? "catch-all domain — verify carefully"
        : "likely domain pattern"
    }) with a concise 3-sentence note.`;
  }
  if (dossier.socials.github) {
    return "Engage around one of their active repositories or shipped features before pitching.";
  }
  return "Use their primary website contact route with a single specific product observation.";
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
  const [composerInput, setComposerInput] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [historyMenuOpen, setHistoryMenuOpen] = useState(false);
  const [expandedTraceKey, setExpandedTraceKey] = useState<string | null>(null);
  const [expandedEmailsKey, setExpandedEmailsKey] = useState<string | null>(null);
  const [lastCompletedDuration, setLastCompletedDuration] = useState<
    number | null
  >(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const streamStartRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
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
    if (!isModeA) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, activeSteps.length, isStreaming, isModeA]);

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
      handle: string;
      href: string;
    }> = [];

    if (activeDossier.socials.linkedin) {
      items.push({
        id: "linkedin",
        label: "LinkedIn",
        handle:
          activeDossier.socials.linkedin
            .replace(/^https?:\/\/(www\.)?linkedin\.com\/in\//i, "in/")
            .replace(/\/+$/, "") || "Profile",
        href: activeDossier.socials.linkedin,
      });
    }
    if (activeDossier.socials.x) {
      items.push({
        id: "x",
        label: "X",
        handle:
          "@" +
          (activeDossier.socials.x
            .replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, "")
            .replace(/\/+$/, "") || "profile"),
        href: activeDossier.socials.x,
      });
    }
    if (activeDossier.socials.github) {
      items.push({
        id: "github",
        label: "GitHub",
        handle:
          activeDossier.socials.github
            .replace(/^https?:\/\/(www\.)?github\.com\//i, "")
            .replace(/\/+$/, "") || "Repos",
        href: activeDossier.socials.github,
      });
    }
    if (activeDossier.socials.website) {
      const siteNorm = normalizeHostUrl(activeDossier.socials.website);
      if (!companyHostNorm || siteNorm !== companyHostNorm) {
        items.push({
          id: "website",
          label: "Website",
          handle: siteNorm || "Website",
          href: activeDossier.socials.website,
        });
      }
    }
    if (activeDossier.socials.facebook) {
      items.push({
        id: "facebook",
        label: "Facebook",
        handle:
          activeDossier.socials.facebook
            .replace(/^https?:\/\/(www\.)?facebook\.com\//i, "")
            .replace(/\/+$/, "") || "Facebook",
        href: activeDossier.socials.facebook,
      });
    }
    if (activeDossier.socials.instagram) {
      items.push({
        id: "instagram",
        label: "Instagram",
        handle:
          "@" +
          (activeDossier.socials.instagram
            .replace(/^https?:\/\/(www\.)?instagram\.com\//i, "")
            .replace(/\/+$/, "") || "instagram"),
        href: activeDossier.socials.instagram,
      });
    }
    if (activeDossier.socials.reddit) {
      items.push({
        id: "reddit",
        label: "Reddit",
        handle:
          activeDossier.socials.reddit
            .replace(/^https?:\/\/(www\.)?reddit\.com\//i, "")
            .replace(/\/+$/, "") || "Profile",
        href: activeDossier.socials.reddit,
      });
    }
    if (activeDossier.socials.bluesky) {
      items.push({
        id: "bluesky",
        label: "Bluesky",
        handle:
          "@" +
          (activeDossier.socials.bluesky
            .replace(/^https?:\/\/(www\.)?bsky\.app\/profile\//i, "")
            .replace(/\/+$/, "") || "profile"),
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

  const composerStartsNew = looksLikeNewResearchTarget(composerInput);

  // =========================================================================
  // MODE A: CENTERED RESEARCH LAUNCHPAD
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
          {/* Eyebrow status bar */}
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

          {/* Machined Search Bar */}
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

          {/* Starter Chips */}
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

          {/* Bottom Grid: Recent Dossiers (Symmetrical!) or 3-Column Capability Strip */}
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
                        {record.dossier.companyDomain ? (
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#141418]">
                            <SiteFavicon
                              urlOrDomain={record.dossier.companyDomain}
                              className="h-5 w-5"
                            />
                          </div>
                        ) : (
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-[#141418] font-mono text-[12px] font-semibold text-zinc-200">
                            {getInitials(name)}
                          </div>
                        )}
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
                            {record.dossier.companyDomain ? (
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#141418]">
                                <SiteFavicon
                                  urlOrDomain={record.dossier.companyDomain}
                                  className="h-4 w-4"
                                />
                              </div>
                            ) : (
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#141418] font-mono text-[11px] font-semibold text-zinc-300">
                                {getInitials(name)}
                              </div>
                            )}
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
                                  "Social routes ready"}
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
  // MODE B: VIEWPORT-LOCKED SPLIT-PANE INTELLIGENCE WORKSPACE
  // =========================================================================
  const latestMessageSteps =
    [...messages]
      .reverse()
      .find((m) => m.steps && m.steps.length > 0)?.steps ?? [];
  const displaySteps: ResearchTraceStep[] = isStreaming
    ? activeSteps
    : latestMessageSteps.length > 0
      ? latestMessageSteps
      : lastCompletedDuration !== null
        ? PIPELINE_STEPS.map((step) => ({
            id: step.id,
            label: step.label,
            status: "done",
          }))
        : [];

  const doneCount = activeSteps.filter((s) => s.status === "done").length;
  const laserPercent = isStreaming
    ? doneCount === 0
      ? 24
      : doneCount === 1
        ? 52
        : doneCount === 2
          ? 78
          : 94
    : 100;

  const activeTargetLabel = activeDossier
    ? getDossierDisplayName(activeDossier)
    : activeTargetLabelOverride || "New Research";

  const lastUserMsgIdx = messages
    .map((m) => m.role)
    .lastIndexOf("user");
  const lastBriefMsgIdx = messages
    .map((m, i) => (m.role === "assistant" && m.kind === "brief" ? i : -1))
    .reduce((max, idx) => Math.max(max, idx), -1);
  const firstBriefMsgIdx =
    lastBriefMsgIdx >= 0
      ? messages.findIndex(
          (m) => m.role === "assistant" && m.kind === "brief"
        )
      : messages.findIndex(
          (m) =>
            m.role === "assistant" &&
            m.kind !== "clarification" &&
            m.kind !== "not_found" &&
            Boolean(activeDossier)
        );

  const sourceCount = activeDossier?.sources?.length ?? 0;

  const renderLiveTelemetryCard = () => {
    const rawLatest =
      messages[lastUserMsgIdx >= 0 ? lastUserMsgIdx : 0]?.content ?? "";
    const investigatingLabel =
      activeTargetLabelOverride ||
      classifyPromptForUi(rawLatest).label ||
      extractTargetLabel(rawLatest);

    return (
      <div className="fl-step-enter overflow-hidden rounded-2xl border border-white/[0.10] bg-[#0B0B0E]">
        {/* Top strip with SINGLE live timer */}
        <div className="flex items-center justify-between gap-2 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="relative flex h-2 w-2 shrink-0 items-center justify-center"
            >
              <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981]/60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[#10B981]" />
            </span>
            <span className="truncate text-[12.5px] font-medium text-zinc-100">
              Investigating {investigatingLabel}...
            </span>
          </div>
          <span className="shrink-0 font-mono text-[11.5px] tabular-nums text-zinc-400">
            {elapsedSeconds.toFixed(1)}s
          </span>
        </div>

        {/* 3px Laser Progress Track */}
        <div className="relative h-[3px] w-full overflow-hidden bg-white/[0.06]">
          <div
            className="relative h-full overflow-hidden bg-[#10B981] transition-[width] duration-500 ease-out"
            style={{ width: `${laserPercent}%` }}
          >
            <div className="fl-scan-beam absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/60 to-transparent" />
          </div>
        </div>

        {/* Connected Vertical 4-Stage Timeline Rail */}
        <div className="relative p-4">
          <div
            aria-hidden="true"
            className="absolute bottom-7 left-[27px] top-7 w-px bg-white/[0.10]"
          />
          <div className="space-y-2.5">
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
              const firstIncompleteIdx = PIPELINE_STEPS.findIndex((candidate) => {
                const m = activeSteps.find(
                  (s) =>
                    s.id === candidate.id ||
                    s.label
                      .toLowerCase()
                      .includes(candidate.label.slice(0, 12).toLowerCase())
                );
                return !m || m.status === "running";
              });
              const isActive =
                !isDone &&
                (matched?.status === "running" || idx === firstIncompleteIdx);

              return (
                <div
                  key={stage.id}
                  className={`relative flex items-start justify-between gap-3 rounded-xl px-2.5 py-2 transition-colors ${
                    isActive
                      ? "border border-white/[0.08] bg-white/[0.03]"
                      : "border border-transparent"
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="relative z-10 mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0B0B0E]">
                      {isDone ? (
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#10B981] text-[#04140D]">
                          <CheckIcon className="h-2.5 w-2.5" />
                        </span>
                      ) : isActive ? (
                        <span className="relative flex h-4 w-4 items-center justify-center rounded-full border border-[#10B981]/60 bg-[#0B0B0E]">
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]" />
                        </span>
                      ) : (
                        <span className="h-3.5 w-3.5 rounded-full border border-white/[0.16] bg-[#0B0B0E]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p
                        className={`text-[12.5px] leading-tight ${
                          isDone
                            ? "font-medium text-zinc-100"
                            : isActive
                              ? "font-medium text-white"
                              : "text-zinc-500"
                        }`}
                      >
                        {matched?.label || stage.label}
                      </p>
                      {isActive && (
                        <p className="mt-1 text-[11px] text-zinc-400">
                          {matched?.detail || stage.activeSubLabel}
                        </p>
                      )}
                    </div>
                  </div>

                  {isDone && matched?.detail && (
                    <span className="fl-step-enter max-w-[200px] shrink-0 truncate rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[11px] text-zinc-300">
                      {matched.detail}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const renderCollapsedTraceBar = () => {
    if (displaySteps.length === 0) return null;
    const durationPart =
      lastCompletedDuration !== null
        ? ` · ${lastCompletedDuration.toFixed(1)}s`
        : "";
    const sourcesPart =
      sourceCount > 0 ? ` · ${sourceCount} sources` : "";

    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#0B0B0E]/90">
        <button
          type="button"
          onClick={() =>
            setExpandedTraceKey((prev) =>
              prev === currentScopeKey ? null : currentScopeKey
            )
          }
          className="flex w-full cursor-pointer items-center justify-between px-3.5 py-2 text-[12px] text-zinc-300 transition-colors hover:text-white"
        >
          <span className="inline-flex items-center gap-2">
            <CheckIcon className="h-3.5 w-3.5 text-[#10B981]" />
            <span>
              Verified across {displaySteps.length} stages
              {sourcesPart}
              {durationPart}
            </span>
          </span>
          <ChevronDownIcon
            className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 ${
              traceExpanded ? "rotate-180" : ""
            }`}
          />
        </button>
        {traceExpanded && (
          <div className="space-y-1.5 border-t border-white/[0.06] px-3.5 py-2.5">
            {displaySteps.map((step) => (
              <div
                key={step.id}
                className="flex items-center justify-between gap-2 text-[11.5px] text-zinc-400"
              >
                <span className="inline-flex items-center gap-2">
                  <CheckIcon className="h-3 w-3 shrink-0 text-[#10B981]" />
                  <span>{step.label}</span>
                </span>
                {step.detail && (
                  <span className="max-w-[200px] truncate rounded-md border border-white/[0.06] bg-white/[0.03] px-1.5 py-0.5 text-[10.5px] text-zinc-300">
                    {step.detail}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-3 px-4 py-4 sm:px-6 lg:py-5">
      {/* Compact Top Utility Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onNewResearch}
            className="cursor-pointer text-[12.5px] font-medium text-zinc-400 transition-colors hover:text-zinc-100"
          >
            Lead Research
          </button>
          <span aria-hidden="true" className="text-zinc-600">
            /
          </span>
          {activeDossier?.companyDomain && (
            <SiteFavicon
              urlOrDomain={activeDossier.companyDomain}
              className="h-4 w-4"
            />
          )}
          <span className="truncate text-[13.5px] font-semibold text-zinc-100">
            {activeTargetLabel}
          </span>
          {activeDossier?.companyName && (
            <span className="hidden truncate text-[12px] text-zinc-500 sm:inline">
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
            <span>New Research</span>
          </button>
        </div>
      </div>

      {/* Inline Stream Error */}
      {streamError && (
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
      )}

      {/* Split Workspace Grid — Viewport-Locked on Wide Viewports */}
      <div className="grid grid-cols-1 gap-4 min-[900px]:h-[calc(100vh-156px)] min-[900px]:min-h-[540px] min-[900px]:grid-cols-12 min-[900px]:overflow-hidden lg:h-[calc(100vh-112px)]">
        {/* =============================================================== */}
        {/* LEFT PANE: STRICT CHRONOLOGICAL CONSOLE + MARKDOWN BRIEFS        */}
        {/* =============================================================== */}
        <section className="flex min-h-[420px] flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0E0E11] min-[900px]:col-span-6 min-[900px]:min-h-0">
          {/* Slim Console Header (calm, zero duplicate badge) */}
          <div className="flex shrink-0 items-center justify-between border-b border-white/[0.07] bg-[#111114]/70 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  isStreaming ? "animate-pulse bg-[#10B981]" : "bg-[#10B981]"
                }`}
              />
              <span className="text-[12.5px] font-medium text-zinc-200">
                Research Console
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-zinc-500">
                {isStreaming ? "Live" : "Ready"}
              </span>
            </div>
          </div>

          {/* Scrollable Thread (STRICT order: User -> Telemetry Trace -> Brief) */}
          <div className="flex-1 min-h-0 space-y-3.5 overflow-y-auto px-4 py-4">
            {messages.map((msg, idx) => {
              if (msg.role === "user") {
                const showLiveTraceHere = isStreaming && idx === lastUserMsgIdx;

                return (
                  <div key={msg.id} className="space-y-3">
                    <div className="flex justify-end">
                      <div className="max-w-[85%] break-words [overflow-wrap:anywhere] rounded-2xl border border-white/[0.08] bg-[#16161B] px-3.5 py-2 text-[13px] leading-relaxed text-zinc-100">
                        {msg.content}
                      </div>
                    </div>
                    {showLiveTraceHere && renderLiveTelemetryCard()}
                  </div>
                );
              }

              // Per-turn trace bar strictly bound to THIS assistant message!
              const msgTrace = msg.trace ?? null;
              const isTraceOpen = expandedTraceKey === `msg-${msg.id}`;
              const renderMsgTraceBar = () => {
                if (!msgTrace || msgTrace.steps.length === 0) return null;
                const durSec = (msgTrace.durationMs / 1000).toFixed(1);
                return (
                  <div className="rounded-xl border border-white/[0.08] bg-[#0B0B0E]/90">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTraceKey((prev) =>
                          prev === `msg-${msg.id}` ? null : `msg-${msg.id}`
                        )
                      }
                      className="flex w-full cursor-pointer items-center justify-between px-3.5 py-2 text-[12px] text-zinc-300 transition-colors hover:text-white"
                    >
                      <span className="inline-flex items-center gap-2">
                        {msgTrace.found ? (
                          <CheckIcon className="h-3.5 w-3.5 text-[#10B981]" />
                        ) : (
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 rounded-full bg-amber-400"
                          />
                        )}
                        <span>
                          {msgTrace.found
                            ? `Verified across ${msgTrace.steps.length} stages · ${msgTrace.sourceCount} sources · ${durSec}s`
                            : `No verified match · 0 sources · ${durSec}s`}
                        </span>
                      </span>
                      <ChevronDownIcon
                        className={`h-3.5 w-3.5 text-zinc-400 transition-transform duration-200 ${
                          isTraceOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {isTraceOpen && (
                      <div className="space-y-1.5 border-t border-white/[0.06] px-3.5 py-2.5">
                        {msgTrace.steps.map((step) => (
                          <div
                            key={step.id}
                            className="flex items-center justify-between gap-2 text-[11.5px] text-zinc-400"
                          >
                            <span className="inline-flex items-center gap-2">
                              <CheckIcon className="h-3 w-3 shrink-0 text-[#10B981]" />
                              <span>{step.label}</span>
                            </span>
                            {step.detail && (
                              <span className="max-w-[200px] truncate rounded-md border border-white/[0.06] bg-white/[0.03] px-1.5 py-0.5 text-[10.5px] text-zinc-300">
                                {step.detail}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              };

              // Clean conversational clarification or not_found bubble (ZERO Best Route / action buttons!)
              if (msg.kind === "clarification" || msg.kind === "not_found") {
                return (
                  <div key={msg.id} className="space-y-2.5">
                    {msg.kind === "not_found" && renderMsgTraceBar()}
                    <div
                      className={`fl-step-enter rounded-2xl border p-4 text-[13.5px] leading-relaxed ${
                        msg.kind === "not_found"
                          ? "border-amber-500/25 bg-[#141210] text-zinc-200"
                          : "border-white/[0.08] bg-[#111114] text-zinc-200"
                      }`}
                    >
                      <ResearchMarkdown content={msg.content} />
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
                  structuredDraft.channel === "cold_email" && bestEmailAddress
                    ? `mailto:${encodeURIComponent(bestEmailAddress)}?${
                        structuredDraft.subject
                          ? `subject=${encodeURIComponent(structuredDraft.subject)}&`
                          : ""
                      }body=${encodeURIComponent(structuredDraft.body)}`
                    : null;

                return (
                  <div
                    key={msg.id}
                    className="fl-step-enter overflow-hidden rounded-2xl border border-white/[0.09] bg-[#111114]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] bg-[#141418]/80 px-3.5 py-2">
                      <div className="flex items-center gap-2">
                        <MailIcon className="h-3.5 w-3.5 text-[#10B981]" />
                        <span className="text-[12px] font-semibold text-zinc-100">
                          <ChannelLabel channel={structuredDraft.channel} />
                        </span>
                        <span className="font-mono text-[10.5px] tabular-nums text-zinc-500">
                          {structuredDraft.wordCount}w ·{" "}
                          {structuredDraft.charCount}c
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            void copyText(`draft-${msg.id}`, fullCopyText)
                          }
                          className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/[0.09] bg-[#0E0E11] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition-colors hover:text-[#09090B]"
                        >
                          {copiedKey === `draft-${msg.id}` ? (
                            <>
                              <CheckIcon className="h-3 w-3 text-[#10B981]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <CopyIcon className="h-3 w-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                        {mailtoHref && (
                          <a
                            href={mailtoHref}
                            className="fl-sweep [--sweep-bg:#1F1F26] inline-flex items-center gap-1 rounded-md border border-white/[0.09] bg-[#0E0E11] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition-colors hover:border-white/[0.18]"
                          >
                            <span>Open Mail</span>
                            <ExternalLinkIcon className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                    </div>

                    {structuredDraft.subject && (
                      <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] bg-[#0E0E11]/50 px-3.5 py-2">
                        <div className="min-w-0 flex-1 text-[12px]">
                          <span className="mr-1.5 font-mono text-[10.5px] uppercase tracking-[0.06em] text-zinc-500">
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
                          className="shrink-0 cursor-pointer rounded px-1.5 py-0.5 text-[10.5px] text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-zinc-100"
                        >
                          {copiedKey === `subject-${msg.id}`
                            ? "Copied"
                            : "Copy"}
                        </button>
                      </div>
                    )}

                    <div className="whitespace-pre-wrap px-3.5 py-3 text-[13px] leading-relaxed text-zinc-200">
                      {structuredDraft.body}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] bg-[#0E0E11]/40 px-3.5 py-2">
                      {DRAFT_REFINEMENT_CHIPS.map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          disabled={isStreaming}
                          onClick={() => onSubmitPrompt(chip.prompt)}
                          className="fl-sweep [--sweep-bg:#1F1F26] cursor-pointer rounded-full border border-white/[0.08] bg-[#141418] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/[0.18] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <span>{chip.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              }

              const showBriefActions =
                Boolean(activeDossier) &&
                msg.kind !== "followup" &&
                (idx === firstBriefMsgIdx ||
                  (msg.kind === "brief" && idx === messages.length - 1));

              return (
                <div key={msg.id} className="space-y-2.5">
                  {msgTrace
                    ? renderMsgTraceBar()
                    : idx === firstBriefMsgIdx && !msg.trace && displaySteps.length > 0
                      ? renderCollapsedTraceBar()
                      : null}
                  <div className="fl-step-enter space-y-3.5 rounded-2xl border border-white/[0.08] bg-[#111114] p-4 sm:p-5">
                    <ResearchMarkdown content={msg.content} />

                    {activeDossier &&
                      idx === firstBriefMsgIdx &&
                      activeDossier.recentSignals.length > 0 && (
                      <div className="space-y-2 pt-1">
                        <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-zinc-500">
                          Verified Media & Activity
                        </p>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {activeDossier.recentSignals
                            .slice(0, 4)
                            .map((signal, sigIdx) => (
                              <button
                                key={`${sigIdx}-${signal.url ?? signal.text.slice(0, 16)}`}
                                type="button"
                                disabled={isStreaming}
                                onClick={() => {
                                  setComposerInput(
                                    `Draft a cold email referencing "${signal.text}"`
                                  );
                                  composerInputRef.current?.focus();
                                }}
                                className="group flex cursor-pointer items-start gap-2.5 rounded-xl border border-white/[0.08] bg-[#0B0B0E] p-2.5 text-left transition-all hover:border-white/[0.18] hover:bg-[#141418] disabled:cursor-not-allowed"
                              >
                                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.07] bg-[#141418]">
                                  <MediaSourceIcon
                                    source={signal.source}
                                    url={signal.url}
                                  />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <p className="line-clamp-2 text-[11.5px] font-medium leading-snug text-zinc-200 group-hover:text-white">
                                    {signal.text}
                                  </p>
                                  <div className="mt-1 flex items-center justify-between gap-2 text-[10.5px] text-zinc-500">
                                    <span className="truncate font-mono">
                                      {signal.source}
                                    </span>
                                    <span className="shrink-0 font-medium text-zinc-400 opacity-0 transition-opacity group-hover:text-[#10B981] group-hover:opacity-100">
                                      Use in email
                                    </span>
                                  </div>
                                </div>
                              </button>
                            ))}
                        </div>
                      </div>
                    )}

                  {activeDossier && idx === firstBriefMsgIdx && (
                    <div className="border-l-2 border-[#10B981] bg-[#0B0B0E] px-3 py-2 text-[12px] leading-relaxed text-zinc-300">
                      <span className="font-semibold text-zinc-100">
                        Best Route:{" "}
                      </span>
                      <span>{computeBestOutreachRoute(activeDossier)}</span>
                    </div>
                  )}

                  {showBriefActions && (
                    <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-3">
                      <button
                        type="button"
                        disabled={outreachBusy || isStreaming}
                        onClick={() => void onDraftOutreach("linkedin_note")}
                        className="fl-sweep [--sweep-bg:#1F1F26] cursor-pointer rounded-full border border-white/[0.08] bg-[#141418] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition-colors hover:border-white/[0.18] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <span>LinkedIn Note</span>
                      </button>
                      {activeDossier?.socials.x && (
                        <button
                          type="button"
                          disabled={outreachBusy || isStreaming}
                          onClick={() => void onDraftOutreach("x_dm")}
                          className="fl-sweep [--sweep-bg:#1F1F26] cursor-pointer rounded-full border border-white/[0.08] bg-[#141418] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition-colors hover:border-white/[0.18] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <span>X DM</span>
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
                        className="fl-sweep [--sweep-bg:#1F1F26] cursor-pointer rounded-full border border-white/[0.08] bg-[#141418] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition-colors hover:border-white/[0.18] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <span>Pre-Call Brief</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText(`brief-${msg.id}`, msg.content)
                        }
                        className="fl-sweep [--sweep-bg:#1F1F26] inline-flex cursor-pointer items-center gap-1 rounded-full border border-white/[0.08] bg-[#141418] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/[0.18]"
                      >
                        {copiedKey === `brief-${msg.id}` ? (
                          <>
                            <CheckIcon className="h-3 w-3 text-[#10B981]" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <CopyIcon className="h-3 w-3" />
                            <span>Copy Brief</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                  </div>
                </div>
              );
            })}

            {/* Edge case: streaming before optimistic user message existed */}
            {isStreaming && lastUserMsgIdx === -1 && renderLiveTelemetryCard()}

            <div ref={messagesEndRef} />
          </div>

          {/* Pinned Composer Footer with Real Stop Affordance */}
          <form
            onSubmit={handleComposerSubmit}
            className="shrink-0 border-t border-white/[0.07] bg-[#0B0B0E] p-3"
          >
            <div className="flex items-center gap-2 rounded-xl border border-white/[0.09] bg-[#141418] pl-2 pr-2 py-1.5 transition-colors focus-within:border-[#10B981]/50">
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
                    : "Ask a follow-up, tweak angle, or paste a new LinkedIn URL / @handle..."
                }
                aria-label="Follow-up or new research prompt"
                className="min-w-0 flex-1 bg-transparent py-1 text-[13px] text-[#FAFAFA] placeholder:text-zinc-500 focus:outline-none disabled:cursor-not-allowed disabled:text-zinc-500"
              />
              {!isStreaming && composerPreview.label && (
                <span className="hidden shrink-0 items-center rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 font-mono text-[10.5px] text-zinc-300 sm:inline-flex">
                  {composerPreview.label}
                </span>
              )}
              {isStreaming ? (
                <button
                  type="submit"
                  className="fl-sweep [--sweep-bg:#1F1F26] inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#0E0E11] px-3.5 py-1.5 text-[12px] font-medium text-zinc-200 transition-colors hover:border-white/[0.24]"
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 rounded-[2px] bg-zinc-200"
                  />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!composerInput.trim()}
                  className={
                    composerInput.trim()
                      ? "fl-cta-emerald fl-sweep [--sweep-bg:#059669] inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[12px] font-semibold text-[#04140D]"
                      : "inline-flex shrink-0 cursor-not-allowed items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.07] px-3.5 py-1.5 text-[12px] font-medium text-zinc-400"
                  }
                >
                  <span>{composerStartsNew ? "Research" : "Send"}</span>
                  <ArrowRightIcon className="h-3 w-3" />
                </button>
              )}
            </div>
          </form>
        </section>

        {/* =============================================================== */}
        {/* RIGHT PANE: LIVING LOCK-ON SKELETON OR 3-ZONE DOSSIER            */}
        {/* =============================================================== */}
        <aside className="flex min-h-[420px] flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0E0E11] min-[900px]:col-span-6 min-[900px]:min-h-0">
          {!activeDossier && !isStreaming ? (
            // Ready / Recovery Dossier State (when greeting or not_found!)
            <>
              <div className="flex shrink-0 items-center justify-between border-b border-white/[0.07] bg-[#111114]/70 px-4 py-3.5">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.10] bg-[#141418] text-zinc-400">
                    <UserSearchIcon className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-[13.5px] font-semibold text-zinc-100">
                      Ready to Research
                    </p>
                    <p className="text-[11.5px] text-zinc-400">
                      Waiting for a verified target
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-1 min-h-0 flex-col justify-center gap-4 overflow-y-auto px-6 py-8">
                <div className="rounded-xl border border-white/[0.08] bg-[#111114] p-4 space-y-2.5">
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-zinc-500">
                    What to drop in
                  </p>
                  <ul className="space-y-2 text-[12.5px] text-zinc-300">
                    <li className="flex items-center gap-2.5">
                      <LinkedInIcon className="h-3.5 w-3.5 shrink-0" />
                      <span>Exact LinkedIn <code className="font-mono text-[11.5px] text-zinc-100">/in/</code> profile URL</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <XIcon tone="light" className="h-3.5 w-3.5 shrink-0" />
                      <span>X handle like <code className="font-mono text-[11.5px] text-zinc-100">@levelsio</code> or GitHub username</span>
                    </li>
                    <li className="flex items-center gap-2.5">
                      <GlobeIcon className="h-3.5 w-3.5 shrink-0 text-zinc-300" />
                      <span>Full name + company like <code className="font-mono text-[11.5px] text-zinc-100">Waqar Ahmed, BotraAI</code></span>
                    </li>
                  </ul>
                </div>
              </div>

              <div className="grid shrink-0 grid-cols-1 gap-2.5 border-t border-white/[0.08] bg-[#0B0B0E] px-4 py-3 sm:grid-cols-2">
                <button
                  type="button"
                  disabled
                  className="inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.05] px-4 py-2 text-[12.5px] font-medium text-zinc-500"
                >
                  <MailIcon className="h-3.5 w-3.5" />
                  <span>Draft Cold Email</span>
                </button>
                <button
                  type="button"
                  disabled
                  className="inline-flex w-full cursor-not-allowed items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.05] px-3.5 py-2 text-[12.5px] font-medium text-zinc-500"
                >
                  <BookmarkIcon className="h-3.5 w-3.5" />
                  <span>Save to Pipeline</span>
                </button>
              </div>
            </>
          ) : !activeDossier ? (
            // Living Radar Lock-On Skeleton with Shimmer Sweep
            <>
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.07] bg-[#111114]/70 px-4 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  {/* Mini conic emerald radar emblem */}
                  <div
                    aria-hidden="true"
                    className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/[0.12] bg-[#0B0B0E]"
                  >
                    <div
                      className="fl-radar-sweep-mini absolute inset-0 rounded-full"
                      style={{
                        background:
                          "conic-gradient(from 0deg, transparent 0deg, rgba(16,185,129,0.45) 75deg, transparent 85deg)",
                      }}
                    />
                    <div className="relative z-10 h-2 w-2 rounded-full bg-[#10B981]" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-semibold text-zinc-100">
                      Assembling Contact Dossier
                    </p>
                    <p className="truncate font-mono text-[11px] text-zinc-400">
                      {activeTargetLabel}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[10.5px] uppercase tracking-[0.08em] text-zinc-500">
                  Locking on
                </span>
              </div>

              <div className="flex-1 min-h-0 space-y-4 overflow-y-auto px-4 py-4">
                <div className="rounded-xl border border-white/[0.07] bg-[#111114] p-3.5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500">
                    Primary Contact
                  </p>
                  <div className="fl-shimmer-sweep mt-2.5 h-4 w-56 rounded-md bg-white/[0.04]" />
                  <div className="fl-shimmer-sweep mt-2 h-3 w-36 rounded-md bg-white/[0.03]" />
                </div>

                <div className="space-y-2">
                  <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500">
                    Verified Profiles
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {[0, 1, 2, 3].map((slot) => (
                      <div
                        key={slot}
                        className="fl-shimmer-sweep h-12 rounded-xl border border-white/[0.06] bg-[#111114]"
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500">
                    Outreach Angles
                  </p>
                  <div className="fl-shimmer-sweep h-11 rounded-xl border border-white/[0.06] bg-[#111114]" />
                  <div className="fl-shimmer-sweep h-11 rounded-xl border border-white/[0.06] bg-[#111114]" />
                </div>

                <div className="space-y-2">
                  <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500">
                    Sources
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <div className="fl-shimmer-sweep h-7 w-28 rounded-lg border border-white/[0.06] bg-[#111114]" />
                    <div className="fl-shimmer-sweep h-7 w-32 rounded-lg border border-white/[0.06] bg-[#111114]" />
                    <div className="fl-shimmer-sweep h-7 w-24 rounded-lg border border-white/[0.06] bg-[#111114]" />
                  </div>
                </div>
              </div>

              <div className="grid shrink-0 grid-cols-1 gap-2.5 border-t border-white/[0.08] bg-[#0B0B0E] px-4 py-3 sm:grid-cols-2">
                <div className="fl-shimmer-sweep h-9 rounded-lg border border-white/[0.06] bg-white/[0.03]" />
                <div className="fl-shimmer-sweep h-9 rounded-lg border border-white/[0.06] bg-white/[0.03]" />
              </div>
            </>
          ) : (
            <>
              {/* ZONE 1: FIXED IDENTITY HEADER */}
              <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/[0.07] bg-[#111114]/60 px-4 py-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  {/* Dual Person Monogram + Docked Corner Company Favicon */}
                  <div className="relative h-11 w-11 shrink-0">
                    <div className="flex h-11 w-11 items-center justify-center rounded-full border border-white/[0.12] bg-gradient-to-b from-[#1C1C22] to-[#121216] font-mono text-[13.5px] font-semibold tracking-tight text-white">
                      {getInitials(getDossierDisplayName(activeDossier))}
                    </div>
                    {activeDossier.companyDomain && (
                      <div className="absolute -bottom-0.5 -right-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full border border-white/[0.10] bg-[#0E0E11] ring-2 ring-[#0E0E11]">
                        <SiteFavicon
                          urlOrDomain={activeDossier.companyDomain}
                          className="h-3 w-3"
                        />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="truncate text-[16px] font-semibold tracking-tight text-white">
                        {getDossierDisplayName(activeDossier)}
                      </h2>
                      {activeDossier.companyDomain && (
                        <a
                          href={`https://${activeDossier.companyDomain}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-400 transition-colors hover:text-zinc-200"
                        >
                          <span>{activeDossier.companyDomain}</span>
                          <ExternalLinkIcon className="h-2.5 w-2.5" />
                        </a>
                      )}
                    </div>
                    {(activeDossier.headline ||
                      activeDossier.companyName ||
                      activeDossier.location) && (
                      <p className="mt-0.5 truncate text-[12px] text-zinc-400">
                        {[
                          activeDossier.headline,
                          activeDossier.companyName,
                          activeDossier.location,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isStreaming || !activeRefreshPrompt}
                  onClick={() =>
                    onSubmitPrompt(activeRefreshPrompt, {
                      forceRefresh: true,
                    })
                  }
                  title="Force fresh lookup"
                  className="fl-sweep [--sweep-bg:#1F1F26] inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.09] bg-[#141418] px-2.5 py-1.5 text-[11.5px] font-medium text-zinc-300 transition-colors hover:border-white/[0.18] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RefreshIcon className="h-3 w-3" />
                  <span>Refresh</span>
                </button>
              </div>

              {/* ZONE 2: SCROLLABLE DOSSIER BODY (Zero duplicate BACKGROUND!) */}
              <div className="flex-1 min-h-0 space-y-4 overflow-y-auto px-4 py-4">
                {/* Primary Contact Email Card */}
                <div className="rounded-xl border border-white/[0.08] bg-[#111114] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-zinc-400">
                      {bestEmailAddress
                        ? getEmailRoleLabel(bestEmailAddress)
                        : "EMAIL STATUS"}
                    </span>
                    {activeDossier.bestEmail ? (
                      <EmailVerificationReadout
                        status={activeDossier.bestEmail.status}
                      />
                    ) : (
                      <span className="text-[11px] text-zinc-500">
                        Not surfaced
                      </span>
                    )}
                  </div>

                  {bestEmailAddress ? (
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate font-mono text-[13.5px] font-medium text-zinc-100">
                        {bestEmailAddress}
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <a
                          href={`mailto:${encodeURIComponent(bestEmailAddress)}`}
                          title="Compose email"
                          aria-label={`Email ${bestEmailAddress}`}
                          className="fl-sweep [--sweep-bg:#1F1F26] inline-flex h-[26px] w-[26px] items-center justify-center rounded-md border border-white/[0.09] bg-[#141418] text-zinc-300 transition-colors hover:border-white/[0.20] hover:text-white"
                        >
                          <MailIcon className="h-3.5 w-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            void copyText("best-email", bestEmailAddress)
                          }
                          className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-white/[0.09] bg-[#141418] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition-colors hover:text-[#09090B]"
                        >
                          {copiedKey === "best-email" ? (
                            <>
                              <CheckIcon className="h-3 w-3 text-[#10B981]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <CopyIcon className="h-3 w-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-1.5 text-[12.5px] text-zinc-400">
                      No public or domain mailbox confirmed yet — use the
                      recommended social channel.
                    </p>
                  )}

                  {secondaryEmails.length > 0 && (
                    <div className="mt-2.5 border-t border-white/[0.06] pt-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedEmailsKey((prev) =>
                            prev === currentScopeKey ? null : currentScopeKey
                          )
                        }
                        className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-zinc-400 transition-colors hover:text-zinc-200"
                      >
                        <span>
                          {showOtherEmails ? "Hide" : "Show"}{" "}
                          {secondaryEmails.length} alternate{" "}
                          {secondaryEmails.length === 1
                            ? "address"
                            : "addresses"}
                        </span>
                        <ChevronDownIcon
                          className={`h-3 w-3 transition-transform ${
                            showOtherEmails ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                      {showOtherEmails && (
                        <div className="mt-2 space-y-1.5">
                          {secondaryEmails.map((candidate) => (
                            <div
                              key={candidate.email}
                              className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.05] bg-[#0B0B0E] px-2.5 py-1.5"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-zinc-500">
                                    {getEmailRoleLabel(candidate.email)}
                                  </span>
                                  <EmailVerificationReadout
                                    status={candidate.status}
                                  />
                                </div>
                                <p className="truncate font-mono text-[12px] text-zinc-300">
                                  {candidate.email}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  void copyText(
                                    `alt-${candidate.email}`,
                                    candidate.email
                                  )
                                }
                                className="shrink-0 cursor-pointer rounded px-2 py-1 text-[10.5px] text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100"
                              >
                                {copiedKey === `alt-${candidate.email}`
                                  ? "Copied"
                                  : "Copy"}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Personal Profiles Grid */}
                {profileLinks.length > 0 && (
                  <div className="space-y-2">
                    <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-zinc-500">
                      Personal Profiles
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {profileLinks.map((profile) => (
                        <a
                          key={profile.id}
                          href={profile.href}
                          target="_blank"
                          rel="noreferrer"
                          className="group flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#111114] px-3 py-2.5 transition-colors hover:border-white/[0.18] hover:bg-[#141418]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.07] bg-[#0B0B0E] text-zinc-200">
                              {profile.id === "linkedin" ? (
                                <LinkedInIcon className="h-3.5 w-3.5" />
                              ) : profile.id === "x" ? (
                                <XIcon tone="light" className="h-3.5 w-3.5" />
                              ) : profile.id === "github" ? (
                                <GitHubIcon className="h-3.5 w-3.5 text-zinc-200" />
                              ) : profile.id === "facebook" ? (
                                <FacebookIcon className="h-3.5 w-3.5 text-zinc-200" />
                              ) : profile.id === "instagram" ? (
                                <InstagramIcon className="h-3.5 w-3.5 text-zinc-200" />
                              ) : profile.id === "reddit" ? (
                                <RedditIcon className="h-3.5 w-3.5" />
                              ) : profile.id === "bluesky" ? (
                                <BlueskyIcon className="h-3.5 w-3.5" />
                              ) : (
                                <GlobeIcon className="h-3.5 w-3.5 text-zinc-300" />
                              )}
                            </span>
                            <div className="min-w-0">
                              <p className="text-[11px] font-medium text-zinc-400">
                                {profile.label}
                              </p>
                              <p className="truncate font-mono text-[11.5px] text-zinc-200">
                                {profile.handle}
                              </p>
                            </div>
                          </div>
                          <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0 text-zinc-500 transition-colors group-hover:text-zinc-200" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Compact Company Row (Separated cleanly from Personal Profiles) */}
                {(activeDossier.companyDomain ||
                  activeDossier.companySocials?.x ||
                  activeDossier.companySocials?.instagram ||
                  activeDossier.companySocials?.facebook ||
                  activeDossier.companySocials?.linkedin) && (
                  <div className="space-y-1.5">
                    <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-zinc-500">
                      Company
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#0B0B0E] px-3.5 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {activeDossier.companyDomain ? (
                          <SiteFavicon
                            urlOrDomain={activeDossier.companyDomain}
                            className="h-4 w-4"
                          />
                        ) : (
                          <GlobeIcon className="h-4 w-4 shrink-0 text-zinc-400" />
                        )}
                        <div className="min-w-0 truncate text-[12.5px]">
                          <span className="font-medium text-zinc-200">
                            {activeDossier.companyName ||
                              activeDossier.companyDomain}
                          </span>
                          {activeDossier.companyName &&
                            activeDossier.companyDomain && (
                              <span className="ml-1.5 font-mono text-[11px] text-zinc-500">
                                · {activeDossier.companyDomain}
                              </span>
                            )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {activeDossier.companySocials?.linkedin && (
                          <a
                            href={activeDossier.companySocials.linkedin}
                            target="_blank"
                            rel="noreferrer"
                            title="Company LinkedIn"
                            aria-label="Company LinkedIn"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.07] bg-[#141418] text-zinc-300 transition-colors hover:border-white/[0.18] hover:text-white"
                          >
                            <LinkedInIcon className="h-3.5 w-3.5" />
                          </a>
                        )}
                        {activeDossier.companySocials?.x && (
                          <a
                            href={activeDossier.companySocials.x}
                            target="_blank"
                            rel="noreferrer"
                            title="Company X"
                            aria-label="Company X"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.07] bg-[#141418] text-zinc-300 transition-colors hover:border-white/[0.18] hover:text-white"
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
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.07] bg-[#141418] text-zinc-300 transition-colors hover:border-white/[0.18] hover:text-white"
                          >
                            <InstagramIcon className="h-3.5 w-3.5" />
                          </a>
                        )}
                        {activeDossier.companySocials?.facebook && (
                          <a
                            href={activeDossier.companySocials.facebook}
                            target="_blank"
                            rel="noreferrer"
                            title="Company Facebook"
                            aria-label="Company Facebook"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.07] bg-[#141418] text-zinc-300 transition-colors hover:border-white/[0.18] hover:text-white"
                          >
                            <FacebookIcon className="h-3.5 w-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Tailored Outreach Angles (Interactive) */}
                {activeDossier.outreachHooks.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-zinc-500">
                        Tailored Outreach Angles
                      </p>
                      <span className="text-[11px] text-zinc-500">
                        Click to use in draft
                      </span>
                    </div>
                    <div className="space-y-2">
                      {activeDossier.outreachHooks.map((hook, i) => (
                        <button
                          key={`${i}-${hook.slice(0, 24)}`}
                          type="button"
                          disabled={isStreaming}
                          onClick={() => {
                            setComposerInput(
                              `Draft a cold email opening around this angle: "${hook}"`
                            );
                            composerInputRef.current?.focus();
                          }}
                          className="group flex w-full cursor-pointer flex-col gap-1.5 rounded-xl border border-white/[0.08] bg-[#111114] px-3.5 py-2.5 text-left transition-colors hover:border-white/[0.18] hover:bg-white/[0.04] disabled:cursor-not-allowed"
                        >
                          <span className="text-[12.5px] leading-relaxed text-zinc-300 group-hover:text-zinc-100">
                            {hook}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 transition-colors group-hover:text-[#10B981]">
                            <span>Draft with this angle</span>
                            <ArrowRightIcon className="h-3 w-3" />
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Sources with Crisp Favicons */}
                {activeDossier.sources.length > 0 && (
                  <div className="space-y-2 pb-1">
                    <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-zinc-500">
                      Sources
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {activeDossier.sources.slice(0, 6).map((source) => (
                        <a
                          key={source.url}
                          href={source.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex max-w-[230px] items-center gap-1.5 rounded-lg border border-white/[0.07] bg-[#111114] px-2.5 py-1 text-[11px] text-zinc-300 transition-colors hover:border-white/[0.16] hover:text-white"
                        >
                          <SiteFavicon
                            urlOrDomain={extractDomainFromUrl(source.url)}
                            className="h-3 w-3"
                          />
                          <span className="truncate">{source.title}</span>
                          <ExternalLinkIcon className="h-2.5 w-2.5 shrink-0 text-zinc-500" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* ZONE 3: BALANCED FULL-WIDTH PINNED ACTION FOOTER */}
              <div className="grid shrink-0 grid-cols-1 gap-2.5 border-t border-white/[0.08] bg-[#0B0B0E] px-4 py-3 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={outreachBusy || isStreaming}
                  onClick={() => void onDraftOutreach("cold_email")}
                  className={
                    outreachBusy || isStreaming
                      ? "inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-white/[0.08] bg-white/[0.07] px-4 py-2 text-[12.5px] font-medium text-zinc-400"
                      : "fl-cta-emerald fl-sweep [--sweep-bg:#059669] inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-[12.5px] font-semibold text-[#04140D]"
                  }
                >
                  <MailIcon className="h-3.5 w-3.5" />
                  <span>
                    {outreachBusy ? "Drafting..." : "Draft Cold Email"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isSaved || isSaving || !anchorUrl}
                  onClick={() => void onSaveToPipeline(activeDossier)}
                  className="fl-sweep [--sweep-bg:#1F1F26] inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/[0.10] bg-[#141418] px-3.5 py-2 text-[12.5px] font-medium text-zinc-200 transition-colors hover:border-white/[0.20] disabled:cursor-default disabled:opacity-60"
                >
                  {isSaved ? (
                    <>
                      <CheckIcon className="h-3.5 w-3.5 text-[#10B981]" />
                      <span>Saved to Pipeline</span>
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
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
