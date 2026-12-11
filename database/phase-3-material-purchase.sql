-- =====================================================================
-- DPR 360 · Phase 3 · Material and purchase
-- Material master, suppliers (parties), material requests (indents),
-- purchase orders, goods receipts (GRN), issues to site, and stock.
--
-- Builds on phase-1-foundation.sql and phase-2-site-operations.sql.
-- Same rules: every row has org_id, RLS on everything. Documents with
-- numbers and approvals (requests, POs, receipts) are written only
-- through SECURITY DEFINER functions that check the caller's rights.
-- Stock is never stored: it is the sum of the material ledger.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Parties (suppliers now; labour contractors and bills in Phase 4)
-- ---------------------------------------------------------------------
create table public.parties (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org_id() references public.organizations (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 2 and 160),
  kind        text not null default 'supplier' check (kind in ('supplier', 'contractor', 'both')),
  contact     text check (contact is null or char_length(contact) <= 120),
  phone       text check (phone is null or char_length(phone) <= 20),
  email       text check (email is null or char_length(email) <= 120),
  gstin       text check (gstin is null or gstin ~ '^[0-9A-Z]{15}$'),
  pan         text check (pan is null or pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  address     text check (address is null or char_length(address) <= 400),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  unique (id, org_id)
);
create unique index parties_org_name_uniq on public.parties (org_id, lower(btrim(name)));

-- ---------------------------------------------------------------------
-- 2. Material master (shared by all projects of the organisation)
-- ---------------------------------------------------------------------
create table public.materials (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org_id() references public.organizations (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 2 and 160),
  category    text not null default 'General' check (char_length(btrim(category)) between 2 and 60),
  unit        text not null check (char_length(btrim(unit)) between 1 and 20),
  min_stock   numeric(16, 3) not null default 0 check (min_stock >= 0),
  hsn         text check (hsn is null or hsn ~ '^[0-9]{4,8}$'),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  unique (id, org_id)
);
create unique index materials_org_name_uniq on public.materials (org_id, lower(btrim(name)));
comment on column public.materials.min_stock is 'Reorder level per project; stock below it is flagged.';

-- ---------------------------------------------------------------------
-- 3. Document numbers: MR-001, PO-001, GRN-001 per project, gap-free
--    under concurrency (the counter row is locked by the upsert).
-- ---------------------------------------------------------------------
create table public.doc_counters (
  project_id uuid not null references public.projects (id) on delete cascade,
  kind       text not null check (kind in ('MR', 'PO', 'GRN')),
  last_no    integer not null default 0,
  primary key (project_id, kind)
);

create or replace function public.next_doc_no(p_project_id uuid, p_kind text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  n integer;
begin
  insert into public.doc_counters (project_id, kind, last_no)
  values (p_project_id, p_kind, 1)
  on conflict (project_id, kind) do update set last_no = public.doc_counters.last_no + 1
  returning last_no into n;
  return p_kind || '-' || case when n < 1000 then lpad(n::text, 3, '0') else n::text end;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Material requests (indents) raised by site
-- ---------------------------------------------------------------------
create table public.material_requests (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null,
  project_id   uuid not null,
  no           text not null,
  request_date date not null,
  required_by  date,
  remarks      text check (remarks is null or char_length(remarks) <= 1000),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'returned', 'ordered')),
  approved_by  uuid,
  approved_at  timestamptz,
  created_at   timestamptz not null default now(),
  created_by   uuid,
  updated_at   timestamptz not null default now(),
  updated_by   uuid,
  unique (project_id, no),
  unique (id, project_id),
  foreign key (project_id, org_id) references public.projects (id, org_id) on delete cascade,
  constraint required_after_request check (required_by is null or required_by >= request_date)
);
create index material_requests_project_idx on public.material_requests (project_id, request_date desc);
create index material_requests_pending_idx on public.material_requests (org_id) where status = 'pending';

create table public.mr_items (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null,
  project_id  uuid not null,
  mr_id       uuid not null,
  sort        integer not null default 0,
  material_id uuid not null,
  qty         numeric(16, 3) not null check (qty > 0),
  note        text check (note is null or char_length(note) <= 200),
  foreign key (mr_id, project_id) references public.material_requests (id, project_id) on delete cascade,
  foreign key (material_id, org_id) references public.materials (id, org_id) on delete restrict
);
create index mr_items_mr_idx on public.mr_items (mr_id);

