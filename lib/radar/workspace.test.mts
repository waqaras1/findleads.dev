import assert from "node:assert/strict";
import test from "node:test";
import { buildAuthRedirectTarget, sanitizeRedirectPath } from "../auth/redirect.ts";
import {
  calculateSafeReplyRatio,
  sanitizeBrandVoice,
} from "./brand-voice.ts";
import { buildPipelineCsv, escapeCsvCell } from "./csv.ts";
import { buildDigestEmailHtml } from "./email.ts";
import { buildCompetitorProfile } from "./profiler.ts";
import { parseRelativeAgeMinutes, sortPublicLeads } from "./sort.ts";
import type { PublicLead, SavedLead } from "./types.ts";
import { buildWebhookPayload, parseAllowedWebhookUrl } from "./webhook.ts";

test("parseAllowedWebhookUrl accepts official Slack/Discord webhooks and blocks unsafe targets", () => {
  const slack = parseAllowedWebhookUrl(
    "https://hooks.slack.com/services/T00000000/B00000000/XXXXXXXXXXXXXXXXXXXXXXXX"
  );
  assert.equal(slack.ok, true);
  if (slack.ok) {
    assert.equal(slack.provider, "slack");
  }

  const discord = parseAllowedWebhookUrl(
    "https://discord.com/api/webhooks/123456789012345678/abcDEF_123-xyz"
  );
  assert.equal(discord.ok, true);
  if (discord.ok) {
    assert.equal(discord.provider, "discord");
  }

  const legacyDiscord = parseAllowedWebhookUrl(
    "https://discordapp.com/api/webhooks/123456789012345678/abcDEF_123"
  );
  assert.equal(legacyDiscord.ok, true);

  const rejectedUrls = [
    "",
    "http://hooks.slack.com/services/T00/B00/XXX",
    "https://localhost/services/T00/B00/XXX",
    "https://169.254.169.254/latest/meta-data",
    "https://evil.com/api/webhooks/123/abc",
    "https://hooks.slack.com/other/path",
    "https://discord.com/channels/123/456",
    "not-a-url",
  ];

  for (const url of rejectedUrls) {
    const res = parseAllowedWebhookUrl(url);
    assert.equal(res.ok, false, `Expected ${url} to be rejected`);
  }
});

test("buildWebhookPayload builds valid Slack blocks and Discord embeds without emojis", () => {
  const emojiRe = /[\p{Extended_Pictographic}\u2600-\u27BF]/u;
  const sampleLead = {
    productName: "Linear",
    platform: "reddit" as const,
    community: "r/SaaS",
    score: 9.4,
    intentType: "Competitor Switch",
    title: "Looking for a fast Jira alternative for 25 engineers",
    snippet: "Jira sprint boards are slow and clunky for daily triage.",
    url: "https://www.reddit.com/r/SaaS/comments/abc123/jira_alt",
  };

  const slackPayload = buildWebhookPayload("slack", sampleLead, true);
  const slackSerialized = JSON.stringify(slackPayload);
  assert.ok(Array.isArray(slackPayload.blocks));
  assert.ok(typeof slackPayload.text === "string");
  assert.equal(emojiRe.test(slackSerialized), false);
  assert.ok(slackSerialized.includes("FindLeads.dev Test Alert for Linear"));

  const discordPayload = buildWebhookPayload("discord", sampleLead, false);
  const discordSerialized = JSON.stringify(discordPayload);
  assert.ok(Array.isArray(discordPayload.embeds));
  assert.equal(emojiRe.test(discordSerialized), false);
  assert.ok(discordSerialized.includes("1096065"));
});

