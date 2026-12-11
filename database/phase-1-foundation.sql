-- =====================================================================
-- DPR 360 · Phase 1 · Foundation
-- Multi-tenant core: organisations, settings, roles, user profiles,
-- projects, project members, audit log, and Row Level Security.
--
-- Tenancy rule: every row belongs to exactly one organisation (org_id).
-- The org of the caller is always read from public.profiles via
-- auth.uid(); nothing the browser sends can widen what a user sees.
--
-- Apply this file once, as one migration, through Lovable (the repo's
-- AGENTS.md asks that schema changes go through Lovable).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 0. Reference data: modules and the actions each module supports.
--    Mirrors src/lib/permissions.ts. v=view c=create e=edit d=delete a=approve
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
    'reports',   'v',
    'users',     'vced',
    'audit',     'v',
    'settings',  've'
  );
$$;

-- A permissions object is valid when every key is a known module and every
-- value is a string made only of actions that module supports, each once.
create or replace function public.is_valid_permissions(p jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  k text;
  v jsonb;
  allowed text;
  ch text;
  i int;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    return false;
  end if;
  for k, v in select * from jsonb_each(p) loop
    allowed := public.module_actions() ->> k;
    if allowed is null or jsonb_typeof(v) <> 'string' then
      return false;
    end if;
    for i in 1 .. length(v #>> '{}') loop
      ch := substr(v #>> '{}', i, 1);
      if position(ch in allowed) = 0 or position(ch in substr(v #>> '{}', i + 1)) > 0 then
        return false;
      end if;
    end loop;
  end loop;
  return true;
end;
$$;

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------
create table public.organizations (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(btrim(name)) between 2 and 120),
  org_code      text not null unique check (org_code ~ '^[a-z0-9]{3,20}$'),
  status        text not null default 'trial' check (status in ('trial', 'active', 'suspended')),
  plan          text not null default 'trial',
  owner_user_id uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  created_by    uuid,
  updated_at    timestamptz not null default now(),
  updated_by    uuid
);
comment on table public.organizations is 'One row per customer company (tenant).';

create table public.org_settings (
  org_id          uuid primary key references public.organizations (id) on delete cascade,
  address         text,
  phone           text,
  email           text,
  gstin           text check (gstin is null or gstin ~ '^[0-9A-Z]{15}$'),
  logo_path       text,
  full_day_hours  numeric(4, 2) not null default 8 check (full_day_hours > 0 and full_day_hours <= 24),
  half_day_hours  numeric(4, 2) not null default 4 check (half_day_hours > 0),
  ot_rate         numeric(4, 2) not null default 1 check (ot_rate >= 0 and ot_rate <= 5),
  idle_minutes    integer not null default 60 check (idle_minutes between 0 and 1440),
  approve_dpr     boolean not null default true,
  approve_mr      boolean not null default true,
  approve_po      boolean not null default true,
  approve_payment boolean not null default true,
  created_at      timestamptz not null default now(),
  created_by      uuid,
  updated_at      timestamptz not null default now(),
  updated_by      uuid,
  constraint half_day_below_full_day check (half_day_hours < full_day_hours)
);

create table public.roles (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  key         text not null check (key ~ '^[a-z][a-z0-9_]{1,31}$'),
  name        text not null check (char_length(btrim(name)) between 2 and 60),
  description text,
  is_locked   boolean not null default false,
  permissions jsonb not null default '{}'::jsonb check (public.is_valid_permissions(permissions)),
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  unique (org_id, key),
  unique (id, org_id)
);
create unique index roles_one_admin_per_org on public.roles (org_id) where is_locked;
comment on column public.roles.is_locked is 'The Admin role: full access, cannot be edited or deleted.';

create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  org_id        uuid not null references public.organizations (id) on delete cascade,
  login_name    text not null check (login_name ~ '^[a-z0-9][a-z0-9._-]{1,31}$'),
  full_name     text not null check (char_length(btrim(full_name)) between 2 and 120),
  email         text,
  phone         text,
  role_id       uuid not null,
  all_projects  boolean not null default false,
  is_active     boolean not null default true,
  last_login_at timestamptz,
  created_at    timestamptz not null default now(),
  created_by    uuid,
  updated_at    timestamptz not null default now(),
  updated_by    uuid,
  unique (org_id, login_name),
  unique (id, org_id),
  -- a user's role must belong to the user's own organisation
  foreign key (role_id, org_id) references public.roles (id, org_id)
);

create table public.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
comment on table public.platform_admins is 'DPR 360 staff. Can read organisation records for support, not project data.';

create table public.projects (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete cascade,
  name           text not null check (char_length(btrim(name)) between 2 and 160),
  code           text check (code is null or char_length(code) <= 30),
  location       text,
  client         text,
  start_date     date,
  end_date       date,
  contract_value numeric(16, 2) check (contract_value is null or contract_value >= 0),
  status         text not null default 'ongoing' check (status in ('ongoing', 'on_hold', 'completed')),
  engineer_name  text,
  pm_name        text,
  created_at     timestamptz not null default now(),
  created_by     uuid,
  updated_at     timestamptz not null default now(),
  updated_by     uuid,
  unique (id, org_id),
  constraint end_after_start check (end_date is null or start_date is null or end_date >= start_date)
);
create unique index projects_org_name_uniq on public.projects (org_id, lower(btrim(name)));

create table public.project_members (
  org_id     uuid not null,
  project_id uuid not null,
  user_id    uuid not null,
  created_at timestamptz not null default now(),
  created_by uuid,
  primary key (project_id, user_id),
  -- both sides must belong to the same organisation
  foreign key (project_id, org_id) references public.projects (id, org_id) on delete cascade,
  foreign key (user_id, org_id) references public.profiles (id, org_id) on delete cascade
);
create index project_members_user_idx on public.project_members (user_id);

create table public.audit_log (
  id         bigint generated always as identity primary key,
  org_id     uuid not null references public.organizations (id) on delete cascade,
  at         timestamptz not null default now(),
  user_id    uuid,
  user_name  text,
  action     text not null,
  entity     text not null,
  entity_id  text,
  summary    text,
  old_data   jsonb,
  new_data   jsonb
);
create index audit_log_org_at_idx on public.audit_log (org_id, at desc);

-- ---------------------------------------------------------------------
-- 2. Identity and permission helpers (used by every RLS policy)
--    SECURITY DEFINER so they can read profiles/roles without recursing
--    into RLS; each one only ever answers about auth.uid().
-- ---------------------------------------------------------------------
create or replace function public.current_org_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.org_id
  from public.profiles p
  join public.organizations o on o.id = p.org_id
  where p.id = auth.uid()
    and p.is_active
    and o.status <> 'suspended';
$$;

create or replace function public.is_org_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select r.is_locked
    from public.profiles p
    join public.roles r on r.id = p.role_id
    join public.organizations o on o.id = p.org_id
    where p.id = auth.uid() and p.is_active and o.status <> 'suspended'
  ), false);
$$;

create or replace function public.has_perm(p_module text, p_action text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case
             when char_length(p_action) <> 1 then false
             when r.is_locked then public.module_actions() ? p_module
             else position(p_action in coalesce(r.permissions ->> p_module, '')) > 0
           end
    from public.profiles p
    join public.roles r on r.id = p.role_id
    join public.organizations o on o.id = p.org_id
    where p.id = auth.uid() and p.is_active and o.status <> 'suspended'
  ), false);
