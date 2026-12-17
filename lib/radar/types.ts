export type Platform = "reddit" | "x" | "linkedin" | "hn";

export type IntentType =
  | "Tool Request"
  | "Competitor Switch"
  | "Pain Point";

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
