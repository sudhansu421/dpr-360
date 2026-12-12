-- Phase 4 security and workflow tests: bills, payments with approval,
-- cash book, party dues, budget vs actual. Run after phases 1 to 4
-- (see database/README.md).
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


-- Fixtures: Acme (admin Asha, owner Omar, PM Priya, engineer Eshan,
-- accounts Anil, in-charge Ivan, labour Lalu) with two projects, and Beta.
-- ---------------------------------------------------------------------
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'asha@acme.test', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'bala@beta.test', now()),
  ('00000000-0000-0000-0000-0000000000a2', 'priya@acme.login', now()),
  ('00000000-0000-0000-0000-0000000000a3', 'eshan@acme.login', now()),
  ('00000000-0000-0000-0000-0000000000a4', 'anil@acme.login', now()),
  ('00000000-0000-0000-0000-0000000000a5', 'lalu@acme.login', now()),
  ('00000000-0000-0000-0000-0000000000a6', 'ivan@acme.login', now()),
  ('00000000-0000-0000-0000-0000000000a8', 'omar@acme.login', now());

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select public.create_organization('Beta Infra', 'beta', 'Bala K', 'bala');
insert into public.projects (name) values ('Beta Tower');
insert into public.parties (name) values ('Beta Traders');
select set_config('test.beta_project', (select id::text from public.projects), false);
select set_config('test.beta_party', (select id::text from public.parties), false);
insert into public.bills (project_id, party_id, bill_no, bill_date, gross_amount)
  values (current_setting('test.beta_project')::uuid, current_setting('test.beta_party')::uuid, 'B-1', current_date - 1, 999);
insert into public.cash_entries (project_id, entry_date, kind, amount, category)
  values (current_setting('test.beta_project')::uuid, current_date - 1, 'in', 777, 'Cash from office');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.create_organization('Acme Builders', 'acme', 'Asha Rao', 'asha');
insert into public.projects (name) values ('Acme Mall'), ('Acme Bridge');
select set_config('test.p1', (select id::text from public.projects where name = 'Acme Mall'), false);
select set_config('test.p2', (select id::text from public.projects where name = 'Acme Bridge'), false);
select set_config('test.org', public.current_org_id()::text, false);
select set_config('test.today', public.org_today(public.current_org_id())::text, false);
insert into public.cost_codes (project_id, code, name, unit, qty, rate)
  values (current_setting('test.p1')::uuid, 'B1', 'RCC columns', 'cum', 100, 7800),
         (current_setting('test.p1')::uuid, 'B2', 'Brickwork', 'cum', 50, 6000),
         (current_setting('test.p2')::uuid, 'X1', 'Bridge piers', 'cum', 10, 9000);
select set_config('test.cc1', (select id::text from public.cost_codes where code = 'B1'), false);
select set_config('test.cc_p2', (select id::text from public.cost_codes where code = 'X1'), false);
insert into public.materials (name, unit) values ('OPC 53 Cement', 'bag');
insert into public.workers (project_id, name, daily_wage) values
  (current_setting('test.p1')::uuid, 'Ramesh Mason', 900), (current_setting('test.p2')::uuid, 'Bridge Helper', 600);
select set_config('test.w1', (select id::text from public.workers where name = 'Ramesh Mason'), false);
select set_config('test.w_p2', (select id::text from public.workers where name = 'Bridge Helper'), false);

select pg_temp.as_service();
insert into public.profiles (id, org_id, login_name, full_name, role_id)
select u.id, current_setting('test.org')::uuid, u.login, u.fname, r.id
from (values
  ('00000000-0000-0000-0000-0000000000a2'::uuid, 'priya', 'Priya PM', 'pm'),
  ('00000000-0000-0000-0000-0000000000a3'::uuid, 'eshan', 'Eshan Engineer', 'engineer'),
  ('00000000-0000-0000-0000-0000000000a4'::uuid, 'anil', 'Anil Accounts', 'accounts'),
  ('00000000-0000-0000-0000-0000000000a5'::uuid, 'lalu', 'Lalu Labour', 'labour'),
  ('00000000-0000-0000-0000-0000000000a6'::uuid, 'ivan', 'Ivan Incharge', 'incharge'),
  ('00000000-0000-0000-0000-0000000000a8'::uuid, 'omar', 'Omar Owner', 'owner')
) as u(id, login, fname, rkey)
join public.roles r on r.org_id = current_setting('test.org')::uuid and r.key = u.rkey;
insert into public.project_members (org_id, project_id, user_id)
select current_setting('test.org')::uuid, current_setting('test.p1')::uuid, u
from unnest(array['00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a3',
                  '00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a5',
                  '00000000-0000-0000-0000-0000000000a6', '00000000-0000-0000-0000-0000000000a8']::uuid[]) u;

