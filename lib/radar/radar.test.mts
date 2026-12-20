import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeNextPath } from "../auth/redirect.ts";
import {
  claimCachedScanUser,
  listCachedScansForUser,
  setCachedScan,
} from "./cache.ts";
import { getCommunityNormCue } from "./community-norms.ts";
import { extractDomainPreview } from "./domain.ts";
import {
  matchesExpectedPlatform,
  mergeAndDeduplicateCandidates,
  unwrapSearchResultUrl,
} from "./fetchers.ts";
import { isNoiseOrSelfPromo } from "./filters.ts";
import { evaluateGeoCitationFit } from "./geo.ts";
import {
  buildRedditSearchQuery,
  expandCompetitorSpelling,
  parseApifyLinkedInPosts,
  parseNativeRedditComments,
  parseScrapeCreatorsLinkedInPosts,
  parseScrapeCreatorsRedditPosts,
} from "./native-fetchers.ts";
import {
  parseScrapeCreatorsXTweets,
  sanitizeXQueryForScrapeCreators,
  hydrateXTweet,
} from "./x-provider.ts";
import {
  buildCompetitorProfile,
  extractProductProfile,
  getDisplayCompetitors,
  buildBroaderCategoryProfile,
} from "./profiler.ts";
import {
  isSelfBrandCompetitor,
  sanitizeCompetitorsForProduct,
  truncateAtWord,
} from "./domain.ts";
import { applyServerPaywall } from "./redact.ts";
import {
  applyDiversityCap,
  rerankCandidatesWithVoyage,
  resolveVoyageRerankEndpoint,
} from "./reranker.ts";
import {
  isStealthSelfPromo,
  scoreCandidateHeuristically,
} from "./scorer.ts";
import {
  isBlockedSsrfHost,
  isPrivateOrReservedIp,
  validateTargetUrl,
} from "./scrape.ts";
import type { ScoredLead } from "./types.ts";

function makeScoredLead(index: number): ScoredLead {
  const platforms = ["reddit", "hn", "x", "linkedin"] as const;
  const intents = [
    "Tool Request",
    "Competitor Switch",
    "Pain Point",
  ] as const;
  const platform = platforms[index % platforms.length];
  const intentType = intents[index % intents.length];

  return {
    id: `lead-${index}`,
    platform,
    community: platform === "reddit" ? "r/SaaS" : "Ask HN",
    author: `founder${index}`,
    authorHeadline: `CTO at Acme ${index}`,
    authorFollowers: 1500 + index * 100,
    engagementCount: 12 + index,
    title: `Secret Thread Title ${index} Looking for Jira alternative`,
    snippet: `Secret snippet body ${index} discussing pricing and migration.`,
    url: `https://example-forum.com/thread/${index}`,
    postedAt: `${index + 1}h ago`,
    postedTimestamp: 1_700_000_000 - index * 3600,
    score: Number((9.8 - index * 0.2).toFixed(1)),
    fitScore: Number((9.7 - index * 0.2).toFixed(1)),
    urgencyScore: Number((9.6 - index * 0.2).toFixed(1)),
    ranksOnGoogle: index === 0 || index === 3,
    intentType,
    buyerStage: "Evaluating Now",
    matchReason: `Secret match reason ${index} tying thread to Linear.`,
    replyAngle: `Secret reply angle ${index} for Linear.`,
    supportingQuote: `Secret quote body ${index} looking for an alternative.`,
  };
}

test("SSRF guard rejects loopback, metadata, localhost, and private hosts", () => {
  const blockedUrls = [
    "http://127.0.0.1",
    "http://127.0.0.1:8080/admin",
    "http://169.254.169.254",
    "http://169.254.169.254/latest/meta-data/",
    "http://localhost:3000",
    "http://localhost",
    "http://10.0.0.1",
    "http://172.16.0.1",
    "http://192.168.1.1",
    "http://0.0.0.0",
    "http://[::1]:3000",
    "http://[fe80::1]",
    "http://service.local",
    "http://metadata.internal",
    "ftp://linear.app",
    "https://user:pass@linear.app",
  ];

  for (const url of blockedUrls) {
    const result = validateTargetUrl(url);
    assert.equal(result.ok, false, `Expected ${url} to be rejected`);
  }

  assert.equal(isBlockedSsrfHost("127.0.0.1"), true);
  assert.equal(isBlockedSsrfHost("169.254.169.254"), true);
  assert.equal(isBlockedSsrfHost("localhost"), true);
  assert.equal(isPrivateOrReservedIp("::ffff:127.0.0.1"), true);
  assert.equal(isPrivateOrReservedIp("::ffff:7f00:1"), true);
  assert.equal(isPrivateOrReservedIp("8.8.8.8"), false);

  const valid = validateTargetUrl("linear.app");
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.url, "https://linear.app");
    assert.equal(valid.host, "linear.app");
  }
});

