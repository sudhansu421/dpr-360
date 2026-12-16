-- Phase 9 tests: state master, GSTIN / PAN checks on vendors and
-- customers, and how older records are treated. Run after phases 1-8,
-- database/tests/phase-9-legacy-fixture.sql and phase 9 (see
-- database/README.md).
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create or replace function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.reset_user() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', false);
end $$;
create or replace function pg_temp.expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm not like p_like then
      raise exception 'expected error like "%" from [%], got "%"', p_like, p_sql, sqlerrm;
    end if;
    return;
  end;
  raise exception 'expected error like "%" from [%], but it succeeded', p_like, p_sql;
end $$;
create or replace function pg_temp.check(p_ok boolean, p_what text) returns void language plpgsql as $$
begin
  if not coalesce(p_ok, false) then raise exception 'FAILED: %', p_what; end if;
  raise notice 'ok: %', p_what;
end $$;
create or replace function pg_temp.state(p_code text) returns uuid language sql as $$
  select id from public.states where gst_code = p_code and org_id = public.current_org_id();
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- 1. Format functions
select pg_temp.check(public.is_valid_gstin('27AAPFU0939F1ZV'), 'known good GSTIN passes');
select pg_temp.check(public.is_valid_gstin('21ABCPM1234F1ZF'), 'computed GSTIN passes');
select pg_temp.check(not public.is_valid_gstin('19AAAHJHJKANMZO'), 'sample from the bug report fails');
select pg_temp.check(not public.is_valid_gstin('27AAPFU0939F1ZW'), 'wrong check character fails');
select pg_temp.check(not public.is_valid_gstin('27AAPFU0939F0ZV'), 'entity number 0 fails');
select pg_temp.check(not public.is_valid_gstin('27AAPFU0939F1YV'), '14th character not Z fails');
select pg_temp.check(not public.is_valid_gstin('27AAPXU0939F1ZV'), 'PAN holder type X fails');
select pg_temp.check(public.is_valid_pan('ABCPM1234F') and not public.is_valid_pan('ABCDE1234F'),
  'PAN 4th letter must be a holder type');

-- 2. Legacy rows
select pg_temp.as_user('00000000-0000-0000-0000-0000000057a1');
select pg_temp.check((select count(*) from public.states) = 38, 'existing org got 38 states');
select pg_temp.check((select is_union_territory from public.states where short_code = 'OD') = false
  and (select is_union_territory from public.states where gst_code = '07'), 'UT flag seeded');
select pg_temp.check((select state_id from public.parties where name = 'Old valid vendor') = pg_temp.state('21'),
  'state filled from a valid GSTIN');
select pg_temp.check((select state_id from public.parties where name = 'Old wrong vendor') = pg_temp.state('19'),
  'state filled from the first two digits even when the rest is wrong');
select pg_temp.check((select state_id from public.parties where name = 'Old no-gst vendor') is null,
  'no GSTIN, no state: left empty');
select pg_temp.check((select state_id from public.customers where name = 'Old customer') = pg_temp.state('27'),
  'customer state filled');
-- unrelated edits still work on flagged rows
update public.parties set phone = '9000000000' where name = 'Old wrong vendor';
update public.parties set phone = '9000000001' where name = 'Old no-gst vendor';
select pg_temp.check((select count(*) from public.parties where phone like '900000000%') = 2,
  'old rows with bad GSTIN or no state can still be edited');
select pg_temp.expect_error($$update public.parties set gstin = '19AAAHJHJKANMZP' where name = 'Old wrong vendor'$$, 'invalid_gstin');
update public.parties set state_id = null where name = 'Old valid vendor';
select pg_temp.check((select state_id from public.parties where name = 'Old valid vendor') = pg_temp.state('21'),
  'clearing the state of a vendor with a GSTIN fills it again');
update public.parties set gstin = '19AAACS1234K1ZE', pan = null where name = 'Old wrong vendor';
select pg_temp.check((select pan from public.parties where name = 'Old wrong vendor') = 'AAACS1234K',
  'fixing the GSTIN fills the PAN');

