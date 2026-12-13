-- Phase 6 tests: masters, the legacy move into them, and entry screens
-- picking from them. Run after phases 1-5, tests/phase-6-legacy-fixture.sql
-- and phase-6-masters.sql (see database/README.md).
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

select pg_temp.reset_user();
select set_config('test.org', (select id::text from public.organizations where org_code = 'acme'), false);
select set_config('test.beta', (select id::text from public.organizations where org_code = 'beta'), false);
select set_config('test.p1', (select id::text from public.projects where name = 'Acme Mall'), false);
select set_config('test.today', public.org_today(current_setting('test.org')::uuid)::text, false);
select set_config('test.beta_customer', (select id::text from public.customers where name = 'Beta Client'), false);

-- ---------------------------------------------------------------------
-- 1. Typed names moved into masters
-- ---------------------------------------------------------------------
select pg_temp.check((select count(*) from public.customers where org_id = current_setting('test.org')::uuid) = 1,
  'one Acme customer from two spellings of the client');
select pg_temp.check((select count(*) from public.projects where customer_id is not null) = 3, 'every project with a client is linked');
select pg_temp.check((select client from public.projects where name = 'Acme Bridge') = 'Odisha PWD', 'client label now comes from the customer');
select pg_temp.check((select count(*) from public.customers where name = 'Beta Client' and org_id = current_setting('test.beta')::uuid) = 1, 'Beta customer stays in Beta');
select pg_temp.check((select string_agg(name, ',' order by name) from public.employees where org_id = current_setting('test.org')::uuid)
  = 'Pinky Sahu,Ravi Kumar,Store Babu,Sunita Das', 'employees from engineer, PM, DPR and issue names');
select pg_temp.check((select engineer_id is not null and pm_id is not null from public.projects where name = 'Acme Mall'), 'engineer and PM linked');
select pg_temp.check((select prepared_by_id is not null and prepared_by = 'Pinky Sahu' from public.dprs), 'DPR prepared by linked');
select pg_temp.check((select issued_to_party_id is not null from public.material_txns where qty = 10), 'issue to a known vendor links the vendor');
select pg_temp.check((select issued_to_employee_id is not null from public.material_txns where qty = 5), 'other issue links an employee');
select pg_temp.check((select kind from public.parties where name = 'Jena Labour Co.') = 'both', 'supplier used as contractor becomes both');
select pg_temp.check((select kind from public.parties where name = 'Mohanty Gang') = 'contractor', 'new contractor vendor created');
select pg_temp.check((select count(*) from public.workers where contractor_name is not null and contractor_id is null) = 0, 'all worker contractors linked');
select pg_temp.check((select count(*) from public.cash_entries where head_id is null) = 0, 'all cash rows linked to a head');
select pg_temp.check(exists (select 1 from public.expense_heads where name = 'Tea for visitors' and kind = 'expense'), 'custom cash category became a head');
select pg_temp.check((select count(*) from public.expense_heads where org_id = current_setting('test.org')::uuid and name = 'Cash from office') = 1, 'default heads not duplicated');
select pg_temp.check((select count(*) from public.expense_heads where org_id = current_setting('test.beta')::uuid) = 17, 'existing org got default heads');
select pg_temp.check((select permissions ->> 'masters' from public.roles where org_id = current_setting('test.org')::uuid and key = 'accounts') = 'vced', 'accounts keeps managing vendors');
select pg_temp.check((select permissions ->> 'masters' from public.roles where org_id = current_setting('test.org')::uuid and key = 'engineer') = 'vc', 'engineer could add materials, can still');
select pg_temp.check(not ((select permissions from public.roles where org_id = current_setting('test.org')::uuid and key = 'labour') ? 'masters'), 'labour gets no masters');

-- users for the rest
select pg_temp.as_service();
insert into public.profiles (id, org_id, login_name, full_name, role_id)
select u.id, current_setting('test.org')::uuid, u.login, u.fname, r.id
from (values
  ('00000000-0000-0000-0000-0000000000a3'::uuid, 'eshan', 'Omar Owner', 'owner'),
  ('00000000-0000-0000-0000-0000000000a4'::uuid, 'anil', 'Anil Accounts', 'accounts'),
  ('00000000-0000-0000-0000-0000000000a5'::uuid, 'lalu', 'Lalu Labour', 'labour')
) as u(id, login, fname, rkey)
join public.roles r on r.org_id = current_setting('test.org')::uuid and r.key = u.rkey;
insert into public.project_members (org_id, project_id, user_id)
select current_setting('test.org')::uuid, current_setting('test.p1')::uuid, u
from unnest(array['00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000a4',
                  '00000000-0000-0000-0000-0000000000a5']::uuid[]) u;

