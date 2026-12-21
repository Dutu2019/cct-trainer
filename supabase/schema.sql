-- Card counting trainer: accounts, settings and session history.
-- Run once in the Supabase SQL editor (Dashboard > SQL Editor > New query).
-- Safe to run again: every statement is idempotent.

-- Profiles: one row per signed-in user, created automatically on sign-up.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  name text,
  avatar_url text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

-- Settings: one JSON value per user and key (table rules, each trainer's options).
create table if not exists public.settings (
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- Sessions: every finished drill, chart quiz, count run and table session.
-- kind: basic | deviations | charts | count | table
create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  kind text not null,
  created_at timestamptz not null default now(),
  summary jsonb not null,
  details jsonb
);
create index if not exists sessions_user_kind_created on public.sessions (user_id, kind, created_at desc);

-- True when the signed-in user is an admin. Security definer so policies can
-- call it without recursing into the profiles policies.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

-- Create a profile when someone signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, name, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Profiles for anyone who signed in before this script ran.
insert into public.profiles (id, email, name, avatar_url)
select id, email,
  coalesce(raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'name'),
  raw_user_meta_data ->> 'avatar_url'
from auth.users
on conflict (id) do nothing;

-- Invite list: only these emails can sign up or use the app (lowercase).
-- Add someone:    insert into public.allowed_emails (email) values ('friend@gmail.com');
-- Remove someone: delete from public.allowed_emails where email = 'friend@gmail.com';
create table if not exists public.allowed_emails (
  email text primary key,
  added_at timestamptz not null default now()
);
alter table public.allowed_emails enable row level security;

-- Admins are always on the list.
insert into public.allowed_emails (email)
select lower(u.email) from auth.users u join public.profiles p on p.id = u.id
where p.is_admin and u.email is not null
on conflict do nothing;

-- Block sign-up for emails that are not on the list.
create or replace function public.check_allowed_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.allowed_emails where email = lower(new.email)) then
    raise exception 'This email is not invited to the trainer.';
  end if;
  return new;
end;
$$;

drop trigger if exists check_allowed_email on auth.users;
create trigger check_allowed_email
  before insert on auth.users
  for each row execute function public.check_allowed_email();

-- True when the signed-in user is on the list (or an admin). Checked by the
-- app at sign-in and by the policies below, so removing an email from the
-- list also cuts off an account that already exists.
create or replace function public.is_allowed()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from auth.users u
    join public.allowed_emails a on a.email = lower(u.email)
    where u.id = auth.uid()
  ) or coalesce((select is_admin from public.profiles where id = auth.uid()), false);
$$;

-- Row level security: users see and change only their own rows; admins can read everything.
alter table public.profiles enable row level security;
alter table public.settings enable row level security;
alter table public.sessions enable row level security;

drop policy if exists "profiles: read own or admin" on public.profiles;
create policy "profiles: read own or admin" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
-- No insert/update/delete policies on profiles: users cannot make themselves admin.

drop policy if exists "settings: own rows" on public.settings;
create policy "settings: own rows" on public.settings
  for all to authenticated
  using (user_id = (select auth.uid()) and (select public.is_allowed()))
  with check (user_id = (select auth.uid()) and (select public.is_allowed()));

drop policy if exists "sessions: read own or admin" on public.sessions;
create policy "sessions: read own or admin" on public.sessions
  for select to authenticated
  using ((user_id = (select auth.uid()) and (select public.is_allowed())) or (select public.is_admin()));

drop policy if exists "sessions: insert own" on public.sessions;
create policy "sessions: insert own" on public.sessions
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.is_allowed()));

drop policy if exists "sessions: delete own" on public.sessions;
create policy "sessions: delete own" on public.sessions
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- Per-user session counts for the admin dashboard. security_invoker makes the
-- view follow the sessions policies, so non-admins only see their own counts.
create or replace view public.session_stats with (security_invoker = true) as
  select user_id, kind, count(*)::int as sessions, max(created_at) as last_at
  from public.sessions
  group by user_id, kind;

-- Data API access for signed-in users (row level security above still applies).
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.settings to authenticated;
grant select, insert, delete on public.sessions to authenticated;
grant select on public.session_stats to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.is_allowed() to authenticated;

-- To make someone an admin (after they have signed in once):
--   update public.profiles set is_admin = true where email = 'you@example.com';