-- 3. New records
insert into public.parties (name, gstin) values ('Auto Fill', '21aaacs1234k1zt');
select pg_temp.check((select pan = 'AAACS1234K' and state_id = pg_temp.state('21') and gstin = '21AAACS1234K1ZT'
  from public.parties where name = 'Auto Fill'), 'new vendor: GSTIN upper-cased, PAN and state filled');
select pg_temp.expect_error($$insert into public.parties (name) values ('No State')$$, 'state_required');
insert into public.parties (name, state_id) values ('No Gst', pg_temp.state('21'));
select pg_temp.expect_error($$update public.parties set state_id = null where name = 'No Gst'$$, 'state_required');
select pg_temp.expect_error($$insert into public.parties (name, gstin, state_id) values ('Bad', '19AAAHJHJKANMZO', pg_temp.state('19'))$$, 'invalid_gstin');
select pg_temp.expect_error($$insert into public.parties (name, pan, state_id) values ('Bad', 'ABCDE1234F', pg_temp.state('21'))$$, 'invalid_pan');
select pg_temp.expect_error($$insert into public.parties (name, gstin, pan) values ('Bad', '21ABCPM1234F1ZF', 'AAACS1234K')$$, 'pan_gstin_mismatch');
select pg_temp.expect_error($$insert into public.parties (name, gstin, state_id) values ('Bad', '21ABCPM1234F1ZF', pg_temp.state('19'))$$, 'state_gstin_mismatch');
select pg_temp.expect_error($$insert into public.customers (name, gstin, state_id) values ('Bad', '21ABCPM1234F1ZF', pg_temp.state('27'))$$, 'state_gstin_mismatch');
select pg_temp.expect_error($$update public.parties set state_id = pg_temp.state('19') where name = 'Auto Fill'$$, 'state_gstin_mismatch');
insert into public.customers (name, gstin, pan, state_id) values ('Good Customer', '29AAGCB7383J1Z4', 'AAGCB7383J', pg_temp.state('29'));

-- 4. State master rules
select pg_temp.expect_error($$update public.states set gst_code = '99' where gst_code = '21'$$, 'state_in_use');
update public.states set gst_code = '98' where gst_code = '38';
select pg_temp.check(pg_temp.state('98') is not null, 'unused state code can change');
select pg_temp.expect_error($$delete from public.states where gst_code = '21'$$, '%parties_state_fk%');
select pg_temp.expect_error($$insert into public.states (name, gst_code, short_code) values ('Dup', '21', 'DU')$$, '%states_org_gst_code_uniq%');
select pg_temp.expect_error($$insert into public.states (name, gst_code, short_code) values ('Bad', '2A', 'BA')$$, '%gst_code_check%');
insert into public.states (name, gst_code, short_code) values ('Daman and Diu (old)', '25', 'DD');
select pg_temp.reset_user();

-- 5. New org: seeded; other org's states not visible or usable
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000057a2', 'new@gst.test', now());
select pg_temp.as_user('00000000-0000-0000-0000-0000000057a2');
select public.create_organization('New Gst', 'newgst', 'Nia New', 'nia') is not null;
select pg_temp.check((select count(*) from public.states) = 38, 'new org sees only its own 38 states');
select pg_temp.check((select count(*) from public.states where org_id <> public.current_org_id()) = 0,
  'another org''s states are not readable');
select pg_temp.reset_user();
create temp table other_state as
  select s.id from public.states s join public.organizations o on o.id = s.org_id
  where o.org_code = 'oldgst' and s.gst_code = '21';
grant select on other_state to authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000057a2');
select pg_temp.expect_error($$insert into public.parties (name, state_id) select 'Cross', id from other_state$$, '%parties_state_fk%');
select pg_temp.reset_user();

-- 6. A role without Masters create / edit can't change states
select pg_temp.check(not has_function_privilege('anon', 'public.seed_states(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.seed_states(uuid)', 'execute'),
  'seed_states is not callable from the app');
select pg_temp.check(not has_table_privilege('anon', 'public.states', 'select'), 'anon cannot read states');

select 'ALL PHASE 9 TESTS PASSED';
