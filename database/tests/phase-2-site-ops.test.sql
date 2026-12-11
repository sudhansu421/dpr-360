-- Phase 2 security and workflow tests: BOQ, workers, attendance, DPRs,
-- approvals, photo storage. Run after phase-1-foundation.sql and
-- phase-2-site-operations.sql (see database/README.md).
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

-- ---------------------------------------------------------------------
-- Fixtures: Acme (admin Asha, PM Priya, engineer Eshan, accounts Anil,
-- labour Lalu, in-charge Indu without project access) and Beta (Bala).
-- ---------------------------------------------------------------------
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'asha@acme.test', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'bala@beta.test', now()),
  ('00000000-0000-0000-0000-0000000000a2', 'priya@acme.login', now()),
  ('00000000-0000-0000-0000-0000000000a3', 'eshan@acme.login', now()),
  ('00000000-0000-0000-0000-0000000000a4', 'anil@acme.login', now()),
  ('00000000-0000-0000-0000-0000000000a5', 'lalu@acme.login', now()),
  ('00000000-0000-0000-0000-0000000000a6', 'indu@acme.login', now());

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select public.create_organization('Beta Infra', 'beta', 'Bala K', 'bala');
insert into public.projects (name) values ('Beta Tower');
insert into public.cost_codes (project_id, code, name, unit, qty, rate)
  select id, 'B1', 'Beta excavation', 'cum', 100, 10 from public.projects;
select set_config('test.beta_project', (select id::text from public.projects), false);
select set_config('test.beta_cc', (select id::text from public.cost_codes), false);

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.create_organization('Acme Builders', 'acme', 'Asha Rao', 'asha');
insert into public.projects (name) values ('Acme Mall'), ('Acme Bridge');
select set_config('test.p1', (select id::text from public.projects where name = 'Acme Mall'), false);
select set_config('test.p2', (select id::text from public.projects where name = 'Acme Bridge'), false);
select set_config('test.org', public.current_org_id()::text, false);

select pg_temp.as_service();
insert into public.profiles (id, org_id, login_name, full_name, role_id)
select u.id, current_setting('test.org')::uuid, u.login, u.fname, r.id
from (values
  ('00000000-0000-0000-0000-0000000000a2'::uuid, 'priya', 'Priya PM', 'pm'),
  ('00000000-0000-0000-0000-0000000000a3'::uuid, 'eshan', 'Eshan Engineer', 'engineer'),
  ('00000000-0000-0000-0000-0000000000a4'::uuid, 'anil', 'Anil Accounts', 'accounts'),
  ('00000000-0000-0000-0000-0000000000a5'::uuid, 'lalu', 'Lalu Labour', 'labour'),
  ('00000000-0000-0000-0000-0000000000a6'::uuid, 'indu', 'Indu Incharge', 'incharge')
) as u(id, login, fname, rkey)
join public.roles r on r.org_id = current_setting('test.org')::uuid and r.key = u.rkey;
insert into public.project_members (org_id, project_id, user_id)
select current_setting('test.org')::uuid, current_setting('test.p1')::uuid, u
from unnest(array['00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a3',
                  '00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a5']::uuid[]) u;

-- ---------------------------------------------------------------------
-- 1. BOQ items
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
insert into public.cost_codes (project_id, code, name, unit, qty, rate, sort) values
  (current_setting('test.p1')::uuid, 'C1', 'PCC 1:4:8', 'cum', 50, 4500, 1),
  (current_setting('test.p1')::uuid, 'C2', 'RCC M25 columns', 'cum', 20, 7800, 2);
select set_config('test.c1', (select id::text from public.cost_codes where code = 'C1'), false);
select set_config('test.c2', (select id::text from public.cost_codes where code = 'C2'), false);
select pg_temp.check((select org_id from public.cost_codes where code = 'C1') = current_setting('test.org')::uuid, 'BOQ org_id stamped');
select pg_temp.expect_error(
  format($$insert into public.cost_codes (project_id, code, name, unit) values (%L, 'c1', 'Duplicate code', 'no')$$, current_setting('test.p1')),
  '%cost_codes_project_code_uniq%');
select pg_temp.check((select count(*) from public.cost_codes) = 2, 'PM sees only Acme BOQ');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.check((select count(*) from public.cost_codes) = 2, 'engineer reads BOQ');
select pg_temp.expect_error(
  format($$insert into public.cost_codes (project_id, code, name, unit) values (%L, 'C9', 'Not allowed', 'no')$$, current_setting('test.p1')),
  '%row-level security%');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a6');
