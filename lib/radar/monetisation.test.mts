import assert from "node:assert/strict";
import test from "node:test";
import {
  isValidPipelineStatus,
  mapSubscriptionStatusToPlan,
} from "./billing.ts";
import { applyServerPaywall } from "./redact.ts";
import type { ScoredLead } from "./types.ts";

function makeLead(index: number): ScoredLead {
  return {
    id: `lead-${index}`,
    platform: index % 2 === 0 ? "reddit" : "hn",
    community: index % 2 === 0 ? "r/SaaS" : "Ask HN",
    author: `user_${index}`,
    title: `Need tool recommendation #${index}`,
    snippet: `Looking for a reliable alternative to existing tools (#${index}).`,
    url: `https://news.ycombinator.com/item?id=${500000 + index}`,
    postedAt: "1h ago",
    postedTimestamp: 1_700_000_000,
    score: Number((9.5 - index * 0.2).toFixed(1)),
    fitScore: Number((9.5 - index * 0.2).toFixed(1)),
    urgencyScore: Number((9.3 - index * 0.2).toFixed(1)),
    ranksOnGoogle: index === 3,
    intentType: "Tool Request",
    matchReason: `Matches product category on lead ${index}.`,
    supportingQuote: `Looking for a reliable alternative (#${index}).`,
  };
}

test("applyServerPaywall transitions cached scan cleanly from redacted Free to unredacted Pro", () => {
  const cachedLeads = Array.from({ length: 6 }, (_, i) => makeLead(i));

  const freeView = applyServerPaywall(cachedLeads, false, 3);
  assert.equal(freeView.filter((l) => !l.locked).length, 3);
  assert.equal(freeView.filter((l) => l.locked).length, 3);
  for (let i = 3; i < 6; i += 1) {
    assert.equal(freeView[i].locked, true);
    assert.equal(freeView[i].url, null);
    assert.equal(freeView[i].title, null);
    assert.equal(freeView[i].snippet, null);
  }

  const proView = applyServerPaywall(cachedLeads, true, 3);
  assert.equal(proView.filter((l) => !l.locked).length, 6);
  assert.equal(proView.filter((l) => l.locked).length, 0);
  for (let i = 0; i < 6; i += 1) {
    const lead = proView[i];
    assert.equal(lead.locked, false);
    if (!lead.locked) {
      assert.equal(lead.url, cachedLeads[i].url);
      assert.equal(lead.title, cachedLeads[i].title);
      assert.equal(lead.snippet, cachedLeads[i].snippet);
    }
  }
});

test("mapSubscriptionStatusToPlan maps Stripe subscription statuses accurately", () => {
  assert.equal(mapSubscriptionStatusToPlan("active"), "pro");
  assert.equal(mapSubscriptionStatusToPlan("trialing"), "pro");
  assert.equal(mapSubscriptionStatusToPlan("canceled"), "free");
  assert.equal(mapSubscriptionStatusToPlan("past_due"), "free");
  assert.equal(mapSubscriptionStatusToPlan("unpaid"), "free");
  assert.equal(mapSubscriptionStatusToPlan("paused"), "free");
  assert.equal(mapSubscriptionStatusToPlan(undefined), "free");
});

test("isValidPipelineStatus validates New, Replied, and Won stages", () => {
  assert.equal(isValidPipelineStatus("new"), true);
  assert.equal(isValidPipelineStatus("replied"), true);
  assert.equal(isValidPipelineStatus("won"), true);
  assert.equal(isValidPipelineStatus("archived"), false);
  assert.equal(isValidPipelineStatus(""), false);
  assert.equal(isValidPipelineStatus(null), false);
});