-- ---------------------------------------------------------------------
-- 1. Parties and bills
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
insert into public.parties (name) values ('Kalinga Cement Agency');
insert into public.parties (name, kind) values ('Jena Labour Co.', 'contractor');
select set_config('test.supplier', (select id::text from public.parties where name = 'Kalinga Cement Agency'), false);
select set_config('test.contractor', (select id::text from public.parties where name = 'Jena Labour Co.'), false);

insert into public.bills (project_id, party_id, kind, bill_no, bill_date, gross_amount, gst_amount, cost_code_id)
  values (current_setting('test.p1')::uuid, current_setting('test.supplier')::uuid, 'invoice', 'KCA/101',
          current_setting('test.today')::date - 5, 118000, 18000, current_setting('test.cc1')::uuid);
insert into public.bills (project_id, party_id, kind, bill_no, bill_date, due_date, gross_amount, deductions, description)
  values (current_setting('test.p1')::uuid, current_setting('test.contractor')::uuid, 'ra_bill', 'RA-1',
          current_setting('test.today')::date - 10, current_setting('test.today')::date - 1, 50000, 5000, 'RA bill 1: columns');
select set_config('test.bill_ra', (select id::text from public.bills where bill_no = 'RA-1'), false);
select set_config('test.bill_inv', (select id::text from public.bills where bill_no = 'KCA/101'), false);
select pg_temp.check((select count(*) from public.bills) = 2, 'accounts sees only Acme bills');
select pg_temp.expect_error($$insert into public.bills (project_id, party_id, bill_no, bill_date, gross_amount) values (current_setting('test.p1')::uuid, current_setting('test.supplier')::uuid, ' kca/101', current_date - 1, 5)$$, '%bills_party_no_uniq%');
select pg_temp.expect_error($$insert into public.bills (project_id, party_id, bill_no, bill_date, gross_amount) values (current_setting('test.p1')::uuid, current_setting('test.supplier')::uuid, 'F-1', current_setting('test.today')::date + 1, 5)$$, 'invalid_date');
select pg_temp.expect_error($$insert into public.bills (project_id, party_id, bill_no, bill_date, gross_amount, deductions) values (current_setting('test.p1')::uuid, current_setting('test.supplier')::uuid, 'D-1', current_date - 1, 5, 6)$$, '%deductions_within_gross%');
select pg_temp.expect_error($$insert into public.bills (project_id, party_id, bill_no, bill_date, gross_amount) values (current_setting('test.p1')::uuid, current_setting('test.beta_party')::uuid, 'X-1', current_date - 1, 5)$$, '%foreign key%');
select pg_temp.expect_error($$insert into public.bills (project_id, party_id, bill_no, bill_date, gross_amount, cost_code_id) values (current_setting('test.p1')::uuid, current_setting('test.supplier')::uuid, 'X-2', current_date - 1, 5, current_setting('test.cc_p2')::uuid)$$, '%foreign key%');
select pg_temp.expect_error($$insert into public.bills (project_id, party_id, bill_no, bill_date, gross_amount) values (current_setting('test.p2')::uuid, current_setting('test.supplier')::uuid, 'X-3', current_date - 1, 5)$$, '%row-level security%');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.check((select count(*) from public.bills) = 0, 'engineer sees no bills');
select pg_temp.expect_error($$insert into public.bills (project_id, party_id, bill_no, bill_date, gross_amount) values (current_setting('test.p1')::uuid, current_setting('test.supplier')::uuid, 'E-1', current_date - 1, 5)$$, '%row-level security%');