select pg_temp.check((select count(*) from public.cost_codes) = 0, 'user without project access sees no BOQ');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select pg_temp.check((select count(*) from public.cost_codes) = 0, 'labour sees no BOQ');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from public.cost_codes) = 1, 'Beta sees only its BOQ');
select pg_temp.expect_error(
  format($$insert into public.cost_codes (project_id, code, name, unit) values (%L, 'X1', 'Cross org', 'no')$$, current_setting('test.p1')),
  '%row-level security%');

-- ---------------------------------------------------------------------
-- 2. DPRs: create, lock, approve, return
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select set_config('test.d1', (public.save_dpr(jsonb_build_object(
  'project_id', current_setting('test.p1'), 'report_date', public.org_today(current_setting('test.org')::uuid) - 1,
  'weather', 'Cloudy', 'hindrance', '  ',
  'items', jsonb_build_array(
    jsonb_build_object('cost_code_id', current_setting('test.c1'), 'qty', 5, 'location', 'Block A'),
    jsonb_build_object('cost_code_id', current_setting('test.c2'), 'qty', 2, 'labour_nos', 6)))) ->> 'id'), false);
select pg_temp.check((select status from public.dprs where id = current_setting('test.d1')::uuid) = 'pending', 'engineer DPR waits for approval');
select pg_temp.check((select hindrance is null from public.dprs where id = current_setting('test.d1')::uuid), 'blank text saved as null');
select pg_temp.check((select count(*) from public.dpr_items where dpr_id = current_setting('test.d1')::uuid) = 2, 'two work rows saved');
select pg_temp.check((select action from public.approval_history where entity_id = current_setting('test.d1')::uuid) = 'submitted', 'history: submitted');
select pg_temp.expect_error($$insert into public.dprs (project_id, report_date) values (current_setting('test.p1')::uuid, current_date)$$, '%permission denied%');
select pg_temp.expect_error($$update public.dprs set status = 'approved'$$, '%permission denied%');
select pg_temp.expect_error($$delete from public.dpr_items$$, '%permission denied%');

-- validation
select pg_temp.expect_error(format($$select public.save_dpr(jsonb_build_object('project_id', %L, 'report_date', public.org_today(%L) - 1,
  'items', jsonb_build_array(jsonb_build_object('cost_code_id', %L, 'qty', 1))))$$,
  current_setting('test.p1'), current_setting('test.org'), current_setting('test.c1')), 'dpr_exists');
select pg_temp.expect_error(format($$select public.save_dpr(jsonb_build_object('project_id', %L, 'report_date', public.org_today(%L) + 1,
  'items', jsonb_build_array(jsonb_build_object('cost_code_id', %L, 'qty', 1))))$$,
  current_setting('test.p1'), current_setting('test.org'), current_setting('test.c1')), 'invalid_date');
select pg_temp.expect_error(format($$select public.save_dpr(jsonb_build_object('project_id', %L, 'report_date', public.org_today(%L),
  'items', '[]'::jsonb))$$, current_setting('test.p1'), current_setting('test.org')), 'dpr_needs_items');
select pg_temp.expect_error(format($$select public.save_dpr(jsonb_build_object('project_id', %L, 'report_date', public.org_today(%L),
  'items', jsonb_build_array(jsonb_build_object('cost_code_id', %L, 'qty', 1))))$$,
  current_setting('test.p1'), current_setting('test.org'), current_setting('test.beta_cc')), 'invalid_boq_item');
select pg_temp.expect_error(format($$select public.save_dpr(jsonb_build_object('project_id', %L, 'report_date', public.org_today(%L),
  'items', jsonb_build_array(jsonb_build_object('cost_code_id', %L, 'qty', 1))))$$,
  current_setting('test.p2'), current_setting('test.org'), current_setting('test.c1')), 'not_allowed');
select pg_temp.check((select count(*) from public.dprs) = 1, 'failed saves left nothing behind');

-- engineer can edit while pending, cannot approve
select public.save_dpr(jsonb_build_object('id', current_setting('test.d1'), 'project_id', current_setting('test.p1'),
  'report_date', public.org_today(current_setting('test.org')::uuid) - 1,
  'items', jsonb_build_array(jsonb_build_object('cost_code_id', current_setting('test.c1'), 'qty', 8))));
