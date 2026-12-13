-- Phase 8 tests: Cloudinary references must stay inside the row's own org
-- (and DPR) folder; older Supabase Storage paths still pass. Run after
-- phases 1-8 (see database/README.md).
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
grant execute on all functions in schema pg_temp to authenticated;

-- Two orgs, one site and one DPR each
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000c1d01', 'one@cld.test', now()),
  ('00000000-0000-0000-0000-0000000c1d02', 'two@cld.test', now());
select pg_temp.as_user('00000000-0000-0000-0000-0000000c1d01');
select public.create_organization('Cloud One', 'cldone', 'Asha One', 'asha') is not null;
insert into public.projects (name) values ('Site One');
select pg_temp.as_user('00000000-0000-0000-0000-0000000c1d02');
select public.create_organization('Cloud Two', 'cldtwo', 'Bina Two', 'bina') is not null;
insert into public.projects (name) values ('Site Two');
select pg_temp.reset_user();

create temp table ids as
select o.id as org, p.id as project, o.org_code
from public.organizations o join public.projects p on p.org_id = o.id
where o.org_code in ('cldone', 'cldtwo');
insert into public.dprs (org_id, project_id, report_date)
select org, project, date '2026-12-01' from ids;
alter table ids add column dpr uuid;
update ids set dpr = d.id from public.dprs d where d.project_id = ids.project;

create temp table one as select * from ids where org_code = 'cldone';
create temp table two as select * from ids where org_code = 'cldtwo';

-- DPR photos
insert into public.dpr_photos (org_id, project_id, dpr_id, storage_path)
select org, project, dpr, 'cloudinary:nirvanta/' || org || '/dpr/' || project || '/' || dpr || '/abc' from one;
select pg_temp.check((select count(*) from public.dpr_photos where storage_path like 'cloudinary:%') = 1, 'photo in own DPR folder is accepted');
insert into public.dpr_photos (org_id, project_id, dpr_id, storage_path)
select org, project, dpr, org || '/' || project || '/' || dpr || '/old.jpg' from one;
select pg_temp.check((select count(*) from public.dpr_photos) = 2, 'older Supabase Storage path still accepted');
select pg_temp.expect_error($$insert into public.dpr_photos (org_id, project_id, dpr_id, storage_path)
  select one.org, one.project, one.dpr, 'cloudinary:nirvanta/' || two.org || '/dpr/' || two.project || '/' || two.dpr || '/x' from one, two$$,
  '%photo_path_matches%');
select pg_temp.expect_error($$insert into public.dpr_photos (org_id, project_id, dpr_id, storage_path)
  select org, project, dpr, 'cloudinary:nirvanta/' || org || '/logo/x' from one$$,
  '%photo_path_matches%');
select pg_temp.expect_error($$insert into public.dpr_photos (org_id, project_id, dpr_id, storage_path)
  select org, project, dpr, 'cloudinary:other/' || org || '/dpr/' || project || '/' || dpr || '/x' from one$$,
  '%photo_path_matches%');

-- Company logo
update public.org_settings s set logo_path = 'cloudinary:nirvanta/' || one.org || '/logo/logo-1' from one where s.org_id = one.org;
select pg_temp.check((select logo_path like 'cloudinary:%' from public.org_settings s join one on s.org_id = one.org), 'logo in own org folder is accepted');
update public.org_settings s set logo_path = one.org || '/logo-1.png' from one where s.org_id = one.org;
select pg_temp.check(true, 'older Supabase Storage logo path still accepted');
select pg_temp.expect_error($$update public.org_settings s set logo_path = 'cloudinary:nirvanta/' || two.org || '/logo/x' from one, two where s.org_id = one.org$$,
  '%logo_path_in_org_folder%');
select pg_temp.expect_error($$update public.org_settings s set logo_path = 'cloudinary:nirvanta/' || one.org || '/dpr/x' from one where s.org_id = one.org$$,
  '%logo_path_in_org_folder%');

select 'ALL PHASE 8 TESTS PASSED';
