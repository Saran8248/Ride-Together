-- RideTogether (Blueprint v1.0) — Row Level Security, Helper Functions & Secure RPCs
-- Security contract:
--   - RLS enabled on EVERY table exposed via Supabase API.
--   - NO broad "authenticated can select all" policies anywhere.
--   - Joined members only can read room data, members, routes, history & live locations.
--   - Users can write only their own location row (user_id = auth.uid()), only while active & sharing.
--   - Invite redemption, trip creation, role changes, and member removal run via SECURITY DEFINER RPCs.
--   - NEVER expose service_role key in the mobile app.

-- ============================================================
-- 1. Enable RLS on all public tables
-- ============================================================
alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.live_locations enable row level security;
alter table public.trip_routes enable row level security;
alter table public.trip_history enable row level security;
alter table public.invite_attempts enable row level security;

-- ============================================================
-- 2. Security-definer membership helpers (avoids recursive RLS)
-- ============================================================
create or replace function public.is_active_trip_member(p_trip_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.trip_members tm
    where tm.trip_id = p_trip_id
      and tm.user_id = p_user_id
      and tm.membership_status = 'joined'
  );
$$;

create or replace function public.is_trip_host(p_trip_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.trips t
    where t.id = p_trip_id
      and t.host_user_id = p_user_id
  );
$$;

create or replace function public.is_trip_active_and_sharing(p_trip_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.trips t
    join public.trip_members tm
      on tm.trip_id = t.id
     and tm.user_id = p_user_id
    where t.id = p_trip_id
      and t.status = 'active'
      and tm.membership_status = 'joined'
      and tm.sharing_enabled = true
  );
$$;

create or replace function public.can_view_profile(p_target_user_id uuid, p_viewer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_target_user_id = p_viewer_id
  or exists (
    select 1
    from public.trip_members me
    join public.trip_members them
      on me.trip_id = them.trip_id
    where me.user_id = p_viewer_id
      and me.membership_status = 'joined'
      and them.user_id = p_target_user_id
      and them.membership_status in ('joined', 'left', 'removed')
  );
$$;

-- ============================================================
-- 3. RLS Policies
-- ============================================================

-- profiles
drop policy if exists "profiles_select_self_or_teammate" on public.profiles;
create policy "profiles_select_self_or_teammate"
  on public.profiles for select
  to authenticated
  using (public.can_view_profile(id, auth.uid()));

drop policy if exists "profiles_insert_self" on public.profiles;
create policy "profiles_insert_self"
  on public.profiles for insert
  to authenticated
  with check (id = auth.uid());

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self"
  on public.profiles for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists "profiles_delete_self" on public.profiles;
create policy "profiles_delete_self"
  on public.profiles for delete
  to authenticated
  using (id = auth.uid());

-- trips: joined members can read; mutations go through RPCs or strict host-only policy
drop policy if exists "trips_select_joined_members" on public.trips;
create policy "trips_select_joined_members"
  on public.trips for select
  to authenticated
  using (public.is_active_trip_member(id, auth.uid()));

-- trip_members: joined members can read room roster; self can ONLY toggle sharing_enabled
-- (role, membership_status, joined_at mutations are RPC-only)
drop policy if exists "trip_members_select_joined" on public.trip_members;
create policy "trip_members_select_joined"
  on public.trip_members for select
  to authenticated
  using (public.is_active_trip_member(trip_id, auth.uid()));

drop policy if exists "trip_members_update_own_sharing" on public.trip_members;
create policy "trip_members_update_own_sharing"
  on public.trip_members for update
  to authenticated
  using (user_id = auth.uid() and membership_status = 'joined')
  with check (
    user_id = auth.uid()
    and membership_status = 'joined'
    and role = (
      select tm.role
      from public.trip_members tm
      where tm.trip_id = trip_members.trip_id
        and tm.user_id = auth.uid()
    )
  );

-- live_locations: joined members read only their trip's locations;
-- riders insert/update ONLY their own row while trip is active and sharing_enabled=true;
-- riders may ALWAYS delete their own row to stop sharing.
drop policy if exists "live_locations_select_joined" on public.live_locations;
create policy "live_locations_select_joined"
  on public.live_locations for select
  to authenticated
  using (public.is_active_trip_member(trip_id, auth.uid()));

drop policy if exists "live_locations_insert_self_active" on public.live_locations;
create policy "live_locations_insert_self_active"
  on public.live_locations for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and public.is_trip_active_and_sharing(trip_id, auth.uid())
    and recorded_at <= now() + interval '2 minutes'
    and recorded_at >= now() - interval '10 minutes'
  );

