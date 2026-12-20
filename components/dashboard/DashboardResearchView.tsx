"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { DashboardRadarArt } from "@/components/dashboard/DashboardRadarArt";
import { ResearchMarkdown } from "@/components/dashboard/ResearchMarkdown";
import {
  ArrowRightIcon,
  AutoRouteIcon,
  BehanceIcon,
  BlueskyIcon,
  BookmarkIcon,
  BriefcaseIcon,
  CalendarBookIcon,
  CheckIcon,
  ChevronDownIcon,
  ClaudeBurstIcon,
  CopyIcon,
  DribbbleIcon,
  ExternalLinkIcon,
  FacebookIcon,
  FindLeadsMark,
  FiverrIcon,
  GeminiSparkIcon,
  GitHubIcon,
  GlobeIcon,
  GoogleSearchIcon,
  InstagramIcon,
  LinkedInIcon,
  LockIcon,
  MailIcon,
  MailVerifyIcon,
  OpenAIMarkIcon,
  PodcastIcon,
  RedditIcon,
  RefreshIcon,
  SpotifyIcon,
  TikTokIcon,
  TrashIcon,
  UpworkIcon,
  UserSearchIcon,
  XCloseIcon,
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
  ResearchModelChoice,
  ResearchTracePlatformId,
  ResearchTraceStep,
  SelectedCandidateContext,
} from "@/lib/research/types";
import {
  buildStructuredOutreachDraft,
  detectResearchInputPreview,
  doesDossierMatchTargetQuery,
  evaluateDossierVerification,
  formatContactCardSubtitle,
  formatEmailStatusLabel,
  formatSafeDossierTitle,
  isDossierIdentityCompatible,
  isDossierRecordIdentityConsistent,
  isFreeEmailDomain,
  looksLikeNewResearchTarget,
  sanitizeDossierEmailAttribution,
  scopeTechStackToVerifiedDomain,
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
  isSending?: boolean;
  isArtifactOpen?: boolean;
  onOpenArtifact?: (dossier: LeadDossier) => void;
  onCloseArtifact?: () => void;
  outreachBusy: boolean;
  streamError: { message: string; code?: string } | null;
  savedUrls: Set<string>;
  savingDossierId: string | null;
  onSubmitPrompt: (
    prompt: string,
    options?: {
      forceRefresh?: boolean;
      selectedCandidate?: SelectedCandidateContext;
    }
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
  onRetryFailedTurn?: (messageId: string, retryPrompt: string) => void;
  pendingOnboardingPrompt?: { id: number; prompt: string } | null;
  onOnboardingPromptConsumed?: () => void;
  modelChoice?: ResearchModelChoice;
  onChangeModelChoice?: (next: ResearchModelChoice) => void;
  availableModels?: Record<ResearchModelChoice, boolean>;
  onUpgradeCheckout: () => void;
}

const RESEARCH_MODEL_OPTIONS: Array<{
  id: ResearchModelChoice;
  label: string;
  subtitle: string;
}> = [
  {
    id: "auto",
    label: "Auto",
    subtitle: "Best mix · Google Search grounded",
  },
  {
    id: "gemini",
    label: "Gemini 4",
    subtitle: "Google · Fast web synthesis",
  },
  {
    id: "claude",
    label: "Opus 5.5",
    subtitle: "Anthropic · Deep human outreach",
  },
  {
    id: "openai",
    label: "GPT-6.2",
    subtitle: "OpenAI · Concise briefs & strategy",
  },
];

function ResearchModelIcon({
  id,
  className = "h-3.5 w-3.5",
}: {
  id: ResearchModelChoice;
  className?: string;
}) {
  if (id === "gemini") return <GeminiSparkIcon className={className} />;
  if (id === "claude") return <ClaudeBurstIcon className={className} />;
  if (id === "openai") return <OpenAIMarkIcon className={className} />;
  return <AutoRouteIcon className={className} />;
}

function ModelAttributionBadge({ label }: { label: string }) {
  const lower = label.toLowerCase();
  const modelId: ResearchModelChoice = lower.includes("claude") || lower.includes("opus")
    ? "claude"
    : lower.includes("gpt")
      ? "openai"
      : lower.includes("gemini")
        ? "gemini"
        : "auto";
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-500">
      <ResearchModelIcon id={modelId} className="h-3 w-3 shrink-0" />
      <span>{label}</span>
    </span>
  );
}