-- ---------------------------------------------------------------------
-- 5. Purchase orders
-- ---------------------------------------------------------------------
create table public.purchase_orders (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null,
  project_id   uuid not null,
  no           text not null,
  po_date      date not null,
  party_id     uuid not null,
  mr_id        uuid,
  cost_code_id uuid,
  delivery_by  date,
  gst_pct      numeric(5, 2) not null default 18 check (gst_pct >= 0 and gst_pct <= 40),
  terms        text check (terms is null or char_length(terms) <= 2000),
  status       text not null default 'pending' check (status in ('pending', 'approved', 'returned')),
  closed       boolean not null default false,
  approved_by  uuid,
  approved_at  timestamptz,
  created_at   timestamptz not null default now(),
  created_by   uuid,
  updated_at   timestamptz not null default now(),
  updated_by   uuid,
  unique (project_id, no),
  unique (id, project_id),
  foreign key (project_id, org_id) references public.projects (id, org_id) on delete cascade,
  foreign key (party_id, org_id) references public.parties (id, org_id) on delete restrict,
  foreign key (mr_id, project_id) references public.material_requests (id, project_id) on delete set null (mr_id),
  foreign key (cost_code_id, project_id) references public.cost_codes (id, project_id) on delete set null (cost_code_id),
  constraint closed_only_when_approved check (not closed or status = 'approved')
);
create index purchase_orders_project_idx on public.purchase_orders (project_id, po_date desc);
create index purchase_orders_pending_idx on public.purchase_orders (org_id) where status = 'pending';
create index purchase_orders_mr_idx on public.purchase_orders (mr_id) where mr_id is not null;

create table public.po_items (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null,
  project_id  uuid not null,
  po_id       uuid not null,
  sort        integer not null default 0,
  material_id uuid not null,
  qty         numeric(16, 3) not null check (qty > 0),
  rate        numeric(16, 2) not null check (rate >= 0),
  unique (id, project_id),
  foreign key (po_id, project_id) references public.purchase_orders (id, project_id) on delete cascade,
  foreign key (material_id, org_id) references public.materials (id, org_id) on delete restrict
);
create index po_items_po_idx on public.po_items (po_id);

-- ---------------------------------------------------------------------
-- 6. Goods receipts and the material ledger
-- ---------------------------------------------------------------------
create table public.grns (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null,
  project_id  uuid not null,
  no          text not null,
  grn_date    date not null,
  po_id       uuid,
  party_id    uuid,
  challan_no  text check (challan_no is null or char_length(challan_no) <= 60),
  vehicle_no  text check (vehicle_no is null or char_length(vehicle_no) <= 20),
  remarks     text check (remarks is null or char_length(remarks) <= 500),
  created_at  timestamptz not null default now(),
  created_by  uuid,
  unique (project_id, no),
  unique (id, project_id),
  foreign key (project_id, org_id) references public.projects (id, org_id) on delete cascade,
  foreign key (po_id, project_id) references public.purchase_orders (id, project_id) on delete restrict,
  foreign key (party_id, org_id) references public.parties (id, org_id) on delete restrict
);
create index grns_project_idx on public.grns (project_id, grn_date desc);

-- One row per receipt line ('in', always under a GRN) or issue ('out').
create table public.material_txns (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org_id(),
  project_id   uuid not null,
  txn_date     date not null,
  kind         text not null check (kind in ('in', 'out')),
  material_id  uuid not null,
  qty          numeric(16, 3) not null check (qty > 0),
  rate         numeric(16, 2) check (rate is null or rate >= 0),
  grn_id       uuid,
  po_item_id   uuid,
  cost_code_id uuid,
  used_for     text check (used_for is null or char_length(used_for) <= 200),
  issued_to    text check (issued_to is null or char_length(issued_to) <= 120),
  remarks      text check (remarks is null or char_length(remarks) <= 500),
  created_at   timestamptz not null default now(),
  created_by   uuid,
  updated_at   timestamptz not null default now(),
  updated_by   uuid,
  foreign key (project_id, org_id) references public.projects (id, org_id) on delete cascade,
  foreign key (material_id, org_id) references public.materials (id, org_id) on delete restrict,
  foreign key (grn_id, project_id) references public.grns (id, project_id) on delete cascade,
  foreign key (po_item_id, project_id) references public.po_items (id, project_id) on delete restrict,
  foreign key (cost_code_id, project_id) references public.cost_codes (id, project_id) on delete set null (cost_code_id),
  constraint receipt_shape check (
    (kind = 'in' and grn_id is not null and rate is not null)
    or (kind = 'out' and grn_id is null and po_item_id is null))
);
create index material_txns_stock_idx on public.material_txns (project_id, material_id, txn_date);
create index material_txns_po_item_idx on public.material_txns (po_item_id) where po_item_id is not null;
create index material_txns_grn_idx on public.material_txns (grn_id) where grn_id is not null;

-- ---------------------------------------------------------------------
-- 7. Bookkeeping triggers
-- ---------------------------------------------------------------------
create trigger stamp_row before insert or update on public.parties           for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert or update on public.materials         for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert or update on public.material_requests for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert or update on public.purchase_orders   for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert or update on public.material_txns     for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert on public.grns                         for each row execute function public.tg_stamp_created();

