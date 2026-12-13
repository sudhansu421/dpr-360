-- Phase 6 fixture: data typed the old way (phases 1 to 5), so the test can
-- check that applying phase-6-masters.sql moves it into the masters.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'asha@acme.test', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'bala@beta.test', now()),
  ('00000000-0000-0000-0000-0000000000a3', 'eshan@acme.login', now()),
  ('00000000-0000-0000-0000-0000000000a4', 'anil@acme.login', now()),
  ('00000000-0000-0000-0000-0000000000a5', 'lalu@acme.login', now());

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000b1', 'role', 'authenticated')::text, false);
set role authenticated;
select public.create_organization('Beta Infra', 'beta', 'Bala K', 'bala');
insert into public.projects (name, client) values ('Beta Tower', 'Beta Client');
reset role;

select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000a1', 'role', 'authenticated')::text, false);
set role authenticated;
select public.create_organization('Acme Builders', 'acme', 'Asha Rao', 'asha');
insert into public.projects (name, client, engineer_name, pm_name)
  values ('Acme Mall', 'Odisha PWD', 'Ravi Kumar', 'Sunita Das'),
         ('Acme Bridge', ' odisha pwd ', 'ravi kumar', null);
insert into public.parties (name) values ('Kalinga Cement Agency'), ('Jena Labour Co.');
insert into public.workers (project_id, name, daily_wage, contractor_name)
select id, 'Ramesh Mason', 900, 'Jena Labour Co.' from public.projects where name = 'Acme Mall';
insert into public.workers (project_id, name, daily_wage, contractor_name)
select id, 'Hari Helper', 600, 'Mohanty Gang' from public.projects where name = 'Acme Mall';
insert into public.cost_codes (project_id, code, name, unit, qty, rate)
select id, 'B1', 'RCC columns', 'cum', 100, 7800 from public.projects where name = 'Acme Mall';
insert into public.materials (name, unit) values ('OPC 53 Cement', 'bag');
select public.save_dpr(jsonb_build_object(
  'project_id', (select id from public.projects where name = 'Acme Mall'),
  'report_date', public.org_today(public.current_org_id()) - 1, 'prepared_by', 'Pinky Sahu',
  'items', jsonb_build_array(jsonb_build_object('cost_code_id', (select id from public.cost_codes limit 1), 'qty', 5))));
select public.receive_grn(jsonb_build_object(
  'project_id', (select id from public.projects where name = 'Acme Mall'),
  'grn_date', public.org_today(public.current_org_id()) - 2,
  'party_id', (select id from public.parties where name = 'Kalinga Cement Agency'),
  'items', jsonb_build_array(jsonb_build_object('material_id', (select id from public.materials limit 1), 'qty', 100, 'rate', 300))));
insert into public.material_txns (project_id, txn_date, kind, material_id, qty, issued_to)
select p.id, public.org_today(p.org_id) - 1, 'out', m.id, 10, 'Jena Labour Co.'
from public.projects p, public.materials m where p.name = 'Acme Mall';
insert into public.material_txns (project_id, txn_date, kind, material_id, qty, issued_to)
select p.id, public.org_today(p.org_id) - 1, 'out', m.id, 5, 'Store Babu'
from public.projects p, public.materials m where p.name = 'Acme Mall';
insert into public.cash_entries (project_id, entry_date, kind, amount, category)
select id, public.org_today(org_id) - 1, 'in', 50000, 'Cash from office' from public.projects where name = 'Acme Mall';
insert into public.cash_entries (project_id, entry_date, kind, amount, category)
select id, public.org_today(org_id) - 1, 'out', 1200, 'Tea for visitors' from public.projects where name = 'Acme Mall';
reset role;
select set_config('request.jwt.claims', '', false);