function ModelSelectorPopover({
  value,
  onChange,
  availableModels,
  placement = "up",
  disabled = false,
}: {
  value: ResearchModelChoice;
  onChange: (next: ResearchModelChoice) => void;
  availableModels: Record<ResearchModelChoice, boolean>;
  placement?: "down" | "up";
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const activeOption =
    RESEARCH_MODEL_OPTIONS.find((opt) => opt.id === value) ??
    RESEARCH_MODEL_OPTIONS[0];

  const popoverPositionClass =
    placement === "down"
      ? "top-full mt-2 left-0 sm:left-auto sm:right-0"
      : "bottom-full mb-2 left-0 sm:left-auto sm:right-0";

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Select AI model (current: ${activeOption.label})`}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border border-white/[0.10] bg-[#15151C] px-2.5 text-[12px] font-medium text-zinc-200 transition-colors hover:border-white/[0.20] hover:bg-[#1A1A22] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        <ResearchModelIcon
          id={activeOption.id}
          className="h-3.5 w-3.5 shrink-0"
        />
        <span>{activeOption.label}</span>
        <ChevronDownIcon
          className={`h-3 w-3 shrink-0 text-zinc-500 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Frontier AI models"
          className={`absolute z-50 w-[292px] rounded-2xl border border-white/[0.11] bg-[#101014]/95 p-1.5 text-left shadow-[0_24px_64px_-16px_rgba(0,0,0,0.95)] backdrop-blur-xl ${popoverPositionClass}`}
        >
          <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500">
            AI Model
          </p>
          {RESEARCH_MODEL_OPTIONS.map((option) => {
            const isEnabled =
              option.id === "auto" || Boolean(availableModels[option.id]);
            const isSelected = option.id === value;
            return (
              <div key={option.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={!isEnabled}
                  onClick={() => {
                    if (!isEnabled) return;
                    onChange(option.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors ${
                    isSelected
                      ? "bg-white/[0.07] text-white"
                      : isEnabled
                        ? "cursor-pointer text-zinc-200 hover:bg-white/[0.05] hover:text-white"
                        : "cursor-not-allowed text-zinc-500 opacity-65"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#17171E]">
                      <ResearchModelIcon id={option.id} className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-medium leading-tight text-white">
                        {option.label}
                      </p>
                      <p className="mt-0.5 truncate text-[11.5px] leading-tight text-zinc-400">
                        {option.subtitle}
                      </p>
                    </div>
                  </div>
                  {isSelected ? (
                    <CheckIcon className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
                  ) : !isEnabled ? (
                    <span className="shrink-0 rounded border border-white/[0.08] bg-[#16161C] px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.04em] text-zinc-500">
                      Add key
                    </span>
                  ) : null}
                </button>
                {option.id === "auto" && (
                  <div className="my-1 border-t border-white/[0.06]" />
                )}
              </div>
            );
          })}
          <div className="mt-1 flex items-center gap-1.5 border-t border-white/[0.06] px-2.5 pb-1.5 pt-2 text-[11px] text-zinc-500">
            <GoogleSearchIcon className="h-3 w-3 shrink-0" />
            <span>Google Search &amp; email checks stay active on all models.</span>
          </div>
        </div>
      )}
    </div>
  );
}

const LAUNCHPAD_EXAMPLES = [
  {
    id: "peer",
    label: "Peer Richelsen",
    query: "https://www.linkedin.com/in/peer-richelsen/",
    icon: "linkedin" as const,
  },
  {
    id: "despina",
    label: "Despina Tsitsibeou · 8x Social",
    query: "Despina Tsitsibeou, 8x Social",
    domain: "8x.social",
  },
  {
    id: "guillermo",
    label: "Guillermo Rauch · Vercel",
    query: "Guillermo Rauch at Vercel",
    domain: "vercel.com",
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
        <SiteFavicon urlOrDomain={preview.domain} className="h-4 w-4" fallback="globe" />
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
        fallback="globe"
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

function getEmployerDomainForDisplay(dossier: {
  companyDomain?: string | null;
  fullName?: string | null;
  socials?: { website?: string | null };
}): string | null {
  const domain = (dossier.companyDomain ?? "").trim().toLowerCase().replace(/^www\./, "");
  if (!domain || !domain.includes(".")) return null;
  if (/(?:vercel\.app|netlify\.app|github\.io|pages\.dev)$/i.test(domain)) {
    return null;
  }
  const websiteHost = normalizeHostUrl(dossier.socials?.website ?? "");
  if (websiteHost && websiteHost === domain) {
    return null;
  }
  const hostStem = domain.split(".")[0] ?? "";
  const nameTokens = (dossier.fullName ?? "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 3);
  if (
    nameTokens.length > 0 &&
    nameTokens.some((tok) => hostStem.includes(tok) || tok.includes(hostStem))
  ) {
    return null;
  }
  return domain;
}

function getGitHubAvatarUrl(githubUrl: string | null | undefined): string | null {
  if (!githubUrl) return null;
  const handle = githubUrl
    .replace(/^https?:\/\/(?:www\.)?github\.com\//i, "")
    .split(/[/?#]/)[0]
    ?.replace(/^@/, "")
    .trim();
  if (!handle) return null;
  return `https://github.com/${encodeURIComponent(handle)}.png?size=96`;
}

function getDossierAvatarUrl(dossier: LeadDossier): string | null {
  const githubAvatar = getGitHubAvatarUrl(dossier.socials.github);
  if (githubAvatar) return githubAvatar;
  const stored = (dossier.avatarUrl ?? "").trim();
  if (stored && /^https?:\/\//i.test(stored)) return stored;
  return null;
}

function getResearchedSubtitle(dossier: LeadDossier): string {
  const headline = (dossier.headline ?? "").trim();
  const company = (dossier.companyName ?? "").trim();
  const base = formatContactCardSubtitle(dossier);
  if (headline && company && !headline.toLowerCase().includes(company.toLowerCase())) {
    return `${headline} · ${company}`;
  }
  return base;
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

function TracePlatformIcon({
  id,
  className = "h-3 w-3 shrink-0",
}: {
  id: ResearchTracePlatformId;
  className?: string;
}) {
  switch (id) {
    case "google":
      return <GoogleSearchIcon className={className} />;
    case "linkedin":
      return <LinkedInIcon className={className} />;
    case "fiverr":
      return <FiverrIcon className={className} />;
    case "upwork":
      return <UpworkIcon className={className} />;
    case "youtube":
      return <YouTubeIcon className={className} />;
    case "instagram":
      return <InstagramIcon className={className} />;
    case "facebook":
      return <FacebookIcon className={className} />;
    case "tiktok":
      return <TikTokIcon className={className} />;
    case "x":
      return <XIcon tone="light" className={className} />;
    case "github":
      return <GitHubIcon className={className} />;
    case "podcast":
      return <PodcastIcon className={className} />;
    case "mail":
      return <MailVerifyIcon className={className} />;
    default:
      return <GlobeIcon className={className} />;
  }
}

function getDossierAnchorUrl(dossier: LeadDossier | null): string | null {
  if (!dossier) return null;
  return (
    dossier.socials.linkedin ||
    dossier.socials.fiverr ||
    dossier.socials.upwork ||
    dossier.socials.facebook ||
    dossier.socials.youtube ||
    dossier.socials.x ||
    dossier.socials.github ||
    dossier.socials.podcast ||
    dossier.socials.skool ||
    dossier.socials.website ||
    (dossier.companyDomain ? `https://${dossier.companyDomain}` : null)
  );
}

function extractRecoveryDomainGuess(content: string): string | null {
  const boldMatch = content.match(/\*\*([^*]+)\*\*/);
  if (!boldMatch?.[1]) return null;
  const rawTarget = boldMatch[1].trim();
  const companyPart =
    rawTarget.split(/\s*[·|]\s*/)[1] ??
    rawTarget.match(/\b(?:at|from)\s+(.+)$/i)?.[1] ??
    null;
  if (!companyPart) return null;
  const cleaned = companyPart
    .replace(/\b(?:inc|llc|ltd|corp|corporation|co|company)\.?\b/gi, "")
    .replace(/[^a-zA-Z0-9.-]/g, "")
    .toLowerCase()
    .trim();
  if (!cleaned || cleaned.length < 3) return null;
  if (cleaned.includes(".")) return cleaned;
  return `${cleaned}.com`;
}

function resolveArtifactHeaderStatus(
  isStreaming: boolean,
  dossier: LeadDossier | null
): { label: string; dotClass: string } {
  if (isStreaming) {
    return { label: "Locking on...", dotClass: "animate-pulse bg-[#10B981]" };
  }
  const status = dossier?.bestEmail?.status;
  if (status === "verified") {
    return { label: "Verified Email", dotClass: "bg-[#10B981]" };
  }
  if (status === "public") {
    return { label: "Public Email", dotClass: "bg-white" };
  }
  if (status === "catch_all") {
    return { label: "Catch-All", dotClass: "bg-amber-400" };
  }
  if (status === "pattern") {
    return { label: "Best Match (MX OK)", dotClass: "bg-zinc-400" };
  }
  return { label: "Profile Matched", dotClass: "bg-zinc-400" };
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
  dossiers,
  activeDossier: rawActiveDossier,
  activeDossierId,
  activeTargetLabelOverride,
  composerValue,
  onComposerValueChange,
  messages,
  activeSteps,
  isStreaming,
  isSending = false,
  isArtifactOpen = false,
  onOpenArtifact,
  onCloseArtifact,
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
  onRetryFailedTurn,
  pendingOnboardingPrompt = null,
  onOnboardingPromptConsumed,
  modelChoice = "auto",
  onChangeModelChoice,
  availableModels = { auto: true, gemini: true, claude: false, openai: true },
  onUpgradeCheckout,
}: DashboardResearchViewProps) {
  const activeDossier = useMemo(() => {
    if (!rawActiveDossier) return null;
    if (
      activeTargetLabelOverride &&
      !doesDossierMatchTargetQuery(rawActiveDossier, activeTargetLabelOverride)
    ) {
      return null;
    }
    if (activeDossierId) {
      const matchedRecord = dossiers.find((d) => d.id === activeDossierId);
      if (
        matchedRecord &&
        (!isDossierRecordIdentityConsistent(matchedRecord) ||
          !isDossierIdentityCompatible({
            record: matchedRecord,
            targetQuery: matchedRecord.inputQuery,
          }))
      ) {
        return null;
      }
    }
    return sanitizeDossierEmailAttribution(rawActiveDossier);
  }, [rawActiveDossier, activeTargetLabelOverride, activeDossierId, dossiers]);
  const dossierVerification = useMemo(
    () => evaluateDossierVerification(activeDossier),
    [activeDossier]
  );
  const scopedTechStack = useMemo(
    () =>
      activeDossier
        ? scopeTechStackToVerifiedDomain(activeDossier.techStack, {
            companyDomain: activeDossier.companyDomain,
            fullName: activeDossier.fullName,
            socialsWebsite: activeDossier.socials?.website,
          })
        : null,
    [activeDossier]
  );
  const [launchpadInput, setLaunchpadInput] = useState("");
  const [localComposerInput, setLocalComposerInput] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [historyMenuOpen, setHistoryMenuOpen] = useState(false);
  const [expandedTraceKey, setExpandedTraceKey] = useState<string | null>(null);
  const [expandedEmailsKey, setExpandedEmailsKey] = useState<string | null>(null);
  const [selectedCandidateByMsgId, setSelectedCandidateByMsgId] = useState<
    Record<string, string>
  >({});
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
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const historyMenuRef = useRef<HTMLDivElement | null>(null);
  const composerInputRef = useRef<HTMLInputElement | null>(null);
  const lastOnboardingPromptIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!pendingOnboardingPrompt) return;
    if (lastOnboardingPromptIdRef.current === pendingOnboardingPrompt.id) {
      return;
    }
    lastOnboardingPromptIdRef.current = pendingOnboardingPrompt.id;
    const signal = pendingOnboardingPrompt;
    void Promise.resolve().then(() => {
      const trimmed = signal.prompt.trim();
      if (trimmed) {
        setLaunchpadInput("");
        onSubmitPrompt(trimmed);
      }
      onOnboardingPromptConsumed?.();
    });
  }, [onOnboardingPromptConsumed, onSubmitPrompt, pendingOnboardingPrompt]);

  const isBusy = isSending || isStreaming;
  const shouldShowSplitArtifact =
    isArtifactOpen && (Boolean(activeDossier) || isStreaming);
  const isEmptyState =
    messages.length === 0 && !activeDossier && !shouldShowSplitArtifact && !isBusy;
  const artifactHeaderStatus = resolveArtifactHeaderStatus(
    isStreaming,
    activeDossier
  );
  const currentScopeKey = activeDossierId ?? "live";
  const showOtherEmails = expandedEmailsKey === currentScopeKey;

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
    streamStartRef.current = null;
    return undefined;
  }, [isStreaming]);

  useEffect(() => {
    if (!isEmptyState) {
      threadEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, isStreaming, isSending, outreachBusy, isEmptyState]);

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
    if (!trimmed || isBusy) return;
    setLaunchpadInput("");
    onSubmitPrompt(trimmed);
  };

  const handleComposerSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isBusy) {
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
    streamError?.code === "MONTHLY_QUOTA_REACHED" ||
    streamError?.code === "RESEARCH_QUOTA_EXCEEDED";

  const bestEmailAddress = activeDossier?.bestEmail?.email ?? null;
  const activeEmployerDomain = activeDossier
    ? getEmployerDomainForDisplay(activeDossier)
    : null;
  const activePortfolioDomain =
    activeDossier?.companyDomain &&
    !activeEmployerDomain
      ? activeDossier.companyDomain
      : activeDossier?.socials?.website &&
          normalizeHostUrl(activeDossier.socials.website) !==
            normalizeHostUrl(activeDossier.companyDomain ?? "")
        ? activeDossier.socials.website
        : null;
  const secondaryEmails = activeDossier?.emails?.length
    ? activeDossier.emails.filter(
        (item) =>
          item.email.toLowerCase() !== (bestEmailAddress ?? "").toLowerCase()
      )
    : [];

  const profileLinks = useMemo(() => {
    if (!activeDossier) return [];
    const companyHostNorm = normalizeHostUrl(activeDossier.companyDomain);
    const items: Array<{ id: string; label: string; href: string }> = [];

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
    if (!items.some((item) => item.id === "website")) {
      const personalSiteSource = (activeDossier.sources ?? []).find((source) => {
        if (source.kind !== "website" && source.kind !== "web") return false;
        const host = normalizeHostUrl(source.url);
        if (!host || host.endsWith("linkedin.com") || host.endsWith("github.com")) {
          return false;
        }
        if (companyHostNorm && host === companyHostNorm) return false;
        return true;
      });
      const fallbackSite =
        personalSiteSource?.url ??
        (activeDossier.companyDomain &&
        !getEmployerDomainForDisplay(activeDossier) &&
        /(?:vercel\.app|netlify\.app|github\.io|pages\.dev|\.dev$|\.me$)/i.test(
          activeDossier.companyDomain
        )
          ? `https://${activeDossier.companyDomain}`
          : null);
      if (fallbackSite) {
        items.push({
          id: "website",
          label: normalizeHostUrl(fallbackSite) || "Website",
          href: fallbackSite,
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
    if (activeDossier.socials.fiverr) {
      items.push({
        id: "fiverr",
        label: "Fiverr",
        href: activeDossier.socials.fiverr,
      });
    }
    if (activeDossier.socials.upwork) {
      items.push({
        id: "upwork",
        label: "Upwork",
        href: activeDossier.socials.upwork,
      });
    }
    if (activeDossier.socials.youtube) {
      const ytHandle = activeDossier.socials.youtube
        .replace(/^https?:\/\/(www\.)?youtube\.com\//i, "")
        .replace(/\/+$/, "");
      items.push({
        id: "youtube",
        label: ytHandle.startsWith("@") ? ytHandle : "YouTube",
        href: activeDossier.socials.youtube,
      });
    }
    if (activeDossier.socials.behance) {
      items.push({
        id: "behance",
        label: "Behance",
        href: activeDossier.socials.behance,
      });
    }
    if (activeDossier.socials.dribbble) {
      items.push({
        id: "dribbble",
        label: "Dribbble",
        href: activeDossier.socials.dribbble,
      });
    }
    if (activeDossier.socials.tiktok) {
      const ttHandle = activeDossier.socials.tiktok
        .replace(/^https?:\/\/(www\.)?tiktok\.com\//i, "")
        .replace(/\/+$/, "");
      items.push({
        id: "tiktok",
        label: ttHandle.startsWith("@") ? ttHandle : "TikTok",
        href: activeDossier.socials.tiktok,
      });
    }
    if (activeDossier.socials.podcast) {
      items.push({
        id: "podcast",
        label: "Podcast",
        href: activeDossier.socials.podcast,
      });
    }
    if (activeDossier.socials.skool) {
      items.push({
        id: "skool",
        label: "Skool",
        href: activeDossier.socials.skool,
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
  }, [activeDossier, activeDossierId, dossiers]);

  const cleanSources = useMemo(() => {
    const raw = activeDossier?.sources ?? [];
    const nonRdap = raw.filter(
      (s) => s.kind !== "rdap" && !/^domain registry/i.test(s.title)
    );
    return (nonRdap.length > 0 ? nonRdap : raw).slice(0, 8);
  }, [activeDossier?.sources]);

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
      items.push({ id: `hook-${items.length}`, text: hook, anglePrompt: hook });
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

  const activeTargetLabel = activeDossier
    ? getDossierDisplayName(activeDossier)
    : activeTargetLabelOverride || "Target";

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

  const launchpadLooksLikeLookup = useMemo(() => {
    const trimmed = launchpadInput.trim();
    if (!trimmed) return false;
    if (
      launchpadPreview.kind !== "empty" &&
      launchpadPreview.kind !== "person"
    ) {
      return true;
    }
    if (looksLikeNewResearchTarget(trimmed)) {
      return true;
    }
    if (
      !trimmed.endsWith("?") &&
      /^[A-Z][a-zA-Z.'-]+\s+[A-Z][a-zA-Z.'-]+(?:\s*[,|·\-]\s*[A-Za-z0-9].+)?$/.test(
        trimmed
      )
    ) {
      return true;
    }
    return false;
  }, [launchpadInput, launchpadPreview.kind]);

  const renderTopBar = () => (
    <div className="shrink-0 border-b border-white/[0.06] bg-[#09090B]/95 px-5 py-3 sm:px-7">
      <div className="mx-auto flex w-full max-w-[1440px] items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="text-[13.5px] font-semibold tracking-tight text-zinc-100">
            Lead Research
          </span>
          {!isEmptyState && activeDossier && !isArtifactOpen && (
            <button
              type="button"
              onClick={() => onOpenArtifact?.(activeDossier)}
              className="hidden cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.09] bg-[#111114] px-2.5 py-0.5 text-[11.5px] text-zinc-300 transition-colors hover:border-white/[0.18] hover:text-white sm:inline-flex"
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full bg-[#10B981]"
              />
              <span className="max-w-[160px] truncate">
                {getDossierDisplayName(activeDossier)}
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!isEmptyState && dossiers.length > 0 && (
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
                    Recent Contacts
                  </div>
                  <div className="max-h-[300px] overflow-y-auto py-1">
                    {dossiers.map((record) => {
                      const label = getDossierDisplayName(record.dossier);
                      const isCurrent =
                        record.id === activeDossierId && isArtifactOpen;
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
                              title="Delete contact"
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

          {!isEmptyState && (
            <button
              type="button"
              onClick={onNewResearch}
              className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.10] bg-[#141418] px-3 py-1.5 text-[12px] font-medium text-zinc-200 transition-colors hover:text-[#09090B]"
            >
              <span>+ New Chat</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  const renderComposer = (className = "") => (
    <form onSubmit={handleComposerSubmit} className={className}>
      <div className="rounded-2xl border border-white/[0.11] bg-[#111114]/95 p-2 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9)] transition-colors focus-within:border-white/[0.22]">
        <div className="flex items-center gap-2">
          <OmniboxLeadingIcon preview={composerPreview} />
          <input
            ref={composerInputRef}
            type="text"
            value={composerInput}
            disabled={isBusy}
            onChange={(e) => setComposerInput(e.target.value)}
            placeholder={
              isStreaming
                ? `Researching ${activeTargetLabel}...`
                : isSending
                  ? "Waiting for response..."
                  : "Message FindLeads, ask a follow-up, or paste a LinkedIn URL..."
            }
            aria-label="Message Lead Research Agent"
            className="min-w-0 flex-1 bg-transparent py-1 text-[14px] text-[#FAFAFA] placeholder:text-zinc-500 focus:outline-none disabled:cursor-not-allowed disabled:text-zinc-500"
          />
          {!isBusy && composerPreview.label && (
            <span className="hidden shrink-0 items-center rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 font-mono text-[10.5px] text-zinc-300 md:inline-flex">
              {composerPreview.label}
            </span>
          )}
          <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
            {onChangeModelChoice && (
              <ModelSelectorPopover
                value={modelChoice}
                onChange={onChangeModelChoice}
                availableModels={availableModels}
                disabled={isBusy}
              />
            )}
            {isBusy ? (
              <button
                type="submit"
                className="fl-sweep [--sweep-bg:#1F1F26] inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#0E0E11] px-3 text-[12px] font-medium text-zinc-200 transition-colors hover:border-white/[0.24]"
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
                    ? "fl-cta-emerald fl-sweep [--sweep-bg:#059669] inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3.5 text-[12.5px] font-semibold text-[#04140D]"
                    : "inline-flex h-8 shrink-0 cursor-not-allowed items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.06] px-3.5 text-[12.5px] font-medium text-zinc-400"
                }
              >
                <span>Send</span>
                <ArrowRightIcon className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* Mobile action bar (prevents squeezing the text input on 375px screens) */}
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2 sm:hidden">
          {onChangeModelChoice ? (
            <ModelSelectorPopover
              value={modelChoice}
              onChange={onChangeModelChoice}
              availableModels={availableModels}
              disabled={isBusy}
            />
          ) : (
            <span />
          )}
          {isBusy ? (
            <button
              type="submit"
              className="fl-sweep [--sweep-bg:#1F1F26] inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#0E0E11] px-3 text-[12px] font-medium text-zinc-200"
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
                  ? "fl-cta-emerald fl-sweep [--sweep-bg:#059669] inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3.5 text-[12.5px] font-semibold text-[#04140D]"
                  : "inline-flex h-8 shrink-0 cursor-not-allowed items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.06] px-3.5 text-[12.5px] font-medium text-zinc-400"
              }
            >
              <span>Send</span>
              <ArrowRightIcon className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    </form>
  );

  const livePlatformStrip = useMemo(() => {
    const map = new Map<
      string,
      {
        id: ResearchTracePlatformId;
        label: string;
        state: "scanning" | "found" | "checked" | "skipped";
        count?: number;
      }
    >();
    for (const step of activeSteps) {
      for (const plat of step.platforms ?? []) {
        const prev = map.get(plat.id);
        // Prefer 'found' > 'scanning' > 'checked' > 'skipped'
        const rank = { found: 4, scanning: 3, checked: 2, skipped: 1 };
        if (!prev || rank[plat.state] >= rank[prev.state]) {
          map.set(plat.id, {
            ...plat,
            count: plat.count ?? prev?.count,
          });
        }
      }
    }
    if (map.size === 0) {
      return [
        { id: "google" as const, label: "Google", state: "scanning" as const },
        { id: "linkedin" as const, label: "LinkedIn", state: "scanning" as const },
        { id: "x" as const, label: "X", state: "scanning" as const },
        { id: "web" as const, label: "Web", state: "scanning" as const },
        { id: "mail" as const, label: "Mailbox", state: "scanning" as const },
      ];
    }
    return [...map.values()].slice(0, 8);
  }, [activeSteps]);

  const liveDiscoveredDomains = useMemo(() => {
    const hosts = new Set<string>();
    for (const step of activeSteps) {
      for (const h of step.discoveredDomains ?? []) {
        if (h) hosts.add(h);
      }
    }
    return [...hosts].slice(0, 6);
  }, [activeSteps]);

  const renderLiveProgressCard = () => (
    <div className="fl-step-enter overflow-hidden rounded-2xl border border-white/[0.10] bg-[#0D0D10]">
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="relative flex h-2 w-2 shrink-0 items-center justify-center"
          >
            <span className="animate-radar-ping absolute inline-flex h-full w-full rounded-full bg-[#10B981]/60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#10B981]" />
          </span>
          <span className="truncate text-[13px] font-medium text-zinc-100">
            Researching {activeTargetLabel}...
          </span>
        </div>
        <span className="shrink-0 font-mono text-[11.5px] tabular-nums text-zinc-400">
          {elapsedSeconds.toFixed(1)}s
        </span>
      </div>

      <div className="relative h-[3px] w-full overflow-hidden bg-white/[0.06]">
        <div
          className="relative h-full overflow-hidden bg-[#10B981] transition-[width] duration-500 ease-out"
          style={{ width: `${laserPercent}%` }}
        >
          <div className="fl-scan-beam absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/60 to-transparent" />
        </div>
      </div>

      {/* Live Platform-Icon Scanning Strip */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.06] bg-[#0B0B0F] px-4 py-2.5">
        {livePlatformStrip.map((plat) => (
          <span
            key={plat.id}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition-all duration-300 ${
              plat.state === "found"
                ? "border-white/[0.14] bg-[#13131A] font-medium text-white"
                : plat.state === "scanning"
                  ? "border-white/[0.16] bg-white/[0.06] text-zinc-200"
                  : "border-white/[0.06] bg-transparent text-zinc-500 opacity-75"
            }`}
          >
            <TracePlatformIcon id={plat.id} className="h-3 w-3 shrink-0" />
            <span>{plat.label}</span>
            {plat.state === "scanning" ? (
              <span
                aria-hidden="true"
                className="h-[5px] w-[5px] shrink-0 animate-pulse rounded-full bg-[#10B981]"
              />
            ) : plat.state === "found" ? (
              typeof plat.count === "number" && plat.count > 1 ? (
                <span className="font-mono text-[10px] text-[#10B981]">
                  {plat.count}
                </span>
              ) : (
                <span
                  aria-hidden="true"
                  className="h-[5px] w-[5px] shrink-0 rounded-full bg-[#10B981]"
                />
              )
            ) : null}
          </span>
        ))}
      </div>

      <div className="relative space-y-2 p-4">
        <div
          aria-hidden="true"
          className="absolute bottom-6 left-[25px] top-6 w-px bg-white/[0.10]"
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
              className="relative flex items-start justify-between gap-3 py-1"
            >
              <div className="flex min-w-0 items-start gap-3">
                <div className="relative z-10 mt-0.5 flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[#0D0D10]">
                  {isDone ? (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#10B981] text-[#04140D]">
                      <CheckIcon className="h-2.5 w-2.5" />
                    </span>
                  ) : isActive ? (
                    <span className="flex h-4 w-4 items-center justify-center rounded-full border border-[#10B981]/60 bg-[#0D0D10]">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#10B981]" />
                    </span>
                  ) : (
                    <span className="h-2.5 w-2.5 rounded-full border border-white/[0.18] bg-[#0D0D10]" />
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
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      {matched?.detail || stage.activeSubLabel}
                    </p>
                  )}
                </div>
              </div>
              {isDone && matched?.detail && (
                <span className="fl-step-enter max-w-[190px] shrink-0 truncate rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[10.5px] text-zinc-300">
                  {matched.detail}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderThreadMessages = () => (
    <div className="space-y-5">
      {messages.map((msg) => {
        if (msg.role === "user") {
          return (
            <div key={msg.id} className="flex justify-end">
              <div className="max-w-[84%] break-words [overflow-wrap:anywhere] rounded-2xl border border-white/[0.08] bg-[#16161B] px-4 py-2.5 text-[14.5px] leading-relaxed text-zinc-100">
                {msg.content}
              </div>
            </div>
          );
        }

        const msgTrace = msg.trace ?? null;
        const isTraceOpen = expandedTraceKey === `msg-${msg.id}`;
        const artifact = msg.artifactDossier
          ? sanitizeDossierEmailAttribution(msg.artifactDossier)
          : null;
        const isViewingThisArtifact =
          isArtifactOpen &&
          artifact &&
          activeDossier?.cacheKey === artifact.cacheKey;

        const structuredDraft = resolveDraftFromMessage(msg);
        if (structuredDraft) {
          const fullCopyText = structuredDraft.subject
            ? `Subject: ${structuredDraft.subject}\n\n${structuredDraft.body}`
            : structuredDraft.body;
          const mailtoHref =
            structuredDraft.channel === "cold_email" && bestEmailAddress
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
              : `${structuredDraft.charCount} / ${
                  structuredDraft.maxChars ??
                  (structuredDraft.channel === "linkedin_note" ? 300 : 280)
                } chars`;

          return (
            <div
              key={msg.id}
              className="fl-step-enter overflow-hidden rounded-2xl border border-white/[0.09] bg-[#111114]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <MailIcon className="h-3.5 w-3.5 text-[#10B981]" />
                  <span className="text-[12.5px] font-semibold text-white">
                    <ChannelLabel channel={structuredDraft.channel} />
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-zinc-500">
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
                        <span>Copy</span>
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
                <div className="flex items-center justify-between gap-2 border-b border-white/[0.06] bg-[#0D0D10]/50 px-4 py-2 text-[12px]">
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
                    {copiedKey === `subject-${msg.id}` ? "Copied" : "Copy"}
                  </button>
                </div>
              )}

              <div className="whitespace-pre-wrap px-4 py-3.5 text-[14px] leading-[1.68] text-zinc-100">
                {structuredDraft.body}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {DRAFT_REFINEMENT_CHIPS.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      disabled={isBusy || outreachBusy}
                      onClick={() => onSubmitPrompt(chip.prompt)}
                      className="fl-sweep [--sweep-bg:#1F1F26] cursor-pointer rounded-full border border-white/[0.08] bg-[#0D0D10] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-white/[0.18] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span>{chip.label}</span>
                    </button>
                  ))}
                </div>
                {msg.modelUsedLabel && (
                  <ModelAttributionBadge label={msg.modelUsedLabel} />
                )}
              </div>
            </div>
          );
        }

        // Machined Signal-Interrupted Recovery Card when a live lookup fails
        if (msg.kind === "error") {
          const meta = msg.errorMeta;
          const retryPrompt = meta?.retryPrompt || "";
          const isTimeout = meta?.code === "timeout";
          const reasonText =
            meta?.reason ||
            msg.content ||
            "Live sources didn't respond cleanly for this lookup.";
          return (
            <div
              key={msg.id}
              className="fl-step-enter flex items-start gap-3"
              role="alert"
            >
              <div className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-amber-500/25 bg-[#141210]">
                <FindLeadsMark className="h-3.5 w-3.5" />
              </div>

              <div className="min-w-0 flex-1 overflow-hidden rounded-2xl border border-white/[0.09] bg-[#101014] p-4 sm:p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <div
                    aria-hidden="true"
                    className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-white/[0.07] bg-[#0B0B0E]"
                  >
                    <svg
                      viewBox="0 0 64 64"
                      className="h-12 w-12"
                      fill="none"
                    >
                      <circle
                        cx="32"
                        cy="32"
                        r="26"
                        stroke="rgba(255,255,255,0.08)"
                        strokeWidth="1"
                      />
                      <circle
                        cx="32"
                        cy="32"
                        r="17"
                        stroke="rgba(255,255,255,0.11)"
                        strokeWidth="1"
                        strokeDasharray="3 3"
                      />
                      <path
                        d="M32 6 A26 26 0 0 1 56 22"
                        stroke="#F59E0B"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                      />
                      <line
                        x1="32"
                        y1="6"
                        x2="32"
                        y2="58"
                        stroke="rgba(255,255,255,0.05)"
                        strokeWidth="1"
                      />
                      <line
                        x1="6"
                        y1="32"
                        x2="58"
                        y2="32"
                        stroke="rgba(255,255,255,0.05)"
                        strokeWidth="1"
                      />
                      <circle
                        cx="32"
                        cy="32"
                        r="7"
                        fill="#141210"
                        stroke="rgba(245,158,11,0.45)"
                        strokeWidth="1.2"
                      />
                      <circle cx="32" cy="32" r="2.5" fill="#F59E0B" />
                      <circle cx="51" cy="18" r="2" fill="#F59E0B" opacity="0.7" />
                    </svg>
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 rounded-full bg-amber-400"
                      />
                      <h3 className="text-[14.5px] font-semibold tracking-[-0.015em] text-white">
                        {isTimeout
                          ? "Lookup timed out"
                          : "Couldn't finish live lookup"}
                      </h3>
                    </div>
                    <p className="text-[13px] leading-relaxed text-zinc-400">
                      {reasonText}{" "}
                      <span className="text-zinc-300">
                        No lookup credit was charged.
                      </span>
                    </p>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-3.5">
                  <button
                    type="button"
                    disabled={isBusy || !retryPrompt}
                    onClick={() => onRetryFailedTurn?.(msg.id, retryPrompt)}
                    className="fl-cta-emerald fl-sweep [--sweep-bg:#059669] inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[12px] font-semibold text-[#04140D] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <RefreshIcon className="h-3.5 w-3.5" />
                    <span>Retry Lookup</span>
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      if (!composerInput.trim()) {
                        setComposerInput("https://www.linkedin.com/in/");
                      }
                      window.setTimeout(() => {
                        composerInputRef.current?.focus();
                      }, 0);
                    }}
                    className="fl-sweep [--sweep-bg:#1F1F26] inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.10] bg-[#14141A] px-3 py-1.5 text-[12px] font-medium text-zinc-200 transition-colors hover:border-white/[0.22] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <LinkedInIcon className="h-3.5 w-3.5" />
                    <span>Paste LinkedIn URL</span>
                  </button>
                </div>
              </div>
            </div>
          );
        }

        // Open, effortless editorial assistant turn (like ChatGPT / Claude!)
        const recoveryDomain =
          msg.kind === "not_found"
            ? extractRecoveryDomainGuess(msg.content)
            : null;
        return (
          <div
            key={msg.id}
            className="fl-step-enter group flex items-start gap-3"
          >
            <div className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-[#111114]">
              <FindLeadsMark className="h-3.5 w-3.5" />
            </div>

            <div className="min-w-0 flex-1 space-y-3">
              {/* Collapsible trace bar ONLY for research / not_found turns */}
              {msgTrace && msgTrace.steps.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedTraceKey((prev) =>
                        prev === `msg-${msg.id}` ? null : `msg-${msg.id}`
                      )
                    }
                    className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-zinc-500 transition-colors hover:text-zinc-300"
                  >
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
                        ? `Researched ${
                            artifact ? getDossierDisplayName(artifact) : "target"
                          } · ${msgTrace.sourceCount} ${
                            msgTrace.sourceCount === 1 ? "source" : "sources"
                          } · ${(msgTrace.durationMs / 1000).toFixed(1)}s`
                        : `No verified match · 0 sources · ${(
                            msgTrace.durationMs / 1000
                          ).toFixed(1)}s`}
                    </span>
                    <ChevronDownIcon
                      className={`h-3 w-3 transition-transform duration-200 ${
                        isTraceOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  {isTraceOpen && (
                    <div className="mt-2 space-y-1.5 border-l border-white/[0.08] pl-3">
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
                            <span className="max-w-[200px] truncate text-[10.5px] text-zinc-500">
                              {step.detail}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Clickable Claude-style Dossier Artifact Card */}
              {artifact && (
                <button
                  type="button"
                  onClick={() => onOpenArtifact?.(artifact)}
                  className={`group flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition-all ${
                    isViewingThisArtifact
                      ? "border-white/[0.22] bg-[#141418]"
                      : "border-white/[0.10] bg-[#111114] hover:border-white/[0.20] hover:bg-[#141418]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/[0.10] bg-zinc-900 text-[13px] font-semibold text-zinc-200">
                      {getDossierAvatarUrl(artifact) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={getDossierAvatarUrl(artifact) ?? ""}
                          alt=""
                          aria-hidden="true"
                          className="h-full w-full object-cover"
                          onError={(e) => {
                            const target = e.currentTarget;
                            target.style.display = "none";
                            const parent = target.parentElement;
                            if (parent) {
                              parent.textContent = getInitials(getDossierDisplayName(artifact));
                            }
                          }}
                        />
                      ) : (
                        getInitials(getDossierDisplayName(artifact))
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-semibold text-white">
                        {getDossierDisplayName(artifact)}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1.5 truncate text-[12px] text-zinc-400">
                        {getEmployerDomainForDisplay(artifact) ? (
                          <SiteFavicon
                            urlOrDomain={getEmployerDomainForDisplay(artifact) ?? ""}
                            size={16}
                            className="h-4 w-4 shrink-0 rounded-[4px]"
                            fallback="briefcase"
                          />
                        ) : (
                          <BriefcaseIcon className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                        )}
                        <span className="truncate">
                          {getResearchedSubtitle(artifact)}
                        </span>
                      </p>
                      {artifact.bestEmail && (
                        <p className="mt-0.5 flex items-center gap-1.5 font-mono text-[11px] text-zinc-300">
                          <MailIcon
                            className={`h-[13px] w-[13px] shrink-0 ${
                              artifact.bestEmail.status === "verified" ||
                              artifact.bestEmail.status === "public"
                                ? "text-emerald-400"
                                : "text-zinc-400"
                            }`}
                          />
                          <span className="truncate">
                            {artifact.bestEmail.email}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  <span className="shrink-0 rounded-full border border-white/[0.10] bg-[#0D0D10] px-2.5 py-1 text-[11px] font-medium text-zinc-300 group-hover:text-white">
                    {isViewingThisArtifact ? "Viewing" : "View Contact"}
                  </span>
                </button>
              )}

              {/* Open Conversational Assistant Text */}
              <div className="text-[15px] leading-[1.72] text-zinc-200">
                <ResearchMarkdown content={msg.content} />
              </div>

              {/* Interactive Candidate Disambiguation Picker (bare-name search) */}
              {msg.kind === "candidates" &&
                Array.isArray(msg.candidates) &&
                msg.candidates.length > 0 && (
                  <div className="space-y-2.5 pt-1">
                    {msg.candidates.map((candidate) => {
                      const chosenId = selectedCandidateByMsgId[msg.id];
                      const isSelected = chosenId === candidate.id;
                      const isDimmed = Boolean(chosenId && !isSelected);
                      const roleAndCompany = [
                        candidate.headline,
                        candidate.companyName &&
                        !(candidate.headline ?? "")
                          .toLowerCase()
                          .includes(candidate.companyName.toLowerCase())
                          ? candidate.companyName
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ");
                      const humanPrompt = candidate.companyName
                        ? `${candidate.fullName} · ${candidate.companyName}`
                        : candidate.fullName;

                      const handleSelectCandidate = () => {
                        if (isBusy) return;
                        setSelectedCandidateByMsgId((prev) => ({
                          ...prev,
                          [msg.id]: candidate.id,
                        }));
                        onSubmitPrompt(humanPrompt, {
                          selectedCandidate: {
                            fullName: candidate.fullName,
                            companyName: candidate.companyName ?? null,
                            companyDomain: candidate.companyDomain ?? null,
                            headline: candidate.headline ?? null,
                            profileUrl: candidate.profileUrl ?? null,
                          },
                        });
                      };

                      return (
                        <div
                          key={candidate.id}
                          role="button"
                          tabIndex={isBusy ? -1 : 0}
                          aria-disabled={isBusy}
                          aria-pressed={isSelected}
                          onClick={handleSelectCandidate}
                          onKeyDown={(e) => {
                            if (isBusy) return;
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              handleSelectCandidate();
                            }
                          }}
                          className={`group/cand flex w-full flex-col justify-between gap-3 rounded-2xl border p-4 text-left transition-all sm:flex-row sm:items-start sm:gap-4 ${
                            isSelected
                              ? "border-white/[0.20] bg-[#14141A]"
                              : isDimmed
                                ? "border-white/[0.07] bg-[#101014] opacity-50 hover:opacity-90 hover:border-white/[0.16]"
                                : "border-white/[0.09] bg-[#101014] hover:border-white/[0.22] hover:bg-[#14141A]"
                          } ${isBusy ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/[0.10] bg-gradient-to-b from-[#1B1B22] to-[#121216] text-[13px] font-semibold text-zinc-100">
                              {getInitials(candidate.fullName)}
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[14.5px] font-semibold text-white">
                                {candidate.fullName}
                              </p>

                              {(roleAndCompany ||
                                candidate.companyDomain ||
                                candidate.location) && (
                                <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12.5px] text-zinc-300">
                                  {getEmployerDomainForDisplay({
                                    companyDomain: candidate.companyDomain,
                                    fullName: candidate.fullName,
                                  }) ? (
                                    <SiteFavicon
                                      urlOrDomain={getEmployerDomainForDisplay({
                                        companyDomain: candidate.companyDomain,
                                        fullName: candidate.fullName,
                                      }) ?? ""}
                                      size={16}
                                      className="h-4 w-4 shrink-0 rounded-[4px]"
                                      fallback="briefcase"
                                    />
                                  ) : (
                                    <BriefcaseIcon className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                                  )}
                                  {roleAndCompany && (
                                    <span className="truncate">
                                      {roleAndCompany}
                                    </span>
                                  )}
                                  {!roleAndCompany && candidate.companyDomain && (
                                    <span className="truncate">
                                      {candidate.companyDomain}
                                    </span>
                                  )}
                                  {candidate.location && (
                                    <span className="text-[11.5px] text-zinc-500">
                                      · {candidate.location}
                                    </span>
                                  )}
                                </p>
                              )}

                              {candidate.bioSnippet && (
                                <p className="mt-1 line-clamp-1 text-[12px] text-zinc-400">
                                  {candidate.bioSnippet}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-center">
                            {candidate.profileUrl && (
                              <a
                                href={candidate.profileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Open public source for ${candidate.fullName}`}
                                title="Open source"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-[#0D0D10] text-zinc-500 transition-all hover:border-emerald-400/40 hover:bg-emerald-500/[0.08] hover:text-emerald-300"
                              >
                                <ExternalLinkIcon className="h-3.5 w-3.5 transition-transform group-hover/cand:scale-110" />
                              </a>
                            )}
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                isSelected
                                  ? "border-white/[0.16] bg-[#0D0D10] text-white"
                                  : "border-white/[0.10] bg-[#0D0D10] text-zinc-300 group-hover/cand:border-[#10B981]/50 group-hover/cand:text-white"
                              }`}
                            >
                              {isSelected ? (
                                <>
                                  <span>Selected</span>
                                  <CheckIcon className="h-3 w-3 text-[#10B981]" />
                                </>
                              ) : (
                                <>
                                  <span>Find Contact</span>
                                  <ArrowRightIcon className="h-3 w-3 text-[#10B981]" />
                                </>
                              )}
                            </span>
                          </div>
                        </div>
                      );
                    })}

                    <p className="pt-0.5 text-[11.5px] text-zinc-500">
                      Not listed? Paste their LinkedIn URL or add their company name below.
                    </p>
                  </div>
                )}

              {/* Subtle model attribution + hover-revealed Copy action on regular assistant replies */}
              {!artifact &&
                msg.kind !== "not_found" &&
                msg.kind !== "candidates" && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {msg.modelUsedLabel && (
                    <ModelAttributionBadge label={msg.modelUsedLabel} />
                  )}
                  <button
                    type="button"
                    onClick={() => void copyText(`reply-${msg.id}`, msg.content)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-zinc-500 opacity-0 transition-all duration-150 hover:bg-white/[0.05] hover:text-zinc-200 focus:opacity-100 group-hover:opacity-100"
                  >
                    {copiedKey === `reply-${msg.id}` ? (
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
              )}

              {/* Actionable recovery chips when lookup returned not_found */}
              {msg.kind === "not_found" && (
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  {recoveryDomain && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onSubmitPrompt(recoveryDomain)}
                      className="fl-sweep [--sweep-bg:#1F1F26] inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.10] bg-[#111114] px-3 py-1 text-[11.5px] font-medium text-zinc-200 transition-colors hover:border-white/[0.22] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span>Check {recoveryDomain}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      if (!composerInput.trim()) {
                        setComposerInput("https://www.linkedin.com/in/");
                      }
                      window.setTimeout(() => {
                        composerInputRef.current?.focus();
                      }, 0);
                    }}
                    className="fl-sweep [--sweep-bg:#1F1F26] inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.10] bg-[#111114] px-3 py-1 text-[11.5px] font-medium text-zinc-300 transition-colors hover:border-white/[0.22] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span>Paste LinkedIn URL</span>
                  </button>
                </div>
              )}

              {/* Sleek Channel-Consistent Quick-Reply Chips after a resolved brief */}
              {artifact && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {artifact.bestEmail ? (
                    <>
                      <button
                        type="button"
                        disabled={outreachBusy || isBusy}
                        onClick={() => void onDraftOutreach("cold_email")}
                        className="fl-sweep [--sweep-bg:#1F1F26] cursor-pointer rounded-full border border-white/[0.09] bg-[#111114] px-3 py-1 text-[11.5px] font-medium text-zinc-200 transition-colors hover:border-white/[0.20] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <span>Draft Cold Email</span>
                      </button>
                      {artifact.socials.linkedin && (
                        <button
                          type="button"
                          disabled={outreachBusy || isBusy}
                          onClick={() => void onDraftOutreach("linkedin_note")}
                          className="fl-sweep [--sweep-bg:#1F1F26] cursor-pointer rounded-full border border-white/[0.09] bg-[#111114] px-3 py-1 text-[11.5px] font-medium text-zinc-200 transition-colors hover:border-white/[0.20] disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <span>LinkedIn Note</span>
                        </button>
                      )}
                    </>
                  ) : artifact.socials.linkedin ? (
                    <button
                      type="button"
                      disabled={outreachBusy || isBusy}
                      onClick={() => void onDraftOutreach("linkedin_note")}
                      className="fl-sweep [--sweep-bg:#1F1F26] cursor-pointer rounded-full border border-white/[0.09] bg-[#111114] px-3 py-1 text-[11.5px] font-medium text-zinc-200 transition-colors hover:border-white/[0.20] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span>LinkedIn Note</span>
                    </button>
                  ) : null}
                  {artifact.socials.x && (
                    <button
                      type="button"
                      disabled={outreachBusy || isBusy}
                      onClick={() => void onDraftOutreach("x_dm")}
                      className="fl-sweep [--sweep-bg:#1F1F26] cursor-pointer rounded-full border border-white/[0.09] bg-[#111114] px-3 py-1 text-[11.5px] font-medium text-zinc-200 transition-colors hover:border-white/[0.20] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <span>X DM</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      onSubmitPrompt(
                        `Prepare a crisp pre-call brief for ${getDossierDisplayName(
                          artifact
                        )}: 3 talking points, likely priorities, and 3 sharp discovery questions.`
                      )
                    }
                    className="fl-sweep [--sweep-bg:#1F1F26] cursor-pointer rounded-full border border-white/[0.09] bg-[#111114] px-3 py-1 text-[11.5px] font-medium text-zinc-200 transition-colors hover:border-white/[0.20] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span>Pre-Call Brief</span>
                  </button>
                  {msg.modelUsedLabel && (
                    <span className="ml-1 inline-flex items-center">
                      <ModelAttributionBadge label={msg.modelUsedLabel} />
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })}

      {/* Live Inline Research Progress Card (ONLY during research_lead!) */}
      {isStreaming && renderLiveProgressCard()}

      {/* Kinetic Agent Pulse (NO bouncing gray dots!) */}
      {isSending && !isStreaming && (
        <div
          className="fl-step-enter flex items-center gap-3 py-1"
          role="status"
          aria-live="polite"
        >
          <div
            aria-hidden="true"
            className="relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/[0.12] bg-[#111114]"
          >
            <span className="fl-radar-sweep-mini absolute inset-0 rounded-full bg-[conic-gradient(from_0deg,transparent_0deg,transparent_255deg,rgba(16,185,129,0.55)_345deg,transparent_360deg)]" />
            <span className="relative h-1.5 w-1.5 rounded-full bg-[#10B981] fl-orb-breathe" />
          </div>
          <span className="fl-text-shimmer text-[13.5px] font-medium tracking-[-0.01em]">
            Thinking
          </span>
        </div>
      )}

      {outreachBusy && (
        <div className="space-y-2 rounded-2xl border border-white/[0.07] bg-[#111114] p-4">
          <div className="fl-shimmer-sweep h-3 w-24 rounded bg-white/[0.05]" />
          <div className="fl-shimmer-sweep h-3.5 w-full rounded bg-white/[0.04]" />
          <div className="fl-shimmer-sweep h-3.5 w-4/5 rounded bg-white/[0.04]" />
        </div>
      )}

      <div ref={threadEndRef} />
    </div>
  );

  // =========================================================================
  // STATE 1: CENTERED EMPTY LAUNCHPAD
  // =========================================================================
  if (isEmptyState) {
    const contactGridClass =
      dossiers.length === 1
        ? "grid grid-cols-1 gap-3"
        : dossiers.length === 2
          ? "grid grid-cols-1 gap-3 sm:grid-cols-2"
          : "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3";

    const getChannelSummary = (d: LeadDossier): string => {
      const channels: string[] = [];
      if (d.socials.linkedin) channels.push("LinkedIn");
      if (d.socials.x) channels.push("X");
      if (d.socials.github) channels.push("GitHub");
      if (d.socials.website) channels.push("Website");
      if (channels.length === 0) return "Profile saved";
      if (channels.length === 1) return `${channels[0]} profile`;
      return `${channels.slice(0, 2).join(" & ")}`;
    };

    return (
      <div className="flex min-h-[calc(100dvh-56px)] flex-1 flex-col bg-[#09090B] lg:min-h-0 lg:overflow-y-auto">
        {renderTopBar()}
        <div className="relative flex-1 overflow-x-clip px-4 pb-10 pt-8 sm:px-8 sm:pt-12">
          <DashboardRadarArt />

          <div className="relative mx-auto flex w-full max-w-[920px] flex-col items-center text-center">
            <div className="mx-auto flex w-full max-w-[760px] flex-col items-center">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#111114]/90 px-3 py-1 text-[11.5px] text-zinc-300">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-[#10B981]"
                />
                <span className="font-medium text-zinc-100">
                  AI Contact Finder
                </span>
                <span aria-hidden="true" className="text-zinc-600">
                  ·
                </span>
                <span className="text-zinc-400">
                  Verified emails, profiles &amp; outreach
                </span>
              </div>

              <h1 className="fl-silver-text mt-5 text-balance text-[32px] font-semibold leading-[1.06] tracking-[-0.038em] sm:text-[42px]">
                Find anyone&apos;s verified contact.
              </h1>
              <p className="mx-auto mt-3 max-w-[540px] text-balance text-[15px] leading-relaxed text-zinc-400">
                Drop a LinkedIn link, @handle, or name and company — or just ask
                a question.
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
                className="relative z-20 mt-7 w-full max-w-[740px]"
              >
                <div className="rounded-2xl border border-white/[0.12] bg-[#101014] shadow-[0_24px_64px_-24px_rgba(0,0,0,0.95)] transition-all focus-within:border-white/[0.24]">
                  <div className="flex items-center gap-3 rounded-t-2xl px-4 pb-3 pt-3.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.09] bg-white/[0.04]">
                      {launchpadPreview.kind === "linkedin" ? (
                        <LinkedInIcon className="h-4 w-4" />
                      ) : launchpadPreview.kind === "x" ? (
                        <XIcon tone="light" className="h-4 w-4" />
                      ) : launchpadPreview.kind === "github" ? (
                        <GitHubIcon className="h-4 w-4 text-zinc-100" />
                      ) : launchpadPreview.kind === "reddit" ? (
                        <RedditIcon className="h-4 w-4" />
                      ) : launchpadPreview.kind === "bluesky" ? (
                        <BlueskyIcon className="h-4 w-4" />
                      ) : (launchpadPreview.kind === "website" ||
                          launchpadPreview.kind === "email") &&
                        launchpadPreview.domain ? (
                        <SiteFavicon
                          urlOrDomain={launchpadPreview.domain}
                          size={18}
                          className="h-[18px] w-[18px]"
                          fallback="globe"
                        />
                      ) : (
                        <UserSearchIcon className="h-4 w-4 text-zinc-400" />
                      )}
                    </div>

                    <input
                      type="text"
                      value={launchpadInput}
                      onChange={(e) => setLaunchpadInput(e.target.value)}
                      placeholder="Paste LinkedIn URL, @handle, Name + Company, or ask anything..."
                      aria-label="Research target or chat message"
                      className="min-w-0 flex-1 bg-transparent text-[15px] text-white placeholder:text-zinc-500 focus:outline-none"
                    />

                    {launchpadPreview.label && (
                      <span className="hidden shrink-0 items-center rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 font-mono text-[11px] text-zinc-300 sm:inline-flex">
                        {launchpadPreview.label}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-b-2xl border-t border-white/[0.06] bg-[#0C0C10] px-4 py-2.5">
                    <div className="flex items-center gap-2 text-[11.5px] text-zinc-500">
                      <span className="inline-flex items-center gap-1.5">
                        <LinkedInIcon className="h-[13px] w-[13px]" />
                        <XIcon tone="light" className="h-[13px] w-[13px] opacity-80" />
                        <GitHubIcon className="h-[13px] w-[13px] text-zinc-300" />
                        <GoogleSearchIcon className="h-3.5 w-3.5 shrink-0" />
                      </span>
                      <span className="hidden sm:inline">
                        Google Search · Live email verification
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {onChangeModelChoice && (
                        <ModelSelectorPopover
                          value={modelChoice}
                          onChange={onChangeModelChoice}
                          availableModels={availableModels}
                          placement="down"
                        />
                      )}
                      <button
                        type="submit"
                        disabled={!launchpadInput.trim()}
                        className={
                          launchpadInput.trim()
                            ? "fl-cta-emerald fl-sweep [--sweep-bg:#059669] inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-4 text-[12.5px] font-semibold text-[#04140D]"
                            : "inline-flex h-8 shrink-0 cursor-not-allowed items-center justify-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.06] px-4 text-[12.5px] font-medium text-zinc-500"
                        }
                      >
                        <span>
                          {launchpadLooksLikeLookup ? "Find Contact" : "Ask"}
                        </span>
                        <ArrowRightIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </form>

              <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
                {LAUNCHPAD_EXAMPLES.map((item) => (
                  <button
                    key={item.query}
                    type="button"
                    onClick={() => onSubmitPrompt(item.query)}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/[0.08] bg-[#101014]/80 px-3.5 py-1.5 text-[12.5px] text-zinc-300 transition-all hover:border-white/[0.18] hover:bg-[#15151B] hover:text-white"
                  >
                    {"icon" in item && item.icon === "linkedin" ? (
                      <LinkedInIcon className="h-3.5 w-3.5 shrink-0" />
                    ) : item.domain ? (
                      <SiteFavicon
                        urlOrDomain={item.domain}
                        size={14}
                        className="h-3.5 w-3.5 shrink-0"
                        fallback="globe"
                      />
                    ) : null}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {dossiers.length > 0 && (
              <div className="mt-10 w-full max-w-[920px] text-left">
                <div className="mb-3 flex items-center justify-between px-1">
                  <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500">
                    RECENT CONTACTS
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-zinc-500">
                    {dossiers.length} saved
                  </span>
                </div>

                <div className={contactGridClass}>
                  {dossiers.slice(0, 6).map((record) => {
                    const name = getDossierDisplayName(record.dossier);
                    const bestEmail = record.dossier.bestEmail;
                    const hasPersonalIcons = Boolean(
                      record.dossier.socials.linkedin ||
                        record.dossier.socials.x ||
                        record.dossier.socials.github
                    );

                    return (
                      <div
                        key={record.id}
                        className="group relative flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0E0E11] p-4 transition-colors hover:border-white/[0.16] hover:bg-[#111114]"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectDossier(record)}
                          className="block w-full cursor-pointer text-left"
                        >
                          <div className="flex items-start gap-3 pr-6">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/[0.10] bg-zinc-900 text-[13px] font-semibold text-zinc-200">
                              {getDossierAvatarUrl(record.dossier) ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={getDossierAvatarUrl(record.dossier) ?? ""}
                                  alt=""
                                  aria-hidden="true"
                                  className="h-full w-full object-cover"
                                  onError={(e) => {
                                    const target = e.currentTarget;
                                    target.style.display = "none";
                                    const parent = target.parentElement;
                                    if (parent) parent.textContent = getInitials(name);
                                  }}
                                />
                              ) : (
                                getInitials(name)
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[14px] font-semibold text-white">
                                {name}
                              </p>
                              <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-zinc-400">
                                {getEmployerDomainForDisplay(record.dossier) ? (
                                  <SiteFavicon
                                    urlOrDomain={getEmployerDomainForDisplay(record.dossier) ?? ""}
                                    size={16}
                                    className="h-4 w-4 shrink-0 rounded-[4px]"
                                    fallback="briefcase"
                                  />
                                ) : (
                                  <BriefcaseIcon className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                                )}
                                <span className="truncate">{getResearchedSubtitle(record.dossier)}</span>
                              </p>
                            </div>
                          </div>

                          <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5">
                            {bestEmail?.email ? (
                              <span className="flex min-w-0 items-center gap-1.5 font-mono text-[11.5px] text-zinc-300">
                                <MailIcon
                                  className={`h-[13px] w-[13px] shrink-0 ${
                                    bestEmail.status === "verified" || bestEmail.status === "public"
                                      ? "text-emerald-400"
                                      : "text-zinc-400"
                                  }`}
                                />
                                <span className="truncate">
                                  {bestEmail.email}
                                </span>
                              </span>
                            ) : (
                              <span className="truncate text-[11.5px] text-zinc-500">
                                {getChannelSummary(record.dossier)}
                              </span>
                            )}

                            <div className="flex shrink-0 items-center gap-1.5 text-zinc-500">
                              {hasPersonalIcons ? (
                                <>
                                  {record.dossier.socials.linkedin && (
                                    <LinkedInIcon className="h-3 w-3 opacity-75" />
                                  )}
                                  {record.dossier.socials.x && (
                                    <XIcon tone="light" className="h-3 w-3 opacity-70" />
                                  )}
                                  {record.dossier.socials.github && (
                                    <GitHubIcon className="h-3 w-3 text-zinc-400" />
                                  )}
                                </>
                              ) : (
                                <span className="font-mono text-[10.5px]">
                                  {formatRelativeDate(record.updatedAt)}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>

                        {onDeleteDossier && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onDeleteDossier(record.id);
                            }}
                            title="Delete contact"
                            aria-label={`Delete contact ${name}`}
                            className="absolute right-3 top-3 flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-zinc-500 opacity-0 transition-all hover:bg-white/[0.08] hover:text-zinc-200 focus:opacity-100 group-hover:opacity-100"
                          >
                            <XCloseIcon className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STATE 2: CENTERED SINGLE-COLUMN CHAT (No right panel, pure ChatGPT/Claude!)
  // =========================================================================
  if (!shouldShowSplitArtifact) {
    return (
      <div className="flex min-h-[calc(100dvh-56px)] flex-1 flex-col bg-[#09090B] lg:min-h-0 lg:overflow-hidden">
        {renderTopBar()}

        {streamError && (
          <div className="mx-auto w-full max-w-[720px] px-4 pt-3 sm:px-6">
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

        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-6 sm:px-6">
          <div className="mx-auto w-full max-w-[720px]">
            {renderThreadMessages()}
          </div>
        </div>

        <div className="shrink-0 bg-gradient-to-t from-[#09090B] via-[#09090B] to-transparent px-4 pb-5 pt-2 sm:px-6">
          {renderComposer("mx-auto w-full max-w-[720px]")}
        </div>
      </div>
    );
  }

  // =========================================================================
  // STATE 3: CLAUDE ARTIFACTS SPLIT VIEW (Left Chat + Right Dossier Panel)
  // =========================================================================
  const CHANNEL_PRIORITY: Record<string, number> = {
    linkedin: 1,
    fiverr: 2,
    upwork: 3,
    x: 4,
    github: 5,
    youtube: 6,
    instagram: 7,
    facebook: 8,
    website: 9,
  };
  const availableOutreachChannels = profileLinks
    .filter((p) => p.id in CHANNEL_PRIORITY)
    .sort((a, b) => (CHANNEL_PRIORITY[a.id] ?? 99) - (CHANNEL_PRIORITY[b.id] ?? 99))
    .map((p) =>
      p.id === "fiverr"
        ? "Fiverr"
        : p.id === "upwork"
          ? "Upwork"
          : p.id === "linkedin"
            ? "LinkedIn"
            : p.id === "instagram"
              ? "Instagram"
              : p.id === "facebook"
                ? "Facebook"
                : p.id === "x"
                  ? "X"
                  : p.id === "youtube"
                    ? "YouTube"
                    : p.id === "github"
                      ? "GitHub"
                      : "their website"
    );

  return (
    <div className="flex min-h-[calc(100dvh-56px)] flex-1 flex-col bg-[#09090B] lg:min-h-0 lg:overflow-hidden">
      {renderTopBar()}

      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto min-[900px]:grid-cols-12 min-[900px]:overflow-hidden">
        {/* LEFT COLUMN: Continuous Conversation Thread */}
        <section className="flex min-h-[420px] flex-col border-white/[0.07] min-[900px]:col-span-6 min-[900px]:min-h-0 min-[900px]:overflow-hidden min-[900px]:border-r">
          {streamError && (
            <div className="px-5 pt-3">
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

          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-5 sm:px-6">
            {renderThreadMessages()}
          </div>

          <div className="shrink-0 border-t border-white/[0.06] bg-[#09090B] px-4 py-3 sm:px-5">
            {renderComposer()}
          </div>
        </section>

        {/* RIGHT COLUMN: Collapsible Contact Dossier Artifact Panel */}
        <aside className="flex min-h-[420px] flex-col bg-[#0B0B0E]/60 min-[900px]:col-span-6 min-[900px]:min-h-0 min-[900px]:overflow-hidden">
          {/* Artifact Panel Header */}
          <div className="flex shrink-0 items-center justify-between border-b border-white/[0.07] px-6 py-3.5">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${artifactHeaderStatus.dotClass}`}
              />
              <span className="text-[12.5px] font-semibold text-zinc-100">
                Contact Profile
              </span>
              <span className="text-[11.5px] text-zinc-500">
                · {artifactHeaderStatus.label}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {activeDossier && (
                <button
                  type="button"
                  disabled={isBusy || !activeRefreshPrompt}
                  onClick={() =>
                    onSubmitPrompt(activeRefreshPrompt, { forceRefresh: true })
                  }
                  title="Re-run live lookup"
                  aria-label="Re-run live lookup"
                  className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/[0.08] bg-[#111114] text-zinc-400 transition-colors hover:border-white/[0.18] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RefreshIcon className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onCloseArtifact?.()}
                title="Close contact panel"
                aria-label="Close contact panel"
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/[0.08] bg-[#111114] text-zinc-400 transition-colors hover:border-white/[0.18] hover:text-white"
              >
                <XCloseIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Scrollable Editorial Contact Profile Body */}
          <div className="flex-1 min-h-0 space-y-6 overflow-y-auto px-6 py-6">
            {isStreaming && !activeDossier ? (
              <div className="space-y-6">
                <div className="space-y-1.5">
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-zinc-500">
                    FINDING CONTACT DETAILS
                  </p>
                  <h2 className="text-[22px] font-semibold tracking-tight text-white">
                    {activeTargetLabel}
                  </h2>
                </div>

                {/* Live Discovered Sources Strip */}
                <div className="space-y-2">
                  <p className="text-[11.5px] text-zinc-400">
                    {liveDiscoveredDomains.length > 0
                      ? `Sources found (${liveDiscoveredDomains.length})`
                      : "Searching live sources..."}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {liveDiscoveredDomains.length > 0 ? (
                      liveDiscoveredDomains.map((host) => (
                        <span
                          key={host}
                          className="fl-step-enter inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-[#13131A] px-2.5 py-1 text-[11.5px] text-zinc-200"
                        >
                          <SiteFavicon urlOrDomain={host} size={14} className="h-3.5 w-3.5" fallback="globe" />
                          <span>{host}</span>
                        </span>
                      ))
                    ) : (
                      livePlatformStrip.slice(0, 5).map((plat) => (
                        <span
                          key={plat.id}
                          className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#111115] px-2.5 py-1 text-[11.5px] text-zinc-400"
                        >
                          <TracePlatformIcon id={plat.id} className="h-3 w-3 shrink-0" />
                          <span>{plat.label}</span>
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className="fl-shimmer-sweep h-[76px] rounded-2xl border border-white/[0.06] bg-[#0F0F13]" />
                <div className="grid grid-cols-2 gap-3">
                  <div className="fl-shimmer-sweep h-20 rounded-xl border border-white/[0.06] bg-[#0F0F13]" />
                  <div className="fl-shimmer-sweep h-20 rounded-xl border border-white/[0.06] bg-[#0F0F13]" />
                </div>
              </div>
            ) : activeDossier ? (
              <>
                {dossierVerification.needsReview && (
                  <div
                    role="status"
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-[#141210] px-4 py-3 text-[12.5px] leading-relaxed text-amber-200"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="font-medium text-amber-100">
                        Low verification confidence for this dossier
                      </p>
                      <p className="text-amber-200/80">
                        Some details could not be tied cleanly to{" "}
                        {getDossierDisplayName(activeDossier)}. Run a strict lookup to confirm the exact person before reaching out.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy || !activeRefreshPrompt}
                      onClick={() =>
                        onSubmitPrompt(activeRefreshPrompt, { forceRefresh: true })
                      }
                      className="fl-sweep [--sweep-bg:#1F1F26] inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#111114] px-3 py-1.5 text-[11.5px] font-medium text-zinc-100 transition-colors hover:border-white/[0.26] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <RefreshIcon className="h-3 w-3" />
                      <span>Re-run strict lookup</span>
                    </button>
                  </div>
                )}

                {/* 1. Person Hero */}
                <div className="space-y-4">
                  <div className="flex items-start gap-4">
                    <div className="relative h-14 w-14 shrink-0">
                      <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border border-white/[0.1] bg-zinc-900 font-mono text-[18px] font-semibold text-zinc-200">
                        {getDossierAvatarUrl(activeDossier) ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={getDossierAvatarUrl(activeDossier) ?? ""}
                            alt=""
                            aria-hidden="true"
                            className="h-full w-full object-cover"
                            onError={(e) => {
                              const target = e.currentTarget;
                              target.style.display = "none";
                              const parent = target.parentElement;
                              if (parent) {
                                parent.textContent = getInitials(
                                  getDossierDisplayName(activeDossier)
                                );
                              }
                            }}
                          />
                        ) : (
                          getInitials(getDossierDisplayName(activeDossier))
                        )}
                      </div>
                      {activeEmployerDomain && (
                        <div id={`corner-badge-${activeDossier.id ?? activeDossier.cacheKey}`} className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-lg border border-white/[0.14] bg-[#16161C] shadow-md ring-2 ring-[#0B0B0E]">
                          <SiteFavicon
                            urlOrDomain={activeEmployerDomain ?? ""}
                            size={16}
                            className="h-4 w-4"
                            fallback="none"
                            onLoadStatus={(loaded) => {
                              if (!loaded) {
                                const el = document.getElementById(
                                  `corner-badge-${activeDossier.id ?? activeDossier.cacheKey}`
                                );
                                if (el) el.style.display = "none";
                              }
                            }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0">
                      <h2 className="text-[24px] font-semibold leading-tight tracking-[-0.025em] text-white">
                        {getDossierDisplayName(activeDossier)}
                      </h2>
                      {(activeDossier.headline ||
                        activeDossier.companyName) && (
                        <p className="mt-1 line-clamp-2 text-[14px] leading-snug text-zinc-300">
                          {activeDossier.headline &&
                          activeDossier.companyName &&
                          !activeDossier.headline
                            .toLowerCase()
                            .includes(activeDossier.companyName.toLowerCase())
                            ? `${activeDossier.headline} · ${activeDossier.companyName}`
                            : activeDossier.headline ||
                              activeDossier.companyName}
                        </p>
                      )}
                      {activeDossier.location && (
                        <p className="mt-0.5 text-[12px] text-zinc-500">
                          {activeDossier.location}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Inline Personal & Company Pills */}
                  {(profileLinks.length > 0 || activeEmployerDomain || activePortfolioDomain) && (
                    <div className="flex flex-wrap items-center gap-2">
                      {profileLinks.map((profile) => (
                        <a
                          key={profile.id}
                          href={profile.href}
                          target="_blank"
                          rel="noreferrer"
                          title={profile.href}
                          className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#111114] px-3 py-1 text-[12px] font-medium text-zinc-300 transition-colors hover:border-white/[0.18] hover:text-white"
                        >
                          {profile.id === "linkedin" ? (
                            <LinkedInIcon className="h-3 w-3" />
                          ) : profile.id === "fiverr" ? (
                            <FiverrIcon className="h-3.5 w-3.5" />
                          ) : profile.id === "upwork" ? (
                            <UpworkIcon className="h-3.5 w-3.5" />
                          ) : profile.id === "youtube" ? (
                            <YouTubeIcon className="h-3.5 w-3.5" />
                          ) : profile.id === "behance" ? (
                            <BehanceIcon className="h-3 w-3 text-zinc-200" />
                          ) : profile.id === "dribbble" ? (
                            <DribbbleIcon className="h-3 w-3 text-zinc-200" />
                          ) : profile.id === "tiktok" ? (
                            <TikTokIcon className="h-3 w-3 text-zinc-200" />
                          ) : profile.id === "podcast" ? (
                            <PodcastIcon className="h-3 w-3 text-zinc-200" />
                          ) : profile.id === "skool" ? (
                            <GlobeIcon className="h-3 w-3 text-zinc-200" />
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
                          ) : profile.id === "website" ? (
                            <SiteFavicon
                              urlOrDomain={profile.href}
                              size={14}
                              className="h-3.5 w-3.5"
                              fallback="globe"
                            />
                          ) : (
                            <GlobeIcon className="h-3 w-3 text-zinc-300" />
                          )}
                          <span>{profile.label}</span>
                        </a>
                      ))}

                      {profileLinks.length > 0 &&
                        (activeEmployerDomain || activePortfolioDomain) && (
                          <span
                            aria-hidden="true"
                            className="mx-0.5 h-3.5 w-px bg-white/[0.10]"
                          />
                        )}

                      {activeEmployerDomain && (
                        <a
                          href={`https://${activeEmployerDomain}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#111114] px-3 py-1 font-mono text-[11.5px] text-zinc-300 transition-colors hover:border-white/[0.18] hover:text-white"
                        >
                          <SiteFavicon
                            urlOrDomain={activeEmployerDomain}
                            className="h-3.5 w-3.5"
                            fallback="building"
                          />
                          <span>{activeEmployerDomain}</span>
                        </a>
                      )}

                      {!profileLinks.some((p) => p.id === "website") &&
                        activePortfolioDomain && (
                          <a
                            href={
                              activePortfolioDomain.startsWith("http")
                                ? activePortfolioDomain
                                : `https://${activePortfolioDomain}`
                            }
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#111114] px-3 py-1 font-mono text-[11.5px] text-zinc-300 transition-colors hover:border-white/[0.18] hover:text-white"
                          >
                            <SiteFavicon
                              urlOrDomain={activePortfolioDomain}
                              className="h-3.5 w-3.5"
                              fallback="globe"
                            />
                            <span>{normalizeHostUrl(activePortfolioDomain)}</span>
                          </a>
                        )}

                      {activeDossier.bookingUrl && (
                        <a
                          href={activeDossier.bookingUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-[#111114] px-3 py-1 text-[12px] font-medium text-zinc-200 transition-colors hover:border-[#10B981]/45 hover:text-white"
                        >
                          <CalendarBookIcon className="h-3 w-3 text-[#10B981]" />
                          <span>Book Call</span>
                        </a>
                      )}
                    </div>
                  )}

                  {/* Compact Focus & Tools strip (for freelancers/specialists/engineers) */}
                  {activeDossier.skillsOrTools &&
                    activeDossier.skillsOrTools.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="mr-1 font-mono text-[10px] uppercase tracking-[0.09em] text-zinc-500">
                          Focus & Tools
                        </span>
                        {activeDossier.skillsOrTools.slice(0, 4).map((skill) => (
                          <span
                            key={skill}
                            className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[11px] text-zinc-300"
                          >
                            {skill}
                          </span>
                        ))}
                      </div>
                    )}
                </div>

                {/* 2. Unmissable Primary Contact Bar */}
                <div className="rounded-2xl border border-white/[0.10] bg-[#111114] p-4">
                  {bestEmailAddress ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-zinc-500">
                              {getEmailRoleLabel(bestEmailAddress)}
                            </span>
                            {activeDossier.bestEmail && (
                              <EmailVerificationReadout
                                status={activeDossier.bestEmail.status}
                              />
                            )}
                          </div>
                          <p
                            title={bestEmailAddress}
                            className="mt-1 flex items-center gap-1.5 select-all truncate font-mono text-[14.5px] font-medium tracking-[-0.01em] text-white sm:text-[15.5px]"
                          >
                            <MailIcon
                              aria-hidden="true"
                              className={`h-[15px] w-[15px] shrink-0 ${
                                activeDossier.bestEmail?.status === "verified" ||
                                activeDossier.bestEmail?.status === "public"
                                  ? "text-emerald-400"
                                  : "text-zinc-400"
                              }`}
                            />
                            <span className="truncate">{bestEmailAddress}</span>
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              void copyText("best-email", bestEmailAddress)
                            }
                            className="fl-sweep [--sweep-bg:#FAFAFA] inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#16161B] px-3 py-1.5 text-[12px] font-medium text-zinc-100 transition-colors hover:text-[#09090B]"
                          >
                            {copiedKey === "best-email" ? (
                              <>
                                <CheckIcon className="h-3.5 w-3.5 text-[#10B981]" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <CopyIcon className="h-3.5 w-3.5" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>

                          <a
                            href={`mailto:${encodeURIComponent(
                              bestEmailAddress
                            )}`}
                            title="Open in mail client"
                            aria-label={`Open mail for ${bestEmailAddress}`}
                            className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-lg border border-white/[0.10] bg-[#16161B] text-zinc-300 transition-colors hover:border-white/[0.20] hover:text-white"
                          >
                            <MailIcon className="h-3.5 w-3.5" />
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
                              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/[0.08] px-2.5 py-1.5 text-[11.5px] font-medium text-zinc-400 hover:border-white/[0.16] hover:text-white"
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
                        <div className="mt-3 space-y-1.5 border-t border-white/[0.07] pt-3">
                          {secondaryEmails.map((candidate) => (
                            <div
                              key={candidate.email}
                              className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-white/[0.03]"
                            >
                              <div className="flex min-w-0 flex-wrap items-center gap-2">
                                <span className="truncate font-mono text-[12px] text-zinc-200">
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
                                className="shrink-0 cursor-pointer rounded px-2 py-0.5 text-[11px] text-zinc-400 hover:bg-white/[0.06] hover:text-white"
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
                    <p className="text-[13px] text-zinc-400">
                      {availableOutreachChannels.length > 0
                        ? `${
                            activeDossier.relationshipType === "freelancer" ||
                            activeDossier.relationshipType === "creator"
                              ? "No direct email published"
                              : "No direct mailbox confirmed yet"
                          } — reach out via ${availableOutreachChannels
                            .slice(0, 3)
                            .join(", ")} above.`
                        : "No verified email or direct profile links confirmed yet — paste their LinkedIn /in/ URL or website to deepen this lookup."}
                    </p>
                  )}

                  {activeDossier.phone && (
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
                      <div className="min-w-0">
                        <span className="font-mono text-[10px] font-medium uppercase tracking-[0.1em] text-zinc-500">
                          Public Phone
                        </span>
                        <p className="mt-0.5 font-mono text-[13px] text-zinc-200">
                          {activeDossier.phone}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void copyText("phone", activeDossier.phone!)
                        }
                        className="shrink-0 cursor-pointer rounded-md border border-white/[0.08] px-2.5 py-1 text-[11px] text-zinc-300 hover:border-white/[0.18] hover:text-white"
                      >
                        {copiedKey === "phone" ? "Copied" : "Copy"}
                      </button>
                    </div>
                  )}
                </div>

                {/* 3. Conversation Starters (channel-consistent!) */}
                {conversationStarters.length > 0 && (() => {
                  const primaryOutreachChannel:
                    | "cold_email"
                    | "linkedin_note"
                    | "x_dm" = activeDossier.bestEmail
                    ? "cold_email"
                    : activeDossier.socials.linkedin
                      ? "linkedin_note"
                      : activeDossier.socials.x
                        ? "x_dm"
                        : "cold_email";
                  const starterCtaLabel =
                    primaryOutreachChannel === "linkedin_note"
                      ? "Draft LinkedIn note"
                      : primaryOutreachChannel === "x_dm"
                        ? "Draft X DM"
                        : !activeDossier.bestEmail &&
                            (activeDossier.relationshipType === "freelancer" ||
                              activeDossier.relationshipType === "creator")
                          ? "Draft message"
                          : "Draft email";

                  return (
                    <div className="space-y-2.5">
                      <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-zinc-500">
                        Conversation Starters
                      </p>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        {conversationStarters.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            disabled={outreachBusy || isBusy}
                            onClick={() =>
                              void onDraftOutreach(
                                primaryOutreachChannel,
                                item.anglePrompt
                              )
                            }
                            className="group flex cursor-pointer flex-col justify-between gap-2.5 rounded-xl border border-white/[0.08] bg-[#111114] p-3.5 text-left transition-all hover:border-white/[0.18] hover:bg-[#141418] disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <div className="space-y-1.5">
                              {item.source && (
                                <span className="inline-flex items-center gap-1.5 text-[10.5px] font-medium text-zinc-400">
                                  <MediaSourceIcon
                                    source={item.source}
                                    url={item.url}
                                  />
                                  <span>{item.source}</span>
                                </span>
                              )}
                              <p className="text-[12.5px] leading-relaxed text-zinc-200 group-hover:text-white">
                                {item.text}
                              </p>
                            </div>
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500 group-hover:text-[#10B981]">
                              <span>{starterCtaLabel}</span>
                              <ArrowRightIcon className="h-3 w-3" />
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })()}

                {/* Tech Stack & OSS Signals */}
                {((scopedTechStack &&
                  (Boolean(scopedTechStack.emailProvider) ||
                    (scopedTechStack.tools?.length ?? 0) > 0)) ||
                  (activeDossier.osintSignals?.ossPackages?.length ?? 0) > 0) && (
                  <div className="space-y-2">
                    {scopedTechStack &&
                      (scopedTechStack.emailProvider ||
                        (scopedTechStack.tools?.length ?? 0) > 0) && (
                        <div className="space-y-1.5">
                          <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-zinc-500">
                            Tech Stack
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {scopedTechStack.emailProvider && (
                              <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[11px] font-mono text-zinc-300">
                                {scopedTechStack.emailProvider}
                                {scopedTechStack.dmarcPolicy && (
                                  <span className="text-zinc-500">
                                    · DMARC {scopedTechStack.dmarcPolicy}
                                  </span>
                                )}
                              </span>
                            )}
                            {scopedTechStack.tools.slice(0, 8).map((tool) => (
                              <span
                                key={tool}
                                className="rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[11px] font-mono text-zinc-300"
                              >
                                {tool}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    {activeDossier.osintSignals?.ossPackages &&
                      activeDossier.osintSignals.ossPackages.length > 0 && (
                        <div className="space-y-1.5">
                          <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-zinc-500">
                            Open Source
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {activeDossier.osintSignals.ossPackages
                              .slice(0, 4)
                              .map((pkg) => (
                                <a
                                  key={`${pkg.registry}:${pkg.name}`}
                                  href={pkg.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  title={pkg.description ?? pkg.name}
                                  className="inline-flex max-w-[220px] items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 font-mono text-[11px] text-zinc-300 transition-colors hover:border-white/[0.18] hover:text-white"
                                >
                                  <span className="truncate">
                                    {pkg.registry === "npm" ? "npm" : "PyPI"}/{pkg.name}
                                  </span>
                                </a>
                              ))}
                          </div>
                        </div>
                      )}
                  </div>
                )}

                {/* 4. Verified Sources */}
                {cleanSources.length > 0 && (
                  <div className="space-y-2">
                    <p className="font-mono text-[10.5px] uppercase tracking-[0.1em] text-zinc-500">
                      Sources
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {cleanSources.map((source) => (
                        <a
                          key={source.url}
                          href={source.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex max-w-[230px] items-center gap-1.5 rounded-full border border-white/[0.07] px-2.5 py-1 text-[11px] text-zinc-400 transition-colors hover:border-white/[0.16] hover:text-zinc-200"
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
            ) : null}
          </div>

          {/* Pinned Artifact Footer */}
          {activeDossier && (
            <div className="grid shrink-0 grid-cols-2 gap-2.5 border-t border-white/[0.07] bg-[#0B0B0E] px-6 py-3.5">
              {bestEmailAddress ? (
                <button
                  type="button"
                  disabled={outreachBusy || isBusy}
                  onClick={() => void onDraftOutreach("cold_email")}
                  className="fl-cta-emerald fl-sweep [--sweep-bg:#059669] inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-[12.5px] font-semibold text-[#04140D] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <MailIcon className="h-3.5 w-3.5" />
                  <span>{outreachBusy ? "Drafting..." : "Draft Cold Email"}</span>
                </button>
              ) : activeDossier.socials.linkedin ? (
                <button
                  type="button"
                  disabled={outreachBusy || isBusy}
                  onClick={() => void onDraftOutreach("linkedin_note")}
                  className="fl-cta-emerald fl-sweep [--sweep-bg:#059669] inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-[12.5px] font-semibold text-[#04140D] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <LinkedInIcon className="h-3.5 w-3.5" />
                  <span>
                    {outreachBusy ? "Drafting..." : "Draft LinkedIn Note"}
                  </span>
                </button>
              ) : activeDossier.socials.fiverr || activeDossier.socials.upwork ? (
                <button
                  type="button"
                  disabled={outreachBusy || isBusy}
                  onClick={() =>
                    void onDraftOutreach(
                      activeDossier.socials.linkedin ? "linkedin_note" : "x_dm"
                    )
                  }
                  className="fl-cta-emerald fl-sweep [--sweep-bg:#059669] inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-[12.5px] font-semibold text-[#04140D] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {activeDossier.socials.fiverr ? (
                    <FiverrIcon className="h-3.5 w-3.5" />
                  ) : (
                    <UpworkIcon className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {outreachBusy
                      ? "Drafting..."
                      : activeDossier.socials.fiverr
                        ? "Draft Fiverr Message"
                        : "Draft Upwork Message"}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={outreachBusy || isBusy}
                  onClick={() => void onDraftOutreach("cold_email")}
                  className="fl-sweep [--sweep-bg:#1F1F26] inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-white/[0.12] bg-[#141418] px-4 py-2 text-[12.5px] font-medium text-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <MailIcon className="h-3.5 w-3.5" />
                  <span>{outreachBusy ? "Drafting..." : "Draft Outreach"}</span>
                </button>
              )}

              <button
                type="button"
                disabled={isSaved || isSaving || !anchorUrl}
                onClick={() => void onSaveToPipeline(activeDossier)}
                className="fl-sweep [--sweep-bg:#1F1F26] inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/[0.10] bg-[#141418] px-3.5 py-2 text-[12.5px] font-medium text-zinc-200 transition-colors hover:border-white/[0.20] disabled:cursor-default disabled:opacity-75"
              >
                {isSaved ? (
                  <>
                    <CheckIcon className="h-3.5 w-3.5 text-[#10B981]" />
                    <span>Saved</span>
                  </>
                ) : (
                  <>
                    <BookmarkIcon className="h-3.5 w-3.5" />
                    <span>{isSaving ? "Saving..." : "Save to Pipeline"}</span>
                  </>
                )}
              </button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
