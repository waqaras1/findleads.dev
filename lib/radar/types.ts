export const ALL_PLATFORMS = [
  "reddit",
  "x",
  "linkedin",
  "hn",
  "bluesky",
  "github",
  "indiehackers",
  "stackoverflow",
] as const;

export type Platform = (typeof ALL_PLATFORMS)[number];

export function isPlatform(value: unknown): value is Platform {
  return (
    typeof value === "string" &&
    (ALL_PLATFORMS as readonly string[]).includes(value)
  );
}

export const PLATFORM_DISPLAY_NAMES: Record<Platform, string> = {
  reddit: "Reddit",
  x: "X",
  linkedin: "LinkedIn",
  hn: "Hacker News",
  bluesky: "Bluesky",
  github: "GitHub",
  indiehackers: "Indie Hackers",
  stackoverflow: "Stack Overflow",
};

export const PLATFORM_SHORT_NAMES: Record<Platform, string> = {
  reddit: "Reddit",
  x: "X",
  linkedin: "LinkedIn",
  hn: "HN",
  bluesky: "Bluesky",
  github: "GitHub",
  indiehackers: "IH",
  stackoverflow: "SO",
};

export type IntentType =
  | "Tool Request"
  | "Competitor Switch"
  | "Pain Point";

export type BuyerStage = "Evaluating Now" | "Comparing Options" | "Exploring";

export type TimeWindow = "7d" | "30d" | "evergreen";

export type ReplyTone =
  | "helpful_peer"
  | "founder_story"
  | "soft_mention"
  | "ai_citation";

export interface MarketPainCluster {
  id: string;
  label: string;
  count: number;
  leadIds: string[];
}

export interface MarketBrief {
  topPains: MarketPainCluster[];
  switchingCatalyst: string;
  topCommunity: string;
}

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
  notes?: string | null;
  mentionedProduct?: boolean;
  contactEmail?: string | null;
  researchDossierId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BrandVoiceProfile {
  persona: string;
  proofPoints: string[];
  avoidPhrases: string[];
}

export interface MonitorRecord {
  id: string;
  userId: string;
  mode: "url" | "competitor";
  target: string;
  host: string;
  productName: string;
  platforms: Platform[];
  customCompetitors: string[];
  excludeKeywords: string[];
  timeWindow: TimeWindow;
  minScore: number;
  active: boolean;
  lastRunAt: string | null;
  lastScanId: string | null;
  seenUrls: string[];
  createdAt: string;
  updatedAt: string;
}

export interface MonitorHitRecord {
  id: string;
  monitorId: string;
  userId: string;
  scanId: string | null;
  platform: Platform;
  community: string;
  title: string;
  snippet: string;
  url: string;
  normalizedUrl: string;
  score: number;
  intentType: IntentType;
  buyerStage?: BuyerStage | null;
  ranksOnGoogle: boolean;
  geoCandidate: boolean;
  supportingQuote?: string | null;
  replyAngle?: string | null;
  isRead: boolean;
  discoveredAt: string;
}

export interface MonitorRunSummary {
  monitorId: string;
  scannedTotal: number;
  newHitsCount: number;
  webhookDelivered: boolean;
  emailDelivered: boolean;
  scanId: string;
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
  threadContextUsed: boolean;
  threadReplyCount?: number | null;
  includeLink: boolean;
  valueOnly?: boolean;
  customAngleApplied: string | null;
  freeRepliesRemaining: number | null;
  isPro: boolean;
}

export interface ProductProfile {
  url: string;
  host: string;
  productName: string;
  oneLiner: string;
  category: string;
  isTechnical: boolean;
  scanMode: "url" | "competitor";
  competitors: string[];
  painKeywords: string[];
  targetIcp?: string | null;
  pricingSignal?: string | null;
  differentiators?: string[];
  pagesAnalyzed?: string[];
  queries: {
    reddit: string[];
    x: string[];
    linkedin: string[];
    hn: string[];
    bluesky: string[];
    github: string[];
    indiehackers: string[];
    stackoverflow: string[];
  };
}

