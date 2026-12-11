-- =====================================================================
-- DPR 360 · Phase 2 · Site operations
-- BOQ items, workers, attendance, daily progress reports (DPR) with
-- items from the BOQ, photos, and the approval workflow.
--
-- Builds on phase-1-foundation.sql. Same rules: every row has org_id,
-- RLS on everything, times and statuses are set by the database.
-- Writes that must be all-or-nothing (saving a DPR, deciding on it,
-- punching attendance at "now") go through SECURITY DEFINER functions
-- that check the caller's rights explicitly.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 0. Settings: the organisation's time zone decides what "today" is.
-- ---------------------------------------------------------------------
alter table public.org_settings
  add column time_zone text not null default 'Asia/Kolkata'
    check (now() at time zone time_zone is not null);

create or replace function public.org_today(p_org_id uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone coalesce(
            (select time_zone from public.org_settings where org_id = p_org_id), 'Asia/Kolkata'))::date;
$$;

-- ---------------------------------------------------------------------
-- 1. BOQ items (cost codes) per project
-- ---------------------------------------------------------------------
create table public.cost_codes (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org_id(),
  project_id  uuid not null,
  code        text not null check (char_length(btrim(code)) between 1 and 30),
  name        text not null check (char_length(btrim(name)) between 2 and 300),
  unit        text not null check (char_length(btrim(unit)) between 1 and 20),
  qty         numeric(16, 3) not null default 0 check (qty >= 0),
  rate        numeric(16, 2) not null default 0 check (rate >= 0),
  budget      numeric(16, 2) check (budget is null or budget >= 0),
  sort        integer not null default 0,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  unique (id, project_id),
  foreign key (project_id, org_id) references public.projects (id, org_id) on delete cascade
);
create unique index cost_codes_project_code_uniq on public.cost_codes (project_id, lower(btrim(code)));
comment on column public.cost_codes.budget is 'Null means qty x rate.';

-- ---------------------------------------------------------------------
-- 2. Workers and attendance
-- ---------------------------------------------------------------------
create table public.workers (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null default public.current_org_id(),
  project_id      uuid not null,
  name            text not null check (char_length(btrim(name)) between 2 and 120),
  trade           text not null default 'Helper' check (char_length(btrim(trade)) between 2 and 40),
  phone           text check (phone is null or char_length(phone) <= 20),
  daily_wage      numeric(10, 2) not null default 0 check (daily_wage >= 0 and daily_wage <= 100000),
  contractor_name text check (contractor_name is null or char_length(contractor_name) <= 120),
  id_ref          text check (id_ref is null or char_length(id_ref) <= 40),
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  created_by      uuid,
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  unique (id, project_id),
  unique (id, org_id),
  foreign key (project_id, org_id) references public.projects (id, org_id) on delete cascade
);
create index workers_project_idx on public.workers (project_id) where is_active;

-- A Labour-role user is linked to their worker record to punch their own attendance.
alter table public.profiles add column worker_id uuid;
alter table public.profiles
  add constraint profiles_worker_same_org foreign key (worker_id, org_id)
  references public.workers (id, org_id) on delete set null (worker_id);
create unique index profiles_worker_uniq on public.profiles (worker_id) where worker_id is not null;

-- Nobody links or unlinks their own login to a worker (that would let them punch as someone else).
create or replace function public.tg_guard_profile_worker()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and new.id = auth.uid() and new.worker_id is distinct from old.worker_id then
    raise exception 'cannot_change_self' using errcode = 'insufficient_privilege',
      hint = 'You cannot link your own login to a worker.';
  end if;
  return new;
end;
$$;
create trigger guard_profile_worker before update of worker_id on public.profiles
  for each row execute function public.tg_guard_profile_worker();