create trigger audit after insert or update or delete on public.parties           for each row execute function public.tg_audit();
create trigger audit after insert or update or delete on public.materials         for each row execute function public.tg_audit();
create trigger audit after insert or update or delete on public.material_requests for each row execute function public.tg_audit();
create trigger audit after insert or update or delete on public.purchase_orders   for each row execute function public.tg_audit();
create trigger audit after insert or update or delete on public.grns              for each row execute function public.tg_audit();
create trigger audit after insert or update or delete on public.material_txns     for each row execute function public.tg_audit();

-- Audit labels: documents by number, ledger rows by kind and date.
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
    r ->> 'name', r ->> 'full_name', r ->> 'login_name', r ->> 'key', r ->> 'no',
    case when r ? 'report_date' then 'DPR ' || to_char((r ->> 'report_date')::date, 'DD-MM-YYYY') end,
    case when r ? 'work_date' then 'Attendance ' || to_char((r ->> 'work_date')::date, 'DD-MM-YYYY') end,
    case when r ? 'txn_date' then
      case r ->> 'kind' when 'in' then 'Receipt ' else 'Issue ' end
      || to_char((r ->> 'txn_date')::date, 'DD-MM-YYYY') end,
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

-- Deleting a PO puts its request back to approved, so it can be ordered again.
create or replace function public.tg_po_release_mr()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.mr_id is not null then
    update public.material_requests set status = 'approved'
    where id = old.mr_id and status = 'ordered'
      and not exists (select 1 from public.purchase_orders p where p.mr_id = old.mr_id and p.id <> old.id);
  end if;
  return old;
end;
$$;
create trigger release_mr after delete on public.purchase_orders
  for each row execute function public.tg_po_release_mr();
