-- RideTogether RLS & Permissions Verification Script
-- Run inside Supabase SQL Editor or `psql` against a test database.
-- Everything executes inside a transaction and ROLLBACKs at the end so no test data remains.
-- Verifies: Host, Member, Non-Member (Visitor), and Left-Member isolation.

begin;

-- Create 3 synthetic auth users for RLS verification
insert into auth.users (id, email, raw_user_meta_data, aud, role)
values
  ('00000000-0000-0000-0000-000000000001', 'host@test.local', '{"display_name":"Host Rider"}'::jsonb, 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000002', 'member@test.local', '{"display_name":"Friend Rider"}'::jsonb, 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000000003', 'visitor@test.local', '{"display_name":"Outsider"}'::jsonb, 'authenticated', 'authenticated')
on conflict (id) do nothing;

-- 1. Act as HOST: create trip, start trip, start sharing, write location
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);

do $$
declare
  v_created jsonb;
  v_trip_id uuid;
  v_code text;
  v_count integer;
begin
  v_created := public.create_trip('Weekend Hills Ride', 'City Gate', 12.9716, 77.5946, 'Nandi Hills', 13.3702, 77.6835, 'Fuel stop at 7am', null, 48, 10);
  v_trip_id := (v_created ->> 'trip_id')::uuid;
  v_code := v_created ->> 'invite_code';
  perform set_config('test.trip_id', v_trip_id::text, true);
  perform set_config('test.invite_code', v_code, true);

  -- Cannot share while trip is still waiting
  begin
    perform public.set_location_sharing(v_trip_id, true);
    raise exception 'FAIL: Sharing should fail while trip status is waiting';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  perform public.set_trip_status(v_trip_id, 'active');
  perform public.set_location_sharing(v_trip_id, true);

  insert into public.live_locations (trip_id, user_id, latitude, longitude, accuracy_m, recorded_at, sharing_state)
  values (v_trip_id, '00000000-0000-0000-0000-000000000001', 12.9716, 77.5946, 10, now(), 'sharing');

  select count(*) into v_count from public.live_locations where trip_id = v_trip_id;
  if v_count <> 1 then
    raise exception 'FAIL: Host should see own location row';
  end if;
end $$;

-- 2. Act as VISITOR (non-member): MUST NOT read trip, members, or live_locations
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000003', true);
do $$
declare
  v_trip_id uuid := current_setting('test.trip_id')::uuid;
  v_count integer;
begin
  select count(*) into v_count from public.trips where id = v_trip_id;
  if v_count <> 0 then raise exception 'FAIL: Visitor read private trip'; end if;

  select count(*) into v_count from public.trip_members where trip_id = v_trip_id;
  if v_count <> 0 then raise exception 'FAIL: Visitor read private members'; end if;

  select count(*) into v_count from public.live_locations where trip_id = v_trip_id;
  if v_count <> 0 then raise exception 'FAIL: Visitor read private coordinates'; end if;

  -- Visitor cannot call host-only set_trip_status
  begin
    perform public.set_trip_status(v_trip_id, 'completed');
    raise exception 'FAIL: Visitor changed trip status';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;
end $$;

-- 3. Act as MEMBER: join via valid code, verify sharing starts OFF, can read room, cannot change host role or spoof host location
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
do $$
declare
  v_trip_id uuid := current_setting('test.trip_id')::uuid;
  v_code text := current_setting('test.invite_code');
  v_sharing boolean;
  v_count integer;
begin
  -- Invalid code rejected
  begin
    perform public.redeem_invite_code('BADCODE99');
    raise exception 'FAIL: Invalid code was accepted';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  perform public.redeem_invite_code(v_code);

  select sharing_enabled into v_sharing
  from public.trip_members
  where trip_id = v_trip_id and user_id = '00000000-0000-0000-0000-000000000002';
  if v_sharing is distinct from false then
    raise exception 'FAIL: Sharing must default to false on join';
  end if;

  -- Member sees room and host location
  select count(*) into v_count from public.live_locations where trip_id = v_trip_id;
  if v_count <> 1 then raise exception 'FAIL: Joined member cannot read host location'; end if;

  -- Member CANNOT spoof another user's location
  begin
    insert into public.live_locations (trip_id, user_id, latitude, longitude, accuracy_m, recorded_at, sharing_state)
    values (v_trip_id, '00000000-0000-0000-0000-000000000001', 10, 10, 5, now(), 'sharing');
    raise exception 'FAIL: Member spoofed host location';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  -- Member CANNOT end trip
  begin
    perform public.set_trip_status(v_trip_id, 'completed');
    raise exception 'FAIL: Member ended trip';
  exception when others then
    if sqlerrm like 'FAIL:%' then raise; end if;
  end;

  -- Enable sharing, write own location, then leave -> immediate revocation
  perform public.set_location_sharing(v_trip_id, true);
  insert into public.live_locations (trip_id, user_id, latitude, longitude, accuracy_m, recorded_at, sharing_state)
  values (v_trip_id, '00000000-0000-0000-0000-000000000002', 12.98, 77.60, 12, now(), 'sharing');

  perform public.leave_trip(v_trip_id);

  select count(*) into v_count from public.trips where id = v_trip_id;
  if v_count <> 0 then raise exception 'FAIL: Left member can still read trip'; end if;

  select count(*) into v_count from public.live_locations where trip_id = v_trip_id;
  if v_count <> 0 then raise exception 'FAIL: Left member can still read locations'; end if;
end $$;

-- 4. Act as HOST: end trip -> clears live locations and stops sharing
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
do $$
declare
  v_trip_id uuid := current_setting('test.trip_id')::uuid;
  v_count integer;
begin
  perform public.set_trip_status(v_trip_id, 'completed');
  select count(*) into v_count from public.live_locations where trip_id = v_trip_id;
  if v_count <> 0 then raise exception 'FAIL: Completing trip did not delete live_locations'; end if;
end $$;

rollback;
-- If no exception was raised above, all RLS assertions passed!
