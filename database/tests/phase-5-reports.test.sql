-- Phase 5 tests: audit log by site, company logo storage and site
-- rollout status. Run after phases 1 to 5
-- (see database/README.md).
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


-- Fixtures: Acme (admin Asha, owner Omar, PM Priya, engineer Eshan,
-- Fixtures: Beta (one project) and Acme (two projects, PM on p1 only,
-- a Labour user with no reports right).
-- ---------------------------------------------------------------------
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'asha@acme.test', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'bala@beta.test', now()),
  ('00000000-0000-0000-0000-0000000000a2', 'priya@acme.login', now()),
  ('00000000-0000-0000-0000-0000000000a5', 'lalu@acme.login', now()),
  ('00000000-0000-0000-0000-0000000000a8', 'omar@acme.login', now());

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select public.create_organization('Beta Infra', 'beta', 'Bala K', 'bala');
insert into public.projects (name) values ('Beta Tower');
select set_config('test.beta_org', public.current_org_id()::text, false);

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.create_organization('Acme Builders', 'acme', 'Asha Rao', 'asha');
insert into public.projects (name) values ('Acme Mall'), ('Acme Bridge');
select set_config('test.p1', (select id::text from public.projects where name = 'Acme Mall'), false);
select set_config('test.p2', (select id::text from public.projects where name = 'Acme Bridge'), false);
select set_config('test.org', public.current_org_id()::text, false);
select set_config('test.today', public.org_today(public.current_org_id())::text, false);
insert into public.cost_codes (project_id, code, name, unit, qty, rate)
  values (current_setting('test.p1')::uuid, 'B1', 'RCC columns', 'cum', 100, 7800),
         (current_setting('test.p1')::uuid, 'B2', 'Brickwork', 'cum', 50, 6000);
insert into public.workers (project_id, name, daily_wage) values
  (current_setting('test.p1')::uuid, 'Ramesh Mason', 900), (current_setting('test.p1')::uuid, 'Old Helper', 500);
update public.workers set is_active = false where name = 'Old Helper';
select public.save_dpr(jsonb_build_object(
  'project_id', current_setting('test.p1'), 'report_date', current_setting('test.today'),
  'weather', 'Sunny', 'items', jsonb_build_array(jsonb_build_object(
    'cost_code_id', (select id from public.cost_codes where code = 'B1'), 'qty', 5))));
select public.save_dpr(jsonb_build_object(
  'project_id', current_setting('test.p1'), 'report_date', (current_setting('test.today')::date - 10)::text,
  'weather', 'Sunny', 'items', jsonb_build_array(jsonb_build_object(
    'cost_code_id', (select id from public.cost_codes where code = 'B2'), 'qty', 2))));
select public.punch_worker((select id from public.workers where name = 'Ramesh Mason'), 'in', null, null);

select pg_temp.as_service();
insert into public.profiles (id, org_id, login_name, full_name, role_id)
select u.id, current_setting('test.org')::uuid, u.login, u.fname, r.id
from (values
  ('00000000-0000-0000-0000-0000000000a2'::uuid, 'priya', 'Priya PM', 'pm'),
  ('00000000-0000-0000-0000-0000000000a5'::uuid, 'lalu', 'Lalu Labour', 'labour'),
  ('00000000-0000-0000-0000-0000000000a8'::uuid, 'omar', 'Omar Owner', 'owner')
) as u(id, login, fname, rkey)
join public.roles r on r.org_id = current_setting('test.org')::uuid and r.key = u.rkey;
insert into public.project_members (org_id, project_id, user_id)
select current_setting('test.org')::uuid, current_setting('test.p1')::uuid, u
from unnest(array['00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a5']::uuid[]) u;
update public.profiles set all_projects = true where id = '00000000-0000-0000-0000-0000000000a8';

-- ---------------------------------------------------------------------
-- 1. Audit log rows carry the site
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check(
  (select count(*) from public.audit_log where entity = 'cost_codes' and project_id = current_setting('test.p1')::uuid) = 2,
  'BOQ audit rows are tagged with their project');
select pg_temp.check(
  (select count(*) from public.audit_log where entity = 'dprs' and project_id = current_setting('test.p1')::uuid) >= 2,
  'DPR audit rows are tagged with their project');
