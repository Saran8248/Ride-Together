-- RideTogether (Blueprint v1.0) — Initial Database Schema
-- Target: Supabase PostgreSQL
-- Rules: UUID keys, foreign keys, UTC timestamptz, one live_locations row per (trip_id, user_id).

create extension if not exists pgcrypto;

-- 1. User profiles (1:1 with auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 2 and 60),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 500),
  phone text check (phone is null or char_length(phone) <= 24),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Private trip rooms
create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  host_user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 3 and 80),
  note text check (note is null or char_length(note) <= 400),
  invite_code_hash text not null unique,
  invite_expires_at timestamptz not null,
  invite_revoked_at timestamptz,
  max_members integer not null default 20 check (max_members between 2 and 50),
  start_label text check (start_label is null or char_length(start_label) <= 120),
  start_lat double precision check (start_lat is null or (start_lat between -90 and 90)),
  start_lng double precision check (start_lng is null or (start_lng between -180 and 180)),
  destination_label text check (destination_label is null or char_length(destination_label) <= 120),
  destination_lat double precision check (destination_lat is null or (destination_lat between -90 and 90)),
  destination_lng double precision check (destination_lng is null or (destination_lng between -180 and 180)),
  departure_at timestamptz,
  status text not null default 'waiting'
    check (status in ('waiting', 'active', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz,
  constraint trips_start_coords_pair check (
    (start_lat is null and start_lng is null) or (start_lat is not null and start_lng is not null)
  ),
  constraint trips_dest_coords_pair check (
    (destination_lat is null and destination_lng is null) or (destination_lat is not null and destination_lng is not null)
  )
);

-- 3. Trip membership (unique per trip + user)
create table if not exists public.trip_members (
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member'
    check (role in ('host', 'member')),
  membership_status text not null default 'joined'
    check (membership_status in ('invited', 'joined', 'left', 'removed')),
  sharing_enabled boolean not null default false,
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);

-- 4. Latest location per rider per trip (upsert only; do NOT store 1-second trail here)
create table if not exists public.live_locations (
  trip_id uuid not null,
  user_id uuid not null,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m double precision check (accuracy_m is null or (accuracy_m >= 0 and accuracy_m <= 50000)),
  speed_mps double precision check (speed_mps is null or (speed_mps >= 0 and speed_mps <= 150)),
  heading_deg double precision check (heading_deg is null or (heading_deg >= 0 and heading_deg <= 360)),
  sharing_state text not null default 'sharing'
    check (sharing_state in ('sharing', 'stopped', 'unavailable', 'stale')),
  is_suspect boolean not null default false,
  recorded_at timestamptz not null,
  received_at timestamptz not null default now(),
  primary key (trip_id, user_id),
  foreign key (trip_id, user_id)
    references public.trip_members(trip_id, user_id) on delete cascade
);

-- 5. Shared road route geometry from configurable routing provider (one active route per trip)
create table if not exists public.trip_routes (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null unique references public.trips(id) on delete cascade,
  provider text not null check (char_length(trim(provider)) between 1 and 80),
  geometry jsonb not null,
  distance_m double precision check (distance_m is null or distance_m >= 0),
  duration_s double precision check (duration_s is null or duration_s >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Minimal trip event history (no continuous GPS breadcrumbs stored by default)
create table if not exists public.trip_history (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  event_type text not null check (char_length(trim(event_type)) between 2 and 48),
  event_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 7. Internal rate limiting table for invite redemption (RLS locked down; RPC only)
create table if not exists public.invite_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  attempt_count integer not null default 0,
  window_start timestamptz not null default now()
);

-- Indexes for fast lookups
create index if not exists trips_host_idx on public.trips(host_user_id);
create index if not exists trips_status_idx on public.trips(status);
create index if not exists members_user_idx on public.trip_members(user_id);
create index if not exists members_trip_status_idx on public.trip_members(trip_id, membership_status);
create index if not exists locations_trip_idx on public.live_locations(trip_id);
create index if not exists history_trip_created_idx on public.trip_history(trip_id, created_at desc);

-- Keep updated_at current automatically
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_trip_members_updated_at on public.trip_members;
create trigger trg_trip_members_updated_at
  before update on public.trip_members
  for each row execute function public.set_updated_at();

drop trigger if exists trg_trip_routes_updated_at on public.trip_routes;
create trigger trg_trip_routes_updated_at
  before update on public.trip_routes
  for each row execute function public.set_updated_at();

-- Enforce server receipt timestamp independently of device clock
create or replace function public.enforce_live_location_server_time()
returns trigger
language plpgsql
as $$
begin
  new.received_at := now();
  return new;
end;
$$;

drop trigger if exists trg_live_locations_server_time on public.live_locations;
create trigger trg_live_locations_server_time
  before insert or update on public.live_locations
  for each row execute function public.enforce_live_location_server_time();

-- Automatically provision a profile row on auth signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_display_name text;
begin
  v_display_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Rider'
  );
  if char_length(v_display_name) < 2 then
    v_display_name := 'Rider';
  end if;
  v_display_name := left(v_display_name, 60);

  insert into public.profiles (id, display_name)
  values (new.id, v_display_name)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
