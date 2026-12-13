-- Phase 7 tests: the audit log is gone and everything that used to write
-- to it still works. Run after phases 1-5, tests/phase-6-legacy-fixture.sql,
-- phase-6-masters.sql and phase-7-remove-audit-log.sql (see database/README.md).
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

select pg_temp.reset_user();

-- ---------------------------------------------------------------------
-- 1. Nothing of the audit log is left
-- ---------------------------------------------------------------------
select pg_temp.check(to_regclass('public.audit_log') is null, 'audit_log table dropped');
select pg_temp.check(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('tg_audit', 'write_audit')), 'audit functions dropped');
select pg_temp.check(not exists (select 1 from pg_trigger where tgname = 'audit' and not tgisinternal), 'no audit triggers left');
select pg_temp.check(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.prosrc ilike '%audit%'), 'no function mentions audit');
select pg_temp.check(not (public.module_actions() ? 'audit'), 'audit is not a permission module');
select pg_temp.check(not exists (select 1 from public.roles where permissions ? 'audit'), 'no role keeps the audit right');
select pg_temp.check((select permissions ? 'reports' from public.roles r join public.organizations o on o.id = r.org_id
  where o.org_code = 'acme' and r.key = 'owner'), 'owner keeps its other rights');

-- ---------------------------------------------------------------------
-- 2. What used to write audit rows still works
-- ---------------------------------------------------------------------
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-00000000c7c1', 'chitra@gamma.test', now());
select pg_temp.as_user('00000000-0000-0000-0000-00000000c7c1');
select pg_temp.check(public.create_organization('Zeta Works', 'zeta', 'Chitra P', 'chitra') is not null, 'sign-up creates an org');
select pg_temp.check((select count(*) from public.roles) = 8, 'new org gets 8 default roles');
select pg_temp.check(not exists (select 1 from public.roles where permissions ? 'audit'), 'new default roles have no audit right');
select public.record_login();
select pg_temp.check((select last_login_at is not null from public.profiles where id = auth.uid()), 'sign-in still stamps last login');
insert into public.projects (name, customer_id) values ('Gamma Depot', null);
update public.projects set name = 'Gamma Depot 2' where name = 'Gamma Depot';
select pg_temp.check(exists (select 1 from public.projects where name = 'Gamma Depot 2'), 'projects insert and update without audit');
update public.roles set permissions = '{"dashboard":"v","reports":"v"}' where key = 'pm';
select pg_temp.check((select permissions = '{"dashboard":"v","reports":"v"}'::jsonb from public.roles where key = 'pm'), 'role edit works');
select pg_temp.expect_error($$update public.roles set permissions = '{"audit":"v"}' where key = 'pm'$$, '%roles_permissions_check%');
delete from public.projects where name = 'Gamma Depot 2';
select pg_temp.check(not exists (select 1 from public.projects where name = 'Gamma Depot 2'), 'project delete works');

select pg_temp.reset_user();
select 'ALL PHASE 7 TESTS PASSED';
