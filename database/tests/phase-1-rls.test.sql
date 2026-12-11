-- Phase 1 security tests. Run against a database that has the Supabase
-- auth schema (or database/tests/supabase-shim.sql) and phase-1-foundation.sql.
-- Every check raises an exception on failure; the run stops at the first one.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

create or replace function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', false);
  execute 'set role service_role';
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
grant execute on all functions in schema pg_temp to authenticated, service_role;

-- Fixtures: three auth users, one unverified
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-00000000000a', 'asha@acme.test', now()),
  ('00000000-0000-0000-0000-00000000000b', 'bala@beta.test', now()),
  ('00000000-0000-0000-0000-00000000000c', 'chen@nowhere.test', null);

-- 1. Organisation sign-up
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.expect_error($$select public.create_organization('Nowhere', 'nowhere', 'Chen', 'chen')$$, 'email_not_verified');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check(public.is_org_code_available('acme'), 'acme is free');
select pg_temp.check(not public.is_org_code_available('admin'), 'reserved code is not available');
select pg_temp.check(not public.is_org_code_available('Ab'), 'too-short code is not available');
select pg_temp.expect_error($$select public.create_organization('Acme', 'support', 'Asha', 'asha')$$, 'org_code_reserved');
select pg_temp.expect_error($$select public.create_organization('Acme', 'ac me', 'Asha', 'asha')$$, 'invalid_org_code');
select public.create_organization('Acme Builders', ' ACME ', 'Asha Rao', 'asha');
select pg_temp.check(public.has_perm('settings', 'e') and public.is_org_admin(), 'founder is Admin');
select pg_temp.check((select count(*) from public.roles) = 8, 'eight default roles seeded');
select pg_temp.check((select org_code from public.organizations) = 'acme', 'org code normalised');
select pg_temp.expect_error($$select public.create_organization('Again', 'again', 'Asha', 'asha')$$, 'already_in_org');
select pg_temp.check((select (public.get_my_context() -> 'role' ->> 'key')) = 'admin', 'context returns admin role');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((public.get_my_context() ->> 'needs_onboarding')::boolean, 'new user needs onboarding');
select pg_temp.expect_error($$select public.create_organization('Copy', 'acme', 'Bala', 'bala')$$, 'org_code_taken');
select public.create_organization('Beta Infra', 'beta', 'Bala K', 'bala');
insert into public.projects (name) values ('Beta Tower');

-- 2. Tenant isolation
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.projects (name, location) values ('Acme Mall', 'Bhubaneswar');
select pg_temp.check((select count(*) from public.organizations) = 1, 'Asha sees only her organisation');
select pg_temp.check((select count(*) from public.projects) = 1, 'Asha sees only Acme projects');
select pg_temp.check((select count(*) from public.profiles) = 1, 'Asha sees only Acme profiles');
select pg_temp.check((select count(*) from public.roles where org_id <> public.current_org_id()) = 0, 'no foreign roles visible');
select pg_temp.expect_error(
  format($$insert into public.projects (org_id, name) values (%L, 'Sneaky')$$, (select id from public.organizations where org_code = 'beta' limit 1)),
  '%row-level security%');
-- Asha can't see beta's id at all, so try with a literal guess via service lookup
select pg_temp.as_service();
select set_config('test.beta_org', (select id::text from public.organizations where org_code = 'beta'), false);
select set_config('test.beta_project', (select id::text from public.projects where name = 'Beta Tower'), false);
select set_config('test.beta_role', (select r.id::text from public.roles r join public.organizations o on o.id = r.org_id where o.org_code = 'beta' and r.key = 'pm'), false);
select set_config('test.acme_org', (select id::text from public.organizations where org_code = 'acme'), false);
select set_config('test.acme_project', (select id::text from public.projects where name = 'Acme Mall'), false);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error(format($$insert into public.projects (org_id, name) values (%L, 'Sneaky')$$, current_setting('test.beta_org')), '%row-level security%');
select pg_temp.check((select count(*) from public.projects where id = current_setting('test.beta_project')::uuid) = 0, 'cannot read another org project by id');
update public.projects set name = 'Hacked' where id = current_setting('test.beta_project')::uuid;
select pg_temp.check(not public.can_access_project(current_setting('test.beta_project')::uuid), 'no access to foreign project');
select pg_temp.expect_error($$update public.organizations set org_code = 'acme2'$$, 'org_code_immutable');
select pg_temp.expect_error($$update public.organizations set status = 'active'$$, 'not_allowed');