test("applyServerPaywall strips sensitive fields on Free plan for indices >= 3", () => {
  const leads = Array.from({ length: 6 }, (_, i) => makeScoredLead(i));
  const redacted = applyServerPaywall(leads, false, 3);

  assert.equal(redacted.length, 6);

  for (let i = 0; i < 3; i += 1) {
    const item = redacted[i];
    assert.equal(item.locked, false);
    assert.equal(item.url, leads[i].url);
    assert.equal(item.title, leads[i].title);
    assert.equal(item.snippet, leads[i].snippet);
    assert.equal(item.author, leads[i].author);
    assert.equal(item.matchReason, leads[i].matchReason);
    assert.equal(item.replyAngle, leads[i].replyAngle);
    assert.equal(item.buyerStage, "Evaluating Now");
  }

  for (let i = 3; i < 6; i += 1) {
    const item = redacted[i];
    assert.equal(item.locked, true);
    assert.equal(item.url, null);
    assert.equal(item.title, null);
    assert.equal(item.snippet, null);
    assert.equal(item.author, null);
    assert.equal(item.matchReason, null);
    assert.equal(item.replyAngle, null);
    assert.equal(item.supportingQuote, null);
    assert.equal(item.buyerStage, "Evaluating Now");
    assert.equal(item.ranksOnGoogle, i === 3);
    if (item.locked) {
      assert.ok(item.redactedTitleHint.includes(item.intentType));
      assert.equal(item.redactedTitleHint.includes("Secret Thread Title"), false);
      assert.equal(item.redactedTitleHint.includes("Secret snippet body"), false);
      assert.equal(item.redactedTitleHint.includes("Secret quote body"), false);
      assert.equal(item.redactedTitleHint.includes("Secret reply angle"), false);
    }
  }
});

test("applyServerPaywall returns all leads unlocked for Pro users", () => {
  const leads = Array.from({ length: 6 }, (_, i) => makeScoredLead(i));
  const unlocked = applyServerPaywall(leads, true, 3);

  assert.equal(unlocked.length, 6);
  for (let i = 0; i < 6; i += 1) {
    const item = unlocked[i];
    assert.equal(item.locked, false);
    assert.equal(item.url, leads[i].url);
    assert.equal(item.title, leads[i].title);
    assert.equal(item.snippet, leads[i].snippet);
    assert.equal(item.author, leads[i].author);
    assert.equal(item.matchReason, leads[i].matchReason);
  }
});

test("unwrapSearchResultUrl decodes Google wrappers and strips tracking params", () => {
  const googleUrlRedirect =
    "https://www.google.com/url?q=https%3A%2F%2Fwww.reddit.com%2Fr%2FSaaS%2Fcomments%2F1abc123%2Flooking_for_tool%2F%3Futm_source%3Dgoogle%26gclid%3D999";
  assert.equal(
    unwrapSearchResultUrl(googleUrlRedirect),
    "https://www.reddit.com/r/SaaS/comments/1abc123/looking_for_tool"
  );

  const nestedGotoRedirect =
    "https://www.google.com/goto?url=https%3A%2F%2Fwww.google.com%2Furl%3Fq%3Dhttps%253A%252F%252Fx.com%252Ffounder%252Fstatus%252F123456%253Ffbclid%253Dabc";
  assert.equal(
    unwrapSearchResultUrl(nestedGotoRedirect),
    "https://x.com/founder/status/123456"
  );

  const opaqueGoogleGoto =
    "https://www.google.com/goto?url=CAESfQHEIkXX9Y121XVRksrRFFJhx85";
  const unwrappedOpaque = unwrapSearchResultUrl(opaqueGoogleGoto);
  assert.ok(unwrappedOpaque?.startsWith("https://www.google.com/goto"));
  assert.equal(matchesExpectedPlatform(unwrappedOpaque!, "reddit"), false);
  assert.equal(matchesExpectedPlatform(unwrappedOpaque!, "x"), false);
});

test("matchesExpectedPlatform validates Reddit, X, and LinkedIn post URLs strictly", () => {
  assert.equal(
    matchesExpectedPlatform(
      "https://www.reddit.com/r/SaaS/comments/1abc123/need_alternative",
      "reddit"
    ),
    true
  );
  assert.equal(
    matchesExpectedPlatform("https://www.reddit.com/r/SaaS", "reddit"),
    false
  );
  assert.equal(
    matchesExpectedPlatform(
      "https://thedigitalprojectmanager.com/tools/best-jira-alternatives",
      "x"
    ),
    false
  );
  assert.equal(
    matchesExpectedPlatform("https://x.com/devfounder/status/189999999", "x"),
    true
  );
  assert.equal(
    matchesExpectedPlatform(
      "https://twitter.com/devfounder/status/189999999",
      "x"
    ),
    true
  );
  assert.equal(
    matchesExpectedPlatform(
      "https://www.linkedin.com/posts/janedoe_saas-tooling-activity-12345",
      "linkedin"
    ),
    true
  );
  assert.equal(
    matchesExpectedPlatform(
      "https://www.linkedin.com/feed/update/urn:li:activity:12345",
      "linkedin"
    ),
    true
  );
  assert.equal(
    matchesExpectedPlatform("https://www.linkedin.com/in/janedoe", "linkedin"),
    false
  );
  assert.equal(
    matchesExpectedPlatform(
      "https://bsky.app/profile/founder.bsky.social/post/3l7abcdef",
      "bluesky"
    ),
    true
  );
  assert.equal(
    matchesExpectedPlatform(
      "https://bsky.app/profile/founder.bsky.social",
      "bluesky"
    ),
    false
  );
  assert.equal(
    matchesExpectedPlatform(
      "https://github.com/org/repo/discussions/42",
      "github"
    ),
    true
  );
  assert.equal(
    matchesExpectedPlatform("https://github.com/org/repo/issues/128", "github"),
    true
  );
  assert.equal(
    matchesExpectedPlatform("https://github.com/org/repo", "github"),
    false
  );
  assert.equal(
    matchesExpectedPlatform(
      "https://www.indiehackers.com/post/what-scheduling-tool-1234",
      "indiehackers"
    ),
    true
  );
  assert.equal(
    matchesExpectedPlatform("https://www.indiehackers.com/group/saas", "indiehackers"),
    false
  );
});

