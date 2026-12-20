import type { ResearchModelChoice } from "../radar/llm-models.ts";
import type { Platform } from "../radar/types.ts";

export type { ResearchModelChoice };

export type EmailVerificationStatus =
  | "verified"
  | "public"
  | "catch_all"
  | "pattern"
  | "invalid";

export type BestEmailSummaryStatus =
  | "verified"
  | "public"
  | "catch_all"
  | "pattern"
  | "not_found";

export interface ResearchLeadContext {
  platform?: Platform;
  author?: string | null;
  authorHeadline?: string | null;
  community?: string | null;
  title?: string | null;
  url?: string | null;
  companyHint?: string | null;
  extractedFullName?: string | null;
  derivedProfileUrl?: string | null;
}

export interface SelectedCandidateContext {
  fullName: string;
  companyName?: string | null;
  companyDomain?: string | null;
  headline?: string | null;
  profileUrl?: string | null;
}

export interface PrefetchedSerpHit {
  title: string;
  link: string;
  snippet: string;
}

export interface ResearchInput {
  prompt: string;
  leadContext?: ResearchLeadContext;
  selectedCandidate?: SelectedCandidateContext;
  prefetchedSerpHits?: PrefetchedSerpHit[];
  modelChoice?: ResearchModelChoice;
  forceRefresh?: boolean;
  companyWasInferred?: boolean;
}

export interface DiscoveredEmail {
  email: string;
  status: EmailVerificationStatus;
  source: string;
  sourceUrl?: string | null;
  contextText?: string | null;
  isGeneric: boolean;
}

export interface ResearchSourceCitation {
  title: string;
  url: string;
  kind: "linkedin" | "x" | "github" | "website" | "web" | "rdap";
}

export type RelationshipType =
  | "employee"
  | "founder"
  | "freelancer"
  | "creator"
  | "independent";

export interface LeadSocials {
  linkedin?: string | null;
  x?: string | null;
  github?: string | null;
  website?: string | null;
  reddit?: string | null;
  bluesky?: string | null;
  facebook?: string | null;
  instagram?: string | null;
  youtube?: string | null;
  tiktok?: string | null;
  fiverr?: string | null;
  upwork?: string | null;
  behance?: string | null;
  dribbble?: string | null;
  podcast?: string | null;
  skool?: string | null;
}

export interface CompanySocials {
  linkedin?: string | null;
  x?: string | null;
  instagram?: string | null;
  facebook?: string | null;
  website?: string | null;
}

export interface LeadDossier {
  id?: string;
  cacheKey: string;
  fullName: string | null;
  headline: string | null;
  companyName: string | null;
  companyDomain: string | null;
  location: string | null;
  bioSummary: string;
  relationshipType?: RelationshipType | null;
  alternateNames?: string[];
  skillsOrTools?: string[];
  avatarUrl?: string | null;
  techStack?: {
    domain: string;
    emailProvider: string | null;
    dmarcPolicy: string | null;
    tools: string[];
  } | null;
  osintSignals?: {
    gravatarMatched?: boolean;
    hnHandle?: string | null;
    hnKarma?: number | null;
    hnAbout?: string | null;
    ossPackages?: Array<{
      registry: "npm" | "pypi";
      name: string;
      description?: string;
      url: string;
    }>;
    llmsTxtSummary?: string | null;
  };
  emails: DiscoveredEmail[];
  bestEmail: DiscoveredEmail | null;
  phone?: string | null;
  whatsappUrl?: string | null;
  bookingUrl?: string | null;
  socials: LeadSocials;
  companySocials?: CompanySocials;
  recentSignals: Array<{ text: string; url?: string | null; source: string }>;
  outreachHooks: string[];
  sources: ResearchSourceCitation[];
  updatedAt: string;
}

export type ResearchTracePlatformId =
  | "google"
  | "linkedin"
  | "x"
  | "github"
  | "fiverr"
  | "upwork"
  | "youtube"
  | "instagram"
  | "facebook"
  | "tiktok"
  | "podcast"
  | "web"
  | "mail";

export interface ResearchTracePlatform {
  id: ResearchTracePlatformId;
  label: string;
  state: "scanning" | "found" | "checked" | "skipped";
  count?: number;
}

export interface ResearchTraceStep {
  id: string;
  label: string;
  status: "running" | "done" | "skipped";
  detail?: string;
  platforms?: ResearchTracePlatform[];
  discoveredDomains?: string[];
}

export interface OutreachDraftPayload {
  channel: "cold_email" | "linkedin_note" | "x_dm";
  subject?: string | null;
  body: string;
  wordCount: number;
  charCount: number;
  maxChars?: number;
}

export type ResearchMessageKind =
  | "clarification"
  | "chat"
  | "brief"
  | "draft"
  | "followup"
  | "not_found"
  | "candidates"
  | "error";

export interface ResearchErrorMeta {
  code?: string;
  retryPrompt: string;
  targetLabel?: string | null;
  reason: string;
}

export interface ResearchCandidateOption {
  id: string;
  fullName: string;
  headline?: string | null;
  companyName?: string | null;
  companyDomain?: string | null;
  location?: string | null;
  bioSnippet?: string | null;
  profileUrl?: string | null;
  platform?: "linkedin" | "x" | "github" | "website" | "directory";
  selectPrompt: string;
  displayPrompt?: string;
}

export interface ResearchMessageTrace {
  steps: ResearchTraceStep[];
  durationMs: number;
  sourceCount: number;
  found: boolean;
}

export interface ResearchChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  kind?: ResearchMessageKind;
  trace?: ResearchMessageTrace | null;
  steps?: ResearchTraceStep[];
  draft?: OutreachDraftPayload | null;
  artifactDossier?: LeadDossier | null;
  candidates?: ResearchCandidateOption[] | null;
  errorMeta?: ResearchErrorMeta | null;
  modelUsedLabel?: string | null;
  createdAt: string;
}

export interface DossierHistoryRecord {
  id: string;
  cacheKey: string;
  inputQuery: string;
  fullName: string | null;
  headline: string | null;
  companyName: string | null;
  companyDomain: string | null;
  location: string | null;
  summary: string | null;
  bestEmail: string | null;
  bestEmailStatus: BestEmailSummaryStatus;
  dossier: LeadDossier;
  messages: ResearchChatMessage[];
  createdAt: string;
  updatedAt: string;
}

export type ResearchAgentStreamEvent =
  | { type: "mode"; mode: "chat" | "research"; targetLabel?: string }
  | { type: "step"; step: ResearchTraceStep }
  | { type: "dossier"; dossier: LeadDossier }
  | { type: "message"; message: ResearchChatMessage }
  | { type: "done"; dossierId: string | null; cached: boolean }
  | {
      type: "error";
      error: string;
      message?: string;
      code?: string;
      retryable?: boolean;
    };