-- ---------------------------------------------------------------------
-- 2. A new org gets default heads; masters are per org
-- ---------------------------------------------------------------------
select pg_temp.reset_user();
insert into auth.users (id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000c1', 'chen@gamma.test', now());
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1');
select public.create_organization('Gamma Works', 'gamma', 'Chen G', 'chen');
select pg_temp.check((select count(*) from public.expense_heads) = 17, 'new org seeded with 17 heads and sees only its own');
select pg_temp.check((select count(*) from public.customers) = 0 and (select count(*) from public.employees) = 0, 'Gamma sees no Acme masters');
select pg_temp.check((select permissions ->> 'masters' from public.roles where key = 'pm') = 'vce', 'new default PM role has masters');

-- ---------------------------------------------------------------------
-- 3. Who can read and change masters
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');  -- owner: masters view only (had no create on purchase or material)
select pg_temp.check((select count(*) from public.employees) = 4 and (select count(*) from public.parties) = 3, 'owner reads masters');
select pg_temp.expect_error($$insert into public.employees (name) values ('Sneaky')$$, '%row-level security%');
select pg_temp.expect_error($$insert into public.parties (name) values ('Sneaky Traders')$$, '%row-level security%');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');  -- labour
select pg_temp.expect_error($$insert into public.customers (name) values ('Sneaky')$$, '%row-level security%');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');  -- accounts: masters vced
insert into public.employees (name, designation) values ('Mitu Store', 'Store keeper');
insert into public.customers (name, gstin) values ('NHAI', '21AAAAA0000A1Z5');
insert into public.expense_heads (name) values ('Electricity');
select pg_temp.expect_error($$insert into public.expense_heads (name) values ('electricity ')$$, '%expense_heads_org_name_uniq%');
insert into public.expense_heads (name, kind) values ('Electricity', 'income');  -- same name, other kind is fine

-- ---------------------------------------------------------------------
-- 4. Labels are filled from masters, never typed
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
update public.projects set client = 'Typed name' where name = 'Acme Mall';
select pg_temp.check((select client from public.projects where name = 'Acme Mall') = 'Odisha PWD', 'typed client is ignored');
update public.projects set customer_id = (select id from public.customers where name = 'NHAI') where name = 'Acme Mall';
select pg_temp.check((select client from public.projects where name = 'Acme Mall') = 'NHAI', 'client follows the customer');
update public.customers set name = 'NHAI Odisha' where name = 'NHAI';
select pg_temp.check((select client from public.projects where name = 'Acme Mall') = 'NHAI Odisha', 'renaming a customer renames the label');
update public.employees set name = 'Ravi K.' where name = 'Ravi Kumar';
select pg_temp.check((select engineer_name from public.projects where name = 'Acme Mall') = 'Ravi K.', 'renaming an employee renames the engineer');
select pg_temp.expect_error($$update public.projects set customer_id = current_setting('test.beta_customer')::uuid where name = 'Acme Mall'$$, '%foreign key%');
select pg_temp.expect_error($$delete from public.customers where name = 'NHAI Odisha'$$, '%foreign key%');
select pg_temp.expect_error(format($$update public.workers set contractor_id = %L where name = 'Hari Helper'$$,
  (select id from public.parties where name = 'Kalinga Cement Agency')), 'invalid_contractor');
update public.workers set contractor_name = 'Typed' where name = 'Hari Helper';
select pg_temp.check((select contractor_name from public.workers where name = 'Hari Helper') = 'Mohanty Gang', 'typed contractor ignored');

-- issues
insert into public.material_txns (project_id, txn_date, kind, material_id, qty, issued_to, issued_to_employee_id)
values (current_setting('test.p1')::uuid, current_setting('test.today')::date, 'out', (select id from public.materials limit 1), 1,
        'Typed', (select id from public.employees where name = 'Mitu Store'));
select pg_temp.check((select issued_to from public.material_txns where qty = 1) = 'Mitu Store', 'issued to comes from the employee');
insert into public.material_txns (project_id, txn_date, kind, material_id, qty, issued_to)
values (current_setting('test.p1')::uuid, current_setting('test.today')::date, 'out', (select id from public.materials limit 1), 2, 'Typed');
select pg_temp.check((select issued_to from public.material_txns where qty = 2) is null, 'typed issued to is dropped');
select pg_temp.expect_error($$insert into public.material_txns (project_id, txn_date, kind, material_id, qty, issued_to_employee_id, issued_to_party_id) values (current_setting('test.p1')::uuid, current_date, 'out', (select id from public.materials limit 1), 3, (select id from public.employees limit 1), (select id from public.parties limit 1))$$, '%issued_to_one%');

-- DPR prepared by
select public.save_dpr(jsonb_build_object(
  'project_id', current_setting('test.p1'), 'report_date', current_setting('test.today'),
  'prepared_by', 'Typed', 'prepared_by_id', (select id from public.employees where name = 'Mitu Store'),
  'items', jsonb_build_array(jsonb_build_object('cost_code_id', (select id from public.cost_codes limit 1), 'qty', 2))));
select pg_temp.check((select prepared_by from public.dprs where report_date = current_setting('test.today')::date) = 'Mitu Store', 'DPR prepared by from employee');
select pg_temp.expect_error(format($$select public.save_dpr(jsonb_build_object('project_id', %L, 'report_date', %L, 'prepared_by_id', %L, 'items', jsonb_build_array(jsonb_build_object('cost_code_id', (select id from public.cost_codes limit 1), 'qty', 2))))$$,
  current_setting('test.p1'), current_setting('test.today')::date - 3, gen_random_uuid()), 'invalid_employee');

-- cash book
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
select pg_temp.expect_error($$insert into public.cash_entries (project_id, entry_date, kind, amount, category) values (current_setting('test.p1')::uuid, current_date, 'out', 10, 'Typed')$$, 'invalid_head');
select pg_temp.expect_error($$insert into public.cash_entries (project_id, entry_date, kind, amount, category, head_id) values (current_setting('test.p1')::uuid, current_date, 'out', 10, 'x', (select id from public.expense_heads where name = 'Cash from office'))$$, 'invalid_head');
insert into public.cash_entries (project_id, entry_date, kind, amount, category, head_id)
values (current_setting('test.p1')::uuid, current_setting('test.today')::date, 'out', 10, 'whatever',
        (select id from public.expense_heads where name = 'Electricity' and kind = 'expense'));
select pg_temp.check((select category from public.cash_entries where amount = 10) = 'Electricity', 'cash category is the head name');
update public.expense_heads set name = 'Power' where name = 'Electricity' and kind = 'expense';
select pg_temp.check((select category from public.cash_entries where amount = 10) = 'Power', 'renaming a head renames cash rows');
select pg_temp.expect_error($$update public.expense_heads set kind = 'income' where name = 'Power'$$, 'head_in_use');

-- ---------------------------------------------------------------------
-- 5. Payments go to a vendor or an expense head
-- ---------------------------------------------------------------------
select pg_temp.expect_error(format($$select public.save_payment(jsonb_build_object('project_id', %L, 'pay_date', %L, 'amount', 100, 'mode', 'cash'))$$,
  current_setting('test.p1'), current_setting('test.today')), 'invalid_payee');
select pg_temp.expect_error(format($$select public.save_payment(jsonb_build_object('project_id', %L, 'pay_date', %L, 'amount', 100, 'mode', 'cash', 'party_id', %L, 'head_id', %L))$$,
  current_setting('test.p1'), current_setting('test.today'), (select id from public.parties limit 1), (select id from public.expense_heads where name = 'Power')), 'invalid_payee');
select pg_temp.expect_error(format($$select public.save_payment(jsonb_build_object('project_id', %L, 'pay_date', %L, 'amount', 100, 'mode', 'cash', 'head_id', %L))$$,
  current_setting('test.p1'), current_setting('test.today'), (select id from public.expense_heads where name = 'Cash from office')), 'invalid_head');
select set_config('test.pay', (public.save_payment(jsonb_build_object(
  'project_id', current_setting('test.p1'), 'pay_date', current_setting('test.today'), 'amount', 2500, 'mode', 'cash',
  'head_id', (select id from public.expense_heads where name = 'Power'), 'cost_code_id', (select id from public.cost_codes limit 1),
  'post_to_cash', true)) ->> 'id'), false);
select pg_temp.check((select status from public.payments where id = current_setting('test.pay')::uuid) = 'pending', 'head payment waits for approval');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.decide_payment(current_setting('test.pay')::uuid, 'approved');
select pg_temp.check((select category from public.cash_entries where payment_id = current_setting('test.pay')::uuid) = 'Payment · Power', 'approved head payment posts to cash');
select pg_temp.check((select cash from public.budget_summary(current_setting('test.p1')::uuid) where code = 'B1') = 2500, 'head payment counts against the BOQ item once');
select pg_temp.check(not exists (select 1 from public.party_dues(current_setting('test.p1')::uuid) where party_id is null), 'head payments are not party dues');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.expect_error(format($$select public.save_payment(jsonb_build_object('project_id', (select id from public.projects limit 1), 'pay_date', current_date - 1, 'amount', 1, 'mode', 'cash', 'head_id', %L))$$,
  (select id from public.expense_heads where org_id = current_setting('test.org')::uuid and name = 'Power')), '%');

select pg_temp.reset_user();
select 'ALL PHASE 6 TESTS PASSED';