-- ---------------------------------------------------------------------
-- 2. A PO is committed until billed
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select set_config('test.po', (public.save_po(jsonb_build_object(
  'project_id', current_setting('test.p1'), 'po_date', current_setting('test.today'),
  'party_id', current_setting('test.supplier'), 'cost_code_id', current_setting('test.cc1'), 'gst_pct', 18,
  'items', jsonb_build_array(jsonb_build_object('material_id', (select id from public.materials limit 1), 'qty', 100, 'rate', 300)))) ->> 'id'), false);
insert into public.bills (project_id, party_id, bill_no, bill_date, gross_amount, po_id, cost_code_id)
  values (current_setting('test.p1')::uuid, current_setting('test.supplier')::uuid, 'KCA/102',
          current_setting('test.today')::date, 10000, current_setting('test.po')::uuid, current_setting('test.cc1')::uuid);

-- ---------------------------------------------------------------------
-- 3. Payments and approval
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
select set_config('test.pay1', (public.save_payment(jsonb_build_object(
  'project_id', current_setting('test.p1'), 'pay_date', current_setting('test.today'),
  'party_id', current_setting('test.contractor'), 'bill_id', current_setting('test.bill_ra'),
  'amount', 20000, 'mode', 'cash', 'ref', 'V-1', 'post_to_cash', true)) ->> 'id'), false);
select pg_temp.check((select no from public.payments where id = current_setting('test.pay1')::uuid) = 'PAY-001', 'first payment is PAY-001');
select pg_temp.check((select status from public.payments where id = current_setting('test.pay1')::uuid) = 'pending', 'accounts payment waits for approval');
select pg_temp.check(not exists (select 1 from public.cash_entries where payment_id = current_setting('test.pay1')::uuid), 'pending payment not in cash book');
select pg_temp.expect_error(format($$select public.save_payment(jsonb_build_object('project_id', %L, 'pay_date', %L, 'party_id', %L, 'bill_id', %L, 'amount', 25001, 'mode', 'bank'))$$,
  current_setting('test.p1'), current_setting('test.today'), current_setting('test.contractor'), current_setting('test.bill_ra')), 'over_payment');
select pg_temp.expect_error(format($$select public.save_payment(jsonb_build_object('project_id', %L, 'pay_date', %L, 'party_id', %L, 'bill_id', %L, 'amount', 1, 'mode', 'bank'))$$,
  current_setting('test.p1'), current_setting('test.today'), current_setting('test.supplier'), current_setting('test.bill_ra')), 'invalid_bill');
select pg_temp.expect_error(format($$select public.save_payment(jsonb_build_object('project_id', %L, 'pay_date', %L, 'party_id', %L, 'amount', 1, 'mode', 'bank'))$$,
  current_setting('test.p1'), current_setting('test.today'), current_setting('test.beta_party')), 'invalid_party');
select pg_temp.expect_error(format($$select public.save_payment(jsonb_build_object('project_id', %L, 'pay_date', %L, 'party_id', %L, 'amount', 1, 'mode', 'gold'))$$,
  current_setting('test.p1'), current_setting('test.today'), current_setting('test.supplier')), 'invalid_mode');
select pg_temp.expect_error(format($$select public.save_payment(jsonb_build_object('project_id', %L, 'pay_date', %L, 'party_id', %L, 'amount', 1, 'mode', 'bank'))$$,
  current_setting('test.p1'), (current_setting('test.today')::date + 1)::text, current_setting('test.supplier')), 'invalid_date');
select pg_temp.expect_error(format($$select public.save_payment(jsonb_build_object('project_id', %L, 'pay_date', %L, 'party_id', %L, 'amount', 1, 'mode', 'bank'))$$,
  current_setting('test.p2'), current_setting('test.today'), current_setting('test.supplier')), 'not_allowed');