create table public.attendance (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org_id(),
  project_id  uuid not null,
  worker_id   uuid not null,
  work_date   date not null,
  in_at       timestamptz not null,
  out_at      timestamptz,
  in_lat      numeric(9, 6) check (in_lat is null or in_lat between -90 and 90),
  in_lng      numeric(9, 6) check (in_lng is null or in_lng between -180 and 180),
  out_lat     numeric(9, 6) check (out_lat is null or out_lat between -90 and 90),
  out_lng     numeric(9, 6) check (out_lng is null or out_lng between -180 and 180),
  self_marked boolean not null default false,
  note        text check (note is null or char_length(note) <= 200),
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  unique (worker_id, work_date),
  -- the worker must belong to the same project
  foreign key (worker_id, project_id) references public.workers (id, project_id) on delete cascade,
  foreign key (project_id, org_id) references public.projects (id, org_id) on delete cascade,
  constraint out_after_in check (out_at is null or (out_at > in_at and out_at - in_at < interval '24 hours'))
);
create index attendance_project_date_idx on public.attendance (project_id, work_date);

-- ---------------------------------------------------------------------
-- 3. Daily progress reports
-- ---------------------------------------------------------------------
create table public.dprs (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null default public.current_org_id(),
  project_id    uuid not null,
  report_date   date not null,
  weather       text not null default 'Sunny'
                check (weather in ('Sunny', 'Cloudy', 'Light Rain', 'Heavy Rain', 'Hot', 'Windy', 'Foggy')),
  prepared_by   text check (prepared_by is null or char_length(prepared_by) <= 120),
  hindrance     text check (hindrance is null or char_length(hindrance) <= 4000),
  plan_tomorrow text check (plan_tomorrow is null or char_length(plan_tomorrow) <= 4000),
  safety        text check (safety is null or char_length(safety) <= 4000),
  visitors      text check (visitors is null or char_length(visitors) <= 4000),
  status        text not null default 'pending' check (status in ('pending', 'approved', 'returned')),
  approved_by   uuid,
  approved_at   timestamptz,
  created_at    timestamptz not null default now(),
  created_by    uuid,
  updated_at    timestamptz not null default now(),
  updated_by    uuid,
  unique (project_id, report_date),
  unique (id, project_id),
  foreign key (project_id, org_id) references public.projects (id, org_id) on delete cascade
);
create index dprs_project_date_idx on public.dprs (project_id, report_date desc);
create index dprs_pending_idx on public.dprs (org_id) where status = 'pending';

create table public.dpr_items (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null,
  project_id   uuid not null,
  dpr_id       uuid not null,
  sort         integer not null default 0,
  cost_code_id uuid not null,
  location     text check (location is null or char_length(location) <= 120),
  qty          numeric(16, 3) not null check (qty >= 0),
  labour_nos   integer check (labour_nos is null or labour_nos between 0 and 10000),
  remarks      text check (remarks is null or char_length(remarks) <= 500),
  foreign key (dpr_id, project_id) references public.dprs (id, project_id) on delete cascade,
  -- a work row can only use a BOQ item of the same project; a used item can't be deleted
  foreign key (cost_code_id, project_id) references public.cost_codes (id, project_id) on delete restrict
);
create index dpr_items_dpr_idx on public.dpr_items (dpr_id);
create index dpr_items_cost_code_idx on public.dpr_items (cost_code_id);

create table public.dpr_photos (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org_id(),
  project_id   uuid not null,
  dpr_id       uuid not null,
  storage_path text not null unique,
  taken_at     timestamptz,
  lat          numeric(9, 6) check (lat is null or lat between -90 and 90),
  lng          numeric(9, 6) check (lng is null or lng between -180 and 180),
  caption      text check (caption is null or char_length(caption) <= 200),
  created_at   timestamptz not null default now(),
  created_by   uuid,
  foreign key (dpr_id, project_id) references public.dprs (id, project_id) on delete cascade,
  -- the file must sit under org/project/dpr so storage policies match the row
  constraint photo_path_matches check (storage_path like org_id::text || '/' || project_id::text || '/' || dpr_id::text || '/%')
);
create index dpr_photos_dpr_idx on public.dpr_photos (dpr_id);