select pg_temp.check((select count(*) from public.dpr_items where dpr_id = current_setting('test.d1')::uuid) = 1, 'edit replaces work rows');
select pg_temp.check((select qty from public.dpr_items where dpr_id = current_setting('test.d1')::uuid) = 8, 'edited qty kept');
select pg_temp.expect_error(format($$select public.decide_dpr(%L, 'approved')$$, current_setting('test.d1')), 'not_allowed');
select pg_temp.check((select done_qty from public.boq_progress(current_setting('test.p1')::uuid) where code = 'C1') = 0, 'pending DPR not counted as done');
select pg_temp.check((select reported_qty from public.boq_progress(current_setting('test.p1')::uuid) where code = 'C1') = 8, 'pending DPR counted as reported');

-- PM returns, then approves after resubmission
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.expect_error(format($$select public.decide_dpr(%L, 'returned', ' ')$$, current_setting('test.d1')), 'note_required');
select public.decide_dpr(current_setting('test.d1')::uuid, 'returned', 'Add location');
select pg_temp.expect_error(format($$select public.decide_dpr(%L, 'approved')$$, current_setting('test.d1')), 'invalid_state');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select public.save_dpr(jsonb_build_object('id', current_setting('test.d1'), 'project_id', current_setting('test.p1'),
  'report_date', public.org_today(current_setting('test.org')::uuid) - 1,
  'items', jsonb_build_array(jsonb_build_object('cost_code_id', current_setting('test.c1'), 'qty', 10, 'location', 'Block A'))));
select pg_temp.check((select status from public.dprs where id = current_setting('test.d1')::uuid) = 'pending', 'resubmitted DPR pending again');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select public.decide_dpr(current_setting('test.d1')::uuid, 'approved');
select pg_temp.check((select approved_by from public.dprs where id = current_setting('test.d1')::uuid) = '00000000-0000-0000-0000-0000000000a2', 'approver recorded');
select pg_temp.check((select string_agg(action, ',' order by id) from public.approval_history where entity_id = current_setting('test.d1')::uuid)
  = 'submitted,resubmitted,returned,resubmitted,approved', 'full approval history');

-- approved DPR is locked for the engineer
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.expect_error(format($$select public.save_dpr(jsonb_build_object('id', %L, 'project_id', %L, 'report_date', public.org_today(%L) - 1,
  'items', jsonb_build_array(jsonb_build_object('cost_code_id', %L, 'qty', 1))))$$,
  current_setting('test.d1'), current_setting('test.p1'), current_setting('test.org'), current_setting('test.c1')), 'dpr_locked');

-- BOQ progress: only approved quantities, visible to Accounts (no DPR rights)
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
select pg_temp.check((select count(*) from public.dprs) = 0, 'accounts cannot read DPRs');
select pg_temp.check((select done_qty from public.boq_progress(current_setting('test.p1')::uuid) where code = 'C1') = 10, 'approved qty counted as done');
select pg_temp.check((select pct_done from public.boq_progress(current_setting('test.p1')::uuid) where code = 'C1') = 20.0, 'percent done = 10/50');
select pg_temp.check((select budget from public.boq_progress(current_setting('test.p1')::uuid) where code = 'C2') = 156000, 'budget defaults to qty x rate');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from public.boq_progress(current_setting('test.p1')::uuid)) = 0, 'other org gets no BOQ progress');
select pg_temp.expect_error(format($$select public.decide_dpr(%L, 'returned', 'x')$$, current_setting('test.d1')), 'not_found');
select pg_temp.check((select count(*) from public.approval_history) = 0, 'Beta sees no Acme approval history');

-- a used BOQ item can't be deleted
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.expect_error(format($$delete from public.cost_codes where id = %L$$, current_setting('test.c1')), '%dpr_items%');

-- Admin's own DPR is approved straight away; approver can still edit an approved DPR
select set_config('test.d2', (public.save_dpr(jsonb_build_object('project_id', current_setting('test.p1'),
  'report_date', public.org_today(current_setting('test.org')::uuid),
  'items', jsonb_build_array(jsonb_build_object('cost_code_id', current_setting('test.c2'), 'qty', 1)))) ->> 'id'), false);
