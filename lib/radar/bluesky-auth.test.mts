import assert from "node:assert/strict";
import test from "node:test";
import {
  fetchBlueskyAuthenticated,
  getBlueskyAccessToken,
  isBlueskyAuthConfigured,
  resetBlueskyAuthForTests,
} from "./bluesky-auth.ts";

function withEnv(
  values: Record<string, string | undefined>,
  fn: () => Promise<void>
): Promise<void> {
  const previous: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(values)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  return fn().finally(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("isBlueskyAuthConfigured requires both handle and app password", async () => {
  await withEnv(
    { BLUESKY_HANDLE: undefined, BLUESKY_APP_PASSWORD: undefined },
    async () => {
      assert.equal(isBlueskyAuthConfigured(), false);
      assert.equal(await getBlueskyAccessToken(), null);
    }
  );
  await withEnv(
    { BLUESKY_HANDLE: "test.bsky.social", BLUESKY_APP_PASSWORD: undefined },
    async () => {
      assert.equal(isBlueskyAuthConfigured(), false);
    }
  );
  await withEnv(
    { BLUESKY_HANDLE: "test.bsky.social", BLUESKY_APP_PASSWORD: "app-pass" },
    async () => {
      assert.equal(isBlueskyAuthConfigured(), true);
    }
  );
});

test("getBlueskyAccessToken deduplicates concurrent logins into one createSession", async () => {
  const originalFetch = globalThis.fetch;
  let createSessionCalls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.endsWith("/xrpc/com.atproto.server.createSession")) {
      createSessionCalls += 1;
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        identifier?: string;
        password?: string;
      };
      assert.equal(body.identifier, "test.bsky.social");
      assert.equal(body.password, "app-pass");
      await new Promise((resolve) => setTimeout(resolve, 10));
      return jsonResponse({
        accessJwt: "access-1",
        refreshJwt: "refresh-1",
      });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  }) as typeof fetch;

  try {
    await withEnv(
      {
        BLUESKY_HANDLE: "test.bsky.social",
        BLUESKY_APP_PASSWORD: "app-pass",
        BLUESKY_SERVICE_URL: undefined,
      },
      async () => {
        resetBlueskyAuthForTests();
        const results = await Promise.all([
          getBlueskyAccessToken(),
          getBlueskyAccessToken(),
          getBlueskyAccessToken(),
        ]);
        assert.equal(createSessionCalls, 1);
        for (const result of results) {
          assert.deepEqual(result, {
            accessJwt: "access-1",
            serviceUrl: "https://bsky.social",
          });
        }

        const again = await getBlueskyAccessToken();
        assert.equal(createSessionCalls, 1);
        assert.equal(again?.accessJwt, "access-1");
        resetBlueskyAuthForTests();
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetchBlueskyAuthenticated refreshes session on 400 ExpiredToken and retries once", async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; auth: string | null }> = [];
  let searchCalls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const headers = new Headers(init?.headers);
    calls.push({ url, auth: headers.get("Authorization") });
    if (url.endsWith("/xrpc/com.atproto.server.createSession")) {
      return jsonResponse({ accessJwt: "expired-access", refreshJwt: "refresh-1" });
    }
    if (url.endsWith("/xrpc/com.atproto.server.refreshSession")) {
      return jsonResponse({ accessJwt: "fresh-access", refreshJwt: "refresh-2" });
    }
    if (url.includes("/xrpc/app.bsky.feed.searchPosts")) {
      searchCalls += 1;
      if (searchCalls === 1) {
        return jsonResponse({ error: "ExpiredToken", message: "Token has expired" }, 400);
      }
      return jsonResponse({ posts: [] });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  }) as typeof fetch;

  try {
    await withEnv(
      {
        BLUESKY_HANDLE: "test.bsky.social",
        BLUESKY_APP_PASSWORD: "app-pass",
        BLUESKY_SERVICE_URL: undefined,
      },
      async () => {
        resetBlueskyAuthForTests();
        const response = await fetchBlueskyAuthenticated(
          "app.bsky.feed.searchPosts?q=saas&limit=1",
          1_000
        );
        assert.ok(response);
        assert.equal(response.status, 200);
        assert.equal(searchCalls, 2);
        assert.ok(
          calls.some(
            (call) =>
              call.url.endsWith("/xrpc/com.atproto.server.refreshSession") &&
              call.auth === "Bearer refresh-1"
          )
        );
        assert.equal(
          calls[calls.length - 1].auth,
          "Bearer fresh-access"
        );
        resetBlueskyAuthForTests();
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetchBlueskyAuthenticated refreshes and retries once on 401", async () => {
  const originalFetch = globalThis.fetch;
  let searchCalls = 0;
  let refreshCalls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const headers = new Headers(init?.headers);
    if (url.endsWith("/xrpc/com.atproto.server.createSession")) {
      return jsonResponse({ accessJwt: "stale-access", refreshJwt: "refresh-1" });
    }
    if (url.endsWith("/xrpc/com.atproto.server.refreshSession")) {
      refreshCalls += 1;
      assert.equal(headers.get("Authorization"), "Bearer refresh-1");
      return jsonResponse({ accessJwt: "fresh-access", refreshJwt: "refresh-2" });
    }
    if (url.includes("/xrpc/app.bsky.feed.searchPosts")) {
      searchCalls += 1;
      if (headers.get("Authorization") !== "Bearer fresh-access") {
        return jsonResponse({ error: "AuthMissing" }, 401);
      }
      return jsonResponse({ posts: [] });
    }
    throw new Error(`Unexpected fetch: ${url}`);
  }) as typeof fetch;

  try {
    await withEnv(
      {
        BLUESKY_HANDLE: "test.bsky.social",
        BLUESKY_APP_PASSWORD: "app-pass",
        BLUESKY_SERVICE_URL: undefined,
      },
      async () => {
        resetBlueskyAuthForTests();
        const response = await fetchBlueskyAuthenticated(
          "app.bsky.feed.searchPosts?q=saas&limit=1",
          1_000
        );
        assert.ok(response);
        assert.equal(response.status, 200);
        assert.equal(searchCalls, 2);
        assert.equal(refreshCalls, 1);
        resetBlueskyAuthForTests();
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("refresh failure falls back to createSession", async () => {
  const originalFetch = globalThis.fetch;
  let createCalls = 0;
  let refreshCalls = 0;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.endsWith("/xrpc/com.atproto.server.createSession")) {
      createCalls += 1;
      return jsonResponse({
        accessJwt: `access-${createCalls}`,
        refreshJwt: `refresh-${createCalls}`,
      });
    }
    if (url.endsWith("/xrpc/com.atproto.server.refreshSession")) {
      refreshCalls += 1;
      throw new Error("refresh failed");
    }
    throw new Error(`Unexpected fetch: ${url}`);
  }) as typeof fetch;

  try {
    await withEnv(
      {
        BLUESKY_HANDLE: "test.bsky.social",
        BLUESKY_APP_PASSWORD: "app-pass",
        BLUESKY_SERVICE_URL: undefined,
      },
      async () => {
        resetBlueskyAuthForTests();
        const first = await getBlueskyAccessToken();
        assert.equal(first?.accessJwt, "access-1");
        assert.equal(createCalls, 1);

        const refreshed = await getBlueskyAccessToken(true);
        assert.equal(refreshed?.accessJwt, "access-2");
        assert.equal(refreshCalls, 1);
        assert.equal(createCalls, 2);
        resetBlueskyAuthForTests();
      }
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