select pg_temp.expect_error($$insert into public.payments (org_id, project_id, no, pay_date, party_id, amount, mode, status) values (current_setting('test.org')::uuid, current_setting('test.p1')::uuid, 'PAY-999', current_date, current_setting('test.supplier')::uuid, 1, 'bank', 'approved')$$, '%permission denied%');
select pg_temp.expect_error(format($$update public.payments set status = 'approved' where id = %L$$, current_setting('test.pay1')), '%permission denied%');
select pg_temp.expect_error(format($$select public.decide_payment(%L, 'approved')$$, current_setting('test.pay1')), 'not_allowed');
-- the pending 20000 counts towards the bill, so only 25000 more fits
select pg_temp.expect_error(format($$update public.bills set deductions = 31000 where id = %L$$, current_setting('test.bill_ra')), 'bill_below_paid');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.expect_error(format($$select public.save_payment(jsonb_build_object('project_id', %L, 'pay_date', %L, 'party_id', %L, 'amount', 1, 'mode', 'bank'))$$,
  current_setting('test.p1'), current_setting('test.today'), current_setting('test.supplier')), 'not_allowed');
select pg_temp.check((select count(*) from public.payments) = 0, 'engineer sees no payments');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a8');
select pg_temp.expect_error(format($$select public.decide_payment(%L, 'returned')$$, current_setting('test.pay1')), 'note_required');
select public.decide_payment(current_setting('test.pay1')::uuid, 'approved');
select pg_temp.check((select amount from public.cash_entries where payment_id = current_setting('test.pay1')::uuid and kind = 'out' and mode = 'cash') = 20000, 'approved cash payment posted to cash book');
select pg_temp.expect_error(format($$select public.decide_payment(%L, 'approved')$$, current_setting('test.pay1')), 'invalid_state');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
select pg_temp.expect_error(format($$select public.save_payment(jsonb_build_object('id', %L, 'project_id', %L, 'pay_date', %L, 'party_id', %L, 'amount', 1, 'mode', 'bank'))$$,
  current_setting('test.pay1'), current_setting('test.p1'), current_setting('test.today'), current_setting('test.contractor')), 'locked');
select pg_temp.check((select count(*) from public.cash_entries where payment_id is not null) = 1, 'accounts sees the posting');
update public.cash_entries set amount = 1 where payment_id is not null;
delete from public.cash_entries where payment_id is not null;
select pg_temp.check((select amount from public.cash_entries where payment_id is not null) = 20000, 'posted cash row cannot be edited or deleted directly');
delete from public.payments where id = current_setting('test.pay1')::uuid;
select pg_temp.check(exists (select 1 from public.payments where id = current_setting('test.pay1')::uuid), 'accounts cannot delete an approved payment');
select pg_temp.expect_error(format($$delete from public.bills where id = %L$$, current_setting('test.bill_ra')), '%foreign key%');
select pg_temp.expect_error(format($$update public.bills set party_id = %L where id = %L$$, current_setting('test.supplier'), current_setting('test.bill_ra')), 'bill_has_payments');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a8');
select public.decide_payment(current_setting('test.pay1')::uuid, 'returned', 'Wrong voucher');
select pg_temp.check(not exists (select 1 from public.cash_entries where payment_id = current_setting('test.pay1')::uuid), 'sending back removes the cash posting');
select pg_temp.check((select count(*) from public.approval_history where entity = 'payment' and entity_id = current_setting('test.pay1')::uuid) = 3, 'payment history: submitted, approved, returned');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
select public.save_payment(jsonb_build_object('id', current_setting('test.pay1'), 'project_id', current_setting('test.p1'),
  'pay_date', current_setting('test.today'), 'party_id', current_setting('test.contractor'), 'bill_id', current_setting('test.bill_ra'),
  'amount', 20000, 'mode', 'cash', 'ref', 'V-1A', 'post_to_cash', true));
select pg_temp.check((select status from public.payments where id = current_setting('test.pay1')::uuid) = 'pending', 'resubmitted payment waits again');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a8');
select public.decide_payment(current_setting('test.pay1')::uuid, 'approved');

-- Admin's own payment is approved at once; an on-account advance (no bill)
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((public.save_payment(jsonb_build_object('project_id', current_setting('test.p1'),
  'pay_date', current_setting('test.today'), 'party_id', current_setting('test.supplier'),
  'amount', 50000, 'mode', 'bank', 'ref', 'NEFT-1'))) ->> 'status' = 'approved', 'admin payment approved at once');

-- With payment approval switched off, accounts' payments are approved at once
update public.org_settings set approve_payment = false where org_id = current_setting('test.org')::uuid;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
select pg_temp.check((public.save_payment(jsonb_build_object('project_id', current_setting('test.p1'),
  'pay_date', current_setting('test.today'), 'party_id', current_setting('test.contractor'),
  'amount', 1000, 'mode', 'upi'))) ->> 'no' = 'PAY-003', 'numbers continue: PAY-003');