test("buildCompetitorProfile generates valid competitor-switch queries across all platforms", () => {
  const profile = buildCompetitorProfile("Jira");
  assert.equal(profile.scanMode, "competitor");
  assert.equal(profile.isTechnical, true);
  assert.equal(profile.host, "jira");
  assert.ok(profile.competitors.includes("Jira"));
  assert.ok(profile.queries.reddit.length >= 2);
  assert.ok(profile.queries.x.length >= 1);
  assert.ok(profile.queries.linkedin.length >= 1);
  assert.ok(profile.queries.hn.length >= 2);
  assert.ok(profile.queries.bluesky.length >= 1);
  assert.ok(profile.queries.github.length >= 1);
  assert.ok(profile.queries.indiehackers.length >= 1);
  assert.ok(profile.queries.stackoverflow.length >= 1);
});

test("sanitizeNextPath only permits safe relative app paths", () => {
  assert.equal(sanitizeNextPath("/dashboard"), "/dashboard");
  assert.equal(
    sanitizeNextPath("/dashboard?scanId=abc&view=pipeline"),
    "/dashboard?scanId=abc&view=pipeline"
  );
  assert.equal(sanitizeNextPath("https://evil.com/phish"), "/dashboard");
  assert.equal(sanitizeNextPath("//evil.com/phish"), "/dashboard");
  assert.equal(sanitizeNextPath("/\\evil.com"), "/dashboard");
  assert.equal(sanitizeNextPath("javascript:alert(1)"), "/dashboard");
  assert.equal(sanitizeNextPath(""), "/dashboard");
});

test("claimCachedScanUser attaches anonymous scans cleanly without stealing", () => {
  setCachedScan({
    scanId: "anon-scan-1",
    userId: null,
    scannedAt: "2026-12-18T00:00:00.000Z",
    durationMs: 1200,
    profile: {
      url: "https://linear.app",
      host: "linear.app",
      productName: "Linear",
      oneLiner: "Issue tracking",
      category: "DevTools",
      isTechnical: true,
      scanMode: "url",
      competitors: ["Jira"],
      painKeywords: ["slow"],
    },
    sourcesUsed: {
      serper: true,
      hnAlgolia: true,
      stackExchange: false,
      jinaFallback: false,
      llm: "gemini",
    },
    scoredLeads: [makeScoredLead(0)],
  });

  assert.equal(claimCachedScanUser("anon-scan-1", "user-a"), true);
  assert.equal(claimCachedScanUser("anon-scan-1", "user-b"), false);

  const userAScans = listCachedScansForUser("user-a");
  assert.equal(userAScans.length, 1);
  assert.equal(userAScans[0].scanId, "anon-scan-1");
  assert.equal(listCachedScansForUser("user-b").length, 0);
});

test("isNoiseOrSelfPromo drops own host, hiring, short snippets, and pure self-promo", () => {
  assert.equal(
    isNoiseOrSelfPromo(
      {
        url: "https://linear.app/changelog/jan-2026",
        title: "Looking for an issue tracker",
        snippet: "Long enough snippet discussing issue tracking workflows.",
      },
      "linear.app"
    ),
    true
  );

  assert.equal(
    isNoiseOrSelfPromo(
      {
        url: "https://news.ycombinator.com/item?id=123",
        title: "Show HN: We built a brand new task manager for startups",
        snippet: "Launching today with keyboard shortcuts and fast sync.",
      },
      "linear.app"
    ),
    true
  );

  assert.equal(
    isNoiseOrSelfPromo(
      {
        url: "https://news.ycombinator.com/item?id=456",
        title: "Ask HN: Who is hiring (December 2026)?",
        snippet: "We're hiring senior TypeScript engineers in remote US.",
      },
      "linear.app"
    ),
    true
  );

  assert.equal(
    isNoiseOrSelfPromo(
      {
        url: "https://www.reddit.com/r/SaaS/comments/abc/short",
        title: "Tool recommendation?",
        snippet: "Too short",
      },
      "linear.app"
    ),
    true
  );

  assert.equal(
    isNoiseOrSelfPromo(
      {
        url: "https://www.reddit.com/r/SaaS/comments/xyz/jira_alt",
        title: "Looking for a Jira alternative for a 20-person team",
        snippet:
          "Jira is way too slow for our engineering sprints. Anyone recommend something faster?",
      },
      "linear.app"
    ),
    false
  );
});

test("extractDomainPreview normalizes valid domains and rejects partial or unsafe strings", () => {
  assert.equal(extractDomainPreview("https://www.linear.app/pricing"), "linear.app");
  assert.equal(extractDomainPreview("cal.com"), "cal.com");
  assert.equal(extractDomainPreview("posthog.com"), "posthog.com");
  assert.equal(extractDomainPreview("   "), null);
  assert.equal(extractDomainPreview("linear"), null);
  assert.equal(extractDomainPreview("localhost"), null);
  assert.equal(extractDomainPreview("127.0.0.1"), null);
  assert.equal(extractDomainPreview("cal.c"), null);
  assert.equal(extractDomainPreview("not a url"), null);
});

