-- =====================================================================
-- DPR 360 · Phase 5 · Reports and rollout
-- Audit log by site, company logo for printed reports, and a rollout
-- status per site so an admin can see which sites are live.
--
-- Builds on phases 1 to 4. Same rules: every row has org_id, RLS on
-- everything. The reports themselves read existing tables and functions
-- with the caller's own rights, so nothing new is exposed by them.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Audit log: which site a change belongs to
--    No foreign key, so the history of a deleted project stays readable.
-- ---------------------------------------------------------------------
alter table public.audit_log add column project_id uuid;

update public.audit_log
set project_id = case
  when entity = 'projects' then nullif(entity_id, '')::uuid
  else coalesce(new_data ->> 'project_id', old_data ->> 'project_id')::uuid
end
where project_id is null
  and (entity = 'projects' or new_data ? 'project_id' or old_data ? 'project_id');

create index audit_log_org_project_at_idx on public.audit_log (org_id, project_id, at desc);
create index audit_log_org_entity_at_idx on public.audit_log (org_id, entity, at desc);

create or replace function public.write_audit(
  p_org_id uuid, p_action text, p_entity text, p_entity_id text, p_summary text,
  p_old jsonb default null, p_new jsonb default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project uuid;
begin
  begin
    v_project := case
      when p_entity = 'projects' then nullif(p_entity_id, '')::uuid
      else coalesce(p_new ->> 'project_id', p_old ->> 'project_id')::uuid
    end;
  exception when invalid_text_representation then
    v_project := null;
  end;
  insert into public.audit_log (org_id, project_id, user_id, user_name, action, entity, entity_id, summary, old_data, new_data)
  values (
    p_org_id, v_project, auth.uid(),
    coalesce((select full_name from public.profiles where id = auth.uid()), case when auth.uid() is null then 'System' end),
    p_action, p_entity, p_entity_id, left(p_summary, 300), p_old, p_new);
end;
$$;
revoke all on function public.write_audit(uuid, text, text, text, text, jsonb, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Company logo for letterheads: private bucket, one folder per org
--    Path: org_id/logo-<anything>.png|jpg|webp. Everyone in the org can
--    read it (it prints on DPRs and reports); Settings Edit can change it.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('org-assets', 'org-assets', false, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create or replace function public.storage_org_folder_ok(p_name text, p_write boolean)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  parts text[] := storage.foldername(p_name);
  v_org uuid;
begin
  if array_length(parts, 1) is distinct from 1 then
    return false;
  end if;
  begin
    v_org := parts[1]::uuid;
  exception when invalid_text_representation then
    return false;
  end;
  if v_org is null or v_org is distinct from public.current_org_id() then
    return false;
  end if;
  if p_write then
    return public.has_perm('settings', 'e');
  end if;
  return true;
end;
$$;

create policy org_assets_read on storage.objects for select to authenticated
  using (bucket_id = 'org-assets' and public.storage_org_folder_ok(name, false));
create policy org_assets_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'org-assets' and public.storage_org_folder_ok(name, true));
create policy org_assets_update on storage.objects for update to authenticated
  using (bucket_id = 'org-assets' and public.storage_org_folder_ok(name, true))
  with check (bucket_id = 'org-assets' and public.storage_org_folder_ok(name, true));
create policy org_assets_remove on storage.objects for delete to authenticated
  using (bucket_id = 'org-assets' and public.storage_org_folder_ok(name, true));

-- logo_path must point inside the org's own folder
alter table public.org_settings add constraint logo_path_in_org_folder
  check (logo_path is null or logo_path like org_id::text || '/%');

-- ---------------------------------------------------------------------
-- 3. Rollout status: one row per site the caller can open, with counts
--    only (no amounts, no names of workers). Definer, so an owner with
--    Reports view sees whether each site is set up and filing DPRs even
--    without rights on every module.
-- ---------------------------------------------------------------------
create or replace function public.site_rollout_status()
returns table (
  project_id uuid, name text, status text,
  boq_items bigint, active_workers bigint, members bigint,
  first_dpr_date date, last_dpr_date date,
  dprs_7d bigint, approved_7d bigint, pending_dprs bigint,
  last_punch_date date, punch_days_7d bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select public.current_org_id() as org, public.org_today(public.current_org_id()) as today
  )
  select
    p.id, p.name, p.status,
    (select count(*) from public.cost_codes c where c.project_id = p.id),
    (select count(*) from public.workers w where w.project_id = p.id and w.is_active),
    (select count(*) from public.project_members m
       join public.profiles pr on pr.id = m.user_id and pr.is_active
     where m.project_id = p.id),
    (select min(d.report_date) from public.dprs d where d.project_id = p.id),
    (select max(d.report_date) from public.dprs d where d.project_id = p.id),
    (select count(*) from public.dprs d where d.project_id = p.id and d.report_date > me.today - 7),
    (select count(*) from public.dprs d
     where d.project_id = p.id and d.report_date > me.today - 7 and d.status = 'approved'),
    (select count(*) from public.dprs d where d.project_id = p.id and d.status = 'pending'),
    (select max(a.work_date) from public.attendance a where a.project_id = p.id),
    (select count(distinct a.work_date) from public.attendance a
     where a.project_id = p.id and a.work_date > me.today - 7)
  from public.projects p, me
  where p.org_id = me.org
    and public.can_access_project(p.id)
    and (public.has_perm('reports', 'v') or public.has_perm('projects', 'v'))
  order by (p.status = 'ongoing') desc, p.name;
$$;

-- ---------------------------------------------------------------------
-- 4. Privileges
-- ---------------------------------------------------------------------
do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.storage_org_folder_ok(text, boolean)', 'public.site_rollout_status()'
  ] loop
    execute format('revoke all on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end;
$$;

commit;