revoke all on function public.tg_po_release_mr() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 8. Material requests: save and decide
-- ---------------------------------------------------------------------
-- p_mr: { id?, project_id, request_date, required_by, remarks,
--         items: [{ material_id, qty, note }] }  →  { id, no, status }
create or replace function public.save_mr(p_mr jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid := public.current_org_id();
  v_id uuid := nullif(p_mr ->> 'id', '')::uuid;
  v_project uuid := (p_mr ->> 'project_id')::uuid;
  v_date date := (p_mr ->> 'request_date')::date;
  v_items jsonb := coalesce(p_mr -> 'items', '[]'::jsonb);
  existing public.material_requests;
  new_status text;
  v_no text;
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
    raise exception 'invalid_date' using errcode = 'check_violation', hint = 'The date can''t be in the future.';
  end if;
  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'needs_items' using errcode = 'check_violation', hint = 'Add at least one material.';
  end if;
  if jsonb_array_length(v_items) > 100 then
    raise exception 'too_many_items' using errcode = 'check_violation', hint = 'At most 100 lines.';
  end if;

  if v_id is null then
    if not public.has_perm('material', 'c') then
      raise exception 'not_allowed' using errcode = 'insufficient_privilege';
    end if;
  else
    select * into existing from public.material_requests where id = v_id for update;
    if existing.id is null or existing.org_id <> org or existing.project_id <> v_project then
      raise exception 'not_found' using errcode = 'no_data_found', hint = 'This request no longer exists.';
    end if;
    if existing.status not in ('pending', 'returned') then
      raise exception 'locked' using errcode = 'insufficient_privilege',
        hint = 'An approved or ordered request can''t be changed.';
    end if;
    if not (public.has_perm('material', 'e')
            or (existing.created_by = auth.uid() and public.has_perm('material', 'c'))) then
      raise exception 'not_allowed' using errcode = 'insufficient_privilege';
    end if;
  end if;

  new_status := case
    when coalesce((select approve_mr from public.org_settings where org_id = org), true)
         and not public.has_perm('material', 'a') then 'pending'
    else 'approved' end;

  if v_id is null then
    v_no := public.next_doc_no(v_project, 'MR');
    insert into public.material_requests (org_id, project_id, no, request_date, required_by, remarks, status,
                                          approved_by, approved_at)
    values (org, v_project, v_no, v_date, nullif(p_mr ->> 'required_by', '')::date,
            nullif(btrim(p_mr ->> 'remarks'), ''), new_status,
            case when new_status = 'approved' then auth.uid() end,
            case when new_status = 'approved' then now() end)
    returning id into v_id;
  else
    v_no := existing.no;
    update public.material_requests set
      request_date = v_date,
      required_by = nullif(p_mr ->> 'required_by', '')::date,
      remarks = nullif(btrim(p_mr ->> 'remarks'), ''),
      status = new_status,
      approved_by = case when new_status = 'approved' then auth.uid() end,
      approved_at = case when new_status = 'approved' then now() end
    where id = v_id;
    delete from public.mr_items where mr_id = v_id;
  end if;

  for item in select * from jsonb_array_elements(v_items) loop
    i := i + 1;
    insert into public.mr_items (org_id, project_id, mr_id, sort, material_id, qty, note)
    values (org, v_project, v_id, i, (item ->> 'material_id')::uuid, (item ->> 'qty')::numeric,
            nullif(btrim(item ->> 'note'), ''));
  end loop;

  perform public.record_approval(org, 'mr', v_id,
    case when new_status = 'approved' then 'saved'
         when existing.id is null then 'submitted' else 'resubmitted' end);
  return jsonb_build_object('id', v_id, 'no', v_no, 'status', new_status);
exception
  when foreign_key_violation then
    raise exception 'invalid_material' using errcode = 'foreign_key_violation',
      hint = 'One of the lines uses a material that doesn''t exist.';
  when check_violation then
    if sqlerrm like '%qty%' or sqlerrm like '%required_after_request%' then
      raise exception 'invalid_line' using errcode = 'check_violation',
        hint = 'Quantities must be more than 0 and "required by" can''t be before the request date.';
    end if;
    raise;
end;
$$;

create or replace function public.decide_mr(p_mr_id uuid, p_decision text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.material_requests;
begin
  select * into m from public.material_requests where id = p_mr_id for update;
  if m.id is null or m.org_id is distinct from public.current_org_id() or not public.can_access_project(m.project_id) then
    raise exception 'not_found' using errcode = 'no_data_found', hint = 'This request no longer exists.';
  end if;
  if not public.has_perm('material', 'a') then
    raise exception 'not_allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_decision not in ('approved', 'returned') then
    raise exception 'invalid_decision' using errcode = 'check_violation';
  end if;
  if p_decision = 'returned' and coalesce(btrim(p_note), '') = '' then
    raise exception 'note_required' using errcode = 'check_violation', hint = 'Say what needs to change.';
  end if;
  if m.status <> 'pending' and not (p_decision = 'returned' and m.status = 'approved') then
    raise exception 'invalid_state' using errcode = 'check_violation', hint = 'This request has already been decided.';
  end if;
  update public.material_requests set
    status = p_decision,
    approved_by = case when p_decision = 'approved' then auth.uid() end,
    approved_at = case when p_decision = 'approved' then now() end
  where id = p_mr_id;
  perform public.record_approval(m.org_id, 'mr', m.id, p_decision, p_note);
end;
$$;

-- ---------------------------------------------------------------------
-- 9. Purchase orders: save, decide, close
-- ---------------------------------------------------------------------
-- p_po: { id?, project_id, po_date, party_id, mr_id, cost_code_id, delivery_by,
--         gst_pct, terms, items: [{ material_id, qty, rate }] }  →  { id, no, status }
create or replace function public.save_po(p_po jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid := public.current_org_id();
  v_id uuid := nullif(p_po ->> 'id', '')::uuid;
  v_project uuid := (p_po ->> 'project_id')::uuid;
  v_date date := (p_po ->> 'po_date')::date;
  v_mr uuid := nullif(p_po ->> 'mr_id', '')::uuid;
  v_items jsonb := coalesce(p_po -> 'items', '[]'::jsonb);
  existing public.purchase_orders;
  mr public.material_requests;
  new_status text;
  v_no text;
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
    raise exception 'invalid_date' using errcode = 'check_violation', hint = 'The PO date can''t be in the future.';
  end if;
  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'needs_items' using errcode = 'check_violation', hint = 'Add at least one material.';
  end if;
  if jsonb_array_length(v_items) > 100 then
    raise exception 'too_many_items' using errcode = 'check_violation', hint = 'At most 100 lines.';
  end if;
  if not exists (select 1 from public.parties p where p.id = (p_po ->> 'party_id')::uuid and p.org_id = org
                 and p.is_active and p.kind in ('supplier', 'both')) then
    raise exception 'invalid_supplier' using errcode = 'check_violation', hint = 'Pick an active supplier.';
  end if;

  if v_id is null then
    if not public.has_perm('purchase', 'c') then
      raise exception 'not_allowed' using errcode = 'insufficient_privilege';
    end if;
  else
    select * into existing from public.purchase_orders where id = v_id for update;
    if existing.id is null or existing.org_id <> org or existing.project_id <> v_project then
      raise exception 'not_found' using errcode = 'no_data_found', hint = 'This PO no longer exists.';
    end if;
    if exists (select 1 from public.material_txns t join public.po_items pi on pi.id = t.po_item_id
               where pi.po_id = v_id) then
      raise exception 'locked' using errcode = 'insufficient_privilege',
        hint = 'Material has been received against this PO, so it can''t be changed. Close it and raise a new one.';
    end if;
    if not (public.has_perm('purchase', 'a')
            or (existing.status <> 'approved'
                and (public.has_perm('purchase', 'e')
                     or (existing.created_by = auth.uid() and public.has_perm('purchase', 'c'))))) then
      raise exception 'locked' using errcode = 'insufficient_privilege', hint = 'This PO is approved and locked.';
    end if;
  end if;

  -- a PO raised against a request must use an approved request of the same project
  if v_mr is not null and v_mr is distinct from existing.mr_id then
    select * into mr from public.material_requests where id = v_mr for update;
    if mr.id is null or mr.project_id <> v_project or mr.status <> 'approved' then
      raise exception 'invalid_request' using errcode = 'check_violation',
        hint = 'Only an approved, not yet ordered request of this project can be ordered.';
    end if;
  end if;

  new_status := case
    when coalesce((select approve_po from public.org_settings where org_id = org), true)
         and not public.has_perm('purchase', 'a') then 'pending'
    else 'approved' end;

  begin
    if v_id is null then
      v_no := public.next_doc_no(v_project, 'PO');
      insert into public.purchase_orders (org_id, project_id, no, po_date, party_id, mr_id, cost_code_id, delivery_by,
                                          gst_pct, terms, status, approved_by, approved_at)
      values (org, v_project, v_no, v_date, (p_po ->> 'party_id')::uuid, v_mr,
              nullif(p_po ->> 'cost_code_id', '')::uuid, nullif(p_po ->> 'delivery_by', '')::date,
              coalesce(nullif(p_po ->> 'gst_pct', '')::numeric, 18), nullif(btrim(p_po ->> 'terms'), ''),
              new_status, case when new_status = 'approved' then auth.uid() end,
              case when new_status = 'approved' then now() end)
      returning id into v_id;
    else
      v_no := existing.no;
      update public.purchase_orders set
        po_date = v_date,
        party_id = (p_po ->> 'party_id')::uuid,
        mr_id = v_mr,
        cost_code_id = nullif(p_po ->> 'cost_code_id', '')::uuid,
        delivery_by = nullif(p_po ->> 'delivery_by', '')::date,
        gst_pct = coalesce(nullif(p_po ->> 'gst_pct', '')::numeric, 18),
        terms = nullif(btrim(p_po ->> 'terms'), ''),
        status = new_status,
        closed = false,
        approved_by = case when new_status = 'approved' then auth.uid() end,
        approved_at = case when new_status = 'approved' then now() end
      where id = v_id;
      delete from public.po_items where po_id = v_id;
      -- a request dropped from this PO can be ordered again
      if existing.mr_id is not null and existing.mr_id is distinct from v_mr then
        update public.material_requests set status = 'approved'
        where id = existing.mr_id and status = 'ordered'
          and not exists (select 1 from public.purchase_orders p where p.mr_id = existing.mr_id and p.id <> v_id);
      end if;
    end if;
  exception when foreign_key_violation then
    raise exception 'invalid_boq_item' using errcode = 'foreign_key_violation',
      hint = 'The BOQ item isn''t in this project.';
  end;

  for item in select * from jsonb_array_elements(v_items) loop
    i := i + 1;
    insert into public.po_items (org_id, project_id, po_id, sort, material_id, qty, rate)
    values (org, v_project, v_id, i, (item ->> 'material_id')::uuid, (item ->> 'qty')::numeric,
            (item ->> 'rate')::numeric);
  end loop;

  if v_mr is not null then
    update public.material_requests set status = 'ordered' where id = v_mr;
  end if;

  perform public.record_approval(org, 'po', v_id,
    case when new_status = 'approved' then 'saved'
         when existing.id is null then 'submitted' else 'resubmitted' end);
  return jsonb_build_object('id', v_id, 'no', v_no, 'status', new_status);
exception
  when foreign_key_violation then
    if sqlerrm like '%invalid_boq_item%' then raise; end if;
    raise exception 'invalid_material' using errcode = 'foreign_key_violation',
      hint = 'One of the lines uses a material that doesn''t exist.';
  when not_null_violation or check_violation then
    if sqlerrm like '%qty%' or sqlerrm like '%rate%' or sqlerrm like '%gst%' then
      raise exception 'invalid_line' using errcode = 'check_violation',
        hint = 'Every line needs a quantity above 0 and a rate; GST is 0 to 40%.';
    end if;
    raise;
end;
$$;

create or replace function public.decide_po(p_po_id uuid, p_decision text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
begin
  select * into p from public.purchase_orders where id = p_po_id for update;
  if p.id is null or p.org_id is distinct from public.current_org_id() or not public.can_access_project(p.project_id) then
    raise exception 'not_found' using errcode = 'no_data_found', hint = 'This PO no longer exists.';
  end if;
  if not public.has_perm('purchase', 'a') then
    raise exception 'not_allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_decision not in ('approved', 'returned') then
    raise exception 'invalid_decision' using errcode = 'check_violation';
  end if;
  if p_decision = 'returned' and coalesce(btrim(p_note), '') = '' then
    raise exception 'note_required' using errcode = 'check_violation', hint = 'Say what needs to change.';
  end if;
  if p_decision = 'approved' and p.status <> 'pending' then
    raise exception 'invalid_state' using errcode = 'check_violation', hint = 'Only a PO waiting for approval can be approved.';
  end if;
  if p_decision = 'returned' then
    if p.status = 'returned' then
      raise exception 'invalid_state' using errcode = 'check_violation', hint = 'This PO is already sent back.';
    end if;
    if exists (select 1 from public.material_txns t join public.po_items pi on pi.id = t.po_item_id where pi.po_id = p.id) then
      raise exception 'invalid_state' using errcode = 'check_violation',
        hint = 'Material has been received against this PO, so it can''t be sent back. Close it instead.';
    end if;
  end if;
  update public.purchase_orders set
    status = p_decision,
    closed = false,
    approved_by = case when p_decision = 'approved' then auth.uid() end,
    approved_at = case when p_decision = 'approved' then now() end
  where id = p_po_id;
  perform public.record_approval(p.org_id, 'po', p.id, p_decision, p_note);
end;
$$;

-- Closing a PO stops further receipts (short-closed); reopening allows them again.
create or replace function public.set_po_closed(p_po_id uuid, p_closed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.purchase_orders;
begin
  select * into p from public.purchase_orders where id = p_po_id for update;
  if p.id is null or p.org_id is distinct from public.current_org_id() or not public.can_access_project(p.project_id) then
    raise exception 'not_found' using errcode = 'no_data_found', hint = 'This PO no longer exists.';
  end if;
  if not (public.has_perm('purchase', 'e') or public.has_perm('purchase', 'a')) then
    raise exception 'not_allowed' using errcode = 'insufficient_privilege';
  end if;
  if p.status <> 'approved' then
    raise exception 'invalid_state' using errcode = 'check_violation', hint = 'Only an approved PO can be closed.';
  end if;
  update public.purchase_orders set closed = p_closed where id = p_po_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 10. Receiving (GRN): against a PO, or direct without one
-- ---------------------------------------------------------------------
-- p_grn: { project_id, grn_date, po_id?, party_id?, challan_no, vehicle_no, remarks,
--          allow_excess?: bool,
--          items: [{ po_item_id, qty }]                       -- against a PO
--              or [{ material_id, qty, rate, cost_code_id }]  -- direct }
-- Returns { id, no }.
create or replace function public.receive_grn(p_grn jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid := public.current_org_id();
  v_project uuid := (p_grn ->> 'project_id')::uuid;
  v_date date := (p_grn ->> 'grn_date')::date;
  v_po uuid := nullif(p_grn ->> 'po_id', '')::uuid;
  v_party uuid := nullif(p_grn ->> 'party_id', '')::uuid;
  v_items jsonb := coalesce(p_grn -> 'items', '[]'::jsonb);
  allow_excess boolean := coalesce((p_grn ->> 'allow_excess')::boolean, false);
  po public.purchase_orders;
  line public.po_items;
  received numeric;
  v_id uuid;
  v_no text;
  item jsonb;
  qty numeric;
begin
  if org is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  if v_project is null or not public.can_access_project(v_project) or not public.has_perm('material', 'c') then
    raise exception 'not_allowed' using errcode = 'insufficient_privilege';
  end if;
  if v_date is null or v_date > public.org_today(org) then
    raise exception 'invalid_date' using errcode = 'check_violation', hint = 'The receipt date can''t be in the future.';
  end if;
  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'needs_items' using errcode = 'check_violation', hint = 'Enter the quantity received.';
  end if;

  if v_po is not null then
    select * into po from public.purchase_orders where id = v_po for update;
    if po.id is null or po.project_id <> v_project then
      raise exception 'not_found' using errcode = 'no_data_found', hint = 'This PO no longer exists.';
    end if;
    if po.status <> 'approved' or po.closed then
      raise exception 'po_not_open' using errcode = 'check_violation',
        hint = 'Material can only be received against an approved, open PO.';
    end if;
    if v_date < po.po_date then
      raise exception 'invalid_date' using errcode = 'check_violation', hint = 'The receipt can''t be dated before the PO.';
    end if;
    v_party := po.party_id;
  elsif v_party is not null and not exists (select 1 from public.parties where id = v_party and org_id = org) then
    raise exception 'invalid_supplier' using errcode = 'check_violation', hint = 'Pick a supplier from the list.';
  end if;

  v_no := public.next_doc_no(v_project, 'GRN');
  insert into public.grns (org_id, project_id, no, grn_date, po_id, party_id, challan_no, vehicle_no, remarks)
  values (org, v_project, v_no, v_date, v_po, v_party, nullif(btrim(p_grn ->> 'challan_no'), ''),
          nullif(upper(btrim(p_grn ->> 'vehicle_no')), ''), nullif(btrim(p_grn ->> 'remarks'), ''))
  returning id into v_id;

  for item in select * from jsonb_array_elements(v_items) loop
    qty := (item ->> 'qty')::numeric;
    if qty is null or qty <= 0 then
      raise exception 'invalid_line' using errcode = 'check_violation', hint = 'Quantities must be more than 0.';
    end if;
    if v_po is not null then
      select * into line from public.po_items where id = (item ->> 'po_item_id')::uuid and po_id = v_po for update;
      if line.id is null then
        raise exception 'invalid_line' using errcode = 'check_violation', hint = 'A line doesn''t belong to this PO.';
      end if;
      select coalesce(sum(t.qty), 0) into received from public.material_txns t where t.po_item_id = line.id;
      if received + qty > line.qty and not allow_excess then
        raise exception 'over_receipt' using errcode = 'check_violation',
          hint = 'More than the quantity still pending on the PO. Confirm to receive the extra.';
      end if;
      insert into public.material_txns (org_id, project_id, txn_date, kind, material_id, qty, rate, grn_id,
                                        po_item_id, cost_code_id)
      values (org, v_project, v_date, 'in', line.material_id, qty, line.rate, v_id, line.id, po.cost_code_id);
    else
      insert into public.material_txns (org_id, project_id, txn_date, kind, material_id, qty, rate, grn_id,
                                        cost_code_id)
      values (org, v_project, v_date, 'in', (item ->> 'material_id')::uuid, qty,
              coalesce((item ->> 'rate')::numeric, 0), v_id, nullif(item ->> 'cost_code_id', '')::uuid);
    end if;
  end loop;

  return jsonb_build_object('id', v_id, 'no', v_no);
exception
  when foreign_key_violation then
    raise exception 'invalid_material' using errcode = 'foreign_key_violation',
      hint = 'A line uses a material or BOQ item that doesn''t exist in this project.';
end;
$$;

-- ---------------------------------------------------------------------
-- 11. Reports: stock and PO receipts (definer, so Purchase sees stock
--     and the store sees PO progress, each only with their own rights)
-- ---------------------------------------------------------------------
create or replace function public.stock_summary(p_project_id uuid, p_upto date default null)
returns table (
  material_id uuid, name text, category text, unit text, min_stock numeric,
  in_qty numeric, out_qty numeric, balance numeric, avg_rate numeric, value numeric)
language sql
stable
security definer
set search_path = ''
as $$
  with t as (
    select x.material_id,
           sum(x.qty) filter (where x.kind = 'in') as in_qty,
           sum(x.qty) filter (where x.kind = 'out') as out_qty,
           sum(x.qty * x.rate) filter (where x.kind = 'in') as in_value
    from public.material_txns x
    where x.project_id = p_project_id and (p_upto is null or x.txn_date <= p_upto)
    group by x.material_id
  )
  select m.id, m.name, m.category, m.unit, m.min_stock,
         coalesce(t.in_qty, 0), coalesce(t.out_qty, 0),
         coalesce(t.in_qty, 0) - coalesce(t.out_qty, 0),
         case when coalesce(t.in_qty, 0) > 0 then round(t.in_value / t.in_qty, 2) else 0 end,
         case when coalesce(t.in_qty, 0) > 0
              then round((coalesce(t.in_qty, 0) - coalesce(t.out_qty, 0)) * t.in_value / t.in_qty, 2) else 0 end
  from public.materials m
  left join t on t.material_id = m.id
  where m.org_id = public.current_org_id()
    and public.can_access_project(p_project_id)
    and (public.has_perm('material', 'v') or public.has_perm('purchase', 'v'))
    and (t.material_id is not null or (m.is_active and m.min_stock > 0))
  order by m.category, m.name;
$$;

create or replace function public.po_item_received(p_project_id uuid)
returns table (po_item_id uuid, received numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select t.po_item_id, sum(t.qty)
  from public.material_txns t
  where t.project_id = p_project_id and t.po_item_id is not null
    and public.can_access_project(p_project_id)
    and (public.has_perm('material', 'v') or public.has_perm('purchase', 'v'))
  group by t.po_item_id;
$$;

-- ---------------------------------------------------------------------
-- 12. Row Level Security
-- ---------------------------------------------------------------------
alter table public.parties           enable row level security;
alter table public.materials         enable row level security;
alter table public.doc_counters      enable row level security;
alter table public.material_requests enable row level security;
alter table public.mr_items          enable row level security;
alter table public.purchase_orders   enable row level security;
alter table public.po_items          enable row level security;
alter table public.grns              enable row level security;
alter table public.material_txns     enable row level security;

-- Parties: purchase and payments people manage them; labour sees contractors
create policy parties_select on public.parties for select to authenticated
  using (org_id = public.current_org_id()
         and (public.has_perm('purchase', 'v') or public.has_perm('payments', 'v')
              or public.has_perm('material', 'v') or public.has_perm('labour', 'v')));
create policy parties_insert on public.parties for insert to authenticated
  with check (org_id = public.current_org_id() and (public.has_perm('purchase', 'c') or public.has_perm('payments', 'c')));
create policy parties_update on public.parties for update to authenticated
  using (org_id = public.current_org_id() and (public.has_perm('purchase', 'e') or public.has_perm('payments', 'e')))
  with check (org_id = public.current_org_id());
create policy parties_delete on public.parties for delete to authenticated
  using (org_id = public.current_org_id() and (public.has_perm('purchase', 'd') or public.has_perm('payments', 'd')));

-- Material master
create policy materials_select on public.materials for select to authenticated
  using (org_id = public.current_org_id() and (public.has_perm('material', 'v') or public.has_perm('purchase', 'v')));
create policy materials_insert on public.materials for insert to authenticated
  with check (org_id = public.current_org_id() and (public.has_perm('material', 'c') or public.has_perm('purchase', 'c')));
create policy materials_update on public.materials for update to authenticated
  using (org_id = public.current_org_id() and (public.has_perm('material', 'e') or public.has_perm('purchase', 'e')))
  with check (org_id = public.current_org_id());
create policy materials_delete on public.materials for delete to authenticated
  using (org_id = public.current_org_id() and public.has_perm('material', 'd'));

-- Requests and POs: read by material or purchase people; written only by functions
create policy material_requests_select on public.material_requests for select to authenticated
  using (public.can_access_project(project_id) and (public.has_perm('material', 'v') or public.has_perm('purchase', 'v')));
create policy material_requests_delete on public.material_requests for delete to authenticated
  using (public.can_access_project(project_id) and public.has_perm('material', 'd') and status <> 'ordered');
create policy mr_items_select on public.mr_items for select to authenticated
  using (public.can_access_project(project_id) and (public.has_perm('material', 'v') or public.has_perm('purchase', 'v')));

create policy purchase_orders_select on public.purchase_orders for select to authenticated
  using (public.can_access_project(project_id) and (public.has_perm('purchase', 'v') or public.has_perm('material', 'v')));
create policy purchase_orders_delete on public.purchase_orders for delete to authenticated
  using (public.can_access_project(project_id) and public.has_perm('purchase', 'd'));
create policy po_items_select on public.po_items for select to authenticated
  using (public.can_access_project(project_id) and (public.has_perm('purchase', 'v') or public.has_perm('material', 'v')));

create policy grns_select on public.grns for select to authenticated
  using (public.can_access_project(project_id) and (public.has_perm('material', 'v') or public.has_perm('purchase', 'v')));
create policy grns_delete on public.grns for delete to authenticated
  using (public.can_access_project(project_id) and public.has_perm('material', 'd'));

-- Ledger: receipts come only from receive_grn; issues are written directly
create policy material_txns_select on public.material_txns for select to authenticated
  using (public.can_access_project(project_id) and (public.has_perm('material', 'v') or public.has_perm('purchase', 'v')));
create policy material_txns_insert on public.material_txns for insert to authenticated
  with check (org_id = public.current_org_id() and kind = 'out'
              and public.can_access_project(project_id) and public.has_perm('material', 'c'));
create policy material_txns_update on public.material_txns for update to authenticated
  using (kind = 'out' and public.can_access_project(project_id) and public.has_perm('material', 'e'))
  with check (kind = 'out' and org_id = public.current_org_id() and public.can_access_project(project_id));
create policy material_txns_delete on public.material_txns for delete to authenticated
  using (kind = 'out' and public.can_access_project(project_id) and public.has_perm('material', 'd'));

-- An issue can't be dated in the future either
create or replace function public.tg_txn_date_check()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.txn_date > public.org_today(new.org_id) then
    raise exception 'invalid_date' using errcode = 'check_violation', hint = 'The date can''t be in the future.';
  end if;
  return new;
end;
$$;
create trigger txn_date_check before insert or update of txn_date on public.material_txns
  for each row execute function public.tg_txn_date_check();

-- ---------------------------------------------------------------------
-- 13. Privileges
-- ---------------------------------------------------------------------
revoke all on public.parties, public.materials, public.doc_counters, public.material_requests, public.mr_items,
              public.purchase_orders, public.po_items, public.grns, public.material_txns
  from anon;
revoke all on public.doc_counters from authenticated;
revoke insert, update on public.material_requests, public.purchase_orders from authenticated;
revoke insert, update, delete on public.mr_items, public.po_items from authenticated;
revoke insert, update on public.grns from authenticated;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.next_doc_no(uuid, text)', 'public.tg_txn_date_check()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', fn);
  end loop;
  foreach fn in array array[
    'public.save_mr(jsonb)', 'public.decide_mr(uuid, text, text)',
    'public.save_po(jsonb)', 'public.decide_po(uuid, text, text)', 'public.set_po_closed(uuid, boolean)',
    'public.receive_grn(jsonb)', 'public.stock_summary(uuid, date)', 'public.po_item_received(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end;
$$;

commit;