test("evaluateGeoCitationFit detects high-citation discussion threads and avoids ephemeral social posts", () => {
  const redditMatch = evaluateGeoCitationFit({
    platform: "reddit",
    title: "Best alternative to Jira for fast startups?",
    score: 8.8,
    intentType: "Competitor Switch",
    ranksOnGoogle: true,
  });
  assert.equal(redditMatch.geoCandidate, true);
  assert.ok(redditMatch.geoReason?.includes("Google"));

  const xPost = evaluateGeoCitationFit({
    platform: "x",
    title: "Looking for best Jira alternative right now",
    score: 9.2,
    intentType: "Competitor Switch",
    ranksOnGoogle: true,
  });
  assert.equal(xPost.geoCandidate, false);
  assert.equal(xPost.geoReason, null);
});

test("getCommunityNormCue returns specific subreddit/community cues and strictLinks flag", () => {
  const saasCue = getCommunityNormCue("reddit", "r/SaaS");
  assert.equal(saasCue.strictLinks, true);
  assert.ok(saasCue.summary.toLowerCase().includes("r/saas"));

  const xCue = getCommunityNormCue("x", "@founder");
  assert.equal(xCue.strictLinks, false);
  assert.ok(xCue.summary.length > 15);
});

test("isNoiseOrSelfPromo drops threads matching excludeKeywords", () => {
  const candidate = {
    url: "https://www.reddit.com/r/SaaS/comments/xyz/pricing_issue",
    title: "Need an enterprise compliance vendor for healthcare teams",
    snippet:
      "We are actively evaluating alternatives to our current billing stack for Q2.",
  };

  assert.equal(isNoiseOrSelfPromo(candidate, "linear.app", []), false);
  assert.equal(
    isNoiseOrSelfPromo(candidate, "linear.app", ["healthcare"]),
    true
  );
  assert.equal(isNoiseOrSelfPromo(candidate, "linear.app", ["crypto"]), false);
});

test("parseScrapeCreatorsRedditPosts extracts full selftext and skips removed posts", () => {
  const posts = parseScrapeCreatorsRedditPosts(
    {
      posts: [
        {
          subreddit: "SaaS",
          author: "b2bfounder",
          title: "Anyone switching off Jira for sprint tracking?",
          selftext:
            "Our 25-person engineering org finds Jira way too heavy and slow for weekly planning.",
          permalink: "/r/SaaS/comments/abc123/anyone_switching_off_jira/",
          created_utc: Math.floor(Date.now() / 1000) - 7200,
          score: 18,
          num_comments: 9,
        },
        {
          subreddit: "SaaS",
          author: "[deleted]",
          title: "Deleted placeholder thread",
          selftext: "[removed]",
          permalink: "/r/SaaS/comments/del999/deleted/",
        },
      ],
    },
    "linear.app",
    []
  );

  assert.equal(posts.length, 1);
  assert.equal(posts[0].community, "r/SaaS");
  assert.equal(posts[0].author, "u/b2bfounder");
  assert.equal(posts[0].engagementCount, 27);
  assert.ok(posts[0].fullBodyPreview?.includes("25-person engineering org"));
});

test("parseScrapeCreatorsXTweets parses 64-bit string IDs, author fields, and filters retweets", () => {
  const posts = parseScrapeCreatorsXTweets(
    {
      tweets: [
        {
          id_str: "1900012345678901234",
          url: "https://twitter.com/sarahdev/status/1900012345678901234",
          text: "Looking for a fast Jira alternative for a 20-person product team.",
          created_at: new Date(Date.now() - 3600_000).toISOString(),
          likeCount: 14,
          replyCount: 5,
          retweetCount: 1,
          author: {
            userName: "sarahdev",
            description: "VP Engineering @ AcmeLabs",
            followers: 8400,
          },
        },
        {
          legacy: {
            id_str: "1900012345678909999",
            full_text: "Looking for a Linear alternative with better reporting today.",
            favorite_count: 3,
            reply_count: 2,
            retweet_count: 1,
            created_at: "2026-12-18T10:00:00Z",
            retweeted_status_result: null,
          },
          core: {
            user_results: {
              result: {
                legacy: {
                  screen_name: "malikbuilds",
                  name: "Malik",
                  description: "Founder building ops tools",
                  followers_count: 1200,
                },
              },
            },
          },
        },
        {
          id: "190002",
          url: "https://x.com/spammer/status/190002",
          text: "RT @someone: Looking for a fast Jira alternative right now",
          isRetweet: true,
          author: { userName: "spammer", followers: 10 },
        },
      ],
    },
    "linear.app",
    []
  );

  assert.equal(posts.length, 2);
  assert.equal(posts[0].author, "@sarahdev");
  assert.equal(posts[0].authorHeadline, "VP Engineering @ AcmeLabs");
  assert.equal(posts[0].authorFollowers, 8400);
  assert.equal(posts[0].engagementCount, 20);
  assert.equal(posts[0].url, "https://x.com/sarahdev/status/1900012345678901234");
  // 64-bit ID preserved exactly as a string
  assert.equal(
    posts[1].url,
    "https://x.com/malikbuilds/status/1900012345678909999"
  );
  assert.equal(posts[1].author, "@malikbuilds");
  assert.equal(posts[1].authorHeadline, "Founder building ops tools");
  assert.equal(posts[1].engagementCount, 6);
});

