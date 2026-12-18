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
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles add column if not exists alert_webhook_url text;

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
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, url)
);

alter table public.saved_leads add column if not exists notes text;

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