drop policy if exists "live_locations_update_self_active" on public.live_locations;
create policy "live_locations_update_self_active"
  on public.live_locations for update
  to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and public.is_trip_active_and_sharing(trip_id, auth.uid())
    and recorded_at <= now() + interval '2 minutes'
    and recorded_at >= now() - interval '10 minutes'
  );

drop policy if exists "live_locations_delete_self" on public.live_locations;
create policy "live_locations_delete_self"
  on public.live_locations for delete
  to authenticated
  using (user_id = auth.uid());

-- trip_routes: joined members read; host inserts/updates/deletes
drop policy if exists "trip_routes_select_joined" on public.trip_routes;
create policy "trip_routes_select_joined"
  on public.trip_routes for select
  to authenticated
  using (public.is_active_trip_member(trip_id, auth.uid()));

drop policy if exists "trip_routes_insert_host" on public.trip_routes;
create policy "trip_routes_insert_host"
  on public.trip_routes for insert
  to authenticated
  with check (public.is_trip_host(trip_id, auth.uid()));

drop policy if exists "trip_routes_update_host" on public.trip_routes;
create policy "trip_routes_update_host"
  on public.trip_routes for update
  to authenticated
  using (public.is_trip_host(trip_id, auth.uid()))
  with check (public.is_trip_host(trip_id, auth.uid()));

drop policy if exists "trip_routes_delete_host" on public.trip_routes;
create policy "trip_routes_delete_host"
  on public.trip_routes for delete
  to authenticated
  using (public.is_trip_host(trip_id, auth.uid()));

-- trip_history: joined members read only; inserts performed by server RPCs
drop policy if exists "trip_history_select_joined" on public.trip_history;
create policy "trip_history_select_joined"
  on public.trip_history for select
  to authenticated
  using (public.is_active_trip_member(trip_id, auth.uid()));

-- invite_attempts: NO client policies (server RPC only)

-- ============================================================
-- 4. Invite code helpers (high-entropy, hashed at rest)
-- ============================================================
create or replace function public.generate_invite_code()
returns text
language plpgsql
volatile
security definer
set search_path = public, extensions
as $$
declare
  -- 32 unambiguous uppercase chars (no 0, O, 1, I, L) => 5 bits/char * 10 chars = 50 bits entropy
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_code text := '';
  v_idx integer;
  i integer;
begin
  v_bytes := extensions.gen_random_bytes(10);
  for i in 0..9 loop
    v_idx := (get_byte(v_bytes, i) % length(v_alphabet)) + 1;
    v_code := v_code || substr(v_alphabet, v_idx, 1);
  end loop;
  return substr(v_code, 1, 5) || '-' || substr(v_code, 6, 5);
end;
$$;

