-- Phase 11 tests: no cash book mode may go below zero. Run on the phase 10
-- test database after phase 11 (see database/README.md). Uses the Acme
-- Mall site from the phase 6 fixture: cash 50,000 in and 1,200 out.
--
\set ON_ERROR_STOP 1
set client_min_messages = warning;
create or replace function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, false);
  execute 'set role authenticated';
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
grant execute on all functions in schema pg_temp to authenticated;

select set_config('test.p', (select id::text from public.projects where name = 'Acme Mall'), false);
select set_config('test.d', (current_date - 10)::text, false);
select set_config('test.head', (select h.id::text from public.expense_heads h join public.organizations o on o.id = h.org_id
  where o.org_code = 'acme' and h.kind = 'expense' limit 1), false);
select set_config('test.inhead', (select h.id::text from public.expense_heads h join public.organizations o on o.id = h.org_id
  where o.org_code = 'acme' and h.kind = 'income' limit 1), false);

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
create or replace function pg_temp.bal(p_mode text) returns numeric language sql as $$
  select coalesce(sum(case kind when 'in' then amount else -amount end), 0)
  from public.cash_entries where project_id = current_setting('test.p')::uuid and mode = p_mode $$;
select pg_temp.check(pg_temp.bal('cash') = 48800, 'starting cash in hand is 48,800');

-- Money out up to the balance is fine; one rupee more is refused
insert into public.cash_entries (project_id, entry_date, kind, amount, mode, head_id)
values (current_setting('test.p')::uuid, current_date, 'out', 48000, 'cash', current_setting('test.head')::uuid);
select pg_temp.expect_error($$insert into public.cash_entries (project_id, entry_date, kind, amount, mode, head_id)
  values (current_setting('test.p')::uuid, current_date, 'out', 801, 'cash', current_setting('test.head')::uuid)$$, 'negative_balance');
insert into public.cash_entries (project_id, entry_date, kind, amount, mode, head_id)
values (current_setting('test.p')::uuid, current_date, 'out', 800, 'cash', current_setting('test.head')::uuid);
select pg_temp.check(pg_temp.bal('cash') = 0, 'cash can be spent down to exactly zero');

-- Other modes keep their own balance: no bank money in, so no bank money out
select pg_temp.expect_error($$insert into public.cash_entries (project_id, entry_date, kind, amount, mode, head_id)
  values (current_setting('test.p')::uuid, current_date, 'out', 1, 'bank', current_setting('test.head')::uuid)$$, 'negative_balance');
select pg_temp.expect_error($$insert into public.cash_entries (project_id, entry_date, kind, amount, mode, head_id)
  values (current_setting('test.p')::uuid, current_date, 'out', 1, 'upi', current_setting('test.head')::uuid)$$, 'negative_balance');

-- Back-dated: a later balance is still checked
insert into public.cash_entries (project_id, entry_date, kind, amount, mode, head_id, narration)
values (current_setting('test.p')::uuid, current_setting('test.d')::date, 'in', 5000, 'upi', current_setting('test.inhead')::uuid, 'upi in');
insert into public.cash_entries (project_id, entry_date, kind, amount, mode, head_id, narration)
values (current_setting('test.p')::uuid, current_date - 2, 'out', 4000, 'upi', current_setting('test.head')::uuid, 'upi out');
select pg_temp.expect_error($$insert into public.cash_entries (project_id, entry_date, kind, amount, mode, head_id)
  values (current_setting('test.p')::uuid, current_setting('test.d')::date - 1, 'out', 1500, 'upi', current_setting('test.head')::uuid)$$, 'negative_balance');
select pg_temp.expect_error($$update public.cash_entries set amount = 3000 where narration = 'upi in'$$, 'negative_balance');
select pg_temp.expect_error($$update public.cash_entries set entry_date = current_date - 1 where narration = 'upi in'$$, 'negative_balance');
select pg_temp.expect_error($$update public.cash_entries set mode = 'bank' where narration = 'upi in'$$, 'negative_balance');
select pg_temp.expect_error($$update public.cash_entries set amount = 5001 where narration = 'upi out'$$, 'negative_balance');
select pg_temp.expect_error($$delete from public.cash_entries where narration = 'upi in'$$, 'negative_balance');
update public.cash_entries set amount = 4500 where narration = 'upi in';
update public.cash_entries set narration = 'upi out (fuel)', ref = 'V-1' where narration = 'upi out';
select pg_temp.check(pg_temp.bal('upi') = 500, 'harmless edits go through');

-- The error tells the user what went wrong
do $$
begin
  insert into public.cash_entries (project_id, entry_date, kind, amount, mode, head_id)
  values (current_setting('test.p')::uuid, current_date, 'out', 600, 'upi', current_setting('test.head')::uuid);
  raise exception 'should have failed';
exception when check_violation then
  declare h text;
  begin
    get stacked diagnostics h = pg_exception_hint;
    if h not like 'Not enough UPI balance. The balance on % would drop to ₹-100.00.%' then
      raise exception 'unexpected hint: %', h;
    end if;
  end;
end $$;
select pg_temp.check(true, 'hint names the mode and the amount');

-- An approved payment posted to the cash book is refused when cash is short
select pg_temp.expect_error(format($$select public.save_payment(%L::jsonb)$$, json_build_object(
  'project_id', current_setting('test.p'), 'pay_date', current_date, 'head_id', current_setting('test.head'),
  'amount', 100, 'mode', 'cash', 'post_to_cash', true)), 'negative_balance');
select pg_temp.check(not exists (select 1 from public.payments where amount = 100 and post_to_cash), 'refused payment was not saved');
insert into public.cash_entries (project_id, entry_date, kind, amount, mode, head_id)
values (current_setting('test.p')::uuid, current_date, 'in', 100, 'cash', current_setting('test.inhead')::uuid);
select public.save_payment(json_build_object(
  'project_id', current_setting('test.p'), 'pay_date', current_date, 'head_id', current_setting('test.head'),
  'amount', 100, 'mode', 'cash', 'post_to_cash', true)::jsonb);
select pg_temp.check(pg_temp.bal('cash') = 0, 'payment posts once there is cash');
select pg_temp.reset_user();

-- A site that went negative before phase 11 can still be put right
alter table public.cash_entries disable trigger cash_balance;
insert into public.cash_entries (org_id, project_id, entry_date, kind, amount, mode, head_id, narration)
select org_id, id, current_date - 3, 'out', 10000, 'cheque', current_setting('test.head')::uuid, 'old overspend' from public.projects where name = 'Acme Bridge';
alter table public.cash_entries enable trigger cash_balance;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
update public.cash_entries set narration = 'old overspend, noted' where narration = 'old overspend';
select pg_temp.check(true, 'legacy negative row can still be edited');
select pg_temp.expect_error($$insert into public.cash_entries (project_id, entry_date, kind, amount, mode, head_id)
  select id, current_date, 'out', 1, 'cheque', current_setting('test.head')::uuid from public.projects where name = 'Acme Bridge'$$, 'negative_balance');
insert into public.cash_entries (project_id, entry_date, kind, amount, mode, head_id)
select id, current_date - 4, 'in', 3000, 'cheque', current_setting('test.inhead')::uuid from public.projects where name = 'Acme Bridge';
update public.cash_entries set amount = 2000 where narration = 'old overspend, noted';
select pg_temp.check(true, 'money in and smaller money out are allowed while still short');
delete from public.cash_entries where narration = 'old overspend, noted';
select pg_temp.check(true, 'the overspend can be deleted');
select pg_temp.reset_user();

select 'ALL PHASE 11 TESTS PASSED';
