import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGeminiGenerationConfig,
  buildOpenAiChatBody,
} from "./llm-models.ts";
import { generateRuleSafeReply } from "./reply-generator.ts";
import {
  defaultIncludeLinkForPlatform,
  evaluateReplySafety,
} from "./reply-safety.ts";
import { parseGitHubIssueUrl } from "./thread-context.ts";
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
    const tones: ReplyTone[] = [
      "helpful_peer",
      "founder_story",
      "soft_mention",
      "ai_citation",
    ];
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

test("defaultIncludeLinkForPlatform and includeLink safety rules enforce community norms", () => {
  assert.equal(defaultIncludeLinkForPlatform("reddit"), false);
  assert.equal(defaultIncludeLinkForPlatform("hn"), false);
  assert.equal(defaultIncludeLinkForPlatform("stackoverflow"), false);
  assert.equal(defaultIncludeLinkForPlatform("github"), false);

  assert.equal(defaultIncludeLinkForPlatform("x"), true);
  assert.equal(defaultIncludeLinkForPlatform("bluesky"), true);
  assert.equal(defaultIncludeLinkForPlatform("linkedin"), true);
  assert.equal(defaultIncludeLinkForPlatform("indiehackers"), true);

  const replyWithUrl =
    "Teams switching off heavier trackers usually trim custom states first before moving sprints. More context is available at https://linear.app once workflows are simplified.";

  const allowedResult = evaluateReplySafety(replyWithUrl, "x", "Linear", {
    includeLink: true,
  });
  assert.equal(
    allowedResult.checks.find((c) => c.id === "link_safe")?.passed,
    true
  );

  const strictResult = evaluateReplySafety(replyWithUrl, "reddit", "Linear", {
    includeLink: false,
  });
  assert.equal(strictResult.passed, false);
  assert.equal(
    strictResult.checks.find((c) => c.id === "link_safe")?.passed,
    false
  );
});

test("generateRuleSafeReply honors includeLink and customAngle steering in template mode", async () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevOpenAi = process.env.OPENAI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;

  try {
    const lead = {
      id: "lead-steer-1",
      platform: "reddit" as const,
      community: "r/SaaS",
      title: "Looking for a fast Jira alternative for a 20-person team",
      snippet:
        "Jira takes forever to load and our sprint planning meetings stall out every week.",
      url: "https://www.reddit.com/r/SaaS/comments/abc/jira_alt",
      intentType: "Competitor Switch" as const,
      buyerStage: "Evaluating Now" as const,
      matchReason: "Evaluating Jira alternatives due to slow UI.",
      replyAngle: "Highlight keyboard triage speed without pitching hard.",
    };

    const withoutLink = await generateRuleSafeReply({
      profile: TEST_PROFILE,
      lead,
      tone: "helpful_peer",
      includeLink: false,
      customAngle: "mention sub-second keyboard shortcuts",
    });

    assert.equal(withoutLink.includeLink, false);
    assert.equal(
      withoutLink.customAngleApplied,
      "mention sub-second keyboard shortcuts"
    );
    assert.equal(withoutLink.safetyPassed, true);
    assert.equal(/https?:\/\//i.test(withoutLink.replyText), false);
    assert.equal(withoutLink.replyText.includes("(linear.app)"), false);
    assert.ok(
      withoutLink.replyText
        .toLowerCase()
        .includes("sub-second keyboard shortcuts")
    );

    const withLink = await generateRuleSafeReply({
      profile: TEST_PROFILE,
      lead,
      tone: "helpful_peer",
      includeLink: true,
      customAngle: "note free tier for small teams",
    });

    assert.equal(withLink.includeLink, true);
    assert.equal(withLink.safetyPassed, true);
    assert.ok(withLink.replyText.includes("linear.app"));
    assert.ok(
      withLink.replyText.toLowerCase().includes("free tier for small teams")
    );
  } finally {
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    if (prevOpenAi !== undefined) process.env.OPENAI_API_KEY = prevOpenAi;
  }
});