select pg_temp.check((select status from public.payments where no = 'PAY-003') = 'approved', 'no approval needed when switched off');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
update public.org_settings set approve_payment = true where org_id = current_setting('test.org')::uuid;

-- PM: create but not approve
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check((public.save_payment(jsonb_build_object('project_id', current_setting('test.p1'),
  'pay_date', current_setting('test.today'), 'party_id', current_setting('test.supplier'), 'bill_id', current_setting('test.bill_inv'),
  'amount', 8000, 'mode', 'cheque', 'ref', '000123'))) ->> 'status' = 'pending', 'PM payment waits for approval');

-- ---------------------------------------------------------------------
-- 4. Party dues
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
select pg_temp.check((select payable from public.party_dues(current_setting('test.p1')::uuid) where party_id = current_setting('test.contractor')::uuid) = 45000, 'contractor payable = gross - deductions');
select pg_temp.check((select paid from public.party_dues(current_setting('test.p1')::uuid) where party_id = current_setting('test.contractor')::uuid) = 21000, 'contractor paid (approved only)');
select pg_temp.check((select outstanding from public.party_dues(current_setting('test.p1')::uuid) where party_id = current_setting('test.contractor')::uuid) = 24000, 'contractor outstanding');
select pg_temp.check((select overdue from public.party_dues(current_setting('test.p1')::uuid) where party_id = current_setting('test.contractor')::uuid) = 25000, 'overdue counts the unpaid part of bills past due');
select pg_temp.check((select pending from public.party_dues() where party_id = current_setting('test.supplier')::uuid) = 8000, 'pending payment shown separately');
select pg_temp.check((select outstanding from public.party_dues() where party_id = current_setting('test.supplier')::uuid) = 78000, 'supplier outstanding after advance');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.check((select count(*) from public.party_dues()) = 0, 'engineer gets no dues');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from public.party_dues()) = 1, 'Beta sees only its own dues');

-- ---------------------------------------------------------------------
-- 5. Cash book
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a6');
insert into public.cash_entries (project_id, entry_date, kind, amount, category, narration)
  values (current_setting('test.p1')::uuid, current_setting('test.today')::date - 3, 'in', 100000, 'Cash from office', 'Imprest');
insert into public.cash_entries (project_id, entry_date, kind, amount, category, worker_id)
  values (current_setting('test.p1')::uuid, current_setting('test.today')::date - 1, 'out', 5000, 'Labour advance', current_setting('test.w1')::uuid);
insert into public.cash_entries (project_id, entry_date, kind, amount, category, cost_code_id)
  values (current_setting('test.p1')::uuid, current_setting('test.today')::date, 'out', 3000, 'Site expenses', current_setting('test.cc1')::uuid);
select pg_temp.expect_error($$insert into public.cash_entries (project_id, entry_date, kind, amount, category) values (current_setting('test.p1')::uuid, current_setting('test.today')::date + 1, 'out', 1, 'Fuel')$$, 'invalid_date');
select pg_temp.expect_error($$insert into public.cash_entries (project_id, entry_date, kind, amount, category, worker_id) values (current_setting('test.p1')::uuid, current_setting('test.today')::date, 'out', 1, 'Labour advance', current_setting('test.w_p2')::uuid)$$, '%foreign key%');
select pg_temp.expect_error($$insert into public.cash_entries (project_id, entry_date, kind, amount, category, payment_id) values (current_setting('test.p1')::uuid, current_setting('test.today')::date, 'out', 1, 'Fake', current_setting('test.pay1')::uuid)$$, '%row-level security%');
select pg_temp.expect_error($$insert into public.cash_entries (project_id, entry_date, kind, amount, category) values (current_setting('test.p2')::uuid, current_setting('test.today')::date, 'out', 1, 'Fuel')$$, '%row-level security%');
select pg_temp.check((select count(*) from public.workers) >= 1, 'in-charge sees workers for advances');
delete from public.cash_entries where category = 'Site expenses';
select pg_temp.check(exists (select 1 from public.cash_entries where category = 'Site expenses'), 'in-charge cannot delete cash rows');

