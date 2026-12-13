-- =====================================================================
-- DPR 360 · Phase 6 · Masters
-- One place for the organisation's master data, and every entry screen
-- picks from it instead of typing names:
--   Projects (each project is one site)   -> projects (existing)
--   Vendors (suppliers and contractors)   -> parties (existing)
--   Materials                             -> materials (existing)
--   Customers                             -> customers (new)
--   Employees (staff)                     -> employees (new)
--   Expense heads (and income heads)      -> expense_heads (new)
--
-- Name columns that used to be typed (project client, site engineer,
-- project manager, DPR "prepared by", worker contractor, material
-- "issued to", cash book category) now hang off an id that points to a
-- master. The old text column stays as a label that the database fills
-- from the master, so nothing can be typed into it any more and old
-- screens and reports keep reading it. Existing typed values are moved
-- into the masters and linked before the rule switches on.
--
-- Payments go either to a vendor or to an expense head, never to a
-- typed name.
--
-- Builds on phases 1 to 5. Same rules: every row has org_id, RLS on
-- everything, writes that need checks go through SECURITY DEFINER code.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 0. A Masters module in the permission matrix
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
    'audit',     'v',
    'settings',  've'
  );
$$;

-- ---------------------------------------------------------------------
-- 1. New master tables
-- ---------------------------------------------------------------------
create table public.customers (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org_id() references public.organizations (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 2 and 160),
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
create unique index customers_org_name_uniq on public.customers (org_id, lower(btrim(name)));

create table public.employees (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org_id() references public.organizations (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 2 and 120),
  code        text check (code is null or char_length(btrim(code)) between 1 and 30),
  designation text check (designation is null or char_length(designation) <= 60),
  phone       text check (phone is null or char_length(phone) <= 20),
  email       text check (email is null or char_length(email) <= 120),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  unique (id, org_id)
);
create unique index employees_org_name_uniq on public.employees (org_id, lower(btrim(name)));
create unique index employees_org_code_uniq on public.employees (org_id, lower(btrim(code))) where code is not null;
comment on table public.employees is 'Staff of the organisation (engineers, managers, store keepers...). Daily-wage labour stays in workers.';

create table public.expense_heads (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null default public.current_org_id() references public.organizations (id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 2 and 60),
  kind        text not null default 'expense' check (kind in ('expense', 'income')),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  unique (id, org_id)
);
create unique index expense_heads_org_name_uniq on public.expense_heads (org_id, kind, lower(btrim(name)));
comment on column public.expense_heads.kind is 'expense: money out of the cash book and direct payments. income: money into the cash book.';

create trigger stamp_row before insert or update on public.customers     for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert or update on public.employees     for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert or update on public.expense_heads for each row execute function public.tg_stamp_row();
create trigger audit after insert or update or delete on public.customers     for each row execute function public.tg_audit();
create trigger audit after insert or update or delete on public.employees     for each row execute function public.tg_audit();
create trigger audit after insert or update or delete on public.expense_heads for each row execute function public.tg_audit();

-- Default heads for a new organisation (same list the cash book used to offer).
create or replace function public.seed_expense_heads(p_org_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.expense_heads (org_id, name, kind)
  select p_org_id, d.name, d.kind
  from (values
    ('Cash from office', 'income'), ('Bank withdrawal', 'income'), ('Client receipt', 'income'),
    ('Refund', 'income'), ('Other receipt', 'income'),
    ('Labour wages', 'expense'), ('Labour advance', 'expense'), ('Material purchase', 'expense'),
    ('Transport', 'expense'), ('Fuel', 'expense'), ('Machinery hire', 'expense'),
    ('Site expenses', 'expense'), ('Food & refreshments', 'expense'), ('Office & stationery', 'expense'),
    ('Repairs', 'expense'), ('Deposit to bank', 'expense'), ('Other expense', 'expense')
  ) as d(name, kind)
  where not exists (
    select 1 from public.expense_heads h
    where h.org_id = p_org_id and h.kind = d.kind and lower(btrim(h.name)) = lower(d.name));
end;
$$;

create or replace function public.tg_seed_org_masters()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.seed_expense_heads(new.org_id);
  return new;
end;
$$;
create trigger seed_masters after insert on public.org_settings
  for each row execute function public.tg_seed_org_masters();

-- ---------------------------------------------------------------------
-- 2. Id columns that point to masters
-- ---------------------------------------------------------------------
alter table public.projects
  add column customer_id uuid,
  add column engineer_id uuid,
  add column pm_id uuid,
  add constraint projects_customer_fk foreign key (customer_id, org_id)
    references public.customers (id, org_id) on delete restrict,
  add constraint projects_engineer_fk foreign key (engineer_id, org_id)
    references public.employees (id, org_id) on delete restrict,
  add constraint projects_pm_fk foreign key (pm_id, org_id)
    references public.employees (id, org_id) on delete restrict;

alter table public.workers
  add column contractor_id uuid,
  add constraint workers_contractor_fk foreign key (contractor_id, org_id)
    references public.parties (id, org_id) on delete restrict;

alter table public.dprs
  add column prepared_by_id uuid,
  add constraint dprs_prepared_by_fk foreign key (prepared_by_id, org_id)
    references public.employees (id, org_id) on delete restrict;

alter table public.material_txns
  add column issued_to_employee_id uuid,
  add column issued_to_party_id uuid,
  add constraint material_txns_issued_employee_fk foreign key (issued_to_employee_id, org_id)
    references public.employees (id, org_id) on delete restrict,
  add constraint material_txns_issued_party_fk foreign key (issued_to_party_id, org_id)
    references public.parties (id, org_id) on delete restrict,
  add constraint issued_to_one check (issued_to_employee_id is null or issued_to_party_id is null),
  add constraint issued_to_only_on_issue check (
    kind = 'out' or (issued_to_employee_id is null and issued_to_party_id is null));

alter table public.cash_entries
  add column head_id uuid,
  add constraint cash_entries_head_fk foreign key (head_id, org_id)
    references public.expense_heads (id, org_id) on delete restrict;

alter table public.payments
  alter column party_id drop not null,
  add column head_id uuid,
  add column cost_code_id uuid,
  add constraint payments_head_fk foreign key (head_id, org_id)
    references public.expense_heads (id, org_id) on delete restrict,
  add constraint payments_cost_code_fk foreign key (cost_code_id, project_id)
    references public.cost_codes (id, project_id) on delete set null (cost_code_id),
  add constraint payee_is_one_master check ((party_id is null) <> (head_id is null)),
  add constraint bill_only_for_vendor check (bill_id is null or party_id is not null);
create index payments_head_idx on public.payments (head_id) where head_id is not null;

-- ---------------------------------------------------------------------
-- 3. Move typed names into the masters and link them
-- ---------------------------------------------------------------------

-- Customers from project "client"
insert into public.customers (org_id, name)
select distinct on (p.org_id, lower(btrim(p.client))) p.org_id, left(btrim(p.client), 160)
from public.projects p
where char_length(btrim(coalesce(p.client, ''))) >= 2
  and not exists (select 1 from public.customers c
                  where c.org_id = p.org_id and lower(btrim(c.name)) = lower(left(btrim(p.client), 160)));
update public.projects p set customer_id = c.id
from public.customers c
where p.customer_id is null and c.org_id = p.org_id and lower(btrim(c.name)) = lower(left(btrim(p.client), 160));

-- Employees from engineer / PM names, DPR "prepared by", and "issued to"
-- names that are not already a vendor
insert into public.employees (org_id, name)
select distinct on (x.org_id, lower(x.name)) x.org_id, x.name
from (
  select org_id, left(btrim(engineer_name), 120) as name from public.projects
  union all select org_id, left(btrim(pm_name), 120) from public.projects
  union all select org_id, left(btrim(prepared_by), 120) from public.dprs
  union all
  select t.org_id, left(btrim(t.issued_to), 120) from public.material_txns t
  where t.kind = 'out'
    and not exists (select 1 from public.parties pa
                    where pa.org_id = t.org_id and lower(btrim(pa.name)) = lower(btrim(t.issued_to)))
) x
where char_length(coalesce(x.name, '')) >= 2
  and not exists (select 1 from public.employees e where e.org_id = x.org_id and lower(btrim(e.name)) = lower(x.name));

update public.projects p set engineer_id = e.id
from public.employees e
where p.engineer_id is null and e.org_id = p.org_id and lower(btrim(e.name)) = lower(left(btrim(p.engineer_name), 120));
update public.projects p set pm_id = e.id
from public.employees e
where p.pm_id is null and e.org_id = p.org_id and lower(btrim(e.name)) = lower(left(btrim(p.pm_name), 120));
update public.dprs d set prepared_by_id = e.id
from public.employees e
where d.prepared_by_id is null and e.org_id = d.org_id and lower(btrim(e.name)) = lower(left(btrim(d.prepared_by), 120));
update public.material_txns t set issued_to_party_id = pa.id
from public.parties pa
where t.kind = 'out' and t.issued_to_party_id is null
  and pa.org_id = t.org_id and lower(btrim(pa.name)) = lower(btrim(t.issued_to));
update public.material_txns t set issued_to_employee_id = e.id
from public.employees e
where t.kind = 'out' and t.issued_to_party_id is null and t.issued_to_employee_id is null
  and e.org_id = t.org_id and lower(btrim(e.name)) = lower(left(btrim(t.issued_to), 120));

-- Contractors (vendors) from worker "contractor"
update public.parties pa set kind = 'both'
where pa.kind = 'supplier'
  and exists (select 1 from public.workers w
              where w.org_id = pa.org_id and lower(btrim(w.contractor_name)) = lower(btrim(pa.name)));
insert into public.parties (org_id, name, kind)
select distinct on (w.org_id, lower(btrim(w.contractor_name))) w.org_id, left(btrim(w.contractor_name), 160), 'contractor'
from public.workers w
where char_length(btrim(coalesce(w.contractor_name, ''))) >= 2
  and not exists (select 1 from public.parties pa
                  where pa.org_id = w.org_id and lower(btrim(pa.name)) = lower(left(btrim(w.contractor_name), 160)));
update public.workers w set contractor_id = pa.id
from public.parties pa
where w.contractor_id is null and pa.org_id = w.org_id and lower(btrim(pa.name)) = lower(left(btrim(w.contractor_name), 160));

-- Expense / income heads from cash book categories, then the defaults
insert into public.expense_heads (org_id, name, kind)
select distinct on (e.org_id, e.kind, lower(btrim(e.category)))
       e.org_id, left(btrim(e.category), 60), case e.kind when 'in' then 'income' else 'expense' end
from public.cash_entries e
where e.payment_id is null
  and not exists (select 1 from public.expense_heads h
                  where h.org_id = e.org_id and h.kind = case e.kind when 'in' then 'income' else 'expense' end
                    and lower(btrim(h.name)) = lower(left(btrim(e.category), 60)));
do $$
begin
  perform public.seed_expense_heads(o.id) from public.organizations o;
end;
$$;
update public.cash_entries e set head_id = h.id
from public.expense_heads h
where e.payment_id is null and e.head_id is null
  and h.org_id = e.org_id and h.kind = case e.kind when 'in' then 'income' else 'expense' end
  and lower(btrim(h.name)) = lower(left(btrim(e.category), 60));

alter table public.cash_entries
  add constraint cash_head_required check (payment_id is not null or head_id is not null);

-- ---------------------------------------------------------------------
-- 4. Name labels are filled from the masters, never typed
-- ---------------------------------------------------------------------
create or replace function public.tg_project_master_names()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.client := (select name from public.customers where id = new.customer_id);
  new.engineer_name := (select name from public.employees where id = new.engineer_id);
  new.pm_name := (select name from public.employees where id = new.pm_id);
  return new;
end;
$$;
create trigger master_names before insert or update on public.projects
  for each row execute function public.tg_project_master_names();

create or replace function public.tg_worker_master_names()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  k text;
begin
  if new.contractor_id is not null then
    select kind into k from public.parties where id = new.contractor_id;
    if k not in ('contractor', 'both') then
      raise exception 'invalid_contractor' using errcode = 'check_violation',
        hint = 'Pick a vendor marked as a contractor.';
    end if;
  end if;
  new.contractor_name := (select name from public.parties where id = new.contractor_id);
  return new;
end;
$$;
create trigger master_names before insert or update on public.workers
  for each row execute function public.tg_worker_master_names();

create or replace function public.tg_dpr_master_names()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.prepared_by := (select name from public.employees where id = new.prepared_by_id);
  return new;
end;
$$;
create trigger master_names before insert or update on public.dprs
  for each row execute function public.tg_dpr_master_names();

create or replace function public.tg_issue_master_names()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.issued_to := coalesce(
    (select name from public.employees where id = new.issued_to_employee_id),
    (select name from public.parties where id = new.issued_to_party_id));
  return new;
end;
$$;
create trigger master_names before insert or update on public.material_txns
  for each row execute function public.tg_issue_master_names();

-- Cash rows: the category is the head's name. Money in takes an income
-- head, money out an expense head. Rows posted from a payment keep the
-- label the payment gives them.
create or replace function public.tg_cash_master_names()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  h public.expense_heads;
begin
  if new.payment_id is not null then
    return new;
  end if;
  select * into h from public.expense_heads where id = new.head_id;
  if h.id is null then
    raise exception 'invalid_head' using errcode = 'check_violation', hint = 'Pick a head from the list.';
  end if;
  if h.kind <> (case new.kind when 'in' then 'income' else 'expense' end) then
    raise exception 'invalid_head' using errcode = 'check_violation',
      hint = (case new.kind when 'in' then 'Money in needs an income head.' else 'Money out needs an expense head.' end);
  end if;
  new.category := h.name;
  return new;
end;
$$;
create trigger master_names before insert or update on public.cash_entries
  for each row execute function public.tg_cash_master_names();

-- Renaming a master renames its label everywhere it is current.
-- DPRs and stock issues keep the name they were saved with until edited.
create or replace function public.tg_master_renamed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.name is not distinct from old.name then
    return new;
  end if;
  if tg_table_name = 'customers' then
    update public.projects set client = new.name where customer_id = new.id;
  elsif tg_table_name = 'employees' then
    update public.projects set engineer_name = new.name where engineer_id = new.id;
    update public.projects set pm_name = new.name where pm_id = new.id;
  elsif tg_table_name = 'parties' then
    update public.workers set contractor_name = new.name where contractor_id = new.id;
  elsif tg_table_name = 'expense_heads' then
    update public.cash_entries set category = new.name where head_id = new.id and payment_id is null;
  end if;
  return new;
end;
$$;
create trigger master_renamed after update of name on public.customers
  for each row execute function public.tg_master_renamed();
create trigger master_renamed after update of name on public.employees
  for each row execute function public.tg_master_renamed();
create trigger master_renamed after update of name on public.parties
  for each row execute function public.tg_master_renamed();
create trigger master_renamed after update of name on public.expense_heads
  for each row execute function public.tg_master_renamed();

-- Bring the labels of moved rows in line with their master's spelling.
update public.projects p set customer_id = p.customer_id
where p.client is distinct from (select name from public.customers where id = p.customer_id)
   or p.engineer_name is distinct from (select name from public.employees where id = p.engineer_id)
   or p.pm_name is distinct from (select name from public.employees where id = p.pm_id);
update public.workers w set contractor_id = w.contractor_id
where w.contractor_name is distinct from (select name from public.parties where id = w.contractor_id);
update public.dprs d set prepared_by_id = d.prepared_by_id
where d.prepared_by is distinct from (select name from public.employees where id = d.prepared_by_id);
update public.material_txns t set issued_to_employee_id = t.issued_to_employee_id
where t.issued_to is distinct from coalesce((select name from public.employees where id = t.issued_to_employee_id),
                                            (select name from public.parties where id = t.issued_to_party_id));
update public.cash_entries e set head_id = e.head_id
where e.payment_id is null and e.category is distinct from (select name from public.expense_heads where id = e.head_id);

-- A head's type can't change once it is used (it would flip money in/out).
create or replace function public.tg_guard_head_kind()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind <> old.kind and (exists (select 1 from public.cash_entries where head_id = old.id)
                               or exists (select 1 from public.payments where head_id = old.id)) then
    raise exception 'head_in_use' using errcode = 'check_violation',
      hint = 'This head is already used, so it can''t switch between expense and income.';
  end if;
  return new;
end;
$$;
create trigger guard_head_kind before update of kind on public.expense_heads
  for each row execute function public.tg_guard_head_kind();

-- ---------------------------------------------------------------------
-- 5. Payments: to a vendor or to an expense head
-- ---------------------------------------------------------------------
create or replace function public.post_payment_to_cash(p public.payments)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.cash_entries where payment_id = p.id;
  if p.status = 'approved' and p.post_to_cash then
    insert into public.cash_entries (org_id, project_id, entry_date, kind, amount, mode, category, ref,
                                     narration, party_id, head_id, cost_code_id, payment_id)
    values (p.org_id, p.project_id, p.pay_date, 'out', p.amount, p.mode,
            case when p.party_id is not null then 'Payment to party'
                 else left('Payment · ' || (select name from public.expense_heads where id = p.head_id), 60) end,
            p.ref,
            p.no || ' · ' || coalesce((select name from public.parties where id = p.party_id),
                                      (select name from public.expense_heads where id = p.head_id))
              || coalesce(' · bill ' || (select bill_no from public.bills where id = p.bill_id), ''),
            p.party_id, p.head_id, p.cost_code_id, p.id);
  end if;
end;
$$;

-- p_pay: { id?, project_id, pay_date, party_id? | head_id?, bill_id?, cost_code_id?,
--          amount, mode, ref, remarks, post_to_cash }. Returns { id, no, status }.
create or replace function public.save_payment(p_pay jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid := public.current_org_id();
  v_id uuid := nullif(p_pay ->> 'id', '')::uuid;
  v_project uuid := (p_pay ->> 'project_id')::uuid;
  v_date date := (p_pay ->> 'pay_date')::date;
  v_party uuid := nullif(p_pay ->> 'party_id', '')::uuid;
  v_head uuid := nullif(p_pay ->> 'head_id', '')::uuid;
  v_cost_code uuid := nullif(p_pay ->> 'cost_code_id', '')::uuid;
  v_bill uuid := nullif(p_pay ->> 'bill_id', '')::uuid;
  v_amount numeric := (p_pay ->> 'amount')::numeric;
  v_mode text := coalesce(nullif(p_pay ->> 'mode', ''), 'bank');
  existing public.payments;
  b public.bills;
  already numeric;
  new_status text;
  v_no text;
  saved public.payments;
begin
  if org is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;
  if v_project is null or not public.can_access_project(v_project) then
    raise exception 'not_allowed' using errcode = 'insufficient_privilege', hint = 'You have no access to this project.';
  end if;
  if v_date is null or v_date > public.org_today(org) then
    raise exception 'invalid_date' using errcode = 'check_violation', hint = 'The payment date can''t be in the future.';
  end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'invalid_amount' using errcode = 'check_violation', hint = 'Enter an amount above 0.';
  end if;
  -- paid to exactly one master: a vendor, or an expense head
  if (v_party is null) = (v_head is null) then
    raise exception 'invalid_payee' using errcode = 'check_violation',
      hint = 'Pay either a vendor or an expense head from Masters.';
  end if;
  if v_party is not null and not exists (select 1 from public.parties p where p.id = v_party and p.org_id = org) then
    raise exception 'invalid_party' using errcode = 'check_violation', hint = 'Pick a vendor from the list.';
  end if;
  if v_head is not null and not exists (
       select 1 from public.expense_heads h where h.id = v_head and h.org_id = org and h.kind = 'expense') then
    raise exception 'invalid_head' using errcode = 'check_violation', hint = 'Pick an expense head from the list.';
  end if;
  if v_head is not null and v_bill is not null then
    raise exception 'invalid_bill' using errcode = 'check_violation', hint = 'Only a vendor payment can be against a bill.';
  end if;
  if v_cost_code is not null and not exists (
       select 1 from public.cost_codes c where c.id = v_cost_code and c.project_id = v_project) then
    raise exception 'invalid_boq_item' using errcode = 'check_violation', hint = 'Pick a BOQ item of this project.';
  end if;

  if v_id is null then
    if not public.has_perm('payments', 'c') then
      raise exception 'not_allowed' using errcode = 'insufficient_privilege';
    end if;
  else
    select * into existing from public.payments where id = v_id for update;
    if existing.id is null or existing.org_id <> org or existing.project_id <> v_project then
      raise exception 'not_found' using errcode = 'no_data_found', hint = 'This payment no longer exists.';
    end if;
    if not (public.has_perm('payments', 'a')
            or (existing.status <> 'approved'
                and (public.has_perm('payments', 'e')
                     or (existing.created_by = auth.uid() and public.has_perm('payments', 'c'))))) then
      raise exception 'locked' using errcode = 'insufficient_privilege', hint = 'This payment is approved and locked.';
    end if;
  end if;

  -- against a bill: same project and party, and not more than is still due
  if v_bill is not null then
    select * into b from public.bills where id = v_bill for update;
    if b.id is null or b.project_id <> v_project or b.party_id <> v_party then
      raise exception 'invalid_bill' using errcode = 'check_violation',
        hint = 'The bill must belong to this project and party.';
    end if;
    select coalesce(sum(amount), 0) into already from public.payments
    where bill_id = v_bill and status <> 'returned' and id is distinct from v_id;
    if already + v_amount > b.gross_amount - b.deductions then
      raise exception 'over_payment' using errcode = 'check_violation',
        hint = format('Only %s is still due on this bill.', b.gross_amount - b.deductions - already);
    end if;
  end if;

  new_status := case
    when coalesce((select approve_payment from public.org_settings where org_id = org), true)
         and not public.has_perm('payments', 'a') then 'pending'
    else 'approved' end;

  if v_id is null then
    v_no := public.next_doc_no(v_project, 'PAY');
    insert into public.payments (org_id, project_id, no, pay_date, party_id, head_id, cost_code_id, bill_id, amount,
                                 mode, ref, remarks, post_to_cash, status, approved_by, approved_at)
    values (org, v_project, v_no, v_date, v_party, v_head, v_cost_code, v_bill, v_amount, v_mode,
            nullif(btrim(p_pay ->> 'ref'), ''), nullif(btrim(p_pay ->> 'remarks'), ''),
            coalesce((p_pay ->> 'post_to_cash')::boolean, false), new_status,
            case when new_status = 'approved' then auth.uid() end,
            case when new_status = 'approved' then now() end)
    returning * into saved;
  else
    update public.payments set
      pay_date = v_date,
      party_id = v_party,
      head_id = v_head,
      cost_code_id = v_cost_code,
      bill_id = v_bill,
      amount = v_amount,
      mode = v_mode,
      ref = nullif(btrim(p_pay ->> 'ref'), ''),
      remarks = nullif(btrim(p_pay ->> 'remarks'), ''),
      post_to_cash = coalesce((p_pay ->> 'post_to_cash')::boolean, false),
      status = new_status,
      approved_by = case when new_status = 'approved' then auth.uid() end,
      approved_at = case when new_status = 'approved' then now() end
    where id = v_id
    returning * into saved;
  end if;

  perform public.post_payment_to_cash(saved);
  perform public.record_approval(org, 'payment', saved.id,
    case when new_status = 'approved' then 'saved'
         when existing.id is null then 'submitted' else 'resubmitted' end);
  return jsonb_build_object('id', saved.id, 'no', saved.no, 'status', new_status);
exception
  when check_violation then
    if sqlerrm like '%mode%' then
      raise exception 'invalid_mode' using errcode = 'check_violation', hint = 'Pick cash, bank, UPI or cheque.';
    end if;
    raise;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Budget: direct payments to expense heads count as spent
-- ---------------------------------------------------------------------
create or replace function public.budget_summary(p_project_id uuid)
returns table (
  cost_code_id uuid, code text, name text, unit text, qty numeric, rate numeric, budget numeric, sort integer,
  committed numeric, billed numeric, cash numeric, actual numeric, balance numeric)
language sql
stable
security definer
set search_path = ''
as $$
  with ok as (
    select public.can_access_project(p_project_id) and public.has_perm('budget', 'v') as yes
  ),
  po_tot as (
    select po.id, po.cost_code_id,
           round(sum(pi.qty * pi.rate) * (1 + po.gst_pct / 100), 2) as total
    from public.purchase_orders po
    join public.po_items pi on pi.po_id = po.id
    where po.project_id = p_project_id and po.status = 'approved' and not po.closed
    group by po.id
  ),
  po_open as (
    select t.cost_code_id,
           sum(greatest(t.total - coalesce((select sum(b.gross_amount) from public.bills b where b.po_id = t.id), 0), 0)) as committed
    from po_tot t
    group by t.cost_code_id
  ),
  billed as (
    select b.cost_code_id, sum(b.gross_amount) as billed
    from public.bills b where b.project_id = p_project_id group by b.cost_code_id
  ),
  cash as (
    select x.cost_code_id, sum(x.amount) as cash
    from (
      select e.cost_code_id, e.amount
      from public.cash_entries e
      where e.project_id = p_project_id and e.kind = 'out' and e.payment_id is null
      union all
      -- approved payments straight to an expense head (no bill behind them)
      select py.cost_code_id, py.amount
      from public.payments py
      where py.project_id = p_project_id and py.status = 'approved' and py.head_id is not null
    ) x
    group by x.cost_code_id
  ),
  items as (
    select c.id, c.code, c.name, c.unit, c.qty, c.rate, coalesce(c.budget, round(c.qty * c.rate, 2)) as budget, c.sort
    from public.cost_codes c
    where c.project_id = p_project_id and c.org_id = public.current_org_id()
    union all
    select null, null, 'Not linked to a BOQ item', null, null, null, 0, 2147483647
  )
  select i.id, i.code, i.name, i.unit, i.qty, i.rate, i.budget, i.sort,
         coalesce(po_open.committed, 0), coalesce(billed.billed, 0), coalesce(cash.cash, 0),
         coalesce(billed.billed, 0) + coalesce(cash.cash, 0),
         i.budget - coalesce(po_open.committed, 0) - coalesce(billed.billed, 0) - coalesce(cash.cash, 0)
  from items i
  left join po_open on po_open.cost_code_id is not distinct from i.id
  left join billed on billed.cost_code_id is not distinct from i.id
  left join cash on cash.cost_code_id is not distinct from i.id
  where (select yes from ok)
    and (i.id is not null or po_open.committed > 0 or billed.billed > 0 or cash.cash > 0)
  order by i.sort, i.code;
$$;

-- ---------------------------------------------------------------------
-- 7. DPRs: "prepared by" is an employee from Masters
-- p_dpr: { id?, project_id, report_date, weather, prepared_by_id, hindrance,
--          plan_tomorrow, safety, visitors,
--          items: [{ cost_code_id, location, qty, labour_nos, remarks }] }
-- ---------------------------------------------------------------------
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
  v_prepared uuid := nullif(p_dpr ->> 'prepared_by_id', '')::uuid;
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
  if v_prepared is not null and not exists (
       select 1 from public.employees e where e.id = v_prepared and e.org_id = org) then
    raise exception 'invalid_employee' using errcode = 'check_violation', hint = 'Pick who prepared the DPR from the employee list.';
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
      insert into public.dprs (org_id, project_id, report_date, weather, prepared_by_id, hindrance, plan_tomorrow,
                               safety, visitors, status, approved_by, approved_at)
      values (org, v_project, v_date, coalesce(nullif(p_dpr ->> 'weather', ''), 'Sunny'),
              v_prepared, nullif(btrim(p_dpr ->> 'hindrance'), ''),
              nullif(btrim(p_dpr ->> 'plan_tomorrow'), ''), nullif(btrim(p_dpr ->> 'safety'), ''),
              nullif(btrim(p_dpr ->> 'visitors'), ''), new_status,
              case when new_status = 'approved' then auth.uid() end,
              case when new_status = 'approved' then now() end)
      returning id into v_id;
    else
      update public.dprs set
        report_date = v_date,
        weather = coalesce(nullif(p_dpr ->> 'weather', ''), 'Sunny'),
        prepared_by_id = v_prepared,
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

-- ---------------------------------------------------------------------
-- 8. Row Level Security for masters
--    Everyone in the organisation can read master lists (every entry
--    screen picks from them). Only Masters create / edit / delete can
--    change them. Projects keep their own Projects rights.
-- ---------------------------------------------------------------------
alter table public.customers     enable row level security;
alter table public.employees     enable row level security;
alter table public.expense_heads enable row level security;

drop policy parties_select on public.parties;
drop policy parties_insert on public.parties;
drop policy parties_update on public.parties;
drop policy parties_delete on public.parties;
drop policy materials_select on public.materials;
drop policy materials_insert on public.materials;
drop policy materials_update on public.materials;
drop policy materials_delete on public.materials;

do $$
declare
  t text;
begin
  foreach t in array array['customers', 'employees', 'expense_heads', 'parties', 'materials'] loop
    execute format(
      'create policy %1$s_select on public.%1$I for select to authenticated
         using (org_id = public.current_org_id())', t);
    execute format(
      'create policy %1$s_insert on public.%1$I for insert to authenticated
         with check (org_id = public.current_org_id() and public.has_perm(''masters'', ''c''))', t);
    execute format(
      'create policy %1$s_update on public.%1$I for update to authenticated
         using (org_id = public.current_org_id() and public.has_perm(''masters'', ''e''))
         with check (org_id = public.current_org_id())', t);
    execute format(
      'create policy %1$s_delete on public.%1$I for delete to authenticated
         using (org_id = public.current_org_id() and public.has_perm(''masters'', ''d''))', t);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- 9. Roles: the Masters right
--    Default roles get it as below. Existing roles get Masters view, and
--    create / edit / delete where they could already manage suppliers or
--    materials, so nobody loses what they could do before.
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
      '{"dashboard":"v","dpr":"va","labour":"v","material":"va","purchase":"va","budget":"vce","cash":"v","payments":"va","projects":"vce","masters":"vce","reports":"v","audit":"v"}'),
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

update public.roles r
set permissions = r.permissions || jsonb_build_object('masters', m.acts)
from (
  select x.id,
         concat(
           'v',
           case when position('c' in x.old) > 0 then 'c' end,
           case when position('e' in x.old) > 0 then 'e' end,
           case when position('d' in x.old) > 0 then 'd' end) as acts
  from (
    select id,
           coalesce(permissions ->> 'purchase', '') || coalesce(permissions ->> 'payments', '')
             || coalesce(permissions ->> 'material', '') as old,
           permissions
    from public.roles
    where not is_locked and not (permissions ? 'masters')
  ) x
  where x.permissions ?| array['purchase', 'payments', 'material', 'projects', 'cash', 'dpr', 'labour', 'budget']
) m
where r.id = m.id;

-- ---------------------------------------------------------------------
-- 10. Privileges
-- ---------------------------------------------------------------------
revoke all on public.customers, public.employees, public.expense_heads from anon;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.seed_expense_heads(uuid)', 'public.tg_seed_org_masters()',
    'public.tg_project_master_names()', 'public.tg_worker_master_names()', 'public.tg_dpr_master_names()',
    'public.tg_issue_master_names()', 'public.tg_cash_master_names()', 'public.tg_master_renamed()',
    'public.tg_guard_head_kind()', 'public.post_payment_to_cash(public.payments)',
    'public.seed_default_roles(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', fn);
  end loop;
  foreach fn in array array[
    'public.save_payment(jsonb)', 'public.save_dpr(jsonb)', 'public.budget_summary(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end;
$$;

commit;