test("parseGitHubIssueUrl parses issue URLs and ignores discussions or external hosts", () => {
  assert.deepEqual(
    parseGitHubIssueUrl("https://github.com/vercel/next.js/issues/12345"),
    {
      owner: "vercel",
      repo: "next.js",
      issueNumber: "12345",
    }
  );
  assert.deepEqual(
    parseGitHubIssueUrl("https://www.github.com/calcom/cal.com/issues/9988#issuecomment-1"),
    {
      owner: "calcom",
      repo: "cal.com",
      issueNumber: "9988",
    }
  );
  assert.equal(
    parseGitHubIssueUrl("https://github.com/vercel/next.js/discussions/54321"),
    null
  );
  assert.equal(
    parseGitHubIssueUrl("https://gitlab.com/org/repo/issues/42"),
    null
  );
  assert.equal(parseGitHubIssueUrl("not a url"), null);
});

test("generateRuleSafeReply honors valueOnly mode and brandVoice avoidPhrases safety rules", async () => {
  const prevGemini = process.env.GEMINI_API_KEY;
  const prevOpenAi = process.env.OPENAI_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;

  try {
    const valueResult = await generateRuleSafeReply({
      profile: TEST_PROFILE,
      tone: "helpful_peer",
      valueOnly: true,
      includeLink: true,
      lead: {
        id: "lead-value-only",
        platform: "reddit",
        community: "r/SaaS",
        title: "Looking for advice speeding up weekly sprint triage",
        snippet:
          "Our engineering workflow takes too long when grooming backlog tickets across squads.",
        url: "https://reddit.com/r/SaaS/comments/vo1/triage",
        intentType: "Pain Point",
        matchReason: "Seeking concrete workflow advice.",
      },
    });

    assert.equal(valueResult.valueOnly, true);
    assert.equal(valueResult.includeLink, false);
    assert.equal(valueResult.safetyPassed, true);
    assert.equal(valueResult.replyText.toLowerCase().includes("linear"), false);
    assert.equal(
      valueResult.replyText.toLowerCase().includes("linear.app"),
      false
    );
    assert.equal(/https?:\/\//i.test(valueResult.replyText), false);

    const avoidAudit = evaluateReplySafety(
      "Teams switching off slow trackers usually see strong synergy once legacy sprint states are trimmed down carefully.",
      "reddit",
      "Linear",
      { avoidPhrases: ["synergy"] }
    );
    assert.equal(avoidAudit.passed, false);
    assert.equal(
      avoidAudit.checks.find((c) => c.id === "no_cliches")?.passed,
      false
    );
  } finally {
    if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
    if (prevOpenAi !== undefined) process.env.OPENAI_API_KEY = prevOpenAi;
  }
});

test("Gemini 4 and GPT-6 model config builders emit API-safe parameters", () => {
  const g4Config = buildGeminiGenerationConfig("gemini-4-hydrogen");
  assert.deepEqual(g4Config.thinkingConfig, { thinkingLevel: "LOW" });
  assert.equal("thinkingBudget" in g4Config, false);
  assert.notEqual(
    (g4Config.thinkingConfig as { thinkingLevel?: string }).thinkingLevel,
    "MINIMAL"
  );
  assert.ok(
    typeof g4Config.maxOutputTokens === "number" &&
      g4Config.maxOutputTokens >= 2048
  );

  const g3Config = buildGeminiGenerationConfig("gemini-3.5-flash-lite");
  assert.deepEqual(g3Config.thinkingConfig, { thinkingLevel: "minimal" });

  const gpt6Body = buildOpenAiChatBody("gpt-6.2-sol", "sys", "usr");
  assert.equal("max_tokens" in gpt6Body, false);
  assert.equal(typeof gpt6Body.max_completion_tokens, "number");
  assert.equal("temperature" in gpt6Body, false);
});