create or replace function public.normalize_invite_code(p_code text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

create or replace function public.hash_invite_code(p_code text)
returns text
language sql
immutable
security definer
set search_path = public, extensions
as $$
  select encode(
    extensions.digest(public.normalize_invite_code(p_code), 'sha256'),
    'hex'
  );
$$;

create or replace function public.check_invite_rate_limit(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.invite_attempts%rowtype;
  v_now timestamptz := now();
begin
  insert into public.invite_attempts (user_id, attempt_count, window_start)
  values (p_user_id, 1, v_now)
  on conflict (user_id) do update
    set attempt_count = case
          when invite_attempts.window_start < v_now - interval '1 minute' then 1
          else invite_attempts.attempt_count + 1
        end,
        window_start = case
          when invite_attempts.window_start < v_now - interval '1 minute' then v_now
          else invite_attempts.window_start
        end
  returning * into v_row;

  if v_row.attempt_count > 10 then
    raise exception 'Too many invite code attempts. Please wait a minute and try again.'
      using errcode = '42501';
  end if;
end;
$$;

-- Restrict internal helpers from direct RPC invocation
revoke all on function public.generate_invite_code() from public, anon, authenticated;
revoke all on function public.hash_invite_code(text) from public, anon, authenticated;
revoke all on function public.check_invite_rate_limit(uuid) from public, anon, authenticated;

-- ============================================================
-- 5. Authenticated Client RPCs
-- ============================================================

-- 5.1 Create trip room (returns plaintext invite code ONCE)
create or replace function public.create_trip(
  p_title text,
  p_start_label text default null,
  p_start_lat double precision default null,
  p_start_lng double precision default null,
  p_destination_label text default null,
  p_destination_lat double precision default null,
  p_destination_lng double precision default null,
  p_note text default null,
  p_departure_at timestamptz default null,
  p_expires_in_hours integer default 48,
  p_max_members integer default 20
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_title text := trim(coalesce(p_title, ''));
  v_code text;
  v_hash text;
  v_trip public.trips%rowtype;
  v_expires_hours integer := least(greatest(coalesce(p_expires_in_hours, 48), 1), 168);
  v_max_members integer := least(greatest(coalesce(p_max_members, 20), 2), 50);
  v_attempt integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;
  if char_length(v_title) < 3 or char_length(v_title) > 80 then
    raise exception 'Trip title must be between 3 and 80 characters.' using errcode = '22023';
  end if;

  -- Ensure caller has a profile row
  insert into public.profiles (id, display_name)
  values (v_uid, 'Rider')
  on conflict (id) do nothing;

  loop
    v_attempt := v_attempt + 1;
    v_code := public.generate_invite_code();
    v_hash := public.hash_invite_code(v_code);
    exit when not exists (select 1 from public.trips where invite_code_hash = v_hash);
    if v_attempt >= 8 then
      raise exception 'Could not generate a unique invite code. Please retry.';
    end if;
  end loop;

  insert into public.trips (
    host_user_id,
    title,
    note,
    invite_code_hash,
    invite_expires_at,
    max_members,
    start_label,
    start_lat,
    start_lng,
    destination_label,
    destination_lat,
    destination_lng,
    departure_at,
    status
  )
  values (
    v_uid,
    v_title,
    nullif(trim(coalesce(p_note, '')), ''),
    v_hash,
    now() + make_interval(hours => v_expires_hours),
    v_max_members,
    nullif(trim(coalesce(p_start_label, '')), ''),
    p_start_lat,
    p_start_lng,
    nullif(trim(coalesce(p_destination_label, '')), ''),
    p_destination_lat,
    p_destination_lng,
    p_departure_at,
    'waiting'
  )
  returning * into v_trip;

  insert into public.trip_members (trip_id, user_id, role, membership_status, sharing_enabled)
  values (v_trip.id, v_uid, 'host', 'joined', false);

  insert into public.trip_history (trip_id, user_id, event_type, event_data)
  values (v_trip.id, v_uid, 'trip_created', jsonb_build_object('title', v_trip.title));

  return jsonb_build_object(
    'trip_id', v_trip.id,
    'title', v_trip.title,
    'status', v_trip.status,
    'invite_code', v_code,
    'invite_expires_at', v_trip.invite_expires_at,
    'max_members', v_trip.max_members
  );
end;
$$;

-- 5.2 Preview invite code before joining (returns no private coordinates or roster)
create or replace function public.preview_invite_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_norm text := public.normalize_invite_code(p_code);
  v_hash text;
  v_trip public.trips%rowtype;
  v_host_name text;
  v_member_count integer;
  v_already_member boolean;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  perform public.check_invite_rate_limit(v_uid);

  if char_length(v_norm) < 6 or char_length(v_norm) > 16 then
    raise exception 'Invalid invite code format.' using errcode = '22023';
  end if;

  v_hash := public.hash_invite_code(v_norm);
  select * into v_trip from public.trips where invite_code_hash = v_hash;

  if not found then
    raise exception 'Invite code not found. Check the code with your host.' using errcode = 'P0002';
  end if;
  if v_trip.invite_revoked_at is not null then
    raise exception 'This invite code has been revoked by the host.' using errcode = '42501';
  end if;
  if v_trip.invite_expires_at <= now() then
    raise exception 'This invite code has expired.' using errcode = '42501';
  end if;
  if v_trip.status in ('completed', 'cancelled') then
    raise exception 'This trip is already %.', v_trip.status using errcode = '22023';
  end if;

  select display_name into v_host_name from public.profiles where id = v_trip.host_user_id;
  select count(*) into v_member_count
  from public.trip_members
  where trip_id = v_trip.id and membership_status = 'joined';

  select exists (
    select 1 from public.trip_members
    where trip_id = v_trip.id and user_id = v_uid and membership_status = 'joined'
  ) into v_already_member;

  return jsonb_build_object(
    'trip_id', v_trip.id,
    'title', v_trip.title,
    'status', v_trip.status,
    'host_name', coalesce(v_host_name, 'Host'),
    'start_label', v_trip.start_label,
    'destination_label', v_trip.destination_label,
    'departure_at', v_trip.departure_at,
    'member_count', v_member_count,
    'max_members', v_trip.max_members,
    'is_full', v_member_count >= v_trip.max_members,
    'already_member', v_already_member,
    'invite_expires_at', v_trip.invite_expires_at
  );
end;
$$;

-- 5.3 Redeem invite code securely (location sharing ALWAYS starts OFF)
create or replace function public.redeem_invite_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_norm text := public.normalize_invite_code(p_code);
  v_hash text;
  v_trip public.trips%rowtype;
  v_existing public.trip_members%rowtype;
  v_member_count integer;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  perform public.check_invite_rate_limit(v_uid);

  if char_length(v_norm) < 6 or char_length(v_norm) > 16 then
    raise exception 'Invalid invite code format.' using errcode = '22023';
  end if;

  v_hash := public.hash_invite_code(v_norm);
  select * into v_trip from public.trips where invite_code_hash = v_hash for update;

  if not found then
    raise exception 'Invite code not found. Check the code with your host.' using errcode = 'P0002';
  end if;
  if v_trip.invite_revoked_at is not null then
    raise exception 'This invite code has been revoked by the host.' using errcode = '42501';
  end if;
  if v_trip.invite_expires_at <= now() then
    raise exception 'This invite code has expired.' using errcode = '42501';
  end if;
  if v_trip.status in ('completed', 'cancelled') then
    raise exception 'This trip is closed (%).', v_trip.status using errcode = '22023';
  end if;

  select * into v_existing
  from public.trip_members
  where trip_id = v_trip.id and user_id = v_uid;

  if found and v_existing.membership_status = 'joined' then
    return jsonb_build_object(
      'trip_id', v_trip.id,
      'title', v_trip.title,
      'already_member', true
    );
  end if;

  if found and v_existing.membership_status = 'removed' then
    raise exception 'You were removed from this trip by the host.' using errcode = '42501';
  end if;

  select count(*) into v_member_count
  from public.trip_members
  where trip_id = v_trip.id and membership_status = 'joined';

  if v_member_count >= v_trip.max_members then
    raise exception 'This trip room is full (% / % members).', v_member_count, v_trip.max_members
      using errcode = '54000';
  end if;

  insert into public.profiles (id, display_name)
  values (v_uid, 'Rider')
  on conflict (id) do nothing;

  insert into public.trip_members (trip_id, user_id, role, membership_status, sharing_enabled, joined_at, left_at)
  values (
    v_trip.id,
    v_uid,
    case when v_trip.host_user_id = v_uid then 'host' else 'member' end,
    'joined',
    false,
    now(),
    null
  )
  on conflict (trip_id, user_id) do update
    set membership_status = 'joined',
        sharing_enabled = false,
        left_at = null,
        joined_at = now(),
        updated_at = now();

  insert into public.trip_history (trip_id, user_id, event_type, event_data)
  values (v_trip.id, v_uid, 'member_joined', '{}'::jsonb);

  return jsonb_build_object(
    'trip_id', v_trip.id,
    'title', v_trip.title,
    'already_member', false
  );
end;
$$;

-- 5.4 Host: regenerate invite code (immediately invalidates old code)
create or replace function public.regenerate_invite_code(
  p_trip_id uuid,
  p_expires_in_hours integer default 48
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid uuid := auth.uid();
  v_code text;
  v_hash text;
  v_expires_at timestamptz;
  v_expires_hours integer := least(greatest(coalesce(p_expires_in_hours, 48), 1), 168);
begin
  if v_uid is null or not public.is_trip_host(p_trip_id, v_uid) then
    raise exception 'Only the trip host can regenerate the invite code.' using errcode = '42501';
  end if;

  loop
    v_code := public.generate_invite_code();
    v_hash := public.hash_invite_code(v_code);
    exit when not exists (select 1 from public.trips where invite_code_hash = v_hash);
  end loop;

  v_expires_at := now() + make_interval(hours => v_expires_hours);

  update public.trips
     set invite_code_hash = v_hash,
         invite_expires_at = v_expires_at,
         invite_revoked_at = null
   where id = p_trip_id;

  insert into public.trip_history (trip_id, user_id, event_type, event_data)
  values (p_trip_id, v_uid, 'invite_regenerated', '{}'::jsonb);

  return jsonb_build_object('invite_code', v_code, 'invite_expires_at', v_expires_at);
end;
$$;

-- 5.5 Host: revoke invite code
create or replace function public.revoke_invite_code(p_trip_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.is_trip_host(p_trip_id, v_uid) then
    raise exception 'Only the trip host can revoke the invite code.' using errcode = '42501';
  end if;

  update public.trips
     set invite_revoked_at = now()
   where id = p_trip_id;

  insert into public.trip_history (trip_id, user_id, event_type, event_data)
  values (p_trip_id, v_uid, 'invite_revoked', '{}'::jsonb);
end;
$$;

-- 5.6 Host: update trip details
create or replace function public.update_trip_details(
  p_trip_id uuid,
  p_title text,
  p_note text default null,
  p_start_label text default null,
  p_start_lat double precision default null,
  p_start_lng double precision default null,
  p_destination_label text default null,
  p_destination_lat double precision default null,
  p_destination_lng double precision default null
)
returns public.trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip public.trips%rowtype;
begin
  if v_uid is null or not public.is_trip_host(p_trip_id, v_uid) then
    raise exception 'Only the trip host can update trip details.' using errcode = '42501';
  end if;

  update public.trips
     set title = trim(p_title),
         note = nullif(trim(coalesce(p_note, '')), ''),
         start_label = nullif(trim(coalesce(p_start_label, '')), ''),
         start_lat = p_start_lat,
         start_lng = p_start_lng,
         destination_label = nullif(trim(coalesce(p_destination_label, '')), ''),
         destination_lat = p_destination_lat,
         destination_lng = p_destination_lng
   where id = p_trip_id
     and status in ('waiting', 'active')
  returning * into v_trip;

  if not found then
    raise exception 'Closed trips cannot be edited.' using errcode = '22023';
  end if;

  return v_trip;
end;
$$;

-- 5.7 Host: transition trip status (waiting -> active -> completed / cancelled)
create or replace function public.set_trip_status(p_trip_id uuid, p_status text)
returns public.trips
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip public.trips%rowtype;
begin
  if v_uid is null or not public.is_trip_host(p_trip_id, v_uid) then
    raise exception 'Only the trip host can change trip status.' using errcode = '42501';
  end if;

  select * into v_trip from public.trips where id = p_trip_id for update;
  if not found then
    raise exception 'Trip not found.' using errcode = 'P0002';
  end if;

  if p_status not in ('active', 'completed', 'cancelled') then
    raise exception 'Invalid target status: %', p_status using errcode = '22023';
  end if;

  if v_trip.status in ('completed', 'cancelled') then
    raise exception 'Trip is already %.', v_trip.status using errcode = '22023';
  end if;

  if p_status = 'active' and v_trip.status <> 'waiting' then
    raise exception 'Only waiting trips can be started.' using errcode = '22023';
  end if;

  update public.trips
     set status = p_status,
         started_at = case when p_status = 'active' then coalesce(started_at, now()) else started_at end,
         ended_at = case when p_status in ('completed', 'cancelled') then now() else ended_at end,
         invite_revoked_at = case when p_status in ('completed', 'cancelled') then coalesce(invite_revoked_at, now()) else invite_revoked_at end
   where id = p_trip_id
  returning * into v_trip;

  -- On end/cancel: immediately disable all sharing and purge live coordinates
  if p_status in ('completed', 'cancelled') then
    update public.trip_members
       set sharing_enabled = false,
           updated_at = now()
     where trip_id = p_trip_id;

    delete from public.live_locations where trip_id = p_trip_id;
  end if;

  insert into public.trip_history (trip_id, user_id, event_type, event_data)
  values (p_trip_id, v_uid, 'trip_' || p_status, '{}'::jsonb);

  return v_trip;
end;
$$;

-- 5.8 Self: explicitly start/stop location sharing for an active trip
create or replace function public.set_location_sharing(p_trip_id uuid, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip_status text;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if not public.is_active_trip_member(p_trip_id, v_uid) then
    raise exception 'You are not a joined member of this trip.' using errcode = '42501';
  end if;

  select status into v_trip_status from public.trips where id = p_trip_id;

  if p_enabled and v_trip_status <> 'active' then
    raise exception 'Location sharing can only start while the trip is active.' using errcode = '22023';
  end if;

  update public.trip_members
     set sharing_enabled = p_enabled,
         updated_at = now()
   where trip_id = p_trip_id
     and user_id = v_uid
     and membership_status = 'joined';

  if not p_enabled then
    delete from public.live_locations
     where trip_id = p_trip_id
       and user_id = v_uid;
  end if;

  insert into public.trip_history (trip_id, user_id, event_type, event_data)
  values (
    p_trip_id,
    v_uid,
    case when p_enabled then 'sharing_started' else 'sharing_stopped' end,
    '{}'::jsonb
  );
end;
$$;

-- 5.9 Self: leave trip (revokes access and removes live location immediately)
create or replace function public.leave_trip(p_trip_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_trip public.trips%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  select * into v_trip from public.trips where id = p_trip_id;
  if not found then
    raise exception 'Trip not found.' using errcode = 'P0002';
  end if;

  if v_trip.host_user_id = v_uid and v_trip.status in ('waiting', 'active') then
    raise exception 'Hosts must complete or cancel the trip before leaving.' using errcode = '22023';
  end if;

  delete from public.live_locations
   where trip_id = p_trip_id
     and user_id = v_uid;

  update public.trip_members
     set membership_status = 'left',
         sharing_enabled = false,
         left_at = now(),
         updated_at = now()
   where trip_id = p_trip_id
     and user_id = v_uid
     and membership_status = 'joined';

  if found then
    insert into public.trip_history (trip_id, user_id, event_type, event_data)
    values (p_trip_id, v_uid, 'member_left', '{}'::jsonb);
  end if;
end;
$$;

-- 5.10 Host: remove a member (immediately revokes access and live location)
create or replace function public.remove_trip_member(p_trip_id uuid, p_target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.is_trip_host(p_trip_id, v_uid) then
    raise exception 'Only the trip host can remove members.' using errcode = '42501';
  end if;

  if p_target_user_id = v_uid then
    raise exception 'Hosts cannot remove themselves.' using errcode = '22023';
  end if;

  delete from public.live_locations
   where trip_id = p_trip_id
     and user_id = p_target_user_id;

  update public.trip_members
     set membership_status = 'removed',
         sharing_enabled = false,
         left_at = now(),
         updated_at = now()
   where trip_id = p_trip_id
     and user_id = p_target_user_id
     and membership_status = 'joined';

  if not found then
    raise exception 'Member is not currently joined in this trip.' using errcode = 'P0002';
  end if;

  insert into public.trip_history (trip_id, user_id, event_type, event_data)
  values (p_trip_id, v_uid, 'member_removed', jsonb_build_object('removed_user_id', p_target_user_id));
end;
$$;

-- 5.11 Retention cleanup (call via pg_cron or scheduled Edge Function)
create or replace function public.cleanup_expired_location_data(p_retention_hours integer default 24)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer := 0;
begin
  delete from public.live_locations ll
  using public.trips t
  where ll.trip_id = t.id
    and (
      t.status in ('completed', 'cancelled')
      or ll.received_at < now() - make_interval(hours => greatest(p_retention_hours, 1))
    );
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.cleanup_expired_location_data(integer) from public, anon, authenticated;

-- 5.12 Controlled account data purge (before deleting auth.users via Edge Function)
create or replace function public.purge_my_account_data()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  -- End any waiting/active trips hosted by this user
  update public.trips
     set status = 'cancelled',
         ended_at = now(),
         invite_revoked_at = coalesce(invite_revoked_at, now())
   where host_user_id = v_uid
     and status in ('waiting', 'active');

  -- Delete all live location rows
  delete from public.live_locations where user_id = v_uid;

  -- Revoke memberships & stop sharing
  update public.trip_members
     set membership_status = 'left',
         sharing_enabled = false,
         left_at = now(),
         updated_at = now()
   where user_id = v_uid
     and membership_status = 'joined';

  -- Anonymize profile before auth deletion
  update public.profiles
     set display_name = 'Deleted Rider',
         avatar_url = null,
         phone = null
   where id = v_uid;
end;
$$;

-- Grant execute only to authenticated users on client RPCs
grant execute on function public.create_trip(text, text, double precision, double precision, text, double precision, double precision, text, timestamptz, integer, integer) to authenticated;
grant execute on function public.preview_invite_code(text) to authenticated;
grant execute on function public.redeem_invite_code(text) to authenticated;
grant execute on function public.regenerate_invite_code(uuid, integer) to authenticated;
grant execute on function public.revoke_invite_code(uuid) to authenticated;
grant execute on function public.update_trip_details(uuid, text, text, text, double precision, double precision, text, double precision, double precision) to authenticated;
grant execute on function public.set_trip_status(uuid, text) to authenticated;
grant execute on function public.set_location_sharing(uuid, boolean) to authenticated;
grant execute on function public.leave_trip(uuid) to authenticated;
grant execute on function public.remove_trip_member(uuid, uuid) to authenticated;
grant execute on function public.purge_my_account_data() to authenticated;

-- ============================================================
-- 6. Enable Supabase Realtime publication (idempotent)
-- ============================================================
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'trips'
  ) then
    alter publication supabase_realtime add table public.trips;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'trip_members'
  ) then
    alter publication supabase_realtime add table public.trip_members;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'live_locations'
  ) then
    alter publication supabase_realtime add table public.live_locations;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'trip_routes'
  ) then
    alter publication supabase_realtime add table public.trip_routes;
  end if;
end;
$$;