$$;

create or replace function public.can_access_project(p_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.projects pr
    join public.profiles p on p.id = auth.uid() and p.org_id = pr.org_id and p.is_active
    join public.roles r on r.id = p.role_id
    join public.organizations o on o.id = p.org_id and o.status <> 'suspended'
    where pr.id = p_project_id
      and (
        r.is_locked
        or p.all_projects
        or exists (
          select 1 from public.project_members m
          where m.project_id = pr.id and m.user_id = p.id
        )
      )
  );
$$;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid());
$$;

-- Every table that has an org_id gets the caller's org by default, so the
-- app never has to send it (RLS still checks it on insert).
alter table public.roles           alter column org_id set default public.current_org_id();
alter table public.projects        alter column org_id set default public.current_org_id();
alter table public.project_members alter column org_id set default public.current_org_id();

-- ---------------------------------------------------------------------
-- 3. Row bookkeeping: created_* / updated_* are set by the database,
--    whatever the client sends. auth.uid() is null only for the service
--    role (server functions), which may pass created_by itself.
-- ---------------------------------------------------------------------
create or replace function public.tg_stamp_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.updated_at := now();
    new.updated_by := new.created_by;
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.updated_at := now();
    new.updated_by := coalesce(auth.uid(), new.updated_by);
  end if;
  return new;