create table public.approval_history (
  id        bigint generated always as identity primary key,
  org_id    uuid not null references public.organizations (id) on delete cascade,
  entity    text not null check (entity in ('dpr', 'mr', 'po', 'payment')),
  entity_id uuid not null,
  action    text not null check (action in ('submitted', 'resubmitted', 'saved', 'approved', 'returned')),
  note      text check (note is null or char_length(note) <= 1000),
  by_user   uuid,
  by_name   text,
  at        timestamptz not null default now()
);
create index approval_history_entity_idx on public.approval_history (entity, entity_id, at);

-- ---------------------------------------------------------------------
-- 4. Bookkeeping triggers (functions from phase 1)
-- ---------------------------------------------------------------------
create trigger stamp_row before insert or update on public.cost_codes for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert or update on public.workers    for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert or update on public.attendance for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert or update on public.dprs       for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert on public.dpr_photos           for each row execute function public.tg_stamp_created();

create trigger audit after insert or update or delete on public.cost_codes for each row execute function public.tg_audit();
create trigger audit after insert or update or delete on public.workers    for each row execute function public.tg_audit();
create trigger audit after insert or update or delete on public.attendance for each row execute function public.tg_audit();
create trigger audit after insert or update or delete on public.dprs       for each row execute function public.tg_audit();

-- Audit labels: teach tg_audit() to name DPRs and attendance rows by date.
create or replace function public.tg_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  noise text[] := array['updated_at', 'updated_by', 'last_login_at'];
  org uuid;
  label text;
begin
  if tg_op = 'UPDATE' and (o - noise) = (n - noise) then
    return new;
  end if;
  org := case when tg_table_name = 'organizations' then (r ->> 'id')::uuid else (r ->> 'org_id')::uuid end;
  if not exists (select 1 from public.organizations where id = org) then
    return coalesce(new, old);
  end if;
  label := coalesce(
    r ->> 'name', r ->> 'full_name', r ->> 'login_name', r ->> 'key',
    case when r ? 'report_date' then 'DPR ' || to_char((r ->> 'report_date')::date, 'DD-MM-YYYY') end,
    case when r ? 'work_date' then 'Attendance ' || to_char((r ->> 'work_date')::date, 'DD-MM-YYYY') end,
    r ->> 'user_id', '');
  perform public.write_audit(
    org,
    case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'edited' else 'deleted' end,
    tg_table_name,
    coalesce(r ->> 'id', r ->> 'org_id'),
    label,
    o, n);
  return coalesce(new, old);
end;
$$;
revoke all on function public.tg_audit() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. Permission helpers for Phase 2
-- ---------------------------------------------------------------------
create or replace function public.my_worker_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.worker_id from public.profiles p
  where p.id = auth.uid() and p.org_id = public.current_org_id();
$$;

-- Same rule as the prototype: an approver can always edit; an approved DPR
-- is otherwise locked; before approval, editors and the author can edit.
create or replace function public.can_edit_dpr(p_dpr_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select public.can_access_project(d.project_id)
       and (public.has_perm('dpr', 'a')
            or (d.status <> 'approved'
                and (public.has_perm('dpr', 'e')
                     or (d.created_by = auth.uid() and public.has_perm('dpr', 'c')))))
    from public.dprs d where d.id = p_dpr_id
  ), false);
$$;