select pg_temp.check((select status from public.dprs where id = current_setting('test.d2')::uuid) = 'approved', 'approver DPR auto-approved');
select public.save_dpr(jsonb_build_object('id', current_setting('test.d1'), 'project_id', current_setting('test.p1'),
  'report_date', public.org_today(current_setting('test.org')::uuid) - 1,
  'items', jsonb_build_array(jsonb_build_object('cost_code_id', current_setting('test.c1'), 'qty', 11))));

-- with approvals switched off, the engineer's DPR is approved on save
update public.org_settings set approve_dpr = false;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.check((public.save_dpr(jsonb_build_object('project_id', current_setting('test.p1'),
  'report_date', public.org_today(current_setting('test.org')::uuid) - 2,
  'items', jsonb_build_array(jsonb_build_object('cost_code_id', current_setting('test.c1'), 'qty', 1)))) ->> 'status') = 'approved',
  'no-approval setting approves on save');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
update public.org_settings set approve_dpr = true;

-- ---------------------------------------------------------------------
-- 3. Photos and storage paths
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select set_config('test.d3', (public.save_dpr(jsonb_build_object('project_id', current_setting('test.p1'),
  'report_date', public.org_today(current_setting('test.org')::uuid) - 3,
  'items', jsonb_build_array(jsonb_build_object('cost_code_id', current_setting('test.c1'), 'qty', 1)))) ->> 'id'), false);
select set_config('test.photo_dir', current_setting('test.org') || '/' || current_setting('test.p1') || '/' || current_setting('test.d3'), false);
insert into storage.objects (bucket_id, name) values ('dpr-photos', current_setting('test.photo_dir') || '/a.jpg');
insert into public.dpr_photos (project_id, dpr_id, storage_path)
  values (current_setting('test.p1')::uuid, current_setting('test.d3')::uuid, current_setting('test.photo_dir') || '/a.jpg');
select pg_temp.check((select count(*) from storage.objects) = 1, 'engineer uploads to own pending DPR');
select pg_temp.expect_error(format($$insert into public.dpr_photos (project_id, dpr_id, storage_path) values (%L, %L, 'elsewhere/a.jpg')$$,
  current_setting('test.p1'), current_setting('test.d3')), '%photo_path_matches%');
select pg_temp.expect_error(format($$insert into storage.objects (bucket_id, name) values ('dpr-photos', %L)$$,
  current_setting('test.org') || '/' || current_setting('test.p1') || '/' || current_setting('test.d1') || '/b.jpg'), '%row-level security%');
select pg_temp.expect_error($$insert into storage.objects (bucket_id, name) values ('dpr-photos', 'not-a-uuid/x/y/z.jpg')$$, '%row-level security%');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
select pg_temp.check((select count(*) from storage.objects) = 0, 'accounts cannot read DPR photos');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from storage.objects) = 0, 'other org cannot read DPR photos');
select pg_temp.expect_error(format($$insert into storage.objects (bucket_id, name) values ('dpr-photos', %L)$$,
  current_setting('test.photo_dir') || '/evil.jpg'), '%row-level security%');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select count(*) from storage.objects) = 1, 'PM reads DPR photos');

-- ---------------------------------------------------------------------
-- 4. Workers and attendance
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
insert into public.workers (project_id, name, trade, daily_wage) values
  (current_setting('test.p1')::uuid, 'Ramu', 'Mason', 900),
  (current_setting('test.p1')::uuid, 'Shyam', 'Helper', 600),
  (current_setting('test.p1')::uuid, 'Gopal', 'Carpenter', 850);
select set_config('test.w_ramu', (select id::text from public.workers where name = 'Ramu'), false);
select set_config('test.w_shyam', (select id::text from public.workers where name = 'Shyam'), false);
update public.workers set is_active = false where name = 'Gopal';

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.expect_error(format($$update public.profiles set worker_id = %L where login_name = 'asha'$$, current_setting('test.w_ramu')), 'cannot_change_self');
update public.profiles set worker_id = current_setting('test.w_shyam')::uuid where login_name = 'lalu';
select pg_temp.expect_error(format($$update public.profiles set worker_id = %L where login_name = 'priya'$$, current_setting('test.w_shyam')), '%profiles_worker_uniq%');

