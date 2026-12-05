-- Axi Player TV • User Account Authentication (Login & Password storing IPTV playlists)
create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  username text not null,
  username_normalized text not null unique,
  display_name text not null default '',
  password_hash text not null,
  profile_id uuid not null unique references public.tv_profiles(id) on delete cascade,
  last_login_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.app_users enable row level security;

grant select, insert, update, delete on table public.app_users to anon, authenticated, service_role;

drop policy if exists "trusted_backend_all_app_users" on public.app_users;
create policy "trusted_backend_all_app_users"
  on public.app_users
  for all
  to anon, authenticated
  using ((select app_internal.is_trusted_backend()))
  with check ((select app_internal.is_trusted_backend()));
