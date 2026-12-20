-- FindLeads.dev Supabase Schema (idempotent; paste into Supabase SQL Editor)

create extension if not exists pgcrypto;

-- 1. User profiles, plans, Stripe IDs, and alert preferences
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  stripe_customer_id text,
  stripe_subscription_id text,
  alert_frequency text not null default 'daily' check (alert_frequency in ('instant', 'daily', 'off')),
  alert_platforms text[] not null default array['reddit', 'x', 'linkedin', 'hn'],
  alert_webhook_url text,
  brand_voice jsonb not null default '{}'::jsonb,
  email_digest_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists alert_webhook_url text;
alter table public.profiles add column if not exists brand_voice jsonb not null default '{}'::jsonb;
alter table public.profiles add column if not exists email_digest_enabled boolean not null default true;

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Prevent authenticated clients from modifying billing columns directly; only service_role may update them
revoke update (plan, stripe_customer_id, stripe_subscription_id) on public.profiles from authenticated, anon;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, plan)
  values (new.id, new.email, 'free')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Server-only persisted scans (unredacted leads_json; never exposed directly to client RLS)
create table if not exists public.scans (
  id text primary key,
  user_id uuid references auth.users(id) on delete set null,
  host text not null,
  product_url text not null,
  profile_json jsonb not null,
  leads_json jsonb not null,
  sources_json jsonb not null,
  duration_ms integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists scans_host_created_idx
  on public.scans (host, created_at desc);

alter table public.scans enable row level security;

-- 3. Pro Saved Lead Pipeline
create table if not exists public.saved_leads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scan_id text,
  lead_id text not null,
  platform text not null check (platform in ('reddit', 'x', 'linkedin', 'hn', 'bluesky', 'github', 'indiehackers', 'stackoverflow')),
  community text not null,
  title text not null,
  snippet text,
  url text not null,
  score numeric(3, 1) not null,
  intent_type text not null,
  status text not null default 'new' check (status in ('new', 'replied', 'won')),
  last_reply_draft text,
  notes text,
  mentioned_product boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, url)
);

alter table public.saved_leads add column if not exists notes text;
alter table public.saved_leads add column if not exists mentioned_product boolean not null default true;
alter table public.saved_leads add column if not exists contact_email text;

create index if not exists saved_leads_user_updated_idx
  on public.saved_leads (user_id, updated_at desc);

alter table public.saved_leads enable row level security;

drop policy if exists "saved_leads_select_own" on public.saved_leads;
create policy "saved_leads_select_own"
  on public.saved_leads
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "saved_leads_insert_own" on public.saved_leads;
create policy "saved_leads_insert_own"
  on public.saved_leads
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "saved_leads_update_own" on public.saved_leads;
create policy "saved_leads_update_own"
  on public.saved_leads
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "saved_leads_delete_own" on public.saved_leads;
create policy "saved_leads_delete_own"
  on public.saved_leads
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 4. Persistent Dismissed Leads
create table if not exists public.dismissed_leads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  normalized_url text not null,
  host text,
  created_at timestamptz not null default now(),
  unique (user_id, normalized_url)
);

create index if not exists dismissed_leads_user_created_idx
  on public.dismissed_leads (user_id, created_at desc);

alter table public.dismissed_leads enable row level security;

drop policy if exists "dismissed_leads_select_own" on public.dismissed_leads;
create policy "dismissed_leads_select_own"
  on public.dismissed_leads
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "dismissed_leads_insert_own" on public.dismissed_leads;
create policy "dismissed_leads_insert_own"
  on public.dismissed_leads
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "dismissed_leads_delete_own" on public.dismissed_leads;
create policy "dismissed_leads_delete_own"
  on public.dismissed_leads
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 5. Autonomous Background Monitors
create table if not exists public.monitors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  mode text not null default 'url' check (mode in ('url', 'competitor')),
  target text not null,
  host text not null,
  product_name text not null,
  platforms jsonb not null default '["reddit","x","linkedin","hn","bluesky","github","indiehackers","stackoverflow"]'::jsonb,
  custom_competitors jsonb not null default '[]'::jsonb,
  exclude_keywords jsonb not null default '[]'::jsonb,
  time_window text not null default '7d' check (time_window in ('7d', '30d', 'evergreen')),
  min_score numeric(3, 1) not null default 7.5,
  active boolean not null default true,
  last_run_at timestamptz,
  last_scan_id uuid,
  seen_urls jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists monitors_user_created_idx
  on public.monitors (user_id, created_at desc);

alter table public.monitors enable row level security;

