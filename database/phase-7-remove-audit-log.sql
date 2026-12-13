-- =====================================================================
-- DPR 360 · Phase 7 · Remove the audit log
-- The audit log feature is removed completely, from the app and from the
-- database. This file:
--   1. drops the "audit" trigger on every table that had one (22 tables)
--   2. takes the "audit" right off every role
--   3. removes "audit" from the list of permission modules
--   4. re-creates seed_default_roles(), create_organization() and
--      record_login() without audit writes (record_login() still stamps
--      profiles.last_login_at)
--   5. drops tg_audit(), write_audit() and the audit_log table (with its
--      policy and indexes)
--
-- THIS DELETES ALL EXISTING AUDIT LOG ROWS. They can't be recovered after
-- this runs (except from a Supabase backup).
-- Run after phases 1-6 (see database/README.md).
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Stop writing audit rows: drop every trigger that calls tg_audit()
-- ---------------------------------------------------------------------
do $$
declare
  t record;
begin
  for t in
    select tg.tgrelid::regclass as tbl, tg.tgname
    from pg_trigger tg
    join pg_proc p on p.oid = tg.tgfoid
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'tg_audit' and not tg.tgisinternal
  loop
    execute format('drop trigger %I on %s', t.tgname, t.tbl);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Take the Audit right off every role (before the module disappears,
--    so the permissions check never sees an unknown key)
-- ---------------------------------------------------------------------
update public.roles set permissions = permissions - 'audit' where permissions ? 'audit';

-- ---------------------------------------------------------------------
-- 3. Permission modules without "audit"
-- ---------------------------------------------------------------------
create or replace function public.module_actions()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'dashboard', 'v',
    'dpr',       'vceda',
    'myatt',     'vc',
    'labour',    'vced',
    'material',  'vceda',
    'purchase',  'vceda',
    'budget',    'vced',
    'cash',      'vced',
    'payments',  'vceda',
    'projects',  'vced',
    'masters',   'vced',
    'reports',   'v',
    'users',     'vced',
    'settings',  've'
  );
$$;

-- ---------------------------------------------------------------------
-- 4. Functions that wrote audit rows
-- ---------------------------------------------------------------------
-- New organisations: default roles without the Audit right.
create or replace function public.seed_default_roles(p_org_id uuid)
returns uuid  -- the Admin role id
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_id uuid;
begin
  insert into public.roles (org_id, key, name, description, is_locked, permissions) values
    (p_org_id, 'admin', 'Admin', 'Full access. Manages users, roles and settings.', true, '{}'),
    (p_org_id, 'owner', 'Owner', 'Sees everything, approves, owns budgets.', false,
      '{"dashboard":"v","dpr":"va","labour":"v","material":"va","purchase":"va","budget":"vce","cash":"v","payments":"va","projects":"vce","masters":"vce","reports":"v"}'),
    (p_org_id, 'pm', 'Project Manager', 'Runs projects, approves DPRs, indents and POs.', false,
      '{"dashboard":"v","dpr":"vcea","labour":"vce","material":"vcea","purchase":"vcea","budget":"vce","cash":"vc","payments":"vc","projects":"v","masters":"vce","reports":"v"}'),
    (p_org_id, 'engineer', 'Site Engineer', 'Writes DPRs, marks attendance, raises indents.', false,
      '{"dashboard":"v","dpr":"vce","labour":"vce","material":"vc","purchase":"v","budget":"v","masters":"v","reports":"v"}'),
    (p_org_id, 'incharge', 'Site In-charge', 'Day-to-day site: attendance, store, petty cash.', false,
      '{"dashboard":"v","dpr":"vc","labour":"vce","material":"vc","cash":"vc","masters":"v","reports":"v"}'),
    (p_org_id, 'accounts', 'Accounts', 'Cash book, bills and payments.', false,
      '{"dashboard":"v","material":"v","purchase":"v","budget":"v","cash":"vced","payments":"vced","projects":"v","masters":"vce","reports":"v"}'),
    (p_org_id, 'store', 'Store Keeper', 'Receives and issues material.', false,
      '{"dashboard":"v","material":"vce","purchase":"v","masters":"v","reports":"v"}'),
    (p_org_id, 'labour', 'Labour', 'Can only punch own attendance.', false,
      '{"myatt":"vc"}');
  select id into admin_id from public.roles where org_id = p_org_id and key = 'admin';
  return admin_id;
end;
$$;

-- Sign-up: same as before, without the "Organisation created" audit row.
create or replace function public.create_organization(
  p_org_name text,
  p_org_code text,
  p_full_name text,
  p_login_name text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  u record;
  code text := public.normalize_org_code(p_org_code);
  login text := lower(btrim(coalesce(p_login_name, '')));
  new_org uuid;
  admin_role uuid;
begin
  if uid is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  select id, email, email_confirmed_at into u from auth.users where id = uid;
  if u.email_confirmed_at is null then
    raise exception 'email_not_verified' using errcode = 'insufficient_privilege',
      hint = 'Verify your email address first.';
  end if;
  if exists (select 1 from public.profiles where id = uid) then
    raise exception 'already_in_org' using errcode = 'unique_violation',
      hint = 'This account already belongs to an organisation.';
  end if;
  if code !~ '^[a-z0-9]{3,20}$' then
    raise exception 'invalid_org_code' using errcode = 'check_violation',
      hint = 'Use 3 to 20 lowercase letters or digits.';
  end if;
  if public.is_reserved_org_code(code) then
    raise exception 'org_code_reserved' using errcode = 'check_violation',
      hint = 'That code is reserved. Pick another.';
  end if;
  if login !~ '^[a-z0-9][a-z0-9._-]{1,31}$' then
    raise exception 'invalid_login_name' using errcode = 'check_violation',
      hint = 'Use 2 to 32 lowercase letters, digits, dot, dash or underscore.';
  end if;

  begin
    insert into public.organizations (name, org_code, owner_user_id, created_by)
    values (btrim(p_org_name), code, uid, uid)
    returning id into new_org;
  exception when unique_violation then
    raise exception 'org_code_taken' using errcode = 'unique_violation',
      hint = 'That organisation code is already taken.';
  end;

  insert into public.org_settings (org_id, email, created_by) values (new_org, u.email, uid);
  admin_role := public.seed_default_roles(new_org);
  insert into public.profiles (id, org_id, login_name, full_name, email, role_id, all_projects, created_by)
  values (uid, new_org, login, btrim(p_full_name), u.email, admin_role, true, uid);
  return new_org;
end;
$$;

-- Sign-in: still stamps last_login_at, no longer writes a "Signed in" row.
create or replace function public.record_login()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid := public.current_org_id();
begin
  if org is null then
    return;
  end if;
  update public.profiles set last_login_at = now() where id = auth.uid();
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Drop the audit functions and the table (policy and indexes go with it)
-- ---------------------------------------------------------------------
drop function public.tg_audit();
drop function public.write_audit(uuid, text, text, text, text, jsonb, jsonb);
drop table public.audit_log;

commit;