create or replace function public.record_approval(
  p_org_id uuid, p_entity text, p_entity_id uuid, p_action text, p_note text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.approval_history (org_id, entity, entity_id, action, note, by_user, by_name)
  values (p_org_id, p_entity, p_entity_id, p_action, nullif(btrim(p_note), ''), auth.uid(),
          (select full_name from public.profiles where id = auth.uid()));
$$;

-- ---------------------------------------------------------------------
-- 6. DPR write functions
-- ---------------------------------------------------------------------

-- Saves a DPR and its work rows in one transaction.
-- p_dpr: { id?, project_id, report_date, weather, prepared_by, hindrance,
--          plan_tomorrow, safety, visitors,
--          items: [{ cost_code_id, location, qty, labour_nos, remarks }] }
-- Returns { id, status }.
create or replace function public.save_dpr(p_dpr jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid := public.current_org_id();
  v_id uuid := nullif(p_dpr ->> 'id', '')::uuid;
  v_project uuid := (p_dpr ->> 'project_id')::uuid;
  v_date date := (p_dpr ->> 'report_date')::date;
  v_items jsonb := coalesce(p_dpr -> 'items', '[]'::jsonb);
  existing public.dprs;
  needs_approval boolean;
  new_status text;
  item jsonb;
  i int := 0;
begin
  if org is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  if v_project is null or not public.can_access_project(v_project) then
    raise exception 'not_allowed' using errcode = 'insufficient_privilege', hint = 'You have no access to this project.';
  end if;
  if v_date is null or v_date > public.org_today(org) then
    raise exception 'invalid_date' using errcode = 'check_violation', hint = 'A DPR can''t be dated in the future.';
  end if;
  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'dpr_needs_items' using errcode = 'check_violation', hint = 'Add at least one work item.';
  end if;
  if jsonb_array_length(v_items) > 200 then
    raise exception 'too_many_items' using errcode = 'check_violation', hint = 'A DPR can have at most 200 work items.';
  end if;

  if v_id is null then
    if not public.has_perm('dpr', 'c') then
      raise exception 'not_allowed' using errcode = 'insufficient_privilege';
    end if;
  else
    select * into existing from public.dprs where id = v_id for update;
    if existing.id is null or existing.org_id <> org then
      raise exception 'not_found' using errcode = 'no_data_found', hint = 'This DPR no longer exists.';
    end if;
    if existing.project_id <> v_project then
      raise exception 'not_allowed' using errcode = 'insufficient_privilege', hint = 'A DPR can''t move to another project.';
    end if;
    if not public.can_edit_dpr(v_id) then
      raise exception 'dpr_locked' using errcode = 'insufficient_privilege', hint = 'This DPR is approved and locked.';
    end if;
  end if;

  select s.approve_dpr into needs_approval from public.org_settings s where s.org_id = org;
  new_status := case when coalesce(needs_approval, true) and not public.has_perm('dpr', 'a') then 'pending' else 'approved' end;

  begin
    if v_id is null then
      insert into public.dprs (org_id, project_id, report_date, weather, prepared_by, hindrance, plan_tomorrow,
                               safety, visitors, status, approved_by, approved_at)
      values (org, v_project, v_date, coalesce(nullif(p_dpr ->> 'weather', ''), 'Sunny'),
              nullif(btrim(p_dpr ->> 'prepared_by'), ''), nullif(btrim(p_dpr ->> 'hindrance'), ''),
              nullif(btrim(p_dpr ->> 'plan_tomorrow'), ''), nullif(btrim(p_dpr ->> 'safety'), ''),
              nullif(btrim(p_dpr ->> 'visitors'), ''), new_status,
              case when new_status = 'approved' then auth.uid() end,
              case when new_status = 'approved' then now() end)
      returning id into v_id;
    else
      update public.dprs set
        report_date = v_date,
        weather = coalesce(nullif(p_dpr ->> 'weather', ''), 'Sunny'),
        prepared_by = nullif(btrim(p_dpr ->> 'prepared_by'), ''),
        hindrance = nullif(btrim(p_dpr ->> 'hindrance'), ''),
        plan_tomorrow = nullif(btrim(p_dpr ->> 'plan_tomorrow'), ''),
        safety = nullif(btrim(p_dpr ->> 'safety'), ''),
        visitors = nullif(btrim(p_dpr ->> 'visitors'), ''),
        status = new_status,
        approved_by = case when new_status = 'approved' then auth.uid() end,
        approved_at = case when new_status = 'approved' then now() end
      where id = v_id;
      delete from public.dpr_items where dpr_id = v_id;
    end if;
  exception when unique_violation then
    raise exception 'dpr_exists' using errcode = 'unique_violation',
      hint = 'A DPR for this project and date already exists.';
  end;

  for item in select * from jsonb_array_elements(v_items) loop
    i := i + 1;
    insert into public.dpr_items (org_id, project_id, dpr_id, sort, cost_code_id, location, qty, labour_nos, remarks)
    values (org, v_project, v_id, i, (item ->> 'cost_code_id')::uuid,
            nullif(btrim(item ->> 'location'), ''), coalesce((item ->> 'qty')::numeric, 0),
            nullif(item ->> 'labour_nos', '')::int, nullif(btrim(item ->> 'remarks'), ''));
  end loop;

  perform public.record_approval(org, 'dpr', v_id,
    case when new_status = 'approved' then 'saved'
         when existing.id is null then 'submitted'
         else 'resubmitted' end);
  return jsonb_build_object('id', v_id, 'status', new_status);
exception
  when foreign_key_violation then
    raise exception 'invalid_boq_item' using errcode = 'foreign_key_violation',
      hint = 'One of the work items uses a BOQ item that isn''t in this project.';
end;
$$;

-- Approver decision on a DPR: 'approved' or 'returned' (with a note).
create or replace function public.decide_dpr(p_dpr_id uuid, p_decision text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.dprs;
begin
  select * into d from public.dprs where id = p_dpr_id for update;
  if d.id is null or d.org_id is distinct from public.current_org_id() or not public.can_access_project(d.project_id) then
    raise exception 'not_found' using errcode = 'no_data_found', hint = 'This DPR no longer exists.';
  end if;
  if not public.has_perm('dpr', 'a') then
    raise exception 'not_allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_decision not in ('approved', 'returned') then
    raise exception 'invalid_decision' using errcode = 'check_violation';
  end if;
  if p_decision = 'returned' and coalesce(btrim(p_note), '') = '' then
    raise exception 'note_required' using errcode = 'check_violation', hint = 'Say what needs to change.';
  end if;
  if p_decision = 'approved' and d.status <> 'pending' then
    raise exception 'invalid_state' using errcode = 'check_violation', hint = 'Only a DPR waiting for approval can be approved.';
  end if;
  if p_decision = 'returned' and d.status = 'returned' then
    raise exception 'invalid_state' using errcode = 'check_violation', hint = 'This DPR is already sent back.';
  end if;
  update public.dprs set
    status = p_decision,
    approved_by = case when p_decision = 'approved' then auth.uid() end,
    approved_at = case when p_decision = 'approved' then now() end
  where id = p_dpr_id;
  perform public.record_approval(d.org_id, 'dpr', d.id, p_decision, p_note);
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Attendance punches at the server's clock
-- ---------------------------------------------------------------------
create or replace function public.punch_worker(
  p_worker_id uuid, p_kind text, p_lat numeric default null, p_lng numeric default null)
returns public.attendance
language plpgsql
security definer
set search_path = ''
as $$
declare
  w public.workers;
  self boolean := coalesce(p_worker_id = public.my_worker_id(), false);
  today date;
  rec public.attendance;
begin
  select * into w from public.workers where id = p_worker_id;
  if w.id is null or w.org_id is distinct from public.current_org_id() then
    raise exception 'not_found' using errcode = 'no_data_found', hint = 'Worker not found.';
  end if;
  if not ((self and public.has_perm('myatt', 'c'))
          or (public.has_perm('labour', 'c') and public.can_access_project(w.project_id))) then
    raise exception 'not_allowed' using errcode = 'insufficient_privilege';
  end if;
  if not w.is_active then
    raise exception 'worker_inactive' using errcode = 'check_violation', hint = 'This worker is marked inactive.';
  end if;
  if p_kind not in ('in', 'out') then
    raise exception 'invalid_punch' using errcode = 'check_violation';
  end if;
  today := public.org_today(w.org_id);

  if p_kind = 'in' then
    begin
      insert into public.attendance (org_id, project_id, worker_id, work_date, in_at, in_lat, in_lng, self_marked)
      values (w.org_id, w.project_id, w.id, today, now(), p_lat, p_lng, self)
      returning * into rec;
    exception when unique_violation then
      raise exception 'already_punched_in' using errcode = 'unique_violation', hint = 'Already punched in today.';
    end;
  else
    update public.attendance
       set out_at = now(), out_lat = p_lat, out_lng = p_lng
     where worker_id = w.id and work_date = today and out_at is null
    returning * into rec;
    if rec.id is null then
      raise exception 'not_punched_in' using errcode = 'no_data_found', hint = 'Punch in first, or already punched out.';
    end if;
  end if;
  return rec;
end;
$$;

-- Marks every active worker of a project in (or out) now; skips those already done.
create or replace function public.punch_all(p_project_id uuid, p_kind text, p_lat numeric default null, p_lng numeric default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid := public.current_org_id();
  today date;
  n integer;
begin
  if org is null or not public.has_perm('labour', 'c') or not public.can_access_project(p_project_id) then
    raise exception 'not_allowed' using errcode = 'insufficient_privilege';
  end if;
  today := public.org_today(org);
  if p_kind = 'in' then
    insert into public.attendance (org_id, project_id, worker_id, work_date, in_at, in_lat, in_lng)
    select org, w.project_id, w.id, today, now(), p_lat, p_lng
    from public.workers w
    where w.project_id = p_project_id and w.is_active
    on conflict (worker_id, work_date) do nothing;
  elsif p_kind = 'out' then
    update public.attendance a set out_at = now(), out_lat = p_lat, out_lng = p_lng
    where a.project_id = p_project_id and a.work_date = today and a.out_at is null and a.in_at < now();
  else
    raise exception 'invalid_punch' using errcode = 'check_violation';
  end if;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. BOQ progress. A function rather than a view so that someone who can
-- see the BOQ (e.g. Accounts) gets true progress even without DPR access.
-- Only approved DPRs count as done.
-- ---------------------------------------------------------------------
create or replace function public.boq_progress(p_project_id uuid)
returns table (
  cost_code_id uuid, code text, name text, unit text, qty numeric, rate numeric, budget numeric,
  sort integer, done_qty numeric, reported_qty numeric, pct_done numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id, c.code, c.name, c.unit, c.qty, c.rate,
    coalesce(c.budget, round(c.qty * c.rate, 2)),
    c.sort,
    coalesce(sum(i.qty) filter (where d.status = 'approved'), 0),
    coalesce(sum(i.qty), 0),
    case when c.qty > 0
         then round(coalesce(sum(i.qty) filter (where d.status = 'approved'), 0) / c.qty * 100, 1)
    end
  from public.cost_codes c
  left join public.dpr_items i on i.cost_code_id = c.id
  left join public.dprs d on d.id = i.dpr_id
  where c.project_id = p_project_id
    and c.org_id = public.current_org_id()
    and public.can_access_project(p_project_id)
    and (public.has_perm('budget', 'v') or public.has_perm('dpr', 'v'))
  group by c.id
  order by c.sort, c.code;
$$;

-- ---------------------------------------------------------------------
-- 9. Row Level Security
-- ---------------------------------------------------------------------
alter table public.cost_codes       enable row level security;
alter table public.workers          enable row level security;
alter table public.attendance       enable row level security;
alter table public.dprs             enable row level security;
alter table public.dpr_items        enable row level security;
alter table public.dpr_photos       enable row level security;
alter table public.approval_history enable row level security;

-- BOQ: readable by anyone who works with budgets or DPRs on the project
create policy cost_codes_select on public.cost_codes for select to authenticated
  using (public.can_access_project(project_id) and (public.has_perm('budget', 'v') or public.has_perm('dpr', 'v')));
create policy cost_codes_insert on public.cost_codes for insert to authenticated
  with check (org_id = public.current_org_id() and public.can_access_project(project_id) and public.has_perm('budget', 'c'));
create policy cost_codes_update on public.cost_codes for update to authenticated
  using (public.can_access_project(project_id) and public.has_perm('budget', 'e'))
  with check (org_id = public.current_org_id() and public.can_access_project(project_id));
create policy cost_codes_delete on public.cost_codes for delete to authenticated
  using (public.can_access_project(project_id) and public.has_perm('budget', 'd'));

-- Workers
create policy workers_select on public.workers for select to authenticated
  using ((public.can_access_project(project_id) and (public.has_perm('labour', 'v') or public.has_perm('dpr', 'v')))
         or id = public.my_worker_id());
create policy workers_insert on public.workers for insert to authenticated
  with check (org_id = public.current_org_id() and public.can_access_project(project_id) and public.has_perm('labour', 'c'));
create policy workers_update on public.workers for update to authenticated
  using (public.can_access_project(project_id) and public.has_perm('labour', 'e'))
  with check (org_id = public.current_org_id() and public.can_access_project(project_id));
create policy workers_delete on public.workers for delete to authenticated
  using (public.can_access_project(project_id) and public.has_perm('labour', 'd'));

-- Attendance: punches "now" go through punch_worker / punch_all; direct
-- writes are for corrections and back-dated entries by labour editors.
create policy attendance_select on public.attendance for select to authenticated
  using ((public.can_access_project(project_id) and (public.has_perm('labour', 'v') or public.has_perm('dpr', 'v')))
         or worker_id = public.my_worker_id());
create policy attendance_insert on public.attendance for insert to authenticated
  with check (org_id = public.current_org_id() and public.can_access_project(project_id) and public.has_perm('labour', 'e'));
create policy attendance_update on public.attendance for update to authenticated
  using (public.can_access_project(project_id) and public.has_perm('labour', 'e'))
  with check (org_id = public.current_org_id() and public.can_access_project(project_id));
create policy attendance_delete on public.attendance for delete to authenticated
  using (public.can_access_project(project_id) and public.has_perm('labour', 'd'));

-- DPRs: written only through save_dpr / decide_dpr; deleted directly by those with Delete
create policy dprs_select on public.dprs for select to authenticated
  using (public.can_access_project(project_id) and public.has_perm('dpr', 'v'));
create policy dprs_delete on public.dprs for delete to authenticated
  using (public.can_access_project(project_id) and public.has_perm('dpr', 'd'));
create policy dpr_items_select on public.dpr_items for select to authenticated
  using (public.can_access_project(project_id) and public.has_perm('dpr', 'v'));

-- Photos: anyone who can edit the DPR adds or removes them
create policy dpr_photos_select on public.dpr_photos for select to authenticated
  using (public.can_access_project(project_id) and public.has_perm('dpr', 'v'));
create policy dpr_photos_insert on public.dpr_photos for insert to authenticated
  with check (org_id = public.current_org_id() and public.can_edit_dpr(dpr_id));
create policy dpr_photos_delete on public.dpr_photos for delete to authenticated
  using (public.can_edit_dpr(dpr_id));

create policy approval_history_select on public.approval_history for select to authenticated
  using (org_id = public.current_org_id());

-- ---------------------------------------------------------------------
-- 10. Photo storage: private bucket, path org_id/project_id/dpr_id/file
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dpr-photos', 'dpr-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create or replace function public.storage_dpr_folder_ok(p_name text, p_write boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  parts text[] := storage.foldername(p_name);
  v_org uuid;
  v_project uuid;
  v_dpr uuid;
begin
  if array_length(parts, 1) is distinct from 3 then
    return false;
  end if;
  begin
    v_org := parts[1]::uuid;
    v_project := parts[2]::uuid;
    v_dpr := parts[3]::uuid;
  exception when invalid_text_representation then
    return false;
  end;
  if v_org is distinct from public.current_org_id() then
    return false;
  end if;
  if not exists (select 1 from public.dprs where id = v_dpr and project_id = v_project and org_id = v_org) then
    return false;
  end if;
  if p_write then
    return public.can_edit_dpr(v_dpr);
  end if;
  return public.can_access_project(v_project) and public.has_perm('dpr', 'v');
end;
$$;

create policy dpr_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'dpr-photos' and public.storage_dpr_folder_ok(name, false));
create policy dpr_photos_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'dpr-photos' and public.storage_dpr_folder_ok(name, true));
create policy dpr_photos_remove on storage.objects for delete to authenticated
  using (bucket_id = 'dpr-photos' and public.storage_dpr_folder_ok(name, true));

-- ---------------------------------------------------------------------
-- 11. Privileges
-- ---------------------------------------------------------------------
revoke all on public.cost_codes, public.workers, public.attendance, public.dprs, public.dpr_items,
              public.dpr_photos, public.approval_history
  from anon;
revoke insert, update on public.dprs from authenticated;
revoke insert, update, delete on public.dpr_items from authenticated;
revoke update on public.dpr_photos from authenticated;
revoke insert, update, delete on public.approval_history from authenticated;

do $$
declare
  fn text;
begin
  foreach fn in array array['public.record_approval(uuid, text, uuid, text, text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', fn);
  end loop;
  foreach fn in array array[
    'public.org_today(uuid)', 'public.my_worker_id()', 'public.can_edit_dpr(uuid)',
    'public.save_dpr(jsonb)', 'public.decide_dpr(uuid, text, text)',
    'public.punch_worker(uuid, text, numeric, numeric)', 'public.punch_all(uuid, text, numeric, numeric)',
    'public.storage_dpr_folder_ok(text, boolean)', 'public.boq_progress(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end;
$$;

-- get_my_context() also returns the user's linked worker
create or replace function public.get_my_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  p public.profiles;
  o public.organizations;
  r public.roles;
  s public.org_settings;
  verified boolean;
begin
  if uid is null then
    return jsonb_build_object('signed_in', false);
  end if;
  select email_confirmed_at is not null into verified from auth.users where id = uid;
  select * into p from public.profiles where id = uid;
  if p.id is null then
    return jsonb_build_object('signed_in', true, 'user_id', uid, 'email_verified', coalesce(verified, false),
      'needs_onboarding', true, 'is_platform_admin', public.is_platform_admin());
  end if;
  select * into o from public.organizations where id = p.org_id;
  select * into r from public.roles where id = p.role_id;
  select * into s from public.org_settings where org_id = p.org_id;
  return jsonb_build_object(
    'signed_in', true,
    'user_id', uid,
    'email_verified', coalesce(verified, false),
    'needs_onboarding', false,
    'blocked', case when not p.is_active then 'inactive' when o.status = 'suspended' then 'suspended' end,
    'is_platform_admin', public.is_platform_admin(),
    'today', public.org_today(p.org_id),
    'profile', jsonb_build_object('id', p.id, 'full_name', p.full_name, 'login_name', p.login_name,
                                  'email', p.email, 'phone', p.phone, 'all_projects', p.all_projects,
                                  'worker_id', p.worker_id),
    'org', jsonb_build_object('id', o.id, 'name', o.name, 'org_code', o.org_code, 'status', o.status, 'plan', o.plan),
    'role', jsonb_build_object('id', r.id, 'key', r.key, 'name', r.name, 'is_locked', r.is_locked, 'permissions', r.permissions),
    'settings', to_jsonb(s) - 'org_id' - 'created_at' - 'created_by' - 'updated_at' - 'updated_by'
  );
end;
$$;

commit;