drop policy if exists "monitors_select_own" on public.monitors;
create policy "monitors_select_own"
  on public.monitors
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "monitors_insert_own" on public.monitors;
create policy "monitors_insert_own"
  on public.monitors
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "monitors_update_own" on public.monitors;
create policy "monitors_update_own"
  on public.monitors
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "monitors_delete_own" on public.monitors;
create policy "monitors_delete_own"
  on public.monitors
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 6. Monitor Hits Inbox
create table if not exists public.monitor_hits (
  id uuid primary key default gen_random_uuid(),
  monitor_id uuid not null references public.monitors(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  scan_id uuid,
  platform text not null check (platform in ('reddit', 'x', 'linkedin', 'hn', 'bluesky', 'github', 'indiehackers', 'stackoverflow')),
  community text not null,
  title text not null,
  snippet text not null,
  url text not null,
  normalized_url text not null,
  score numeric(3, 1) not null,
  intent_type text not null,
  buyer_stage text,
  ranks_on_google boolean not null default false,
  geo_candidate boolean not null default false,
  supporting_quote text,
  reply_angle text,
  is_read boolean not null default false,
  discovered_at timestamptz not null default now(),
  unique (monitor_id, normalized_url)
);

create index if not exists monitor_hits_user_discovered_idx
  on public.monitor_hits (user_id, discovered_at desc);

alter table public.monitor_hits enable row level security;

drop policy if exists "monitor_hits_select_own" on public.monitor_hits;
create policy "monitor_hits_select_own"
  on public.monitor_hits
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "monitor_hits_insert_own" on public.monitor_hits;
create policy "monitor_hits_insert_own"
  on public.monitor_hits
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "monitor_hits_update_own" on public.monitor_hits;
create policy "monitor_hits_update_own"
  on public.monitor_hits
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "monitor_hits_delete_own" on public.monitor_hits;
create policy "monitor_hits_delete_own"
  on public.monitor_hits
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- 7. AI Lead Research Agent Dossiers (30-day cached contact & profile dossiers)
create table if not exists public.lead_dossiers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cache_key text not null,
  input_query text not null,
  full_name text,
  headline text,
  company_name text,
  company_domain text,
  location text,
  summary text,
  best_email text,
  best_email_status text not null default 'not_found' check (best_email_status in ('verified', 'public', 'catch_all', 'pattern', 'not_found')),
  dossier_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, cache_key)
);

create index if not exists lead_dossiers_user_updated_idx
  on public.lead_dossiers (user_id, updated_at desc);

alter table public.lead_dossiers enable row level security;

drop policy if exists "lead_dossiers_select_own" on public.lead_dossiers;
create policy "lead_dossiers_select_own"
  on public.lead_dossiers
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "lead_dossiers_insert_own" on public.lead_dossiers;
create policy "lead_dossiers_insert_own"
  on public.lead_dossiers
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "lead_dossiers_update_own" on public.lead_dossiers;
create policy "lead_dossiers_update_own"
  on public.lead_dossiers
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "lead_dossiers_delete_own" on public.lead_dossiers;
create policy "lead_dossiers_delete_own"
  on public.lead_dossiers
  for delete
  to authenticated
  using (auth.uid() = user_id);

alter table public.saved_leads add column if not exists research_dossier_id uuid references public.lead_dossiers(id) on delete set null;

-- 8. Explicit role privileges (required on projects with restricted default schema grants)
grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on table public.profiles to service_role;
grant select, update on table public.profiles to authenticated;
revoke update (plan, stripe_customer_id, stripe_subscription_id) on public.profiles from authenticated, anon;

grant select, insert, update, delete on table public.scans to service_role;
revoke all on table public.scans from authenticated, anon;

grant select, insert, update, delete on table public.saved_leads to service_role, authenticated;
grant select, insert, update, delete on table public.dismissed_leads to service_role, authenticated;
grant select, insert, update, delete on table public.monitors to service_role, authenticated;
grant select, insert, update, delete on table public.monitor_hits to service_role, authenticated;
grant select, insert, update, delete on table public.lead_dossiers to service_role, authenticated;

-- 9. First-party website visit telemetry (server-only; never stores raw IP addresses)
create table if not exists public.site_visits (
  id uuid primary key default gen_random_uuid(),
  session_id text not null,
  visitor_hash text not null,
  user_id uuid references auth.users(id) on delete set null,
  path text not null,
  referrer text,
  referrer_host text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  country text,
  region text,
  city text,
  timezone text,
  device_type text not null default 'desktop' check (device_type in ('desktop', 'mobile', 'tablet')),
  os text,
  browser text,
  viewport_w integer,
  viewport_h integer,
  duration_ms integer not null default 0,
  max_scroll_pct smallint not null default 0,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);

create index if not exists idx_site_visits_created_at
  on public.site_visits (created_at desc);
create index if not exists idx_site_visits_user_id
  on public.site_visits (user_id);
create index if not exists idx_site_visits_visitor_hash
  on public.site_visits (visitor_hash);
create index if not exists idx_site_visits_path
  on public.site_visits (path);

alter table public.site_visits enable row level security;

grant select, insert, update, delete on table public.site_visits to service_role;
revoke all on table public.site_visits from authenticated, anon;
