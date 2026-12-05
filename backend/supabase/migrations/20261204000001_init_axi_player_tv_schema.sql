-- Axi Player TV • Cloud Schema (Supabase PostgreSQL sa-east-1)
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create schema if not exists app_internal;
revoke all on schema app_internal from public;
grant usage on schema app_internal to anon, authenticated, service_role;

create table if not exists app_internal.backend_keys (
  key_hash text primary key,
  label text not null default 'vercel-backend',
  created_at timestamptz not null default now()
);
revoke all on table app_internal.backend_keys from public, anon, authenticated;

create or replace function app_internal.is_trusted_backend()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  raw_headers text;
  provided_key text;
  provided_hash text;
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin') then
    return true;
  end if;
  raw_headers := current_setting('request.headers', true);
  if raw_headers is null or raw_headers = '' then
    return false;
  end if;
  provided_key := (raw_headers::jsonb) ->> 'x-axi-backend-key';
  if provided_key is null or length(provided_key) < 32 then
    return false;
  end if;
  provided_hash := encode(extensions.digest(convert_to(provided_key, 'UTF8'), 'sha256'::text), 'hex');
  return exists (
    select 1 from app_internal.backend_keys bk where bk.key_hash = provided_hash
  );
exception when others then
  return false;
end;
$$;

revoke all on function app_internal.is_trusted_backend() from public;
grant execute on function app_internal.is_trusted_backend() to anon, authenticated, service_role;

create table if not exists public.tv_profiles (
  id uuid primary key default gen_random_uuid(),
  device_key text not null unique,
  name text not null default 'Minha TV',
  unified_mode boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.iptv_servers (
  id uuid primary key default gen_random_uuid(),
  base_url text not null unique,
  source_type text not null default 'xtream' check (source_type in ('xtream', 'm3u')),
  sync_status text not null default 'idle' check (sync_status in ('idle', 'syncing', 'ready', 'error', 'ip_blocked')),
  sync_message text,
  item_counts jsonb not null default '{"live":0,"movies":0,"series":0}'::jsonb,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_iptv_accounts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.tv_profiles(id) on delete cascade,
  server_id uuid not null references public.iptv_servers(id) on delete cascade,
  account_key text not null,
  profile_name text not null default 'Minha Lista TV',
  iptv_username text not null,
  iptv_password_enc text not null,
  m3u_url_enc text,
  is_enabled boolean not null default true,
  priority integer not null default 1,
  exp_date text,
  status text not null default 'Active',
  last_login_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (profile_id, account_key)
);

create table if not exists public.media_metadata_cache (
  id uuid primary key default gen_random_uuid(),
  media_type text not null check (media_type in ('movie', 'series')),
  normalized_title text not null,
  release_year text not null default '',
  imdb_id text,
  poster_url text,
  backdrop_url text,
  plot text,
  genre text,
  cast_names text,
  rating text,
  youtube_trailer text,
  updated_at timestamptz not null default now(),
  unique (media_type, normalized_title, release_year)
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.iptv_servers(id) on delete cascade,
  external_id text not null,
  media_type text not null check (media_type in ('live', 'movie', 'series')),
  raw_name text not null,
  clean_name text not null,
  normalized_name text not null,
  sort_order integer not null default 0,
  unique (server_id, media_type, external_id)
);

create table if not exists public.live_channels (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.iptv_servers(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  external_category_id text,
  stream_id text not null,
  ext text not null default 'ts',
  name text not null,
  normalized_name text not null,
  logo_url text,
  epg_channel_id text,
  is_24h boolean not null default false,
  tv_archive integer not null default 0,
  direct_url text,
  sort_order integer not null default 0,
  unique (server_id, stream_id)
);

create table if not exists public.vod_movies (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.iptv_servers(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  external_category_id text,
  stream_id text not null,
  ext text not null default 'mp4',
  raw_name text not null,
  title text not null,
  normalized_title text not null,
  release_year integer,
  quality_tag text,
  audio_tag text,
  poster_url text,
  backdrop_url text,
  plot text,
  genre text,
  rating numeric(3,1),
  added_at text,
  direct_url text,
  sort_order integer not null default 0,
  metadata_id uuid references public.media_metadata_cache(id) on delete set null,
  unique (server_id, stream_id)
);

create table if not exists public.series (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.iptv_servers(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  external_category_id text,
  external_series_id text not null,
  raw_name text not null,
  title text not null,
  normalized_title text not null,
  release_year integer,
  poster_url text,
  backdrop_url text,
  plot text,
  genre text,
  cast_names text,
  director text,
  rating numeric(3,1),
  youtube_trailer text,
  last_modified text,
  episodes_loaded boolean not null default false,
  sort_order integer not null default 0,
  metadata_id uuid references public.media_metadata_cache(id) on delete set null,
  unique (server_id, external_series_id)
);

create table if not exists public.series_episodes (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.series(id) on delete cascade,
  server_id uuid not null references public.iptv_servers(id) on delete cascade,
  season_num integer not null default 1,
  episode_num integer not null default 1,
  stream_id text not null,
  ext text not null default 'mp4',
  title text not null,
  thumbnail_url text,
  duration_secs integer,
  duration_label text,
  plot text,
  rating numeric(3,1),
  direct_url text,
  unique (series_id, season_num, episode_num, stream_id)
);

create table if not exists public.epg_programs (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references public.iptv_servers(id) on delete cascade,
  stream_id text not null,
  epg_channel_id text,
  title text not null,
  description text,
  start_time timestamptz not null,
  end_time timestamptz not null,
  unique (server_id, stream_id, start_time, title)
);

create table if not exists public.user_favorites (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.tv_profiles(id) on delete cascade,
  server_id uuid references public.iptv_servers(id) on delete set null,
  media_type text not null check (media_type in ('live', 'movie', 'series')),
  stream_id text not null,
  snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (profile_id, media_type, stream_id)
);

create table if not exists public.user_watch_progress (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.tv_profiles(id) on delete cascade,
  server_id uuid references public.iptv_servers(id) on delete set null,
  media_type text not null check (media_type in ('live', 'movie', 'series')),
  item_key text not null,
  stream_id text not null,
  series_id text,
  season_num integer,
  episode_num integer,
  position_sec numeric not null default 0,
  duration_sec numeric not null default 0,
  snapshot jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (profile_id, item_key)
);

create table if not exists public.user_collections (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.tv_profiles(id) on delete cascade,
  server_id uuid references public.iptv_servers(id) on delete set null,
  list_type text not null check (list_type in ('my_list', 'watch_later')),
  media_type text not null check (media_type in ('movie', 'series')),
  stream_id text not null,
  snapshot jsonb not null default '{}'::jsonb,
  added_at timestamptz not null default now(),
  unique (profile_id, list_type, media_type, stream_id)
);