end;
$$;

create or replace function public.tg_stamp_created()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_at := now();
  new.created_by := coalesce(auth.uid(), new.created_by);
  return new;
end;
$$;

create trigger stamp_row before insert or update on public.organizations   for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert or update on public.org_settings    for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert or update on public.roles           for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert or update on public.profiles        for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert or update on public.projects        for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert on public.project_members           for each row execute function public.tg_stamp_created();

-- ---------------------------------------------------------------------
-- 4. Integrity guards that RLS alone cannot express.
--    auth.uid() is null for the service role and for migrations; those
--    trusted callers are allowed through.
-- ---------------------------------------------------------------------
create or replace function public.tg_guard_organization()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id <> old.id or new.org_code <> old.org_code then
    raise exception 'org_code_immutable' using errcode = 'check_violation',
      hint = 'The organisation code cannot be changed.';
  end if;
  if auth.uid() is not null and not public.is_platform_admin()
     and (new.status is distinct from old.status
          or new.plan is distinct from old.plan
          or new.owner_user_id is distinct from old.owner_user_id) then
    raise exception 'not_allowed' using errcode = 'insufficient_privilege',
      hint = 'Only DPR 360 support can change plan, status or owner.';
  end if;
  return new;
end;
$$;
create trigger guard_organization before update on public.organizations
  for each row execute function public.tg_guard_organization();

create or replace function public.tg_guard_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return coalesce(new, old);
  end if;
  if tg_op = 'DELETE' then
    if old.is_locked then
      raise exception 'role_locked' using errcode = 'insufficient_privilege',
        hint = 'The Admin role cannot be deleted.';
    end if;
    if exists (select 1 from public.profiles where role_id = old.id) then
      raise exception 'role_in_use' using errcode = 'foreign_key_violation',
        hint = 'Move its users to another role first.';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    return new;  -- one Admin role per org is enforced by roles_one_admin_per_org
  end if;
  -- UPDATE
  if old.is_locked then
    raise exception 'role_locked' using errcode = 'insufficient_privilege',
      hint = 'The Admin role cannot be edited.';
  end if;
  if new.is_locked or new.key <> old.key or new.org_id <> old.org_id then
    raise exception 'not_allowed' using errcode = 'insufficient_privilege',
      hint = 'Role key, organisation and lock cannot be changed.';
  end if;
  return new;
end;
$$;
create trigger guard_role before insert or update or delete on public.roles
  for each row execute function public.tg_guard_role();

create or replace function public.tg_guard_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  was_admin boolean;
  is_admin_now boolean;
  other_admins int;
begin
  select is_locked into was_admin from public.roles where id = old.role_id;
  select is_locked into is_admin_now from public.roles where id = new.role_id;

  if auth.uid() is not null then
    if new.id <> old.id or new.org_id <> old.org_id or new.login_name <> old.login_name
       or new.email is distinct from old.email then
      raise exception 'not_allowed' using errcode = 'insufficient_privilege',
        hint = 'Login name, email and organisation can only be changed by the server.';
    end if;
    if new.id = auth.uid() and (new.role_id <> old.role_id or new.is_active <> old.is_active
                                or new.all_projects <> old.all_projects) then
      raise exception 'cannot_change_self' using errcode = 'insufficient_privilege',
        hint = 'You cannot change your own role, access or status.';
    end if;
    if (is_admin_now and not was_admin) and not public.is_org_admin() then
      raise exception 'not_allowed' using errcode = 'insufficient_privilege',
        hint = 'Only an Admin can make someone an Admin.';
    end if;
    if was_admin and not public.is_org_admin() then
      raise exception 'not_allowed' using errcode = 'insufficient_privilege',
        hint = 'Only an Admin can change another Admin.';
    end if;
  end if;

  -- An organisation must always keep at least one active Admin.
  if was_admin and old.is_active and (not is_admin_now or not new.is_active) then
    select count(*) into other_admins
    from public.profiles p join public.roles r on r.id = p.role_id
    where p.org_id = old.org_id and p.id <> old.id and p.is_active and r.is_locked;
    if other_admins = 0 then
      raise exception 'last_admin' using errcode = 'check_violation',
        hint = 'The organisation needs at least one active Admin.';
    end if;
  end if;
  return new;
