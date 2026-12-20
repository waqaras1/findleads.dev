import assert from "node:assert/strict";
import test from "node:test";
import {
  buildProActivatedEmail,
  buildProActivatedIdempotencyKey,
  buildSubscriptionCanceledEmail,
  buildSubscriptionCanceledIdempotencyKey,
  buildWelcomeEmail,
  buildWelcomeIdempotencyKey,
  sendProActivatedEmail,
  sendTransactionalEmail,
} from "./email.ts";

const emojiPattern = /[\p{Extended_Pictographic}\u2600-\u27BF]/u;

test("welcome email escapes HTML, emits zero emojis, and links to the dashboard", () => {
  const result = buildWelcomeEmail({
    appUrl: "https://findleads.dev",
    firstName: "Waqar<script>alert(1)</script>",
  });

  assert.equal(emojiPattern.test(result.html), false);
  assert.equal(emojiPattern.test(result.text), false);
  assert.equal(emojiPattern.test(result.subject), false);
  assert.equal(result.html.includes("<script>"), false);
  assert.equal(result.html.includes("&lt;script&gt;"), true);
  assert.ok(result.html.includes("https://findleads.dev/dashboard"));
  assert.ok(result.html.includes("Live Radar"));
  assert.ok(result.html.includes("Reply Studio"));
  assert.ok(result.html.includes("Contact Agent"));
  assert.ok(result.html.includes("Open Dashboard"));
});

test("welcome email falls back cleanly when first name is missing", () => {
  const result = buildWelcomeEmail({
    appUrl: "https://findleads.dev",
    firstName: null,
  });
  assert.ok(result.html.includes("Welcome to FindLeads."));
  assert.equal(result.html.includes("Welcome, null"), false);
});

test("pro activated email confirms pricing, lists features, and escapes plan label", () => {
  const result = buildProActivatedEmail({
    appUrl: "https://findleads.dev",
    planLabel: "Pro <img src=x onerror=alert(1)>",
  });

  assert.equal(emojiPattern.test(result.html), false);
  assert.equal(emojiPattern.test(result.text), false);
  assert.equal(emojiPattern.test(result.subject), false);
  assert.equal(result.html.includes("<img src=x"), false);
  assert.equal(result.html.includes("&lt;img src=x"), true);
  assert.ok(result.html.includes("$29/mo"));
  assert.ok(result.html.includes("https://findleads.dev/dashboard"));
  assert.ok(result.html.includes("Open Dashboard"));
});

test("subscription canceled email confirms free plan, preserves data, and emits zero emojis", () => {
  const result = buildSubscriptionCanceledEmail({
    appUrl: "https://findleads.dev",
  });

  assert.equal(emojiPattern.test(result.html), false);
  assert.equal(emojiPattern.test(result.text), false);
  assert.equal(emojiPattern.test(result.subject), false);
  assert.ok(result.html.includes("Free plan"));
  assert.ok(result.html.includes("remain intact"));
  assert.ok(result.html.includes("https://findleads.dev/dashboard"));
});

test("idempotency keys are deterministic per resource", () => {
  assert.equal(buildWelcomeIdempotencyKey("user-123"), "welcome-user-123");
  assert.equal(
    buildProActivatedIdempotencyKey("cs_test_123"),
    "pro-welcome-cs_test_123"
  );
  assert.equal(
    buildSubscriptionCanceledIdempotencyKey("sub_123"),
    "pro-canceled-sub_123"
  );
  assert.equal(buildWelcomeIdempotencyKey("user-123"), buildWelcomeIdempotencyKey("user-123"));
  assert.equal(
    buildProActivatedIdempotencyKey("cs_test_123"),
    buildProActivatedIdempotencyKey("cs_test_123")
  );
  assert.equal(
    buildSubscriptionCanceledIdempotencyKey("sub_123"),
    buildSubscriptionCanceledIdempotencyKey("sub_123")
  );
});

test("sendTransactionalEmail skips cleanly without an API key", async () => {
  const prevKey = process.env.RESEND_API_KEY;
  delete process.env.RESEND_API_KEY;
  try {
    const result = await sendTransactionalEmail({
      to: "user@example.com",
      subject: "Test",
      html: "<p>Test</p>",
      text: "Test",
      idempotencyKey: "test-key",
    });
    assert.equal(result.ok, false);
    assert.equal(result.skipped, true);
    assert.equal(result.error, "Email delivery is not configured yet.");
  } finally {
    if (prevKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevKey;
  }
});

test("sendTransactionalEmail posts to Resend with quoted env values stripped and user agent set", async () => {
  const prevKey = process.env.RESEND_API_KEY;
  const prevFrom = process.env.RESEND_FROM_EMAIL;
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  process.env.RESEND_API_KEY = '"re_test_key"';
  process.env.RESEND_FROM_EMAIL = '"FindLeads <alerts@example.com>"';

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify({ id: "email_123" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const result = await sendProActivatedEmail({
      to: "user@example.com",
      sessionId: "cs_test_123",
      appUrl: "https://findleads.dev",
    });
    assert.equal(result.ok, true);
    assert.equal(result.id, "email_123");
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://api.resend.com/emails");
    const headers = calls[0].init?.headers as Record<string, string>;
    assert.equal(headers.Authorization, "Bearer re_test_key");
    assert.equal(headers["User-Agent"], "FindLeadsBot/1.0");
    assert.equal(headers["Idempotency-Key"], "pro-welcome-cs_test_123");
    const body = JSON.parse(String(calls[0].init?.body)) as {
      from: string;
      to: string[];
    };
    assert.equal(body.from, "FindLeads <alerts@example.com>");
    assert.deepEqual(body.to, ["user@example.com"]);
  } finally {
    globalThis.fetch = originalFetch;
    if (prevKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevKey;
    if (prevFrom === undefined) delete process.env.RESEND_FROM_EMAIL;
    else process.env.RESEND_FROM_EMAIL = prevFrom;
  }
});

test("sendTransactionalEmail falls back to default sender and handles 403 gracefully", async () => {
  const prevKey = process.env.RESEND_API_KEY;
  const prevFrom = process.env.RESEND_FROM_EMAIL;
  const originalFetch = globalThis.fetch;
  let capturedFrom = "";
  process.env.RESEND_API_KEY = "re_test_key";
  delete process.env.RESEND_FROM_EMAIL;

  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const parsed = JSON.parse(String(init?.body)) as { from: string };
    capturedFrom = parsed.from;
    return new Response(JSON.stringify({ message: "Domain not verified" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const result = await sendTransactionalEmail({
      to: "user@example.com",
      subject: "Test",
      html: "<p>Test</p>",
      text: "Test",
      idempotencyKey: "test-403",
    });
    assert.equal(result.ok, false);
    assert.equal(result.error, "Domain not verified");
    assert.equal(capturedFrom, "FindLeads <alerts@botraai.com>");
  } finally {
    globalThis.fetch = originalFetch;
    if (prevKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevKey;
    if (prevFrom === undefined) delete process.env.RESEND_FROM_EMAIL;
    else process.env.RESEND_FROM_EMAIL = prevFrom;
  }
});