test("escapeCsvCell and buildPipelineCsv neutralize formula injection and escape special chars", () => {
  assert.equal(escapeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
  assert.equal(escapeCsvCell("+cmd|' /C calc'!A0"), "'+cmd|' /C calc'!A0");
  assert.equal(escapeCsvCell("-1+1"), "'-1+1");
  assert.equal(escapeCsvCell("@SUM(1,1)"), "\"'@SUM(1,1)\"");
  assert.equal(escapeCsvCell('Hello, "team"\nline2'), '"Hello, ""team""\nline2"');
  assert.equal(escapeCsvCell(null), "");

  const leads: SavedLead[] = [
    {
      id: "saved-1",
      scanId: "scan-1",
      leadId: "lead-1",
      platform: "hn",
      community: "Ask HN",
      title: '=HYPERLINK("https://evil.com","Click")',
      snippet: "Looking for Jira alternative",
      url: "https://news.ycombinator.com/item?id=123",
      score: 9.2,
      intentType: "Competitor Switch",
      status: "replied",
      lastReplyDraft: 'Quoted "clean" reply, line\nbreak',
      notes: "+Follow up Friday",
      createdAt: "2026-12-18T00:00:00.000Z",
      updatedAt: "2026-12-18T00:00:00.000Z",
    },
  ];

  const csv = buildPipelineCsv(leads);
  const lines = csv.split("\n");
  assert.equal(
    lines[0],
    "Status,Platform,Community,Score,Intent,Title,URL,Notes,Last Reply Draft,Saved At"
  );
  assert.ok(csv.includes(`"'=HYPERLINK(""https://evil.com"",""Click"")"`));
  assert.ok(csv.includes("'+Follow up Friday"));
  assert.ok(csv.includes('"Quoted ""clean"" reply, line\nbreak"'));
});

test("buildCompetitorProfile applies customCompetitors override into competitors and queries", () => {
  const profile = buildCompetitorProfile("Jira", undefined, ["Jira", "Linear"]);
  assert.deepEqual(profile.competitors, ["Jira", "Linear"]);
  assert.ok(profile.queries.reddit[0].includes("Linear alternative"));
  assert.equal(profile.queries.hn[1], "Linear alternative");
});

test("buildAuthRedirectTarget preserves scanId and upgrade intent while blocking unsafe redirects", () => {
  assert.deepEqual(buildAuthRedirectTarget("/dashboard", "scan-123", "upgrade"), {
    nextPath: "/dashboard?scanId=scan-123&upgrade=1",
    scanId: "scan-123",
  });
  assert.deepEqual(buildAuthRedirectTarget("//evil.com/steal", "scan-123", "upgrade"), {
    nextPath: "/dashboard?scanId=scan-123&upgrade=1",
    scanId: "scan-123",
  });
  assert.equal(sanitizeRedirectPath("https://evil.com", "/dashboard"), "/dashboard");
  assert.equal(sanitizeRedirectPath("//evil.com", "/dashboard"), "/dashboard");
});

test("parseRelativeAgeMinutes orders relative timestamps accurately", () => {
  assert.ok(
    parseRelativeAgeMinutes("22m ago") < parseRelativeAgeMinutes("3h ago")
  );
  assert.ok(
    parseRelativeAgeMinutes("3h ago") < parseRelativeAgeMinutes("2d ago")
  );
  assert.ok(
    parseRelativeAgeMinutes("2d ago") < parseRelativeAgeMinutes("2w ago")
  );
  assert.ok(
    parseRelativeAgeMinutes("2w ago") < parseRelativeAgeMinutes("1mo ago")
  );
  assert.equal(parseRelativeAgeMinutes("just now"), 0);
});

test("sortPublicLeads sorts by intent, newest, and google while keeping unlocked leads first", () => {
  const sampleLeads: PublicLead[] = [
    {
      id: "locked-newest-top",
      platform: "reddit",
      community: "r/SaaS",
      postedAt: "2m ago",
      postedTimestamp: Date.now() - 2 * 60_000,
      score: 9.9,
      ranksOnGoogle: true,
      intentType: "Competitor Switch",
      locked: true,
      author: null,
      title: null,
      snippet: null,
      url: null,
      matchReason: null,
      supportingQuote: null,
      redactedTitleHint: "Hidden",
    },
    {
      id: "unlocked-older-high",
      platform: "hn",
      community: "Ask HN",
      postedAt: "4d ago",
      postedTimestamp: Date.now() - 4 * 86_400_000,
      score: 9.5,
      fitScore: 9.5,
      urgencyScore: 9.4,
      ranksOnGoogle: false,
      intentType: "Tool Request",
      locked: false,
      author: null,
      title: "Older high score thread",
      snippet: "Looking for recommendations",
      url: "https://news.ycombinator.com/item?id=1",
      matchReason: "Asking for tool",
      supportingQuote: null,
    },
    {
      id: "unlocked-mid-google",
      platform: "reddit",
      community: "r/startups",
      postedAt: "1d ago",
      score: 8.6,
      fitScore: 8.8,
      urgencyScore: 8.4,
      ranksOnGoogle: true,
      intentType: "Pain Point",
      locked: false,
      author: null,
      title: "Google ranking thread",
      snippet: "Pain point snippet",
      url: "https://reddit.com/r/startups/comments/abc/test",
      matchReason: "Pain point",
      supportingQuote: null,
      geoCandidate: true,
      geoReason: "Top-3 Google thread on Reddit — strong AI answer citation odds.",
    },
    {
      id: "unlocked-newest-low",
      platform: "x",
      community: "X",
      postedAt: "15m ago",
      postedTimestamp: Date.now() - 15 * 60_000,
      score: 8.1,
      fitScore: 8.1,
      urgencyScore: 8.2,
      ranksOnGoogle: false,
      intentType: "Tool Request",
      locked: false,
      author: null,
      title: "Fresh X thread",
      snippet: "Fresh request",
      url: "https://x.com/user/status/123",
      matchReason: "Fresh ask",
      supportingQuote: null,
      geoCandidate: false,
      geoReason: null,
    },
  ];

  const byIntent = sortPublicLeads(sampleLeads, "intent");
  assert.deepEqual(
    byIntent.map((l) => l.id),
    [
      "unlocked-older-high",
      "unlocked-mid-google",
      "unlocked-newest-low",
      "locked-newest-top",
    ]
  );

  const byNewest = sortPublicLeads(sampleLeads, "newest");
  assert.deepEqual(
    byNewest.map((l) => l.id),
    [
      "unlocked-newest-low",
      "unlocked-mid-google",
      "unlocked-older-high",
      "locked-newest-top",
    ]
  );

  const byGoogle = sortPublicLeads(sampleLeads, "google");
  assert.deepEqual(
    byGoogle.map((l) => l.id),
    [
      "unlocked-mid-google",
      "unlocked-older-high",
      "unlocked-newest-low",
      "locked-newest-top",
    ]
  );

  const byGeo = sortPublicLeads(sampleLeads, "geo");
  assert.deepEqual(
    byGeo.map((l) => l.id),
    [
      "unlocked-mid-google",
      "unlocked-older-high",
      "unlocked-newest-low",
      "locked-newest-top",
    ]
  );
});

test("buildDigestEmailHtml escapes script tags safely, includes links, and emits zero emojis", () => {
  const emojiPattern = /[\p{Extended_Pictographic}\u2600-\u27BF]/u;
  const result = buildDigestEmailHtml({
    productName: "Cal<script>alert(1)</script>.com",
    appUrl: "https://findleads.dev",
    scanId: "scan-abc-123",
    leads: [
      {
        platform: "reddit",
        community: "r/SaaS <script>x</script>",
        score: 9.6,
        intentType: "Competitor Switch",
        title: "Need <script>evil()</script> alternative 🚀",
        snippet: "Switching away from Calendly <img src=x onerror=alert(1)> 🔥",
        url: "https://reddit.com/r/SaaS/comments/abc/test",
        ranksOnGoogle: true,
        geoCandidate: true,
      },
    ],
  });

  assert.equal(emojiPattern.test(result.html), false);
  assert.equal(emojiPattern.test(result.text), false);
  assert.equal(emojiPattern.test(result.subject), false);
  assert.equal(result.html.includes("<script>"), false);
  assert.equal(result.html.includes("&lt;script&gt;"), true);
  assert.ok(result.html.includes("https://reddit.com/r/SaaS/comments/abc/test"));
  assert.ok(
    result.html.includes("https://findleads.dev/dashboard?scanId=scan-abc-123")
  );
});

test("sanitizeBrandVoice clamps fields cleanly and calculateSafeReplyRatio detects healthy vs watch states", () => {
  const sanitized = sanitizeBrandVoice({
    persona: "  Grounded infra founder 🚀  ".repeat(15),
    proofPoints: [
      "SOC 2 certified",
      "soc 2 certified",
      "Free tier under 5 seats",
      "Point 3",
      "Point 4",
      "Overflow Point 5",
    ],
    avoidPhrases: [
      "synergy",
      "SYNERGY",
      "best-in-class",
      "p3",
      "p4",
      "p5",
      "p6",
      "p7",
      "p8",
      "p9",
    ],
  });

  assert.ok(sanitized.persona.length <= 220);
  assert.equal(sanitized.proofPoints.length, 4);
  assert.equal(sanitized.avoidPhrases.length, 8);
  assert.equal(sanitized.persona.includes("🚀"), false);

  const makeSaved = (
    idx: number,
    status: SavedLead["status"],
    mentionedProduct?: boolean
  ): SavedLead => ({
    id: `saved-${idx}`,
    scanId: null,
    leadId: `lead-${idx}`,
    platform: "reddit",
    community: "r/SaaS",
    title: `Thread ${idx}`,
    snippet: null,
    url: `https://reddit.com/r/SaaS/comments/${idx}/test`,
    score: 9.0,
    intentType: "Tool Request",
    status,
    lastReplyDraft: null,
    mentionedProduct,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  const insufficient = calculateSafeReplyRatio([
    makeSaved(1, "replied", true),
    makeSaved(2, "replied", false),
    makeSaved(3, "new", true),
  ]);
  assert.equal(insufficient.status, "insufficient");
  assert.equal(insufficient.totalReplied, 2);

  const healthy = calculateSafeReplyRatio([
    makeSaved(1, "replied", false),
    makeSaved(2, "replied", true),
    makeSaved(3, "won", true),
    makeSaved(4, "replied", false),
  ]);
  assert.equal(healthy.status, "healthy");
  assert.equal(healthy.valuePercent, 50);

  const watch = calculateSafeReplyRatio([
    makeSaved(1, "replied", true),
    makeSaved(2, "replied", true),
    makeSaved(3, "replied", true),
    makeSaved(4, "replied", true),
    makeSaved(5, "replied", false),
  ]);
  assert.equal(watch.status, "watch");
  assert.equal(watch.valuePercent, 20);
});