-- labour user punches self only
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select pg_temp.check(public.my_worker_id() = current_setting('test.w_shyam')::uuid, 'labour user linked to worker');
select pg_temp.check((select count(*) from public.workers) = 1, 'labour sees only own worker record');
select pg_temp.check((public.punch_worker(current_setting('test.w_shyam')::uuid, 'in', 20.296, 85.824)).self_marked, 'self punch-in marked as self');
select pg_temp.expect_error(format($$select public.punch_worker(%L, 'in')$$, current_setting('test.w_shyam')), 'already_punched_in');
select pg_temp.expect_error(format($$select public.punch_worker(%L, 'in')$$, current_setting('test.w_ramu')), 'not_allowed');
select pg_temp.check((public.punch_worker(current_setting('test.w_shyam')::uuid, 'out')).out_at is not null, 'self punch-out');
select pg_temp.expect_error(format($$select public.punch_worker(%L, 'out')$$, current_setting('test.w_shyam')), 'not_punched_in');
select pg_temp.check((select count(*) from public.attendance) = 1, 'labour sees only own attendance');
update public.attendance set note = 'edited';
select pg_temp.check((select note is null from public.attendance), 'labour cannot edit attendance');

-- supervisor punches everyone; inactive worker is skipped and refused
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.check(public.punch_all(current_setting('test.p1')::uuid, 'in') = 1, 'punch all in adds only the missing active worker');
select pg_temp.expect_error(format($$select public.punch_worker(%L, 'in')$$, (select id from public.workers where name = 'Gopal')), 'worker_inactive');
select pg_temp.check((select count(*) from public.attendance where work_date = public.org_today(current_setting('test.org')::uuid)) = 2, 'two attendance rows today');
select pg_temp.check((select bool_and(not self_marked) from public.attendance where worker_id = current_setting('test.w_ramu')::uuid), 'supervisor punch not self');
select pg_temp.expect_error(format($$select public.punch_all(%L, 'in')$$, current_setting('test.p2')), 'not_allowed');
-- back-dated correction by a labour editor
insert into public.attendance (project_id, worker_id, work_date, in_at, out_at)
  values (current_setting('test.p1')::uuid, current_setting('test.w_ramu')::uuid, current_date - 5,
          (current_date - 5) + time '09:00', (current_date - 5) + time '18:00');
select pg_temp.expect_error(format($$insert into public.attendance (project_id, worker_id, work_date, in_at, out_at)
  values (%L, %L, current_date - 6, now(), now() - interval '1 hour')$$, current_setting('test.p1'), current_setting('test.w_ramu')), '%out_after_in%');
-- worker from another project can't be attached
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.expect_error(format($$insert into public.attendance (project_id, worker_id, work_date, in_at)
  values (%L, %L, current_date - 7, now())$$, current_setting('test.p2'), current_setting('test.w_ramu')), '%foreign key%');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a6');
select pg_temp.check((select count(*) from public.attendance) = 0, 'no project access, no attendance');
select pg_temp.expect_error(format($$select public.punch_worker(%L, 'out')$$, current_setting('test.w_ramu')), 'not_allowed');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from public.workers) = 0, 'other org sees no workers');
select pg_temp.expect_error(format($$select public.punch_worker(%L, 'out')$$, current_setting('test.w_ramu')), 'not_found');
select pg_temp.as_service();
select pg_temp.expect_error(format($$update public.profiles set worker_id = %L where login_name = 'bala'$$, current_setting('test.w_ramu')), '%profiles_worker_same_org%');

-- ---------------------------------------------------------------------
-- 5. Context, audit, delete
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select pg_temp.check((public.get_my_context() -> 'profile' ->> 'worker_id') = current_setting('test.w_shyam'), 'context returns worker link');
select pg_temp.check((public.get_my_context() ->> 'today')::date = public.org_today(current_setting('test.org')::uuid), 'context returns org today');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check(exists (select 1 from public.audit_log where entity = 'dprs' and summary like '%DPR %'), 'DPR audit labelled by date');
select pg_temp.check(exists (select 1 from public.audit_log where entity = 'attendance' and summary like '%Attendance %'), 'attendance audit labelled by date');
delete from public.dprs where id = current_setting('test.d3')::uuid;
select pg_temp.check(not exists (select 1 from public.dpr_photos where dpr_id = current_setting('test.d3')::uuid), 'deleting a DPR removes its photo rows');

select pg_temp.reset_user();
select 'ALL PHASE 2 TESTS PASSED';
