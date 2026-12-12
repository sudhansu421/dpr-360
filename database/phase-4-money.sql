-- =====================================================================
-- DPR 360 · Phase 4 · Money
-- Cash book, bills (supplier invoices and contractor RA bills), payments
-- with approval, party dues, and BOQ budget vs committed vs actual.
--
-- Builds on phases 1, 2 and 3. Same rules: every row has org_id, RLS on
-- everything. Payments carry numbers and approvals, so they are written
-- only through SECURITY DEFINER functions that check the caller's rights.
-- Balances (cash in hand, party dues, budget used) are never stored:
-- they are sums over the ledgers, so they never drift.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. Payment numbers (PAY-001) share the per-project counter
-- ---------------------------------------------------------------------
alter table public.doc_counters drop constraint doc_counters_kind_check;
alter table public.doc_counters add constraint doc_counters_kind_check
  check (kind in ('MR', 'PO', 'GRN', 'PAY'));

-- ---------------------------------------------------------------------
-- 2. Bills: supplier invoices and contractor running-account (RA) bills
-- ---------------------------------------------------------------------
create table public.bills (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org_id(),
  project_id   uuid not null,
  party_id     uuid not null,
  kind         text not null default 'invoice' check (kind in ('invoice', 'ra_bill', 'other')),
  bill_no      text not null check (char_length(btrim(bill_no)) between 1 and 60),
  bill_date    date not null,
  due_date     date,
  gross_amount numeric(16, 2) not null check (gross_amount > 0 and gross_amount < 1e13),
  gst_amount   numeric(16, 2) not null default 0 check (gst_amount >= 0),
  deductions   numeric(16, 2) not null default 0 check (deductions >= 0),
  po_id        uuid,
  cost_code_id uuid,
  description  text check (description is null or char_length(description) <= 1000),
  created_at   timestamptz not null default now(),
  created_by   uuid,
  updated_at   timestamptz not null default now(),
  updated_by   uuid,
  unique (id, project_id),
  foreign key (project_id, org_id) references public.projects (id, org_id) on delete cascade,
  foreign key (party_id, org_id) references public.parties (id, org_id) on delete restrict,
  foreign key (po_id, project_id) references public.purchase_orders (id, project_id) on delete restrict,
  foreign key (cost_code_id, project_id) references public.cost_codes (id, project_id) on delete set null (cost_code_id),
  constraint gst_within_gross check (gst_amount <= gross_amount),
  constraint deductions_within_gross check (deductions <= gross_amount),
  constraint due_after_bill check (due_date is null or due_date >= bill_date)
);
create unique index bills_party_no_uniq on public.bills (project_id, party_id, lower(btrim(bill_no)));
create index bills_project_idx on public.bills (project_id, bill_date desc);
create index bills_party_idx on public.bills (party_id);
create index bills_po_idx on public.bills (po_id) where po_id is not null;
comment on column public.bills.gross_amount is 'Bill value including GST.';
comment on column public.bills.deductions is 'TDS, retention, advance recovery etc. Payable = gross - deductions.';

-- ---------------------------------------------------------------------
-- 3. Payments to parties, optionally against one bill
-- ---------------------------------------------------------------------
create table public.payments (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null,
  project_id   uuid not null,
  no           text not null,
  pay_date     date not null,
  party_id     uuid not null,
  bill_id      uuid,
  amount       numeric(16, 2) not null check (amount > 0 and amount < 1e13),
  mode         text not null check (mode in ('cash', 'bank', 'upi', 'cheque')),
  ref          text check (ref is null or char_length(ref) <= 60),
  remarks      text check (remarks is null or char_length(remarks) <= 500),
  post_to_cash boolean not null default false,
  status       text not null default 'pending' check (status in ('pending', 'approved', 'returned')),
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
  foreign key (bill_id, project_id) references public.bills (id, project_id) on delete restrict
);
create index payments_project_idx on public.payments (project_id, pay_date desc);
create index payments_party_idx on public.payments (party_id);
create index payments_bill_idx on public.payments (bill_id) where bill_id is not null;
create index payments_pending_idx on public.payments (org_id) where status = 'pending';