select pg_temp.check((select closing from public.cash_summary(current_setting('test.p1')::uuid, current_setting('test.today')::date - 30, current_setting('test.today')::date) where mode = 'cash') = 72000,
  'cash in hand = 100000 - 5000 - 3000 - 20000 (payment)');
select pg_temp.check((select opening from public.cash_summary(current_setting('test.p1')::uuid, current_setting('test.today')::date - 1, current_setting('test.today')::date) where mode = 'cash') = 100000,
  'opening balance carries earlier rows');
select pg_temp.check((select closing from public.cash_summary(current_setting('test.p1')::uuid, current_setting('test.today')::date - 30, current_setting('test.today')::date) where mode = 'upi') = 0,
  'a payment not marked post-to-cash stays out of the cash book');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.check((select count(*) from public.cash_entries) = 0, 'engineer sees no cash');
select pg_temp.check((select coalesce(sum(closing), 0) from public.cash_summary(current_setting('test.p1')::uuid, '2000-01-01', current_setting('test.today')::date)) = 0, 'engineer gets zero cash summary');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from public.cash_entries) = 1, 'Beta sees only its cash');

-- ---------------------------------------------------------------------
-- 6. Budget vs committed vs actual
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select budget from public.budget_summary(current_setting('test.p1')::uuid) where cost_code_id = current_setting('test.cc1')::uuid) = 780000, 'budget = qty x rate');
select pg_temp.check((select committed from public.budget_summary(current_setting('test.p1')::uuid) where cost_code_id = current_setting('test.cc1')::uuid) = 25400, 'committed = open PO 35400 - billed 10000');
select pg_temp.check((select billed from public.budget_summary(current_setting('test.p1')::uuid) where cost_code_id = current_setting('test.cc1')::uuid) = 128000, 'billed on the item');
select pg_temp.check((select cash from public.budget_summary(current_setting('test.p1')::uuid) where cost_code_id = current_setting('test.cc1')::uuid) = 3000, 'cash spent on the item');
select pg_temp.check((select balance from public.budget_summary(current_setting('test.p1')::uuid) where cost_code_id = current_setting('test.cc1')::uuid) = 780000 - 25400 - 131000, 'balance left');
select pg_temp.check((select actual from public.budget_summary(current_setting('test.p1')::uuid) where cost_code_id is null) = 55000, 'untagged: RA bill 50000 + advance 5000, payment posting not double counted');
select pg_temp.check((select count(*) from public.budget_summary(current_setting('test.p1')::uuid)) = 3, 'two items plus the untagged row');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.set_po_closed(current_setting('test.po')::uuid, true);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.check((select committed from public.budget_summary(current_setting('test.p1')::uuid) where cost_code_id = current_setting('test.cc1')::uuid) = 0, 'closed PO is no longer committed; engineer can read the budget');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select pg_temp.check((select count(*) from public.budget_summary(current_setting('test.p1')::uuid)) = 0, 'labour gets no budget');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from public.budget_summary(current_setting('test.p1')::uuid)) = 0, 'Beta gets no Acme budget');
select pg_temp.check((select count(*) from public.bills) = 1 and (select count(*) from public.payments) = 0, 'Beta sees only its bills and payments');
select pg_temp.expect_error(format($$select public.decide_payment(%L, 'approved')$$, current_setting('test.pay1')), 'not_found');

-- ---------------------------------------------------------------------
-- 7. Deletes and audit
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
delete from public.payments where id = current_setting('test.pay1')::uuid;
select pg_temp.check(not exists (select 1 from public.cash_entries where payment_id = current_setting('test.pay1')::uuid), 'deleting a payment removes its cash posting');
select pg_temp.check(exists (select 1 from public.audit_log where entity = 'bills' and summary = 'Bill RA-1'), 'bill audit labelled by number');
select pg_temp.check(exists (select 1 from public.audit_log where entity = 'payments' and summary = 'PAY-001'), 'payment audit labelled by number');
select pg_temp.check(exists (select 1 from public.audit_log where entity = 'cash_entries' and summary like 'Cash in 100000%'), 'cash audit labelled');

select pg_temp.reset_user();
select 'ALL PHASE 4 TESTS PASSED';