-- 3. Users created by the server (auth admin API, then service role), roles and projects
select pg_temp.reset_user();
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000e1', 'ravi@acme.login.dpr360.app', now()),
  ('00000000-0000-0000-0000-0000000000e2', 'meena@acme.login.dpr360.app', now()),
  ('00000000-0000-0000-0000-0000000000e3', 'crossorg@acme.login.dpr360.app', now());
select pg_temp.as_service();
insert into public.profiles (id, org_id, login_name, full_name, role_id, created_by)
select '00000000-0000-0000-0000-0000000000e1', o.id, 'ravi', 'Ravi Das', r.id, '00000000-0000-0000-0000-00000000000a'
from public.organizations o join public.roles r on r.org_id = o.id and r.key = 'engineer' where o.org_code = 'acme';
insert into public.profiles (id, org_id, login_name, full_name, role_id)
select '00000000-0000-0000-0000-0000000000e2', o.id, 'meena', 'Meena P', r.id
from public.organizations o join public.roles r on r.org_id = o.id and r.key = 'pm' where o.org_code = 'acme';
select pg_temp.expect_error(
  format($$insert into public.profiles (id, org_id, login_name, full_name, role_id) values ('00000000-0000-0000-0000-0000000000e3', %L, 'crossorg', 'Cross Org', %L)$$,
         current_setting('test.acme_org'), current_setting('test.beta_role')),
  '%foreign key%');
select pg_temp.check((select created_by from public.profiles where login_name = 'ravi') = '00000000-0000-0000-0000-00000000000a', 'service role keeps created_by it passes');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check(public.has_perm('dpr', 'c') and not public.has_perm('dpr', 'a'), 'engineer can create but not approve DPRs');
select pg_temp.check(not public.has_perm('projects', 'c'), 'engineer cannot create projects');
select pg_temp.check(not public.has_perm('dpr', 'vc'), 'multi-letter action is refused');
select pg_temp.check((select count(*) from public.projects) = 0, 'engineer sees no project before assignment');
select pg_temp.expect_error($$insert into public.projects (name) values ('Rogue')$$, '%row-level security%');
update public.profiles set full_name = 'Ravi the Admin' where login_name = 'ravi';
select pg_temp.check((select full_name from public.profiles where login_name = 'ravi') = 'Ravi Das', 'engineer cannot edit profiles');
select pg_temp.check((select count(*) from public.audit_log) = 0, 'engineer cannot read audit log');
select pg_temp.expect_error($$insert into public.audit_log (org_id, action, entity) values (public.current_org_id(), 'x', 'y')$$, '%permission denied%');
select pg_temp.expect_error($$insert into public.roles (key, name, permissions) values ('rogue', 'Rogue', '{}')$$, '%row-level security%');

select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
insert into public.project_members (project_id, user_id) values (current_setting('test.acme_project')::uuid, '00000000-0000-0000-0000-0000000000e1');
select pg_temp.expect_error(
  format($$insert into public.project_members (project_id, user_id) values (%L, '00000000-0000-0000-0000-0000000000e1')$$, current_setting('test.beta_project')),
  '%');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((select count(*) from public.projects) = 1, 'engineer sees the assigned project');

-- PM creates a project: becomes a member of it automatically
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e2');
select pg_temp.check(not public.has_perm('projects', 'c'), 'PM has view-only on projects by default');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
update public.roles set permissions = permissions || '{"projects":"vce"}' where key = 'pm';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e2');
insert into public.projects (name) values ('PM Site');
select pg_temp.check((select count(*) from public.projects where name = 'PM Site') = 1, 'creator can see the project they created');

-- 4. Role and admin guards
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.expect_error($$update public.roles set name = 'Boss' where key = 'admin'$$, 'role_locked');
select pg_temp.expect_error($$delete from public.roles where key = 'admin'$$, 'role_locked');
select pg_temp.expect_error($$delete from public.roles where key = 'engineer'$$, 'role_in_use');
select pg_temp.expect_error($$update public.roles set permissions = '{"dpr":"vz"}' where key = 'owner'$$, '%roles_permissions_check%');
select pg_temp.expect_error($$update public.roles set permissions = '{"nosuch":"v"}' where key = 'owner'$$, '%roles_permissions_check%');
select pg_temp.expect_error($$update public.roles set permissions = '{"dpr":"vv"}' where key = 'owner'$$, '%roles_permissions_check%');
select pg_temp.expect_error($$insert into public.roles (key, name, is_locked) values ('admin2', 'Second admin', true)$$, '%roles_one_admin_per_org%');
insert into public.roles (key, name, permissions) values ('qs', 'Quantity Surveyor', '{"dashboard":"v","budget":"vce"}');
select pg_temp.expect_error($$update public.profiles set role_id = (select id from public.roles where key = 'pm') where login_name = 'asha'$$, 'cannot_change_self');
select pg_temp.expect_error($$update public.profiles set login_name = 'ravi2' where login_name = 'ravi'$$, 'not_allowed');

