import assert from "node:assert/strict";
import test from "node:test";
import {
  STATUS_MAX_FAILED_ATTEMPTS,
  checkStatusRateLimit,
  clearStatusAuthFailures,
  createStatusSessionToken,
  recordStatusAuthFailure,
  resetStatusAuthStateForTests,
  verifyStatusPin,
  verifyStatusSessionToken,
} from "./auth.ts";
import {
  aggregateStatusResult,
  computeOverallStatus,
  mapHttpFailure,
  probeStatusServices,
} from "./checks.ts";

test("status PIN accepts configured default 1251 and rejects wrong PINs", () => {
  const prev = process.env.STATUS_PAGE_PIN;
  delete process.env.STATUS_PAGE_PIN;
  try {
    assert.equal(verifyStatusPin("1251"), true);
    assert.equal(verifyStatusPin("0000"), false);
    assert.equal(verifyStatusPin(""), false);
    assert.equal(verifyStatusPin("12510"), false);
  } finally {
    if (prev === undefined) delete process.env.STATUS_PAGE_PIN;
    else process.env.STATUS_PAGE_PIN = prev;
  }
});

test("status PIN lockout triggers 429 after 5 failed attempts", () => {
  resetStatusAuthStateForTests();
  const ip = "203.0.113.10";
  const now = 1_700_000_000_000;
  let last = { locked: false, retryAfterSec: 0, remaining: 5 };
  for (let i = 0; i < STATUS_MAX_FAILED_ATTEMPTS; i++) {
    last = recordStatusAuthFailure(ip, now + i * 1000);
  }
  assert.equal(last.locked, true);
  assert.ok(last.retryAfterSec > 0);
  // 429 immediately after reaching the cap
  const check = checkStatusRateLimit(ip, now + 6000);
  assert.equal(check.allowed, false);
  assert.ok(check.retryAfterSec > 0);
  // After the 15-minute window, attempts are allowed again
  const later = checkStatusRateLimit(ip, now + 16 * 60 * 1000);
  assert.equal(later.allowed, true);
  clearStatusAuthFailures(ip);
});

test("HMAC status session token round-trips and rejects tampered or expired tokens", () => {
  const now = 1_700_000_000_000;
  const token = createStatusSessionToken(now);
  assert.equal(verifyStatusSessionToken(token, now + 1000), true);
  assert.equal(verifyStatusSessionToken(token, now + 13 * 60 * 60 * 1000), false);
  assert.equal(verifyStatusSessionToken("status.9999999999.bad-signature", now), false);
  assert.equal(verifyStatusSessionToken(token.replace(/.$/, "x"), now), false);
  assert.equal(verifyStatusSessionToken(null, now), false);
  assert.equal(verifyStatusSessionToken("not-a-token", now), false);
});

test("status aggregation computes operational, degraded, and down overall states", () => {
  assert.equal(
    computeOverallStatus([
      { status: "operational" },
      { status: "configured" },
      { status: "unconfigured" },
    ]),
    "operational"
  );
  assert.equal(
    computeOverallStatus([
      { status: "operational" },
      { status: "degraded" },
    ]),
    "degraded"
  );
  assert.equal(
    computeOverallStatus([
      { status: "degraded" },
      { status: "down" },
    ]),
    "down"
  );

  const result = aggregateStatusResult([
    {
      id: "a",
      name: "A",
      category: "Core Infrastructure",
      role: "Database",
      tier: "free",
      status: "operational",
      latencyMs: 42,
      detail: "ok",
      checkedAt: "2026-12-19T00:00:00.000Z",
    },
    {
      id: "b",
      name: "B",
      category: "Core Infrastructure",
      role: "Mail",
      tier: "metered",
      status: "configured",
      latencyMs: null,
      detail: "Key configured",
      checkedAt: "2026-12-19T00:00:00.000Z",
    },
    {
      id: "c",
      name: "C",
      category: "Community Connectors",
      role: "Feed",
      tier: "free",
      status: "unconfigured",
      latencyMs: null,
      detail: "Key not configured",
      checkedAt: "2026-12-19T00:00:00.000Z",
    },
  ]);
  assert.equal(result.overall, "operational");
  assert.deepEqual(result.summary, {
    operational: 1,
    configured: 1,
    degraded: 0,
    down: 0,
    unconfigured: 1,
  });
});


