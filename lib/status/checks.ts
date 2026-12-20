import {
  fetchBlueskyAuthenticated,
  isBlueskyAuthConfigured,
} from "../radar/bluesky-auth.ts";

export type ServiceStatus =
  | "operational"
  | "configured"
  | "degraded"
  | "down"
  | "unconfigured";

export type ServiceCategory =
  | "Core Infrastructure"
  | "Frontier AI Models"
  | "Search & Email Spine"
  | "Community Connectors";

export interface StatusServiceEntry {
  id: string;
  name: string;
  category: ServiceCategory;
  role: string;
  tier: "free" | "metered";
  status: ServiceStatus;
  latencyMs: number | null;
  detail: string;
  checkedAt: string;
}

export interface StatusSummary {
  operational: number;
  configured: number;
  degraded: number;
  down: number;
  unconfigured: number;
}

export interface StatusProbeResult {
  overall: "operational" | "degraded" | "down";
  checkedAt: string;
  summary: StatusSummary;
  services: StatusServiceEntry[];
}

type ProbeMode = "standard" | "deep";

const PROBE_TIMEOUT_MS = 4500;
const DEEP_CACHE_TTL_MS = 30_000;

const globalForStatusChecks = globalThis as typeof globalThis & {
  __flDeepProbeCache?: Map<string, { at: number; entry: StatusServiceEntry }>;
};

function getDeepCache(): Map<string, { at: number; entry: StatusServiceEntry }> {
  if (!globalForStatusChecks.__flDeepProbeCache) {
    globalForStatusChecks.__flDeepProbeCache = new Map();
  }
  return globalForStatusChecks.__flDeepProbeCache;
}

function nowIso(): string {
  return new Date().toISOString();
}

function baseEntry(
  id: string,
  name: string,
  category: ServiceCategory,
  role: string,
  tier: "free" | "metered"
): Omit<StatusServiceEntry, "status" | "latencyMs" | "detail" | "checkedAt"> {
  return { id, name, category, role, tier };
}

async function timedFetch(
  url: string,
  init?: RequestInit
): Promise<{ ok: boolean; status: number; ms: number; json: unknown; text: string }> {
  const started = Date.now();
  try {
    const res = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      cache: "no-store",
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, ms: Date.now() - started, json, text };
  } catch {
    return { ok: false, status: 0, ms: Date.now() - started, json: null, text: "" };
  }
}

export function mapHttpFailure(
  status: number,
  serviceLabel: string
): { status: ServiceStatus; detail: string } {
  if (status === 401 || status === 403) {
    return { status: "down", detail: "Invalid API key" };
  }
  if (status === 402) {
    return { status: "down", detail: "Out of credits" };
  }
  if (status === 410) {
    return { status: "down", detail: "Discontinued (HTTP 410)" };
  }
  if (status === 429) {
    return { status: "degraded", detail: "Rate limited" };
  }
  if (status === 0) {
    return { status: "down", detail: `${serviceLabel} unreachable` };
  }
  if (status >= 500) {
    return { status: "down", detail: `Upstream ${status}` };
  }
  return { status: "degraded", detail: `HTTP ${status}` };
}

function unconfiguredEntry(
  base: Omit<StatusServiceEntry, "status" | "latencyMs" | "detail" | "checkedAt">,
  detail = "Key not configured"
): StatusServiceEntry {
  return { ...base, status: "unconfigured", latencyMs: null, detail, checkedAt: nowIso() };
}

function configuredOnlyEntry(
  base: Omit<StatusServiceEntry, "status" | "latencyMs" | "detail" | "checkedAt">,
  detail = "Key configured"
): StatusServiceEntry {
  return { ...base, status: "configured", latencyMs: null, detail, checkedAt: nowIso() };
}