end;
$$;
create trigger guard_profile before update on public.profiles
  for each row execute function public.tg_guard_profile();

-- A user who cannot see every project still sees the projects they create.
create or replace function public.tg_project_add_creator()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.can_access_project(new.id) then
    insert into public.project_members (org_id, project_id, user_id, created_by)
    values (new.org_id, new.id, auth.uid(), auth.uid())
    on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger project_add_creator after insert on public.projects
  for each row execute function public.tg_project_add_creator();

-- ---------------------------------------------------------------------
-- 5. Audit log, written only by triggers and server-side functions.
-- ---------------------------------------------------------------------
create or replace function public.write_audit(
  p_org_id uuid, p_action text, p_entity text, p_entity_id text, p_summary text,
  p_old jsonb default null, p_new jsonb default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_log (org_id, user_id, user_name, action, entity, entity_id, summary, old_data, new_data)
  values (
    p_org_id, auth.uid(),
    coalesce((select full_name from public.profiles where id = auth.uid()), case when auth.uid() is null then 'System' end),
    p_action, p_entity, p_entity_id, left(p_summary, 300), p_old, p_new);
end;
$$;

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
  -- Skip updates that change nothing a person cares about.
  if tg_op = 'UPDATE' and (o - noise) = (n - noise) then
    return new;
  end if;
  org := case when tg_table_name = 'organizations' then (r ->> 'id')::uuid else (r ->> 'org_id')::uuid end;
  -- When an organisation is deleted its rows cascade away; nothing to log.
  if not exists (select 1 from public.organizations where id = org) then
    return coalesce(new, old);
  end if;
  label := coalesce(r ->> 'name', r ->> 'full_name', r ->> 'login_name', r ->> 'key', r ->> 'user_id', '');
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

create trigger audit after update on public.organizations                      for each row execute function public.tg_audit();
create trigger audit after insert or update on public.org_settings             for each row execute function public.tg_audit();
create trigger audit after insert or update or delete on public.roles          for each row execute function public.tg_audit();
create trigger audit after insert or update or delete on public.profiles       for each row execute function public.tg_audit();
create trigger audit after insert or update or delete on public.projects       for each row execute function public.tg_audit();
create trigger audit after insert or delete on public.project_members          for each row execute function public.tg_audit();

-- ---------------------------------------------------------------------
-- 6. Default roles, copied into every new organisation.
--    Same matrix as the Sambhranta prototype.
-- ---------------------------------------------------------------------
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
      '{"dashboard":"v","dpr":"va","labour":"v","material":"va","purchase":"va","budget":"vce","cash":"v","payments":"va","projects":"vce","reports":"v","audit":"v"}'),
    (p_org_id, 'pm', 'Project Manager', 'Runs projects, approves DPRs, indents and POs.', false,
      '{"dashboard":"v","dpr":"vcea","labour":"vce","material":"vcea","purchase":"vcea","budget":"vce","cash":"vc","payments":"vc","projects":"v","reports":"v"}'),
    (p_org_id, 'engineer', 'Site Engineer', 'Writes DPRs, marks attendance, raises indents.', false,
      '{"dashboard":"v","dpr":"vce","labour":"vce","material":"vc","purchase":"v","budget":"v","reports":"v"}'),
    (p_org_id, 'incharge', 'Site In-charge', 'Day-to-day site: attendance, store, petty cash.', false,
      '{"dashboard":"v","dpr":"vc","labour":"vce","material":"vc","cash":"vc","reports":"v"}'),
    (p_org_id, 'accounts', 'Accounts', 'Cash book, bills and payments.', false,
      '{"dashboard":"v","material":"v","purchase":"v","budget":"v","cash":"vced","payments":"vced","projects":"v","reports":"v"}'),
    (p_org_id, 'store', 'Store Keeper', 'Receives and issues material.', false,
      '{"dashboard":"v","material":"vce","purchase":"v","reports":"v"}'),
    (p_org_id, 'labour', 'Labour', 'Can only punch own attendance.', false,
      '{"myatt":"vc"}');
  select id into admin_id from public.roles where org_id = p_org_id and key = 'admin';
  return admin_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. RPCs called by the app