-- Give users:e to the PM; PM still can't create or change Admins
update public.roles set permissions = permissions || '{"users":"vce"}' where key = 'pm';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e2');
select pg_temp.expect_error($$update public.profiles set role_id = (select id from public.roles where key = 'admin') where login_name = 'ravi'$$, 'not_allowed');
select pg_temp.expect_error($$update public.profiles set is_active = false where login_name = 'asha'$$, 'not_allowed');
update public.profiles set role_id = (select id from public.roles where key = 'store') where login_name = 'ravi';
select pg_temp.check((select r.key from public.profiles p join public.roles r on r.id = p.role_id where p.login_name = 'ravi') = 'store', 'PM with users:e can change a non-admin role');

-- Last-admin protection (server-side path, auth.uid() null)
select pg_temp.as_service();
select pg_temp.expect_error($$update public.profiles set is_active = false where login_name = 'asha'$$, 'last_admin');
update public.profiles set role_id = (select id from public.roles r where r.org_id = profiles.org_id and r.key = 'admin') where login_name = 'meena';
update public.profiles set is_active = false where login_name = 'asha';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.check(public.current_org_id() is null and not public.has_perm('dashboard', 'v'), 'deactivated user loses all access');
select pg_temp.check((select count(*) from public.projects) = 0, 'deactivated user sees no projects');
select pg_temp.check((public.get_my_context() ->> 'blocked') = 'inactive', 'context reports inactive');
select pg_temp.as_service();
update public.profiles set is_active = true where login_name = 'asha';

-- set_user_projects replaces the list atomically and respects RLS
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.set_user_projects('00000000-0000-0000-0000-0000000000e1',
  array[(select id from public.projects where name = 'PM Site'), current_setting('test.acme_project')::uuid]);
select pg_temp.check((select count(*) from public.project_members where user_id = '00000000-0000-0000-0000-0000000000e1') = 2, 'set_user_projects adds');
select public.set_user_projects('00000000-0000-0000-0000-0000000000e1', array[(select id from public.projects where name = 'PM Site')]);
select pg_temp.check((select count(*) from public.project_members where user_id = '00000000-0000-0000-0000-0000000000e1') = 1, 'set_user_projects removes');
select pg_temp.expect_error(format($$select public.set_user_projects('00000000-0000-0000-0000-0000000000e1', array[%L::uuid])$$, current_setting('test.beta_project')), '%');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
select pg_temp.expect_error($$select public.set_user_projects('00000000-0000-0000-0000-0000000000e1', '{}')$$, 'not_allowed');

-- 5. Audit
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
select public.record_login();
select pg_temp.check((select count(*) from public.audit_log where action = 'login') = 1, 'login recorded');
select pg_temp.check((select count(*) from public.audit_log where entity = 'projects' and action = 'created') = 2, 'project creates audited');
select pg_temp.check((select count(*) from public.audit_log where entity = 'roles' and action = 'edited') >= 2, 'role edits audited');
select pg_temp.check((select bool_and(org_id = public.current_org_id()) from public.audit_log), 'audit shows only own org');
select pg_temp.check((select user_name from public.audit_log where entity = 'projects' and summary = 'Acme Mall') = 'Asha Rao', 'audit names the user');

-- 6. Settings
select pg_temp.expect_error($$update public.org_settings set half_day_hours = 9$$, '%half_day_below_full_day%');
update public.org_settings set address = 'Plot 7, Bhubaneswar', gstin = '21ABCDE1234F1Z5';
select pg_temp.check((select address from public.org_settings) = 'Plot 7, Bhubaneswar', 'admin edits settings');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1');
update public.org_settings set address = 'nope';
select pg_temp.reset_user();
select pg_temp.check((select count(*) from public.org_settings where address = 'nope') = 0, 'store keeper cannot edit settings');

-- 7. Suspension and anonymous access
update public.organizations set status = 'suspended' where org_code = 'beta';
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from public.projects) = 0, 'suspended org sees nothing');
select pg_temp.reset_user();
set role anon;
select pg_temp.expect_error($$select * from public.projects$$, '%permission denied%');
select pg_temp.expect_error($$select public.get_my_context()$$, '%permission denied%');
reset role;

select 'ALL PHASE 1 TESTS PASSED' as result;