async function probeSupabase(): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "supabase",
    "Supabase",
    "Core Infrastructure",
    "Auth & Postgres database",
    "free"
  );
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return unconfiguredEntry(base, "Supabase env not configured");
  const res = await timedFetch(`${url.replace(/\/+$/, "")}/rest/v1/?apikey=${encodeURIComponent(key)}`, {
    method: "GET",
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      Accept: "application/json",
    },
  });
  if (res.ok || res.status === 404 || res.status === 400) {
    // A 400/404 from REST root still proves the project is reachable and the key passed gateway auth.
    if (res.status === 401 || res.status === 403) {
      const fail = mapHttpFailure(res.status, "Supabase");
      return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
    }
    return {
      ...base,
      status: "operational",
      latencyMs: res.ms,
      detail: "Database reachable",
      checkedAt: nowIso(),
    };
  }
  const fail = mapHttpFailure(res.status, "Supabase");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeStripe(): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "stripe",
    "Stripe",
    "Core Infrastructure",
    "Subscriptions & billing",
    "free"
  );
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) return unconfiguredEntry(base);
  const mode = key.startsWith("sk_live") ? "Live mode" : "Test mode";
  const res = await timedFetch("https://api.stripe.com/v1/balance", {
    method: "GET",
    headers: { Authorization: `Bearer ${key}` },
  });
  if (res.ok) {
    return { ...base, status: "operational", latencyMs: res.ms, detail: mode, checkedAt: nowIso() };
  }
  const fail = mapHttpFailure(res.status, "Stripe");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeResend(): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "resend",
    "Resend",
    "Core Infrastructure",
    "Transactional alert emails",
    "free"
  );
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) return unconfiguredEntry(base);
  const res = await timedFetch("https://api.resend.com/domains", {
    method: "GET",
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
  });
  if (res.ok) {
    const payload = res.json as { data?: Array<{ status?: string }> } | null;
    const domains = Array.isArray(payload?.data) ? payload.data : [];
    const verified = domains.filter((d) => d.status === "verified").length;
    return {
      ...base,
      status: "operational",
      latencyMs: res.ms,
      detail: `${verified}/${domains.length} domain verified`,
      checkedAt: nowIso(),
    };
  }
  const fail = mapHttpFailure(res.status, "Resend");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probePosthog(): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "posthog",
    "PostHog",
    "Core Infrastructure",
    "Product analytics",
    "free"
  );
  const key = process.env.NEXT_PUBLIC_POSTHOG_KEY?.trim();
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || "https://us.i.posthog.com";
  if (!key) return unconfiguredEntry(base, "PostHog key not configured");
  const res = await timedFetch(host.replace(/\/+$/, ""), { method: "GET" });
  if (res.status > 0 && res.status < 500) {
    return {
      ...base,
      status: "operational",
      latencyMs: res.ms,
      detail: "Host reachable",
      checkedAt: nowIso(),
    };
  }
  const fail = mapHttpFailure(res.status, "PostHog");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeGemini(): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "gemini",
    "Google Gemini",
    "Frontier AI Models",
    "Fast scans & grounding",
    "free"
  );
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return unconfiguredEntry(base);
  const res = await timedFetch(
    `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1&key=${encodeURIComponent(key)}`,
    { method: "GET", headers: { Accept: "application/json" } }
  );
  if (res.ok) {
    return { ...base, status: "operational", latencyMs: res.ms, detail: "Models API ready", checkedAt: nowIso() };
  }
  const fail = mapHttpFailure(res.status, "Gemini");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeAnthropic(): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "anthropic",
    "Anthropic (Opus 5.5)",
    "Frontier AI Models",
    "Deep research synthesis",
    "free"
  );
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) return unconfiguredEntry(base);
  const res = await timedFetch("https://api.anthropic.com/v1/models?limit=1", {
    method: "GET",
    headers: {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
      Accept: "application/json",
    },
  });
  if (res.ok) {
    return { ...base, status: "operational", latencyMs: res.ms, detail: "Models API ready", checkedAt: nowIso() };
  }
  const fail = mapHttpFailure(res.status, "Anthropic");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeOpenai(): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "openai",
    "OpenAI (GPT-6.2)",
    "Frontier AI Models",
    "Reply drafting fallback",
    "free"
  );
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return unconfiguredEntry(base);
  const res = await timedFetch("https://api.openai.com/v1/models", {
    method: "GET",
    headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
  });
  if (res.ok) {
    return { ...base, status: "operational", latencyMs: res.ms, detail: "Models API ready", checkedAt: nowIso() };
  }
  const fail = mapHttpFailure(res.status, "OpenAI");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeVoyage(deep: boolean): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "voyage",
    "Voyage Reranker",
    "Frontier AI Models",
    "Semantic result ranking",
    "metered"
  );
  const key = process.env.VOYAGE_API_KEY?.trim();
  if (!key) return unconfiguredEntry(base);
  if (!deep) return configuredOnlyEntry(base);
  const override = process.env.VOYAGE_API_BASE_URL?.trim();
  const endpoint = override
    ? `${override.replace(/\/+$/, "").replace(/\/rerank$/, "")}/rerank`
    : key.startsWith("al-")
      ? "https://ai.mongodb.com/v1/rerank"
      : "https://api.voyageai.com/v1/rerank";
  const model = process.env.VOYAGE_RERANK_MODEL?.trim() || "rerank-3-lite";
  const res = await timedFetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ model, query: "status probe", documents: ["probe"], top_k: 1 }),
  });
  if (res.ok) {
    return { ...base, status: "operational", latencyMs: res.ms, detail: "Rerank API ready", checkedAt: nowIso() };
  }
  const fail = mapHttpFailure(res.status, "Voyage");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeSerper(deep: boolean): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "serper",
    "Serper",
    "Search & Email Spine",
    "Google search results",
    "metered"
  );
  const key = process.env.SERPER_API_KEY?.trim();
  if (!key) return unconfiguredEntry(base);
  if (!deep) return configuredOnlyEntry(base);
  const res = await timedFetch("https://google.serper.dev/search", {
    method: "POST",
    headers: { "X-API-KEY": key, "Content-Type": "application/json" },
    body: JSON.stringify({ q: "status probe", num: 1 }),
  });
  if (res.ok) return { ...base, status: "operational", latencyMs: res.ms, detail: "Search API ready", checkedAt: nowIso() };
  const fail = mapHttpFailure(res.status, "Serper");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeExa(deep: boolean): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "exa",
    "Exa",
    "Search & Email Spine",
    "Neural, people & company search",
    "metered"
  );
  const key = process.env.EXA_API_KEY?.trim();
  if (!key) return unconfiguredEntry(base);
  if (!deep) return configuredOnlyEntry(base);
  const res = await timedFetch("https://api.exa.ai/search", {
    method: "POST",
    headers: { "x-api-key": key, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: "status probe", numResults: 1 }),
  });
  if (res.ok) return { ...base, status: "operational", latencyMs: res.ms, detail: "Search API ready", checkedAt: nowIso() };
  const fail = mapHttpFailure(res.status, "Exa");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeMailsSo(deep: boolean): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "mailsso",
    "mails.so",
    "Search & Email Spine",
    "Live mailbox verification",
    "metered"
  );
  const key = process.env.MAILS_SO_API_KEY?.trim();
  if (!key) return unconfiguredEntry(base);
  if (!deep) return configuredOnlyEntry(base);
  const res = await timedFetch(
    "https://api.mails.so/v1/validate?email=status.probe%40example.com",
    { method: "GET", headers: { "x-mails-api-key": key, Accept: "application/json" } }
  );
  if (res.ok) return { ...base, status: "operational", latencyMs: res.ms, detail: "Validation API ready", checkedAt: nowIso() };
  const fail = mapHttpFailure(res.status, "mails.so");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeApify(deep: boolean): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "apify",
    "Apify",
    "Search & Email Spine",
    "Batched real-time email verification",
    "metered"
  );
  const token = (process.env.APIFY_API_TOKEN || process.env.APIFY_TOKEN)?.trim();
  if (!token) return unconfiguredEntry(base);
  if (!deep) {
    const res = await timedFetch("https://api.apify.com/v2/users/me", {
      method: "GET",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    if (res.ok) {
      const payload = res.json as {
        data?: {
          username?: string;
          plan?: { name?: string } | string;
        };
      } | null;
      const plan =
        typeof payload?.data?.plan === "string"
          ? payload.data.plan
          : payload?.data?.plan?.name ?? null;
      return {
        ...base,
        status: "operational",
        latencyMs: res.ms,
        detail: plan ? `Token valid · ${plan}` : "Token valid",
        checkedAt: nowIso(),
      };
    }
    const fail = mapHttpFailure(res.status, "Apify");
    return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
  }
  const res = await timedFetch(
    "https://api.apify.com/v2/acts/account56~email-verifier",
    {
      method: "GET",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    }
  );
  if (res.ok) {
    return {
      ...base,
      status: "operational",
      latencyMs: res.ms,
      detail: "Email verifier actor ready",
      checkedAt: nowIso(),
    };
  }
  const fail = mapHttpFailure(res.status, "Apify");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeJina(deep: boolean): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "jina",
    "Jina Reader",
    "Search & Email Spine",
    "SPA reader & reranker fallback",
    "metered"
  );
  const key = process.env.JINA_API_KEY?.trim();
  if (!key) return unconfiguredEntry(base);
  if (!deep) return configuredOnlyEntry(base);
  const res = await timedFetch("https://r.jina.ai/https://example.com", {
    method: "GET",
    headers: { Authorization: `Bearer ${key}`, Accept: "text/plain" },
  });
  if (res.ok) return { ...base, status: "operational", latencyMs: res.ms, detail: "Reader API ready", checkedAt: nowIso() };
  const fail = mapHttpFailure(res.status, "Jina");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeTavily(deep: boolean): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "tavily",
    "Tavily",
    "Search & Email Spine",
    "JS extract fallback (Radar + Research)",
    "metered"
  );
  const key = process.env.TAVILY_API_KEY?.trim();
  if (!key) return unconfiguredEntry(base);
  if (!deep) return configuredOnlyEntry(base);
  const res = await timedFetch("https://api.tavily.com/extract", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ urls: ["https://example.com"], extract_depth: "basic", format: "markdown" }),
  });
  if (res.ok) return { ...base, status: "operational", latencyMs: res.ms, detail: "Extract API ready", checkedAt: nowIso() };
  const fail = mapHttpFailure(res.status, "Tavily");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeHackerNews(): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "hackernews",
    "Hacker News",
    "Community Connectors",
    "Algolia search feed",
    "free"
  );
  const res = await timedFetch(
    "https://hn.algolia.com/api/v1/search?query=saas&hitsPerPage=1",
    { method: "GET", headers: { Accept: "application/json" } }
  );
  if (res.ok) return { ...base, status: "operational", latencyMs: res.ms, detail: "Feed reachable", checkedAt: nowIso() };
  const fail = mapHttpFailure(res.status, "Hacker News");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeBluesky(): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "bluesky",
    "Bluesky",
    "Community Connectors",
    "Public post search",
    "free"
  );
  if (isBlueskyAuthConfigured()) {
    const started = Date.now();
    try {
      const response = await fetchBlueskyAuthenticated(
        "app.bsky.feed.searchPosts?q=saas&limit=1",
        4500
      );
      const latencyMs = Date.now() - started;
      if (!response) {
        return {
          ...base,
          status: "down",
          latencyMs,
          detail: "Bluesky unreachable",
          checkedAt: nowIso(),
        };
      }
      if (response.ok) {
        return {
          ...base,
          status: "operational",
          latencyMs,
          detail: "Native search active",
          checkedAt: nowIso(),
        };
      }
      if (response.status === 401 || response.status === 403) {
        return {
          ...base,
          status: "down",
          latencyMs,
          detail: "Invalid App Password",
          checkedAt: nowIso(),
        };
      }
      const fail = mapHttpFailure(response.status, "Bluesky");
      return { ...base, ...fail, latencyMs, checkedAt: nowIso() };
    } catch {
      return {
        ...base,
        status: "down",
        latencyMs: Date.now() - started,
        detail: "Bluesky unreachable",
        checkedAt: nowIso(),
      };
    }
  }

  const res = await timedFetch(
    "https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=bsky.app",
    { method: "GET", headers: { Accept: "application/json" } }
  );
  if (res.ok) {
    return {
      ...base,
      status: "degraded",
      latencyMs: res.ms,
      detail: "Public threads OK · Add BLUESKY_APP_PASSWORD for native search",
      checkedAt: nowIso(),
    };
  }
  const fail = mapHttpFailure(res.status, "Bluesky");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeGravatar(): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "gravatar",
    "Gravatar",
    "Community Connectors",
    "Profile avatar & social verification",
    "free"
  );
  const key = process.env.GRAVATAR_API_KEY?.trim();
  const res = await timedFetch(
    "https://api.gravatar.com/v3/profiles/0000000000000000000000000000000000000000000000000000000000000000",
    {
      method: "GET",
      headers: {
        Accept: "application/json",
        ...(key ? { Authorization: `Bearer ${key}` } : {}),
      },
    }
  );
  const tierDetail = key ? "Keyed · 1,000/hr" : "Public · 100/hr";
  if (res.ok || res.status === 404) {
    return {
      ...base,
      status: "operational",
      latencyMs: res.ms,
      detail: tierDetail,
      checkedAt: nowIso(),
    };
  }
  if (res.status === 401 || res.status === 403) {
    return {
      ...base,
      status: "down",
      latencyMs: res.ms,
      detail: key ? "Invalid API key" : "API rejected",
      checkedAt: nowIso(),
    };
  }
  if (res.status === 429) {
    return {
      ...base,
      status: "degraded",
      latencyMs: res.ms,
      detail: `${tierDetail} · rate limited`,
      checkedAt: nowIso(),
    };
  }
  const fail = mapHttpFailure(res.status, "Gravatar");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeGithub(): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "github",
    "GitHub",
    "Community Connectors",
    "Repo & profile search",
    "free"
  );
  const token = process.env.GITHUB_TOKEN?.trim();
  const res = await timedFetch("https://api.github.com/rate_limit", {
    method: "GET",
    headers: {
      Accept: "application/vnd.github+json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (res.ok) {
    const payload = res.json as {
      resources?: { core?: { remaining?: number; limit?: number } };
    } | null;
    const core = payload?.resources?.core;
    const remaining = core?.remaining ?? "?";
    const limit = core?.limit ?? "?";
    return {
      ...base,
      status: "operational",
      latencyMs: res.ms,
      detail: `${remaining}/${limit} ${token ? "token active" : "unauthenticated"}`,
      checkedAt: nowIso(),
    };
  }
  const fail = mapHttpFailure(res.status, "GitHub");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeStackOverflow(): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "stackoverflow",
    "Stack Overflow",
    "Community Connectors",
    "Technical Q&A search",
    "free"
  );
  const key = process.env.STACKEXCHANGE_API_KEY?.trim();
  const res = await timedFetch(
    `https://api.stackexchange.com/2.3/info?site=stackoverflow${key ? `&key=${encodeURIComponent(key)}` : ""}`,
    { method: "GET", headers: { Accept: "application/json" } }
  );
  if (res.ok) {
    const payload = res.json as { quota_remaining?: number } | null;
    const quota = payload?.quota_remaining;
    return {
      ...base,
      status: "operational",
      latencyMs: res.ms,
      detail: `${quota ?? "?"} quota left${key ? " · key active" : ""}`,
      checkedAt: nowIso(),
    };
  }
  const fail = mapHttpFailure(res.status, "Stack Overflow");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

async function probeScrapeCreators(deep: boolean): Promise<StatusServiceEntry> {
  const base = baseEntry(
    "scrapecreators",
    "ScrapeCreators",
    "Community Connectors",
    "Reddit, LinkedIn & X posts",
    "metered"
  );
  const key = process.env.SCRAPECREATORS_API_KEY?.trim();
  if (!key) return unconfiguredEntry(base);
  if (!deep) return configuredOnlyEntry(base);
  const res = await timedFetch(
    "https://api.scrapecreators.com/v1/reddit/search?query=saas&filter=posts&sort=relevance&timeframe=week&trim=true",
    { method: "GET", headers: { "x-api-key": key, Accept: "application/json" } }
  );
  if (res.ok) return { ...base, status: "operational", latencyMs: res.ms, detail: "Thread API ready", checkedAt: nowIso() };
  const fail = mapHttpFailure(res.status, "ScrapeCreators");
  return { ...base, ...fail, latencyMs: res.ms, checkedAt: nowIso() };
}

const SERVICE_IDS = [
  "supabase",
  "stripe",
  "resend",
  "posthog",
  "gemini",
  "anthropic",
  "openai",
  "voyage",
  "serper",
  "exa",
  "mailsso",
  "apify",
  "jina",
  "tavily",
  "hackernews",
  "bluesky",
  "gravatar",
  "github",
  "stackoverflow",
  "scrapecreators",
] as const;

export function getStatusServiceIds(): string[] {
  return [...SERVICE_IDS];
}

async function runProbe(id: string, mode: ProbeMode): Promise<StatusServiceEntry> {
  const deep = mode === "deep";
  const runner = (): Promise<StatusServiceEntry> => {
    switch (id) {
      case "supabase":
        return probeSupabase();
      case "stripe":
        return probeStripe();
      case "resend":
        return probeResend();
      case "posthog":
        return probePosthog();
      case "gemini":
        return probeGemini();
      case "anthropic":
        return probeAnthropic();
      case "openai":
        return probeOpenai();
      case "voyage":
        return probeVoyage(deep);
      case "serper":
        return probeSerper(deep);
      case "exa":
        return probeExa(deep);
      case "mailsso":
        return probeMailsSo(deep);
      case "apify":
        return probeApify(deep);
      case "jina":
        return probeJina(deep);
      case "tavily":
        return probeTavily(deep);
      case "hackernews":
        return probeHackerNews();
      case "bluesky":
        return probeBluesky();
      case "gravatar":
        return probeGravatar();
      case "github":
        return probeGithub();
      case "stackoverflow":
        return probeStackOverflow();
      case "scrapecreators":
        return probeScrapeCreators(deep);
      default:
        return Promise.resolve(
          unconfiguredEntry(
            baseEntry(id, id, "Core Infrastructure", "Unknown service", "free"),
            "Unknown service"
          )
        );
    }
  };

  if (mode === "deep") {
    const cache = getDeepCache();
    const cached = cache.get(id);
    if (cached && Date.now() - cached.at < DEEP_CACHE_TTL_MS) {
      return cached.entry;
    }
    const entry = await runner();
    cache.set(id, { at: Date.now(), entry });
    return entry;
  }

  return runner();
}

export function computeOverallStatus(
  services: Array<Pick<StatusServiceEntry, "status">>
): "operational" | "degraded" | "down" {
  if (services.some((s) => s.status === "down")) return "down";
  if (services.some((s) => s.status === "degraded")) return "degraded";
  return "operational";
}

export function summarizeServices(
  services: Array<Pick<StatusServiceEntry, "status">>
): StatusSummary {
  const summary: StatusSummary = {
    operational: 0,
    configured: 0,
    degraded: 0,
    down: 0,
    unconfigured: 0,
  };
  for (const service of services) {
    summary[service.status] += 1;
  }
  return summary;
}

export function aggregateStatusResult(
  services: StatusServiceEntry[],
  checkedAt = nowIso()
): StatusProbeResult {
  return {
    overall: computeOverallStatus(services),
    checkedAt,
    summary: summarizeServices(services),
    services,
  };
}

export async function probeStatusServices(options?: {
  mode?: ProbeMode;
  serviceId?: string;
}): Promise<StatusProbeResult> {
  const mode: ProbeMode = options?.mode === "deep" ? "deep" : "standard";
  const requestedId = options?.serviceId?.trim().toLowerCase();
  if (requestedId) {
    if (!SERVICE_IDS.includes(requestedId as (typeof SERVICE_IDS)[number])) {
      const entry = unconfiguredEntry(
        baseEntry(requestedId, requestedId, "Core Infrastructure", "Unknown service", "free"),
        "Unknown service"
      );
      return aggregateStatusResult([entry]);
    }
    const entry = await runProbe(requestedId, mode === "deep" ? "deep" : "standard");
    return aggregateStatusResult([entry]);
  }

  const results = await Promise.allSettled(
    SERVICE_IDS.map((id) => runProbe(id, mode))
  );
  const services = results.map((result, index) => {
    if (result.status === "fulfilled") return result.value;
    const id = SERVICE_IDS[index];
    return {
      ...baseEntry(id, id, "Core Infrastructure", "Probe failed", "free"),
      status: "down" as const,
      latencyMs: null,
      detail: "Probe failed",
      checkedAt: nowIso(),
    };
  });

  return aggregateStatusResult(services);
}