-- ---------------------------------------------------------------------
create or replace function public.normalize_org_code(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$ select lower(btrim(coalesce(p_code, ''))); $$;

create or replace function public.is_reserved_org_code(p_code text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select public.normalize_org_code(p_code) = any (array[
    'admin', 'administrator', 'api', 'app', 'www', 'mail', 'support', 'help',
    'dpr', 'dpr360', 'system', 'root', 'test', 'demo', 'login', 'signup']);
$$;

create or replace function public.is_org_code_available(p_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.normalize_org_code(p_code) ~ '^[a-z0-9]{3,20}$'
     and not public.is_reserved_org_code(p_code)
     and not exists (select 1 from public.organizations where org_code = public.normalize_org_code(p_code));
$$;

-- Called once by a newly verified admin. Creates the organisation, its
-- settings, its default roles and the admin's profile in one transaction.
create or replace function public.create_organization(
  p_org_name text, p_org_code text, p_full_name text, p_login_name text)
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

  perform public.write_audit(new_org, 'setup', 'organizations', new_org::text,
    'Organisation created: ' || btrim(p_org_name) || ' (' || code || ')');
  return new_org;
end;
$$;

-- Everything the app shell needs about the signed-in user, in one call.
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
    'profile', jsonb_build_object('id', p.id, 'full_name', p.full_name, 'login_name', p.login_name,
                                  'email', p.email, 'phone', p.phone, 'all_projects', p.all_projects),
    'org', jsonb_build_object('id', o.id, 'name', o.name, 'org_code', o.org_code, 'status', o.status, 'plan', o.plan),
    'role', jsonb_build_object('id', r.id, 'key', r.key, 'name', r.name, 'is_locked', r.is_locked, 'permissions', r.permissions),
    'settings', to_jsonb(s) - 'org_id' - 'created_at' - 'created_by' - 'updated_at' - 'updated_by'
  );
end;
$$;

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
  perform public.write_audit(org, 'login', 'profiles', auth.uid()::text, 'Signed in');
end;
$$;

-- Replaces a user's project list in one transaction. Runs as the caller,
-- so the project_members policies decide whether it is allowed.
create or replace function public.set_user_projects(p_user_id uuid, p_project_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.has_perm('users', 'e') then
    raise exception 'not_allowed' using errcode = 'insufficient_privilege';
  end if;
  delete from public.project_members
  where user_id = p_user_id
    and not (project_id = any (coalesce(p_project_ids, '{}')));
  insert into public.project_members (project_id, user_id)
  select distinct unnest(coalesce(p_project_ids, '{}')), p_user_id
  on conflict (project_id, user_id) do nothing;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Row Level Security
-- ---------------------------------------------------------------------
alter table public.organizations   enable row level security;
alter table public.org_settings    enable row level security;
alter table public.roles           enable row level security;
alter table public.profiles        enable row level security;
alter table public.platform_admins enable row level security;
alter table public.projects        enable row level security;
alter table public.project_members enable row level security;
alter table public.audit_log       enable row level security;

-- organizations
create policy org_select on public.organizations for select to authenticated
  using (id = public.current_org_id() or public.is_platform_admin());
create policy org_update_admin on public.organizations for update to authenticated
  using (id = public.current_org_id() and public.is_org_admin())
  with check (id = public.current_org_id());
create policy org_update_platform on public.organizations for update to authenticated
  using (public.is_platform_admin()) with check (true);

-- org_settings
create policy settings_select on public.org_settings for select to authenticated
  using (org_id = public.current_org_id());
create policy settings_update on public.org_settings for update to authenticated
  using (org_id = public.current_org_id() and public.has_perm('settings', 'e'))
  with check (org_id = public.current_org_id());

-- roles: everyone in the org can read them; only the Admin edits them
create policy roles_select on public.roles for select to authenticated
  using (org_id = public.current_org_id());
create policy roles_insert on public.roles for insert to authenticated
  with check (org_id = public.current_org_id() and public.is_org_admin());
create policy roles_update on public.roles for update to authenticated
  using (org_id = public.current_org_id() and public.is_org_admin())
  with check (org_id = public.current_org_id());
create policy roles_delete on public.roles for delete to authenticated
  using (org_id = public.current_org_id() and public.is_org_admin());

-- profiles: colleagues can see each other; new users are created by the server
create policy profiles_select on public.profiles for select to authenticated
  using (org_id = public.current_org_id() or id = auth.uid());
create policy profiles_update on public.profiles for update to authenticated
  using (org_id = public.current_org_id() and public.has_perm('users', 'e'))
  with check (org_id = public.current_org_id());

-- platform_admins: you can only see whether you are one
create policy platform_admins_self on public.platform_admins for select to authenticated
  using (user_id = auth.uid());

-- projects
create policy projects_select on public.projects for select to authenticated
  using (org_id = public.current_org_id() and public.can_access_project(id));
create policy projects_insert on public.projects for insert to authenticated
  with check (org_id = public.current_org_id() and public.has_perm('projects', 'c'));
create policy projects_update on public.projects for update to authenticated
  using (public.can_access_project(id) and public.has_perm('projects', 'e'))
  with check (org_id = public.current_org_id());
create policy projects_delete on public.projects for delete to authenticated
  using (public.can_access_project(id) and public.has_perm('projects', 'd'));

-- project_members
create policy members_select on public.project_members for select to authenticated
  using (org_id = public.current_org_id() and (public.has_perm('users', 'v') or user_id = auth.uid()));
create policy members_insert on public.project_members for insert to authenticated
  with check (org_id = public.current_org_id() and public.has_perm('users', 'e'));
create policy members_delete on public.project_members for delete to authenticated
  using (org_id = public.current_org_id() and public.has_perm('users', 'e'));

-- audit_log: read-only, for roles with Audit view
create policy audit_select on public.audit_log for select to authenticated
  using (org_id = public.current_org_id() and public.has_perm('audit', 'v'));

-- ---------------------------------------------------------------------
-- 9. Privileges. Nothing is open to anonymous visitors; table writes that
--    have no policy are also revoked so a future policy mistake can't
--    open them.
-- ---------------------------------------------------------------------
revoke all on public.organizations, public.org_settings, public.roles, public.profiles,
              public.platform_admins, public.projects, public.project_members, public.audit_log
  from anon;
revoke insert, delete on public.organizations from authenticated;
revoke insert, delete on public.org_settings from authenticated;
revoke insert, delete on public.profiles from authenticated;
revoke insert, update, delete on public.platform_admins from authenticated;
revoke insert, update, delete on public.audit_log from authenticated;
revoke update on public.project_members from authenticated;

do $$
declare
  fn text;
begin
  -- internal functions: nobody calls these directly
  foreach fn in array array[
    'public.seed_default_roles(uuid)',
    'public.write_audit(uuid, text, text, text, text, jsonb, jsonb)',
    'public.tg_stamp_row()', 'public.tg_stamp_created()', 'public.tg_guard_organization()',
    'public.tg_guard_role()', 'public.tg_guard_profile()', 'public.tg_project_add_creator()',
    'public.tg_audit()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', fn);
  end loop;
  -- functions the signed-in app may call (RLS helpers must be callable too)
  foreach fn in array array[
    'public.module_actions()', 'public.is_valid_permissions(jsonb)',
    'public.current_org_id()', 'public.is_org_admin()', 'public.has_perm(text, text)',
    'public.can_access_project(uuid)', 'public.is_platform_admin()',
    'public.normalize_org_code(text)', 'public.is_reserved_org_code(text)',
    'public.is_org_code_available(text)', 'public.create_organization(text, text, text, text)',
    'public.get_my_context()', 'public.record_login()', 'public.set_user_projects(uuid, uuid[])'
  ] loop
    execute format('revoke all on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end;
$$;

commit;
