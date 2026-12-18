import assert from "node:assert/strict";
import test from "node:test";
import { buildPipelineCsv, escapeCsvCell } from "./csv.ts";
import { buildCompetitorProfile } from "./profiler.ts";
import type { SavedLead } from "./types.ts";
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
