export type Platform = "reddit" | "x" | "linkedin" | "hn";

export type IntentType =
  | "Tool Request"
  | "Competitor Switch"
  | "Pain Point";

export type ReplyTone = "helpful_peer" | "founder_story" | "soft_mention";

export type PipelineStatus = "new" | "replied" | "won";

export interface SavedLead {
  id: string;
  scanId: string | null;
  leadId: string;
  platform: Platform;
  community: string;
  title: string;
  snippet: string | null;
  url: string;
  score: number;
  intentType: IntentType;
  status: PipelineStatus;
  lastReplyDraft: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReplySafetyCheck {
  id: "no_cliches" | "link_safe" | "length_fit" | "value_first";
  label: string;
  passed: boolean;
  detail: string;
}

export interface ReplyDraftResponse {
  draftId: string;
  leadId: string;
  tone: ReplyTone;
  platform: Platform;
  replyText: string;
  wordCount: number;
  charCount: number;
  safetyChecks: ReplySafetyCheck[];
  safetyPassed: boolean;
  provider: "gemini" | "openai" | "template";
  freeRepliesRemaining: number | null;
  isPro: boolean;
}

export interface ProductProfile {
  url: string;
  host: string;
  productName: string;
  oneLiner: string;
  category: string;
  competitors: string[];
  painKeywords: string[];
  queries: {
    reddit: string[];
    x: string[];
    linkedin: string[];
    hn: string[];
  };
}

export type ReplyProfileSummary = Pick<
  ProductProfile,
  "productName" | "host" | "oneLiner" | "category" | "competitors"
>;

export interface RawCandidatePost {
  id: string;
  platform: Platform;
  community: string;
  author: string | null;
  title: string;
  snippet: string;
  url: string;
  postedAt: string;
  postedTimestamp: number | null;
}

export interface ScoredLead extends RawCandidatePost {
  score: number;
  intentType: IntentType;
  matchReason: string;
}

export interface UnlockedPublicLead {
  id: string;
  platform: Platform;
  community: string;
  postedAt: string;
  score: number;
  intentType: IntentType;
  locked: false;
  author: string | null;
  title: string;
  snippet: string;
  url: string;
  matchReason: string;
}

export interface LockedPublicLead {
  id: string;
  platform: Platform;
  community: string;
  postedAt: string;
  score: number;
  intentType: IntentType;
  locked: true;
  author: null;
  title: null;
  snippet: null;
  url: null;
  matchReason: null;
  redactedTitleHint: string;
}

export type PublicLead = UnlockedPublicLead | LockedPublicLead;

export interface ScanResponse {
  scanId: string;
  scannedAt: string;
  durationMs: number;
  isPro: boolean;
  profile: Omit<ProductProfile, "queries">;
  sourcesUsed: {
    serper: boolean;
    hnAlgolia: boolean;
    llm: "gemini" | "openai" | "heuristic";
  };
  stats: {
    totalFound: number;
    unlockedCount: number;
    lockedCount: number;
    byPlatform: Record<Platform, number>;
  };
  leads: PublicLead[];
}
