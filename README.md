# FindLeads.dev

Multi-platform buying-intent radar and rule-safe Reply Studio for SaaS founders and lean GTM teams. Paste any product URL to discover live buyer conversations across Reddit, X, LinkedIn, and Hacker News and draft peer-level, anti-ban replies in under 30 seconds.

## Product Thesis

Cold outreach templates and automated DM spam get domains burned and accounts suspended. Real buying intent happens publicly in community threads where founders and operators ask for tool recommendations, evaluate competitor switches, or complain about a workflow bottleneck.

FindLeads.dev replaces manual Boolean searching across four platforms with a single URL-driven radar:

1. **Zero-Login Instant Value (< 60s):** Paste any product URL (or pick a 1-click sample preset like `linear.app` or `cal.com`). No account required to run a scan, inspect the top 3 unlocked leads, or draft 1 free Reply Studio response.
2. **True Server-Side Redaction:** On the Free plan, leads at index 3 and beyond return from `POST /api/scan` with `url: null`, `title: null`, `snippet: null`, `author: null`, and `matchReason: null`. Real thread URLs never touch the client bundle until unlocked on Pro.
3. **Rule-Safe Reply Studio:** Generates concise, community-aware replies across three tones (`Helpful Peer`, `Founder Story`, `Soft Mention`) backed by a deterministic 4-point anti-ban audit (`No AI cliches`, `Link-safe`, `Length fit`, `Value-first opening`).
4. **Pro Conversion & Saved Pipeline:** Authenticated Stripe Checkout (`$29/mo` Test Mode) unlocks every redacted lead in-place on the active scan, enables all Reply Studio tones, and unlocks the `New -> Replied -> Won` pipeline synced to Supabase Postgres with RLS.

## Architecture Overview

- **Framework:** Next.js App Router + React + TypeScript + Tailwind CSS
- **Live Data Sources (`lib/radar/fetchers.ts`):**
  - Serper.dev Google Search (`site:reddit.com/r/`, `x.com` / `twitter.com` status URLs, `site:linkedin.com/posts`)
  - Hacker News Algolia API (`hn.algolia.com/api/v1/search_by_date` & Ask HN fallback, zero API key required)
- **SSRF-Safe Scraper & AI Pipeline (`lib/radar/scrape.ts`, `lib/radar/profiler.ts`, `lib/radar/scorer.ts`):**
  - Rejects localhost, private IPv4/IPv6 ranges, and unsafe redirects before reading page metadata
  - Uses `gemini-3.5-flash-lite` (primary, configurable via `GEMINI_MODEL`) or `gpt-4o-mini` (fallback) via native `fetch` with a deterministic heuristic fallback if LLM keys are absent
- **Server-Side Paywall & Quota (`lib/radar/redact.ts`, `app/api/scan/route.ts`, `app/api/reply/route.ts`):**
  - Free scans unlock top 3 leads and redact `#4+` in JSON payloads before transmission
  - Free reply drafts are capped at `1` via `HttpOnly` cookie `fl_free_reply_count` + in-memory IP fallback, and Pro tones (`founder_story`, `soft_mention`) return `402 PRO_TONE_REQUIRED`
- **Auth, Persistence & Billing (`supabase/schema.sql`, `lib/supabase/*`, `lib/stripe.ts`, `app/api/stripe/*`):**
  - Supabase Auth + Postgres with Row Level Security (`profiles`, `scans`, `saved_leads`); `scans` stays service-role-only so unredacted threads remain server-side
  - Stripe Checkout Session creation, signed webhook verification (`checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`), and idempotent `/api/stripe/verify-session` + `/api/scan/[scanId]` in-place unredaction
- **Funnel Analytics (`lib/analytics/posthog.ts`):**
  - Tracks `scan_started -> leads_loaded -> paywall_viewed -> checkout_started -> upgraded -> reply_copied`

## Quick Local Setup

1. Install dependencies:

```bash
npm install
```

2. Copy `.env.example` to `.env.local` and configure your keys:

```bash
cp .env.example .env.local
```

Minimum useful local variables:
- `SERPER_API_KEY`: enables live Reddit, X, and LinkedIn search alongside free HN Algolia results
- `GEMINI_API_KEY` or `OPENAI_API_KEY`: enables LLM offer extraction, intent scoring, and custom Reply Studio drafts (falls back cleanly to deterministic heuristics if omitted)
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`: enables auth, saved pipeline, and durable scan storage
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (plus optional `STRIPE_PRICE_ID_PRO`): enables `$29/mo` Stripe Test Mode upgrades
- `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST`: enables funnel analytics

3. Apply `supabase/schema.sql` in the Supabase SQL Editor when Supabase is connected.

4. Start the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Reviewer Verification Guide

### 1. Run Automated Unit Tests, Typecheck, Lint & Production Build

```bash
node --test lib/radar/*.test.mts
npx tsc --noEmit
npm run lint
npm run build
```

### 2. Inspect Service Readiness (`GET /api/health`)

```bash
curl -s http://localhost:3000/api/health
```

Returns safe configuration booleans (`serper`, `llm`, `supabasePublic`, `supabaseServiceRole`, `stripeCheckout`, `stripeWebhook`, `posthog`) with zero secret values exposed.

### 3. Verify Server-Side Paywall Redaction in DevTools

1. Open `/` while signed out and scan `linear.app` or `cal.com`.
2. In Chrome DevTools -> **Network**, inspect the `POST /api/scan` response payload.
3. Confirm leads `0..2` have `locked: false` with populated `url` and `snippet`, while leads `3+` have `locked: true`, `url: null`, `title: null`, `snippet: null`, and `matchReason: null`.

### 4. Test Stripe Test Mode Upgrade & In-Place Unredaction

1. Click **Unlock All Leads** on a redacted scan (or open **Pricing** -> **Unlock Pro**).
2. Sign up / sign in with any email and password, then click **Continue to Stripe Checkout**.
3. Complete Stripe Test Checkout with card `4242 4242 4242 4242`, any future expiry, and any 3-digit CVC.
4. On redirect back to `/?upgraded=true&scanId=...&session_id=...`, the client calls `GET /api/stripe/verify-session` and reloads `GET /api/scan/[scanId]`, unlocking all hidden threads in-place without re-running the scan.