select pg_temp.check(
  (select project_id from public.audit_log where entity = 'projects' and summary = 'Acme Bridge' limit 1) = current_setting('test.p2')::uuid,
  'a project''s own audit row carries its id');
select pg_temp.check(
  (select count(*) from public.audit_log where entity = 'roles' and project_id is not null) = 0,
  'org-level rows have no project');
select pg_temp.check(
  not exists (select 1 from public.audit_log where org_id <> current_setting('test.org')::uuid),
  'admin sees only own org audit rows');
select pg_temp.expect_error($$update public.audit_log set project_id = null$$, '%permission denied%');
select pg_temp.expect_error($$insert into public.audit_log (org_id, action, entity) values (current_setting('test.org')::uuid, 'x', 'y')$$, '%permission denied%');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select count(*) from public.audit_log) = 0, 'PM without Audit view reads no audit rows');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.expect_error($$select public.write_audit(current_setting('test.org')::uuid, 'x', 'y', null, 'z')$$, '%permission denied%');

-- ---------------------------------------------------------------------
-- 2. Company logo storage
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
insert into storage.objects (bucket_id, name) values ('org-assets', current_setting('test.org') || '/logo-1.png');
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'org-assets') = 1, 'admin uploads the org logo');
update public.org_settings set logo_path = current_setting('test.org') || '/logo-1.png';
select pg_temp.expect_error($$update public.org_settings set logo_path = current_setting('test.beta_org') || '/logo.png'$$, '%logo_path_in_org_folder%');
select pg_temp.expect_error($$insert into storage.objects (bucket_id, name) values ('org-assets', current_setting('test.beta_org') || '/logo.png')$$, '%row-level security%');
select pg_temp.expect_error($$insert into storage.objects (bucket_id, name) values ('org-assets', 'logo.png')$$, '%row-level security%');
select pg_temp.expect_error($$insert into storage.objects (bucket_id, name) values ('org-assets', current_setting('test.org') || '/sub/logo.png')$$, '%row-level security%');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'org-assets') = 1, 'PM can read the logo for printing');
select pg_temp.expect_error($$insert into storage.objects (bucket_id, name) values ('org-assets', current_setting('test.org') || '/logo-2.png')$$, '%row-level security%');
delete from storage.objects where bucket_id = 'org-assets';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'org-assets') = 1, 'PM cannot delete the logo');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'org-assets') = 0, 'another org cannot read the logo');
delete from storage.objects where bucket_id = 'org-assets';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'org-assets') = 1, 'another org cannot delete the logo');
delete from storage.objects where bucket_id = 'org-assets';
select pg_temp.check((select count(*) from storage.objects where bucket_id = 'org-assets') = 0, 'admin can remove the logo');

-- ---------------------------------------------------------------------
-- 3. Site rollout status
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select count(*) from public.site_rollout_status()) = 2, 'admin sees both Acme sites');
select pg_temp.check(
  (select boq_items = 2 and active_workers = 1 and dprs_7d = 1 and last_dpr_date = current_setting('test.today')::date
          and first_dpr_date = current_setting('test.today')::date - 10 and punch_days_7d = 1
          and last_punch_date = current_setting('test.today')::date and members >= 2
   from public.site_rollout_status() where project_id = current_setting('test.p1')::uuid),
  'site counts are right');
select pg_temp.check(
  (select boq_items = 0 and dprs_7d = 0 and last_dpr_date is null
   from public.site_rollout_status() where project_id = current_setting('test.p2')::uuid),
  'an empty site shows zeros');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select count(*) from public.site_rollout_status()) = 1
  and (select project_id from public.site_rollout_status()) = current_setting('test.p1')::uuid,
  'PM sees only assigned site');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a8');
select pg_temp.check((select count(*) from public.site_rollout_status()) = 2, 'owner with all projects sees both');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select pg_temp.check((select count(*) from public.site_rollout_status()) = 0, 'labour without Reports view sees nothing');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from public.site_rollout_status()) = 1
  and (select name from public.site_rollout_status()) = 'Beta Tower', 'Beta sees only its own site');

select pg_temp.reset_user();
set role anon;
select pg_temp.expect_error($$select * from public.site_rollout_status()$$, '%permission denied%');
reset role;

select 'ALL PHASE 5 TESTS PASSED';