-- ---------------------------------------------------------------------
-- 4. Cash book: money in and out of the site, by mode
-- ---------------------------------------------------------------------
create table public.cash_entries (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null default public.current_org_id(),
  project_id   uuid not null,
  entry_date   date not null,
  kind         text not null check (kind in ('in', 'out')),
  amount       numeric(16, 2) not null check (amount > 0 and amount < 1e13),
  mode         text not null default 'cash' check (mode in ('cash', 'bank', 'upi', 'cheque')),
  category     text not null check (char_length(btrim(category)) between 2 and 60),
  ref          text check (ref is null or char_length(ref) <= 60),
  narration    text check (narration is null or char_length(narration) <= 500),
  cost_code_id uuid,
  worker_id    uuid,
  party_id     uuid,
  payment_id   uuid unique,
  created_at   timestamptz not null default now(),
  created_by   uuid,
  updated_at   timestamptz not null default now(),
  updated_by   uuid,
  foreign key (project_id, org_id) references public.projects (id, org_id) on delete cascade,
  foreign key (cost_code_id, project_id) references public.cost_codes (id, project_id) on delete set null (cost_code_id),
  foreign key (worker_id, project_id) references public.workers (id, project_id) on delete restrict,
  foreign key (party_id, org_id) references public.parties (id, org_id) on delete restrict,
  foreign key (payment_id, project_id) references public.payments (id, project_id) on delete cascade,
  constraint payment_posting_is_out check (payment_id is null or kind = 'out')
);
create index cash_entries_project_idx on public.cash_entries (project_id, entry_date, created_at);
create index cash_entries_worker_idx on public.cash_entries (worker_id) where worker_id is not null;

-- ---------------------------------------------------------------------
-- 5. Bookkeeping triggers
-- ---------------------------------------------------------------------
create trigger stamp_row before insert or update on public.bills        for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert or update on public.payments     for each row execute function public.tg_stamp_row();
create trigger stamp_row before insert or update on public.cash_entries for each row execute function public.tg_stamp_row();

create trigger audit after insert or update or delete on public.bills        for each row execute function public.tg_audit();
create trigger audit after insert or update or delete on public.payments     for each row execute function public.tg_audit();
create trigger audit after insert or update or delete on public.cash_entries for each row execute function public.tg_audit();

-- Audit labels: bills by number, cash by direction and date.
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
    case when r ? 'bill_no' then 'Bill ' || (r ->> 'bill_no') end,
    case when r ? 'report_date' then 'DPR ' || to_char((r ->> 'report_date')::date, 'DD-MM-YYYY') end,
    case when r ? 'work_date' then 'Attendance ' || to_char((r ->> 'work_date')::date, 'DD-MM-YYYY') end,
    case when r ? 'txn_date' then
      case r ->> 'kind' when 'in' then 'Receipt ' else 'Issue ' end
      || to_char((r ->> 'txn_date')::date, 'DD-MM-YYYY') end,
    case when r ? 'entry_date' then
      case r ->> 'kind' when 'in' then 'Cash in ' else 'Cash out ' end
      || (r ->> 'amount') || ' on ' || to_char((r ->> 'entry_date')::date, 'DD-MM-YYYY') end,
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

-- Dates can't be in the future (bills, cash). Payments check this in save_payment.
create or replace function public.tg_money_date_check()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  d date := (to_jsonb(new) ->> case tg_table_name when 'bills' then 'bill_date' else 'entry_date' end)::date;
begin
  if d > public.org_today(new.org_id) then
    raise exception 'invalid_date' using errcode = 'check_violation', hint = 'The date can''t be in the future.';
  end if;
  return new;
end;
$$;
create trigger money_date_check before insert or update of bill_date on public.bills
  for each row execute function public.tg_money_date_check();
create trigger money_date_check before insert or update of entry_date on public.cash_entries
  for each row execute function public.tg_money_date_check();