test("Bluesky status is honest when App Password env vars are unset", async () => {
  const originalFetch = globalThis.fetch;
  const prevHandle = process.env.BLUESKY_HANDLE;
  const prevPassword = process.env.BLUESKY_APP_PASSWORD;
  delete process.env.BLUESKY_HANDLE;
  delete process.env.BLUESKY_APP_PASSWORD;
  const requestedUrls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    requestedUrls.push(url);
    if (
      url ===
      "https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=bsky.app"
    ) {
      return new Response(JSON.stringify({ did: "did:plc:z72i7hdynmk6r22z27h6tvur" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  try {
    const result = await probeStatusServices({
      mode: "standard",
      serviceId: "bluesky",
    });
    const bluesky = result.services.find((s) => s.id === "bluesky");
    assert.ok(bluesky);
    assert.equal(bluesky?.status, "degraded");
    assert.equal(
      bluesky?.detail,
      "Public threads OK · Add BLUESKY_APP_PASSWORD for native search"
    );
    assert.notEqual(bluesky?.detail, "Invalid API key");
    assert.ok(
      requestedUrls.some((url) =>
        url.includes("app.bsky.actor.getProfile?actor=bsky.app")
      )
    );
    assert.ok(
      !requestedUrls.some((url) => url.includes("app.bsky.feed.searchPosts"))
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (prevHandle === undefined) delete process.env.BLUESKY_HANDLE;
    else process.env.BLUESKY_HANDLE = prevHandle;
    if (prevPassword === undefined) delete process.env.BLUESKY_APP_PASSWORD;
    else process.env.BLUESKY_APP_PASSWORD = prevPassword;
  }
});

test("Bluesky status reports operational for authenticated native search", async () => {
  const originalFetch = globalThis.fetch;
  const prevHandle = process.env.BLUESKY_HANDLE;
  const prevPassword = process.env.BLUESKY_APP_PASSWORD;
  const prevUrl = process.env.BLUESKY_SERVICE_URL;
  process.env.BLUESKY_HANDLE = "test.bsky.social";
  process.env.BLUESKY_APP_PASSWORD = "app-pass";
  delete process.env.BLUESKY_SERVICE_URL;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.endsWith("/xrpc/com.atproto.server.createSession")) {
      return new Response(
        JSON.stringify({ accessJwt: "access-1", refreshJwt: "refresh-1" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    if (url.includes("/xrpc/app.bsky.feed.searchPosts")) {
      return new Response(JSON.stringify({ posts: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  try {
    const { resetBlueskyAuthForTests } = await import(
      "../radar/bluesky-auth.ts"
    );
    resetBlueskyAuthForTests();
    const result = await probeStatusServices({
      mode: "standard",
      serviceId: "bluesky",
    });
    const bluesky = result.services.find((s) => s.id === "bluesky");
    assert.ok(bluesky);
    assert.equal(bluesky?.status, "operational");
    assert.equal(bluesky?.detail, "Native search active");
    resetBlueskyAuthForTests();
  } finally {
    globalThis.fetch = originalFetch;
    if (prevHandle === undefined) delete process.env.BLUESKY_HANDLE;
    else process.env.BLUESKY_HANDLE = prevHandle;
    if (prevPassword === undefined) delete process.env.BLUESKY_APP_PASSWORD;
    else process.env.BLUESKY_APP_PASSWORD = prevPassword;
    if (prevUrl === undefined) delete process.env.BLUESKY_SERVICE_URL;
    else process.env.BLUESKY_SERVICE_URL = prevUrl;
  }
});

test("HTTP 410 maps to down with discontinued detail and retired X connector is absent", async () => {
  assert.deepEqual(mapHttpFailure(410, "SomeService"), {
    status: "down",
    detail: "Discontinued (HTTP 410)",
  });
  assert.equal(mapHttpFailure(401, "x").status, "down");
  assert.equal(mapHttpFailure(402, "x").detail, "Out of credits");
  assert.equal(mapHttpFailure(429, "x").status, "degraded");

  const result = await probeStatusServices({ mode: "standard" });
  assert.equal(result.services.length, 19);
  const scrapeCreators = result.services.find((s) => s.id === "scrapecreators");
  assert.equal(scrapeCreators?.role, "Reddit, LinkedIn & X posts");
  assert.equal(result.services.find((s) => s.id === "jina")?.role, "SPA reader & reranker fallback");
  assert.equal(result.services.find((s) => s.id === "tavily")?.role, "JS extract fallback (Radar + Research)");
  assert.equal(result.services.find((s) => s.id === "exa")?.role, "Neural, people & company search");
});


test("Gravatar status probe reports reachable tiers from 404/200 responses", async () => {
  const originalFetch = globalThis.fetch;
  const prevKey = process.env.GRAVATAR_API_KEY;
  try {
    delete process.env.GRAVATAR_API_KEY;
    globalThis.fetch = (async () =>
      new Response("not found", { status: 404 })) as typeof fetch;
    const publicRes = await probeStatusServices({
      mode: "standard",
      serviceId: "gravatar",
    });
    const publicEntry = publicRes.services.find((s) => s.id === "gravatar");
    assert.equal(publicEntry?.status, "operational");
    assert.equal(publicEntry?.detail, "Public · 100/hr");

    process.env.GRAVATAR_API_KEY = "grav-key";
    let seenAuth: string | null = null;
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      seenAuth = new Headers(init?.headers).get("Authorization");
      return new Response(JSON.stringify({ display_name: "x" }), { status: 200 });
    }) as typeof fetch;
    const keyedRes = await probeStatusServices({
      mode: "standard",
      serviceId: "gravatar",
    });
    const keyedEntry = keyedRes.services.find((s) => s.id === "gravatar");
    assert.equal(keyedEntry?.status, "operational");
    assert.equal(keyedEntry?.detail, "Keyed · 1,000/hr");
    assert.equal(seenAuth, "Bearer grav-key");
  } finally {
    globalThis.fetch = originalFetch;
    if (prevKey === undefined) delete process.env.GRAVATAR_API_KEY;
    else process.env.GRAVATAR_API_KEY = prevKey;
  }
});
