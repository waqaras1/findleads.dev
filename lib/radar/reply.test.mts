import assert from "node:assert/strict";
import test from "node:test";
import { generateRuleSafeReply } from "./reply-generator.ts";
import { evaluateReplySafety } from "./reply-safety.ts";
import { ALL_PLATFORMS, type ReplyTone } from "./types.ts";

const TEST_PROFILE = {
  productName: "Linear",
  host: "linear.app",
  oneLiner:
    "Fast issue tracking and project planning built for modern software teams.",
  category: "Issue Tracking",
  competitors: ["Jira", "Asana", "Shortcut"],
};

test("evaluateReplySafety passes clean peer reply and flags violations", () => {
  const cleanReply =
    "Migrating off a slow tracker usually goes much smoother if you audit your active sprint states first and archive old custom fields. Once workflows are lean, Linear is worth testing alongside lighter alternatives.";
  const cleanResult = evaluateReplySafety(cleanReply, "reddit", "Linear");
  assert.equal(cleanResult.passed, true);
  assert.ok(cleanResult.checks.every((check) => check.passed));

  const clicheReply =
    "Linear is a game-changer that will revolutionize your whole engineering workflow and streamline everything across your team today.";
  const clicheResult = evaluateReplySafety(clicheReply, "reddit", "Linear");
  assert.equal(clicheResult.passed, false);
  assert.equal(
    clicheResult.checks.find((c) => c.id === "no_cliches")?.passed,
    false
  );

  const utmReply =
    "Teams running into slow issue tracking workflows often audit permissions first before switching. More context at https://linear.app/?utm_source=reddit if you want a lighter setup.";
  const utmResult = evaluateReplySafety(utmReply, "reddit", "Linear");
  assert.equal(utmResult.passed, false);
  assert.equal(
    utmResult.checks.find((c) => c.id === "link_safe")?.passed,
    false
  );

  const earlyUrlReply =
    "https://linear.app solves slow sprint boards when your team trims heavy Jira configuration and legacy workflows.";
  const earlyUrlResult = evaluateReplySafety(earlyUrlReply, "hn", "Linear");
  assert.equal(earlyUrlResult.passed, false);
  assert.equal(
    earlyUrlResult.checks.find((c) => c.id === "link_safe")?.passed,
    false
  );

  const xOverLimit =
    "Teams evaluating faster issue tracking tools usually run into sluggish search and heavy workflow configuration first. ".repeat(
      3
    );
  const xResult = evaluateReplySafety(xOverLimit, "x", "Linear");
  assert.equal(xResult.passed, false);
  assert.equal(
    xResult.checks.find((c) => c.id === "length_fit")?.passed,
    false
  );

  const coldPitch =
    "Try Linear right now because it replaces slow issue trackers across modern software engineering teams.";
  const coldPitchResult = evaluateReplySafety(coldPitch, "reddit", "Linear");
  assert.equal(coldPitchResult.passed, false);
  assert.equal(
    coldPitchResult.checks.find((c) => c.id === "value_first")?.passed,
    false
  );

  const bskyOk =
    "Teams switching off slow sprint boards usually trim legacy states before moving over. Linear stays fast once workflows stay lean.";
  assert.equal(evaluateReplySafety(bskyOk, "bluesky", "Linear").passed, true);

  const bskyTooLong = bskyOk.repeat(3);
  assert.equal(
    evaluateReplySafety(bskyTooLong, "bluesky", "Linear").checks.find(
      (c) => c.id === "length_fit"
    )?.passed,
    false
  );

  const soTooShort =
    "Switching issue trackers works better once you trim unused fields first in existing projects.";
  assert.equal(
    evaluateReplySafety(soTooShort, "stackoverflow", "Linear").checks.find(
      (c) => c.id === "length_fit"
    )?.passed,
    false
  );

  const ghClean =
    "In engineering teams migrating off heavier trackers, removing redundant custom fields upfront prevents webhook lag. Once workflows are slim, Linear fits day-to-day triage without slowing down issue search or PR linking.";
  assert.equal(evaluateReplySafety(ghClean, "github", "Linear").passed, true);
  assert.equal(
    evaluateReplySafety(ghClean, "indiehackers", "Linear").passed,
    true
  );
  assert.equal(
    evaluateReplySafety(ghClean, "stackoverflow", "Linear").passed,
    true
  );
});

test("generateRuleSafeReply fallback yields zero-emoji, rule-safe drafts across all platforms and tones", async () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevOpenAi = process.env.OPENAI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;

  try {
    const platforms = ALL_PLATFORMS;
    const tones: ReplyTone[] = ["helpful_peer", "founder_story", "soft_mention"];
    const emojiPattern = /[\p{Extended_Pictographic}\u2600-\u27BF]/u;

    for (const platform of platforms) {
      for (const tone of tones) {
        const result = await generateRuleSafeReply({
          profile: TEST_PROFILE,
          tone,
          lead: {
            id: `lead-${platform}-${tone}`,
            platform,
            community:
              platform === "reddit"
                ? "r/SaaS"
                : platform === "hn"
                  ? "Ask HN"
                  : platform === "x"
                    ? "@devfounder"
                    : platform === "bluesky"
                      ? "@dev.bsky.social"
                      : platform === "github"
                        ? "org/repo"
                        : platform === "indiehackers"
                          ? "Indie Hackers"
                          : platform === "stackoverflow"
                            ? "stackoverflow / git"
                            : "LinkedIn Post",
            title: "Looking for a fast Jira alternative for a 20-person team",
            snippet:
              "Jira takes forever to load and our sprint planning meetings stall out every week.",
            url: "https://example.com/thread/123",
            intentType: "Competitor Switch",
            matchReason:
              "Actively seeking a faster alternative to Jira for engineering sprints.",
          },
        });

        assert.equal(result.provider, "template");
        assert.equal(
          result.safetyPassed,
          true,
          `Expected safetyPassed=true for ${platform}/${tone}, failed: ${JSON.stringify(
            result.safetyChecks.filter((c) => !c.passed)
          )}`
        );
        assert.equal(
          emojiPattern.test(result.replyText),
          false,
          `Unexpected emoji in ${platform}/${tone}`
        );
        if (platform === "x") {
          assert.ok(
            result.charCount <= 280,
            `Expected X reply <= 280 chars, got ${result.charCount}`
          );
        }
        if (platform === "bluesky") {
          assert.ok(
            result.charCount <= 300,
            `Expected Bluesky reply <= 300 chars, got ${result.charCount}`
          );
        }
      }
    }
  } finally {
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    if (prevOpenAi !== undefined) process.env.OPENAI_API_KEY = prevOpenAi;
  }
});