test("sanitizeXQueryForScrapeCreators strips X-only operators", () => {
  const cleaned = sanitizeXQueryForScrapeCreators(
    '(jira OR "Jira alternative") (alternative OR pricing) -is:retweet -filter:retweets lang:en since:2026-11-01 until:2026-12-01 min_faves:3 -filter:replies'
  );
  assert.ok(!/filter:/i.test(cleaned));
  assert.ok(!/since:/i.test(cleaned));
  assert.ok(!/until:/i.test(cleaned));
  assert.ok(!/min_faves:/i.test(cleaned));
  assert.ok(!/lang:/i.test(cleaned));
  assert.ok(cleaned.includes("jira"));
  assert.ok(cleaned.includes("alternative"));
  assert.ok(!/\s{2,}/.test(cleaned));
});

test("hydrateXTweet maps ScrapeCreators tweet payloads into Reply Studio context", async () => {
  const prevKey = process.env.SCRAPECREATORS_API_KEY;
  process.env.SCRAPECREATORS_API_KEY = "test-key";
  try {
    const fakeFetch = (async () =>
      new Response(
        JSON.stringify({
          id_str: "1900012345678901234",
          text: "Looking for a fast Jira alternative for a 20-person team.",
          created_at: "2026-12-18T10:00:00Z",
          likeCount: 14,
          replyCount: 5,
          retweetCount: 1,
          author: {
            userName: "sarahdev",
            name: "Sarah Dev",
            description: "VP Engineering @ AcmeLabs",
            followers: 8400,
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )) as unknown as typeof fetch;
    const hydrated = await hydrateXTweet(
      "https://x.com/sarahdev/status/1900012345678901234",
      { fetchImpl: fakeFetch }
    );
    assert.ok(hydrated);
    assert.equal(hydrated?.id, "1900012345678901234");
    assert.equal(hydrated?.authorHandle, "@sarahdev");
    assert.equal(hydrated?.authorFollowers, 8400);
    assert.equal(hydrated?.likeCount, 14);
    assert.equal(hydrated?.replyCount, 5);
    assert.equal(
      hydrated?.url,
      "https://x.com/sarahdev/status/1900012345678901234"
    );
  } finally {
    if (prevKey === undefined) delete process.env.SCRAPECREATORS_API_KEY;
    else process.env.SCRAPECREATORS_API_KEY = prevKey;
  }
});

test("LinkedIn native parsers extract author headlines from ScrapeCreators and Apify payloads", () => {
  const apifyPosts = parseApifyLinkedInPosts([
    {
      linkedinUrl: "https://www.linkedin.com/posts/alex-cto_pm-activity-12345",
      content:
        "Evaluating lighter issue trackers this quarter because Jira slows down triage.",
      author: {
        name: "Alex Rivera",
        headline: "CTO at Horizon Cloud",
      },
      engagement: { likes: 22, comments: 7 },
    },
  ]);

  assert.equal(apifyPosts.length, 1);
  assert.equal(apifyPosts[0].author, "Alex Rivera");
  assert.equal(apifyPosts[0].authorHeadline, "CTO at Horizon Cloud");
  assert.equal(apifyPosts[0].engagementCount, 29);

  const scPosts = parseScrapeCreatorsLinkedInPosts({
    posts: [
      {
        url: "https://www.linkedin.com/posts/maya-ops_tools-activity-67890",
        text: "Anyone using an alternative to Jira for customer engineering escalations?",
        authorName: "Maya Chen",
        authorHeadline: "Head of Operations",
        numLikes: 11,
        numComments: 4,
      },
    ],
  });

  assert.equal(scPosts.length, 1);
  assert.equal(scPosts[0].author, "Maya Chen");
  assert.equal(scPosts[0].authorHeadline, "Head of Operations");
  assert.equal(scPosts[0].engagementCount, 15);

  // Real ScrapeCreators schema: description + likeCount + commentCount + author.followers
  const realShapePosts = parseScrapeCreatorsLinkedInPosts({
    posts: [
      {
        url: "https://www.linkedin.com/posts/praveenax_opus-clip-alternative-activity-999",
        description:
          "Looking for an honest Opus Clip alternative that handles multi-speaker podcasts cleanly.",
        datePublished: "2026-12-08T03:52:08.618Z",
        author: { name: "Praveen Kumar", followers: 1591 },
        likeCount: 18,
        commentCount: 5,
      },
    ],
  });
  assert.equal(realShapePosts.length, 1);
  assert.equal(realShapePosts[0].author, "Praveen Kumar");
  assert.equal(realShapePosts[0].authorFollowers, 1591);
  assert.equal(realShapePosts[0].engagementCount, 23);
});

test("expandCompetitorSpelling splits CamelCase and collapses spaced brands", () => {
  const opus = expandCompetitorSpelling("OpusClip");
  assert.ok(opus.includes("OpusClip"));
  assert.ok(opus.includes("Opus Clip"));

  const spaced = expandCompetitorSpelling("Opus Clip");
  assert.ok(spaced.includes("Opus Clip"));
  assert.ok(spaced.includes("OpusClip"));

  const clickup = expandCompetitorSpelling("ClickUp");
  assert.ok(clickup.includes("ClickUp"));
  assert.ok(clickup.includes("Click Up"));
});

test("applyDiversityCap limits Reddit to <= 50% and reserves slots for X and LinkedIn", () => {
  const makeCand = (platform: "reddit" | "x" | "linkedin", i: number, score: number) => ({
    candidate: {
      id: `${platform}-${i}`,
      platform,
      community: platform === "reddit" ? "r/SaaS" : platform === "x" ? "@user" : "LinkedIn",
      author: null,
      title: `${platform} item ${i}`,
      snippet: `Snippet for ${platform} item ${i}`,
      url: `https://example.com/${platform}/${i}`,
      postedAt: "1d ago",
      postedTimestamp: 1_700_000_000,
      ranksOnGoogle: false,
    },
    score,
  });

  const ranked = [
    ...Array.from({ length: 14 }, (_, i) => makeCand("reddit", i, 0.9 - i * 0.01)),
    makeCand("x", 0, 0.35),
    makeCand("x", 1, 0.32),
    makeCand("linkedin", 0, 0.28),
    makeCand("linkedin", 1, 0.25),
  ];

  const capped = applyDiversityCap(ranked, 10);
  const redditCount = capped.filter((c) => c.platform === "reddit").length;
  const xCount = capped.filter((c) => c.platform === "x").length;
  const liCount = capped.filter((c) => c.platform === "linkedin").length;

  assert.ok(redditCount <= 5, `expected reddit <= 5, got ${redditCount}`);
  assert.equal(xCount, 2);
  assert.equal(liCount, 2);
});

test("stealth self-promo and affiliate shills score lower than genuine buyers", () => {
  const profile = {
    url: "https://clipsastra.com",
    host: "clipsastra.com",
    productName: "ClipsAstra",
    oneLiner: "AI video clipping for podcasts and creators",
    category: "Video Editing & Content Repurposing",
    competitors: ["OpusClip", "Munch"],
    painKeywords: ["video clipping", "podcast shorts"],
    isTechnical: false,
    scanMode: "url" as const,
    queries: { reddit: [], x: [], linkedin: [], hn: [], bluesky: [], github: [], indiehackers: [], stackoverflow: [] },
  };

  const shillText =
    "Disclosure: I run SaaS Specs and links below may earn me a commission. Here is my OpusClip alternative.";
  assert.equal(isStealthSelfPromo(shillText), true);

  const shillScore = scoreCandidateHeuristically(
    {
      id: "shill-1",
      platform: "reddit",
      community: "r/SaaS",
      author: "u/promo",
      title: "OpusClip alternative comparison",
      snippet: shillText,
      url: "https://reddit.com/r/SaaS/comments/shill1/opus/",
      postedAt: "1d ago",
      postedTimestamp: 1_700_000_000,
      ranksOnGoogle: false,
    },
    profile
  );

  const buyerScore = scoreCandidateHeuristically(
    {
      id: "buyer-1",
      platform: "reddit",
      community: "r/podcasting",
      author: "u/creator",
      title: "What's a cheaper alternative to OpusClip?",
      snippet: "OpusClip pricing jumped and our podcast editing workflow takes hours. Looking for recommendations.",
      url: "https://reddit.com/r/podcasting/comments/buyer1/opus/",
      postedAt: "1d ago",
      postedTimestamp: 1_700_000_000,
      ranksOnGoogle: false,
    },
    profile
  );

  assert.ok(
    shillScore.score < buyerScore.score,
    `expected shill (${shillScore.score}) < buyer (${buyerScore.score})`
  );
  assert.ok(shillScore.score < 5.2, `expected shill below MIN_SCORE, got ${shillScore.score}`);
});

test("mergeAndDeduplicateCandidates preserves ranksOnGoogle while enriching native metadata", () => {
  const merged = mergeAndDeduplicateCandidates(
    [
      {
        id: "serper-1",
        platform: "reddit",
        community: "r/SaaS",
        author: null,
        title: "Looking for Jira alternative?",
        snippet: "Short Google snippet about switching.",
        url: "https://www.reddit.com/r/SaaS/comments/abc123/looking_for_jira_alternative/",
        postedAt: "3d ago",
        postedTimestamp: 1_700_000_000,
        serperPosition: 2,
        ranksOnGoogle: true,
      },
      {
        id: "native-1",
        platform: "reddit",
        community: "r/SaaS",
        author: "u/founder42",
        authorHeadline: "SaaS Founder",
        authorFollowers: 3200,
        engagementCount: 24,
        fullBodyPreview:
          "Detailed native Reddit body explaining exact team workflow and frustration with legacy issue tracking.",
        title: "Looking for Jira alternative?",
        snippet:
          "Detailed native Reddit body explaining exact team workflow and frustration with legacy issue tracking.",
        url: "https://reddit.com/r/SaaS/comments/abc123/looking_for_jira_alternative/?utm_source=share",
        postedAt: "3d ago",
        postedTimestamp: 1_700_000_000,
        ranksOnGoogle: false,
      },
    ],
    "linear.app",
    []
  );

  assert.equal(merged.length, 1);
  assert.equal(merged[0].ranksOnGoogle, true);
  assert.equal(merged[0].author, "u/founder42");
  assert.equal(merged[0].authorHeadline, "SaaS Founder");
  assert.equal(merged[0].authorFollowers, 3200);
  assert.equal(merged[0].engagementCount, 24);
  assert.ok(merged[0].fullBodyPreview?.includes("Detailed native Reddit body"));
});

test("applyServerPaywall redacts authorHeadline and authorFollowers on locked rows", () => {
  const leads = Array.from({ length: 5 }, (_, idx) => makeScoredLead(idx));
  const freePublic = applyServerPaywall(leads, false);

  assert.equal(freePublic[0].locked, false);
  if (!freePublic[0].locked) {
    assert.equal(freePublic[0].authorHeadline, "CTO at Acme 0");
    assert.equal(freePublic[0].authorFollowers, 1500);
  }

  assert.equal(freePublic[3].locked, true);
  if (freePublic[3].locked) {
    assert.equal(freePublic[3].author, null);
    assert.equal(freePublic[3].authorHeadline, null);
    assert.equal(freePublic[3].authorFollowers, null);
    assert.equal(freePublic[3].engagementCount, null);
    assert.equal(freePublic[3].url, null);
    assert.equal(freePublic[3].snippet, null);
  }
});

test("resolveVoyageRerankEndpoint routes Atlas al-, Voyage pa-, and custom overrides accurately", () => {
  assert.equal(
    resolveVoyageRerankEndpoint("al-example-atlas-key"),
    "https://ai.mongodb.com/v1/rerank"
  );
  assert.equal(
    resolveVoyageRerankEndpoint("pa-example-voyage-key"),
    "https://api.voyageai.com/v1/rerank"
  );
  assert.equal(
    resolveVoyageRerankEndpoint("pa-any", "https://custom.proxy.dev/v1/"),
    "https://custom.proxy.dev/v1/rerank"
  );
  assert.equal(
    resolveVoyageRerankEndpoint("al-any", "https://custom.proxy.dev/v1/rerank"),
    "https://custom.proxy.dev/v1/rerank"
  );
});

test("parseNativeRedditComments extracts comment buyer asks and buildRedditSearchQuery stays concise", () => {
  const comments = parseNativeRedditComments(
    {
      comments: [
        {
          id: "c101",
          subreddit: "startups",
          author: "ops_lead",
          link_title: "What stack are you using for internal ops?",
          body: "We are looking for a Jira alternative that does not lag with 40 engineers.",
          permalink:
            "/r/startups/comments/xyz987/what_stack_are_you_using/c101/",
          created_utc: Math.floor(Date.now() / 1000) - 3600,
          score: 12,
        },
        {
          id: "c102",
          subreddit: "startups",
          author: "AutoModerator",
          body: "Reminder to read the sidebar rules before posting.",
          permalink: "/r/startups/comments/xyz987/what_stack/c102/",
        },
      ],
    },
    "linear.app",
    []
  );

  assert.equal(comments.length, 1);
  assert.equal(comments[0].platform, "reddit");
  assert.equal(comments[0].community, "r/startups");
  assert.equal(comments[0].author, "u/ops_lead");
  assert.equal(comments[0].title, "What stack are you using for internal ops?");
  assert.ok(comments[0].fullBodyPreview?.includes("Jira alternative"));

  const q = buildRedditSearchQuery({
    url: "https://linear.app",
    host: "linear.app",
    productName: "Linear",
    oneLiner: "Fast issue tracking",
    category: "Issue Tracking",
    isTechnical: true,
    scanMode: "url",
    competitors: ["Jira", "Asana"],
    painKeywords: ["slow"],
    queries: {
      reddit: [],
      x: [],
      linkedin: [],
      hn: [],
      bluesky: [],
      github: [],
      indiehackers: [],
      stackoverflow: [],
    },
  });
  assert.ok(q.length <= 65);
  assert.equal(/[()"]/.test(q), false);
});


test("URL mode never sets the scanned product's own brand as a comparing target", () => {
  assert.equal(isSelfBrandCompetitor("Botraai alternatives", "botraai.com", "Botraai"), true);
  assert.equal(isSelfBrandCompetitor("botraai", "botraai.com", "Botraai"), true);
  assert.equal(isSelfBrandCompetitor("botraai.com", "botraai.com", "Botraai"), true);
  assert.equal(isSelfBrandCompetitor("Intercom", "botraai.com", "Botraai"), false);

  const cleaned = sanitizeCompetitorsForProduct(
    ["Botraai alternatives", "botraai", "Intercom", "Chatbase"],
    "botraai.com",
    "Botraai"
  );
  assert.deepEqual(cleaned, ["Intercom", "Chatbase"]);
});

test("BotraAI meta description yields a real category and clean 4-5 competitor set", async () => {
  const scraped = {
    ok: true,
    url: "https://botraai.com",
    host: "botraai.com",
    title: "BotraAI — AI website support chatbot",
    description:
      "BotraAI learns your website and answers customer questions 24/7 with an AI support chatbot.",
    headings: ["BotraAI learns your website", "Answer customer questions 24/7"],
    bodyExcerpt:
      "BotraAI learns your website and answers customer questions 24/7. Add one script tag to give visitors instant AI support, capture leads, and reduce ticket volume without hiring more agents.",
    pagesAnalyzed: ["/"],
    usedJinaFallback: false,
  };

  // No LLM keys in unit tests -> deterministic heuristic extraction path.
  const { profile } = await extractProductProfile(scraped, undefined, undefined);
  assert.equal(profile.scanMode, "url");
  assert.notEqual(profile.category.toLowerCase(), "learns website");
  assert.ok(profile.category.length >= 3 && profile.category.split(/\s+/).length <= 4);
  assert.ok(profile.category.toLowerCase().includes("support"));
  assert.ok(profile.competitors.length >= 3);
  assert.ok(!profile.competitors.some((c) => c.toLowerCase().includes("botra")));
  assert.ok(profile.queries.reddit.every((q) => !q.toLowerCase().includes("botraai")));
  assert.ok(profile.queries.reddit.some((q) => /chatbot|intercom|customer support/i.test(q)));
  assert.equal(
    isSelfBrandCompetitor(profile.competitors[0], "botraai.com", profile.productName),
    false
  );
  assert.deepEqual(getDisplayCompetitors(profile), profile.competitors);
});

test("truncateAtWord never cuts a word in half", () => {
  const text = "BotraAI learns your website and answers customer questions 24/7";
  const cut = truncateAtWord(text, 24);
  assert.ok(cut.length <= 24);
  assert.ok(!cut.endsWith("boo"));
  assert.ok(text.includes(cut.replace(/\.\.\.$/, "")));
  assert.ok(cut.endsWith("..."));
  assert.equal(truncateAtWord("Short text", 40), "Short text");
});

test("broader category profile strips self-brand competitors", () => {
  const broader = buildBroaderCategoryProfile({
    url: "https://botraai.com",
    host: "botraai.com",
    productName: "Botraai",
    oneLiner: "AI support chatbot",
    category: "AI Customer Support Chatbot",
    isTechnical: false,
    scanMode: "url",
    competitors: ["Botraai alternatives", "Intercom"],
    painKeywords: ["support chatbot"],
    queries: {
      reddit: ["\"Botraai alternative\""],
      x: [],
      linkedin: [],
      hn: [],
      bluesky: [],
      github: [],
      indiehackers: [],
      stackoverflow: [],
    },
  });
  assert.deepEqual(broader.competitors, ["Intercom"]);
  assert.ok(broader.queries.reddit.every((q) => !/botraai/i.test(q)));
});


test("Voyage 429 cascades to Jina /v1/rerank and preserves ranking", async () => {
  const originalFetch = globalThis.fetch;
  const prevVoyage = process.env.VOYAGE_API_KEY;
  const prevVoyageBase = process.env.VOYAGE_API_BASE_URL;
  const prevJina = process.env.JINA_API_KEY;
  process.env.VOYAGE_API_KEY = "pa-test-voyage-key";
  process.env.JINA_API_KEY = "jina-test-key";
  delete process.env.VOYAGE_API_BASE_URL;

  const requestedUrls: string[] = [];
  const captured: { jinaBody: Record<string, unknown> | null } = { jinaBody: null };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    requestedUrls.push(url);
    if (url === "https://api.voyageai.com/v1/rerank") {
      return new Response(JSON.stringify({ detail: "rate limited" }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url === "https://api.jina.ai/v1/rerank") {
      captured.jinaBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      const headers = new Headers(init?.headers);
      assert.equal(headers.get("Authorization"), "Bearer jina-test-key");
      return new Response(
        JSON.stringify({
          results: [
            { index: 5, relevance_score: 0.98 },
            { index: 2, relevance_score: 0.91 },
            { index: 0, relevance_score: 0.84 },
            { index: 1, relevance_score: 0.7 },
            { index: 3, relevance_score: 0.6 },
            { index: 4, relevance_score: 0.5 },
            { index: 6, relevance_score: 0.4 },
            { index: 7, relevance_score: 0.3 },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    throw new Error(`Unexpected fetch: ${url}`);
  }) as typeof fetch;

  try {
    const profile = {
      url: "https://clipsastra.com",
      host: "clipsastra.com",
      productName: "ClipsAstra",
      oneLiner: "AI video clipping for podcasts and creators",
      category: "Video Editing & Content Repurposing",
      competitors: ["OpusClip"],
      painKeywords: [],
      isTechnical: false,
      scanMode: "url" as const,
      queries: { reddit: [], x: [], linkedin: [], hn: [], bluesky: [], github: [], indiehackers: [], stackoverflow: [] },
    };
    const candidates = Array.from({ length: 10 }, (_, i) => ({
      id: `cand-${i}`,
      platform: "reddit" as const,
      community: "r/SaaS",
      author: "u/tester",
      title: `Looking for an OpusClip alternative ${i}`,
      snippet: `Detailed buyer discussion ${i} about pricing and workflows.`,
      url: `https://www.reddit.com/r/SaaS/comments/abc${i}/opus/`,
      postedAt: "1d ago",
      postedTimestamp: 1_700_000_000,
      ranksOnGoogle: false,
    }));

    const result = await rerankCandidatesWithVoyage(candidates, profile, 8);
    assert.equal(result.usedVoyage, true);
    assert.equal(requestedUrls[0], "https://api.voyageai.com/v1/rerank");
    assert.equal(requestedUrls[1], "https://api.jina.ai/v1/rerank");
    const jinaBody = captured.jinaBody;
    assert.ok(jinaBody);
    assert.equal(jinaBody?.model, "jina-reranker-v3");
    assert.equal(jinaBody?.return_documents, false);
    assert.ok(Array.isArray(jinaBody?.documents));
    assert.equal((jinaBody?.documents as unknown[]).length, 10);
    assert.equal(jinaBody?.top_n, 8);
    assert.deepEqual(
      result.candidates.slice(0, 4).map((c) => c.id),
      ["cand-5", "cand-2", "cand-0", "cand-1"]
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (prevVoyage === undefined) delete process.env.VOYAGE_API_KEY;
    else process.env.VOYAGE_API_KEY = prevVoyage;
    if (prevVoyageBase === undefined) delete process.env.VOYAGE_API_BASE_URL;
    else process.env.VOYAGE_API_BASE_URL = prevVoyageBase;
    if (prevJina === undefined) delete process.env.JINA_API_KEY;
    else process.env.JINA_API_KEY = prevJina;
  }
});