-- A bill must stay at or above what has been paid against it.
create or replace function public.tg_bill_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  paid numeric;
begin
  if new.party_id <> old.party_id and exists (select 1 from public.payments where bill_id = new.id) then
    raise exception 'bill_has_payments' using errcode = 'check_violation',
      hint = 'This bill has payments, so its party can''t change.';
  end if;
  select coalesce(sum(amount), 0) into paid from public.payments where bill_id = new.id and status <> 'returned';
  if new.gross_amount - new.deductions < paid then
    raise exception 'bill_below_paid' using errcode = 'check_violation',
      hint = 'The payable amount can''t be less than what is already paid or waiting for approval.';
  end if;
  return new;
end;
$$;
create trigger bill_guard before update on public.bills
  for each row execute function public.tg_bill_guard();
revoke all on function public.tg_bill_guard() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. Payments: save, decide. An approved payment marked "post to cash"
--    writes one cash book row; sending it back removes that row.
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
                                     narration, party_id, payment_id)
    values (p.org_id, p.project_id, p.pay_date, 'out', p.amount, p.mode, 'Payment to party', p.ref,
            p.no || ' · ' || (select name from public.parties where id = p.party_id)
              || coalesce(' · bill ' || (select bill_no from public.bills where id = p.bill_id), ''),
            p.party_id, p.id);
  end if;
end;
$$;

-- p_pay: { id?, project_id, pay_date, party_id, bill_id?, amount, mode, ref, remarks, post_to_cash }
-- Returns { id, no, status }.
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
  v_party uuid := (p_pay ->> 'party_id')::uuid;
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
  if not exists (select 1 from public.parties p where p.id = v_party and p.org_id = org) then
    raise exception 'invalid_party' using errcode = 'check_violation', hint = 'Pick a party from the list.';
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
    insert into public.payments (org_id, project_id, no, pay_date, party_id, bill_id, amount, mode, ref, remarks,
                                 post_to_cash, status, approved_by, approved_at)
    values (org, v_project, v_no, v_date, v_party, v_bill, v_amount, v_mode,
            nullif(btrim(p_pay ->> 'ref'), ''), nullif(btrim(p_pay ->> 'remarks'), ''),
            coalesce((p_pay ->> 'post_to_cash')::boolean, false), new_status,
            case when new_status = 'approved' then auth.uid() end,
            case when new_status = 'approved' then now() end)
    returning * into saved;
  else
    update public.payments set
      pay_date = v_date,
      party_id = v_party,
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

