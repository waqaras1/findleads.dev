import assert from "node:assert/strict";
import test from "node:test";
import {
  clampDurationMs,
  clampScrollPct,
  extractGeoFromHeaders,
  formatDurationShort,
  hashVisitorIdentity,
  isBotUserAgent,
  normalizeReferrer,
  normalizeTrackedPath,
  parseUserAgent,
  safeDecodeHeader,
} from "./telemetry.ts";
import { isAdminEmail, parseAdminEmails } from "./auth.ts";

test("extractGeoFromHeaders reads Vercel headers and decodes RFC 3986 city names", () => {
  const headers = new Headers({
    "x-vercel-ip-country": "us",
    "x-vercel-ip-country-region": "CA",
    "x-vercel-ip-city": "San%20Francisco",
    "x-vercel-ip-timezone": "America/Los_Angeles",
  });
  assert.deepEqual(extractGeoFromHeaders(headers), {
    country: "US",
    region: "CA",
    city: "San Francisco",
    timezone: "America/Los_Angeles",
  });
});

test("extractGeoFromHeaders falls back to Cloudflare headers", () => {
  const headers = new Headers({
    "cf-ipcountry": "DE",
    "cf-region": "Berlin",
    "cf-ipcity": "Berlin",
    "cf-timezone": "Europe/Berlin",
  });
  assert.deepEqual(extractGeoFromHeaders(headers), {
    country: "DE",
    region: "Berlin",
    city: "Berlin",
    timezone: "Europe/Berlin",
  });
});

test("extractGeoFromHeaders rejects placeholder values and malformed encodings safely", () => {
  const placeholders = new Headers({
    "x-vercel-ip-country": "XX",
    "x-vercel-ip-city": "unknown",
    "cf-ipcountry": "T1",
  });
  assert.deepEqual(extractGeoFromHeaders(placeholders), {
    country: null,
    region: null,
    city: null,
    timezone: null,
  });

  const malformed = new Headers({
    "x-vercel-ip-country": "FR",
    "x-vercel-ip-city": "Saint%ZZ",
  });
  const geo = extractGeoFromHeaders(malformed);
  assert.equal(geo.country, "FR");
  assert.equal(geo.city, "Saint%ZZ");
  assert.equal(safeDecodeHeader("San%20Francisco"), "San Francisco");
  assert.equal(safeDecodeHeader(null), null);
});

test("parseUserAgent identifies macOS Chrome, iOS Safari, iPad tablet, and Windows Edge", () => {
  const macChrome =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
  assert.deepEqual(parseUserAgent(macChrome), {
    deviceType: "desktop",
    os: "macOS",
    browser: "Chrome",
  });

  const iosSafari =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  assert.deepEqual(parseUserAgent(iosSafari), {
    deviceType: "mobile",
    os: "iOS",
    browser: "Safari",
  });

  const ipad =
    "Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  assert.deepEqual(parseUserAgent(ipad), {
    deviceType: "tablet",
    os: "iOS",
    browser: "Safari",
  });

  const windowsEdge =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";
  assert.deepEqual(parseUserAgent(windowsEdge), {
    deviceType: "desktop",
    os: "Windows",
    browser: "Edge",
  });
});

test("isBotUserAgent rejects bots while allowing normal browsers", () => {
  assert.equal(isBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1)"), true);
  assert.equal(isBotUserAgent("Mozilla/5.0 HeadlessChrome/120.0"), true);
  assert.equal(isBotUserAgent("facebookexternalhit/1.1"), true);
  assert.equal(isBotUserAgent("Slackbot-LinkExpanding 1.0"), true);
  assert.equal(isBotUserAgent("curl/8.4.0"), true);
  assert.equal(isBotUserAgent("python-requests/2.31.0"), true);
  assert.equal(isBotUserAgent(""), true);
  assert.equal(
    isBotUserAgent(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"
    ),
    false
  );
});

test("normalizeReferrer strips self-referrals and extracts hostnames", () => {
  assert.deepEqual(
    normalizeReferrer("https://www.findleads.dev/pricing?x=1", "findleads.dev"),
    { referrer: null, referrerHost: null }
  );
  assert.deepEqual(
    normalizeReferrer("https://www.google.com/search?q=findleads", "findleads.dev"),
    {
      referrer: "https://www.google.com/search?q=findleads",
      referrerHost: "google.com",
    }
  );
  assert.deepEqual(normalizeReferrer("not a url", "findleads.dev"), {
    referrer: null,
    referrerHost: null,
  });
  assert.deepEqual(normalizeReferrer(null, "findleads.dev"), {
    referrer: null,
    referrerHost: null,
  });
});

test("normalizeTrackedPath ignores admin/status/api and strips query params", () => {
  assert.equal(normalizeTrackedPath("/admin"), null);
  assert.equal(normalizeTrackedPath("/admin/users"), null);
  assert.equal(normalizeTrackedPath("/status"), null);
  assert.equal(normalizeTrackedPath("/api/telemetry/visit"), null);
  assert.equal(normalizeTrackedPath("/_next/static/chunk.js"), null);
  assert.equal(normalizeTrackedPath("/?utm_source=x"), "/");
  assert.equal(normalizeTrackedPath("/pricing?plan=pro#faq"), "/pricing");
  assert.equal(normalizeTrackedPath("/dashboard/"), "/dashboard");
  assert.equal(normalizeTrackedPath(""), null);
});

test("clampDurationMs, clampScrollPct, and formatDurationShort behave deterministically", () => {
  assert.equal(clampDurationMs(-5), 0);
  assert.equal(clampDurationMs(Number.NaN), 0);
  assert.equal(clampDurationMs(12_345.9), 12_345);
  assert.equal(clampDurationMs(99_000_000), 14_400_000);

  assert.equal(clampScrollPct(-1), 0);
  assert.equal(clampScrollPct(42.8), 42);
  assert.equal(clampScrollPct(250), 100);

  assert.equal(formatDurationShort(0), "0s");
  assert.equal(formatDurationShort(42_000), "42s");
  assert.equal(formatDurationShort(134_000), "2m 14s");
  assert.equal(formatDurationShort(3_900_000), "1h 05m");
});

test("hashVisitorIdentity is deterministic and never exposes the raw IP", () => {
  const a = hashVisitorIdentity("203.0.113.5", "UA-Test", "secret");
  const b = hashVisitorIdentity("203.0.113.5", "UA-Test", "secret");
  const c = hashVisitorIdentity("203.0.113.6", "UA-Test", "secret");
  assert.equal(a.length, 32);
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.equal(a.includes("203.0.113.5"), false);
});

test("admin allowlist parsing and fail-closed gating when ADMIN_EMAILS is unset", () => {
  assert.deepEqual(parseAdminEmails(" A@x.com, b@y.com ,, "), [
    "a@x.com",
    "b@y.com",
  ]);
  assert.deepEqual(parseAdminEmails(""), []);
  assert.deepEqual(parseAdminEmails(null), []);

  assert.equal(isAdminEmail("a@x.com", undefined), false);
  assert.equal(isAdminEmail("a@x.com", ""), false);
  assert.equal(isAdminEmail("a@x.com", "   "), false);
  assert.equal(isAdminEmail(null, "a@x.com"), false);
  assert.equal(isAdminEmail("A@X.com", "a@x.com, b@y.com"), true);
  assert.equal(isAdminEmail("other@x.com", "a@x.com"), false);
});