export type ReplyProfileSummary = Pick<
  ProductProfile,
  | "productName"
  | "host"
  | "oneLiner"
  | "category"
  | "competitors"
  | "pricingSignal"
  | "differentiators"
  | "targetIcp"
>;

export interface RawCandidatePost {
  id: string;
  platform: Platform;
  community: string;
  author: string | null;
  authorHeadline?: string | null;
  authorFollowers?: number | null;
  engagementCount?: number | null;
  title: string;
  snippet: string;
  url: string;
  postedAt: string;
  postedTimestamp: number | null;
  serperPosition?: number | null;
  ranksOnGoogle: boolean;
  fullBodyPreview?: string | null;
}

export interface ScoredLead extends RawCandidatePost {
  score: number;
  fitScore: number;
  urgencyScore: number;
  intentType: IntentType;
  buyerStage?: BuyerStage;
  matchReason: string;
  replyAngle?: string | null;
  supportingQuote: string | null;
  geoCandidate?: boolean;
  geoReason?: string | null;
  isNew?: boolean;
}

export interface UnlockedPublicLead {
  id: string;
  platform: Platform;
  community: string;
  postedAt: string;
  postedTimestamp?: number | null;
  score: number;
  fitScore: number;
  urgencyScore: number;
  ranksOnGoogle: boolean;
  intentType: IntentType;
  buyerStage?: BuyerStage;
  isNew?: boolean;
  locked: false;
  author: string | null;
  authorHeadline?: string | null;
  authorFollowers?: number | null;
  engagementCount?: number | null;
  title: string;
  snippet: string;
  url: string;
  matchReason: string;
  replyAngle?: string | null;
  supportingQuote: string | null;
  geoCandidate?: boolean;
  geoReason?: string | null;
}

export interface LockedPublicLead {
  id: string;
  platform: Platform;
  community: string;
  postedAt: string;
  postedTimestamp?: number | null;
  score: number;
  ranksOnGoogle: boolean;
  intentType: IntentType;
  buyerStage?: BuyerStage;
  isNew?: boolean;
  locked: true;
  author: null;
  authorHeadline?: null;
  authorFollowers?: null;
  engagementCount?: null;
  title: null;
  snippet: null;
  url: null;
  matchReason: null;
  replyAngle?: null;
  supportingQuote: null;
  geoCandidate?: boolean;
  geoReason?: null;
  redactedTitleHint: string;
}

export type PublicLead = UnlockedPublicLead | LockedPublicLead;

export interface ScanSourcesUsed {
  serper: boolean;
  nativeReddit?: boolean;
  nativeX?: boolean;
  nativeLinkedIn?: boolean;
  hnAlgolia: boolean;
  stackExchange: boolean;
  jinaFallback: boolean;
  exaNeural?: boolean;
  voyageRerank?: boolean;
  llm: "gemini" | "openai" | "heuristic";
}

export interface ScanResponse {
  scanId: string;
  scannedAt: string;
  durationMs: number;
  isPro: boolean;
  timeWindow?: TimeWindow;
  excludeKeywords?: string[];
  marketBrief?: MarketBrief | null;
  profile: Omit<ProductProfile, "queries">;
  sourcesUsed: ScanSourcesUsed;
  stats: {
    totalFound: number;
    unlockedCount: number;
    lockedCount: number;
    newSinceLastScanCount?: number;
    byPlatform: Record<Platform, number>;
  };
  leads: PublicLead[];
}

export type ScanStreamEvent =
  | {
      type: "stage";
      stage: "reading" | "profiling" | "searching" | "scoring";
      message: string;
    }
  | {
      type: "product_understood";
      profile: Omit<ProductProfile, "queries">;
      jinaFallback: boolean;
    }
  | {
      type: "platform_done";
      platform: Platform;
      count: number;
    }
  | {
      type: "complete";
      data: ScanResponse;
    }
  | {
      type: "error";
      error: string;
    };