create or replace function public.decide_payment(p_payment_id uuid, p_decision text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
begin
  select * into p from public.payments where id = p_payment_id for update;
  if p.id is null or p.org_id is distinct from public.current_org_id() or not public.can_access_project(p.project_id) then
    raise exception 'not_found' using errcode = 'no_data_found', hint = 'This payment no longer exists.';
  end if;
  if not public.has_perm('payments', 'a') then
    raise exception 'not_allowed' using errcode = 'insufficient_privilege';
  end if;
  if p_decision not in ('approved', 'returned') then
    raise exception 'invalid_decision' using errcode = 'check_violation';
  end if;
  if p_decision = 'returned' and coalesce(btrim(p_note), '') = '' then
    raise exception 'note_required' using errcode = 'check_violation', hint = 'Say what needs to change.';
  end if;
  if p_decision = 'approved' and p.status <> 'pending' then
    raise exception 'invalid_state' using errcode = 'check_violation', hint = 'Only a payment waiting for approval can be approved.';
  end if;
  if p_decision = 'returned' and p.status = 'returned' then
    raise exception 'invalid_state' using errcode = 'check_violation', hint = 'This payment is already sent back.';
  end if;
  update public.payments set
    status = p_decision,
    approved_by = case when p_decision = 'approved' then auth.uid() end,
    approved_at = case when p_decision = 'approved' then now() end
  where id = p_payment_id
  returning * into p;
  perform public.post_payment_to_cash(p);
  perform public.record_approval(p.org_id, 'payment', p.id, p_decision, p_note);
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Reports
-- ---------------------------------------------------------------------

-- Cash book balances per mode: opening before p_from, in/out within the
-- range, closing. Runs with the caller's rights (RLS), so only cash people
-- get rows.
create or replace function public.cash_summary(p_project_id uuid, p_from date, p_to date)
returns table (mode text, opening numeric, total_in numeric, total_out numeric, closing numeric)
language sql
stable
set search_path = ''
as $$
  with m(mode) as (values ('cash'), ('bank'), ('upi'), ('cheque')),
  t as (
    select e.mode,
      coalesce(sum(case when e.kind = 'in' then e.amount else -e.amount end) filter (where e.entry_date < p_from), 0) as opening,
      coalesce(sum(e.amount) filter (where e.kind = 'in' and e.entry_date between p_from and p_to), 0) as total_in,
      coalesce(sum(e.amount) filter (where e.kind = 'out' and e.entry_date between p_from and p_to), 0) as total_out
    from public.cash_entries e
    where e.project_id = p_project_id and e.entry_date <= p_to
    group by e.mode
  )
  select m.mode, coalesce(t.opening, 0), coalesce(t.total_in, 0), coalesce(t.total_out, 0),
         coalesce(t.opening, 0) + coalesce(t.total_in, 0) - coalesce(t.total_out, 0)
  from m left join t on t.mode = m.mode;
$$;

-- What each party is owed on a project (or on every project the caller
-- can see when p_project_id is null). Caller's rights (RLS).
create or replace function public.party_dues(p_project_id uuid default null)
returns table (
  party_id uuid, name text, kind text, bills_count bigint, billed numeric, deductions numeric,
  payable numeric, paid numeric, pending numeric, outstanding numeric, overdue numeric, last_bill date)
language sql
stable
set search_path = ''
as $$
  with b as (
    select bl.party_id, count(*) as n, sum(bl.gross_amount) as billed, sum(bl.deductions) as deductions,
           sum(bl.gross_amount - bl.deductions) as payable, max(bl.bill_date) as last_bill
    from public.bills bl
    where p_project_id is null or bl.project_id = p_project_id
    group by bl.party_id
  ),
  p as (
    select py.party_id,
           sum(py.amount) filter (where py.status = 'approved') as paid,
           sum(py.amount) filter (where py.status = 'pending') as pending
    from public.payments py
    where p_project_id is null or py.project_id = p_project_id
    group by py.party_id
  ),
  -- bills past their due date that still have an unpaid part
  o as (
    select bl.party_id,
           sum(greatest(bl.gross_amount - bl.deductions - coalesce((
             select sum(x.amount) from public.payments x where x.bill_id = bl.id and x.status = 'approved'), 0), 0)) as overdue
    from public.bills bl
    where (p_project_id is null or bl.project_id = p_project_id)
      and bl.due_date is not null
      and bl.due_date < public.org_today(bl.org_id)
    group by bl.party_id
  )
  select pa.id, pa.name, pa.kind, coalesce(b.n, 0), coalesce(b.billed, 0), coalesce(b.deductions, 0),
         coalesce(b.payable, 0), coalesce(p.paid, 0), coalesce(p.pending, 0),
         coalesce(b.payable, 0) - coalesce(p.paid, 0), coalesce(o.overdue, 0), b.last_bill
  from public.parties pa
  left join b on b.party_id = pa.id
  left join p on p.party_id = pa.id
  left join o on o.party_id = pa.id
  where pa.org_id = public.current_org_id()
    and (b.party_id is not null or p.party_id is not null)
  order by coalesce(b.payable, 0) - coalesce(p.paid, 0) desc, pa.name;
$$;

-- Budget vs committed vs actual per BOQ item, plus one row (cost_code_id
-- null) for money not tagged to any item. Definer, so a role that sees the
-- budget (e.g. a PM) gets the totals without reading every bill.
--   committed = approved, open POs not yet billed (PO total incl. GST minus
--               bills raised against that PO, never below 0)
--   billed    = bills tagged to the item (gross incl. GST)
--   cash      = cash book outflows tagged to the item, excluding rows posted
--               from payments (those settle bills already counted)
--   actual    = billed + cash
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
    select e.cost_code_id, sum(e.amount) as cash
    from public.cash_entries e
    where e.project_id = p_project_id and e.kind = 'out' and e.payment_id is null
    group by e.cost_code_id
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
-- 8. Row Level Security
-- ---------------------------------------------------------------------
alter table public.bills        enable row level security;
alter table public.payments     enable row level security;
alter table public.cash_entries enable row level security;

-- Bills: payments people. A bill with payments can't be deleted (FK).
create policy bills_select on public.bills for select to authenticated
  using (public.can_access_project(project_id) and public.has_perm('payments', 'v'));
create policy bills_insert on public.bills for insert to authenticated
  with check (org_id = public.current_org_id() and public.can_access_project(project_id) and public.has_perm('payments', 'c'));
create policy bills_update on public.bills for update to authenticated
  using (public.can_access_project(project_id) and public.has_perm('payments', 'e'))
  with check (org_id = public.current_org_id() and public.can_access_project(project_id));
create policy bills_delete on public.bills for delete to authenticated
  using (public.can_access_project(project_id) and public.has_perm('payments', 'd'));

-- Payments: read by payments people; written only by functions. Deleting
-- an approved payment needs Approve as well as Delete.
create policy payments_select on public.payments for select to authenticated
  using (public.can_access_project(project_id) and public.has_perm('payments', 'v'));
create policy payments_delete on public.payments for delete to authenticated
  using (public.can_access_project(project_id) and public.has_perm('payments', 'd')
         and (status <> 'approved' or public.has_perm('payments', 'a')));

-- Cash book: cash people. Rows posted from a payment are managed by the
-- payment, so they can't be written directly.
create policy cash_entries_select on public.cash_entries for select to authenticated
  using (public.can_access_project(project_id) and public.has_perm('cash', 'v'));
create policy cash_entries_insert on public.cash_entries for insert to authenticated
  with check (org_id = public.current_org_id() and payment_id is null
              and public.can_access_project(project_id) and public.has_perm('cash', 'c'));
create policy cash_entries_update on public.cash_entries for update to authenticated
  using (payment_id is null and public.can_access_project(project_id) and public.has_perm('cash', 'e'))
  with check (payment_id is null and org_id = public.current_org_id() and public.can_access_project(project_id));
create policy cash_entries_delete on public.cash_entries for delete to authenticated
  using (payment_id is null and public.can_access_project(project_id) and public.has_perm('cash', 'd'));

-- Parties: cash people also need names for the cash book
drop policy parties_select on public.parties;
create policy parties_select on public.parties for select to authenticated
  using (org_id = public.current_org_id()
         and (public.has_perm('purchase', 'v') or public.has_perm('payments', 'v') or public.has_perm('cash', 'v')
              or public.has_perm('material', 'v') or public.has_perm('labour', 'v')));

-- Workers: cash people pick the worker for a labour advance
drop policy workers_select on public.workers;
create policy workers_select on public.workers for select to authenticated
  using ((public.can_access_project(project_id)
          and (public.has_perm('labour', 'v') or public.has_perm('dpr', 'v') or public.has_perm('cash', 'v')))
         or id = public.my_worker_id());

-- ---------------------------------------------------------------------
-- 9. Privileges
-- ---------------------------------------------------------------------
revoke all on public.bills, public.payments, public.cash_entries from anon;
revoke insert, update on public.payments from authenticated;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.tg_money_date_check()', 'public.post_payment_to_cash(public.payments)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', fn);
  end loop;
  foreach fn in array array[
    'public.save_payment(jsonb)', 'public.decide_payment(uuid, text, text)',
    'public.cash_summary(uuid, date, date)', 'public.party_dues(uuid)', 'public.budget_summary(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end;
$$;

commit;
