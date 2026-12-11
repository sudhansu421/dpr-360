-- Phase 3 security and workflow tests: materials, suppliers, requests,
-- POs, receipts, issues, stock. Run after phases 1, 2 and 3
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


-- ---------------------------------------------------------------------
-- Fixtures: Acme (admin Asha, PM Priya, engineer Eshan, store Sita,
-- accounts Anil, labour Lalu) with two projects, and Beta (Bala).
-- ---------------------------------------------------------------------
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'asha@acme.test', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'bala@beta.test', now()),
  ('00000000-0000-0000-0000-0000000000a2', 'priya@acme.login', now()),
  ('00000000-0000-0000-0000-0000000000a3', 'eshan@acme.login', now()),
  ('00000000-0000-0000-0000-0000000000a4', 'anil@acme.login', now()),
  ('00000000-0000-0000-0000-0000000000a5', 'lalu@acme.login', now()),
  ('00000000-0000-0000-0000-0000000000a7', 'sita@acme.login', now());

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select public.create_organization('Beta Infra', 'beta', 'Bala K', 'bala');
insert into public.projects (name) values ('Beta Tower');
insert into public.materials (name, unit) values ('Beta cement', 'bag');
insert into public.parties (name) values ('Beta Traders');
select set_config('test.beta_project', (select id::text from public.projects), false);
select set_config('test.beta_mat', (select id::text from public.materials), false);
select set_config('test.beta_party', (select id::text from public.parties), false);

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select public.create_organization('Acme Builders', 'acme', 'Asha Rao', 'asha');
insert into public.projects (name) values ('Acme Mall'), ('Acme Bridge');
select set_config('test.p1', (select id::text from public.projects where name = 'Acme Mall'), false);
select set_config('test.p2', (select id::text from public.projects where name = 'Acme Bridge'), false);
select set_config('test.org', public.current_org_id()::text, false);
insert into public.cost_codes (project_id, code, name, unit, qty, rate)
  values (current_setting('test.p1')::uuid, 'B1', 'RCC columns', 'cum', 100, 7800),
         (current_setting('test.p2')::uuid, 'X1', 'Bridge piers', 'cum', 10, 9000);
select set_config('test.cc1', (select id::text from public.cost_codes where code = 'B1'), false);
select set_config('test.cc2', (select id::text from public.cost_codes where code = 'X1'), false);

select pg_temp.as_service();
insert into public.profiles (id, org_id, login_name, full_name, role_id)
select u.id, current_setting('test.org')::uuid, u.login, u.fname, r.id
from (values
  ('00000000-0000-0000-0000-0000000000a2'::uuid, 'priya', 'Priya PM', 'pm'),
  ('00000000-0000-0000-0000-0000000000a3'::uuid, 'eshan', 'Eshan Engineer', 'engineer'),
  ('00000000-0000-0000-0000-0000000000a4'::uuid, 'anil', 'Anil Accounts', 'accounts'),
  ('00000000-0000-0000-0000-0000000000a5'::uuid, 'lalu', 'Lalu Labour', 'labour'),
  ('00000000-0000-0000-0000-0000000000a7'::uuid, 'sita', 'Sita Store', 'store')
) as u(id, login, fname, rkey)
join public.roles r on r.org_id = current_setting('test.org')::uuid and r.key = u.rkey;
insert into public.project_members (org_id, project_id, user_id)
select current_setting('test.org')::uuid, current_setting('test.p1')::uuid, u
from unnest(array['00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a3',
                  '00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a5',
                  '00000000-0000-0000-0000-0000000000a7']::uuid[]) u;

-- ---------------------------------------------------------------------
-- 1. Masters: materials and suppliers
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a7');
insert into public.materials (name, category, unit, min_stock) values
  ('OPC 53 Cement', 'Cement', 'bag', 100), ('TMT 12mm', 'Steel', 'MT', 0), ('River sand', 'Aggregates', 'cum', 0);
select set_config('test.cement', (select id::text from public.materials where name = 'OPC 53 Cement'), false);
select set_config('test.steel', (select id::text from public.materials where name = 'TMT 12mm'), false);
select set_config('test.sand', (select id::text from public.materials where name = 'River sand'), false);
select pg_temp.expect_error($$insert into public.materials (name, unit) values ('opc 53 cement ', 'bag')$$, '%materials_org_name_uniq%');
select pg_temp.check((select count(*) from public.materials) = 3, 'store sees only Acme materials');
select pg_temp.expect_error($$insert into public.parties (name) values ('Store cannot add')$$, '%row-level security%');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
insert into public.parties (name, gstin, phone) values ('Kalinga Cement Agency', '21AAAAA0000A1Z5', '9437000000');
insert into public.parties (name, kind) values ('Jena Labour Co.', 'contractor');
select set_config('test.supplier', (select id::text from public.parties where name = 'Kalinga Cement Agency'), false);
select set_config('test.contractor', (select id::text from public.parties where name = 'Jena Labour Co.'), false);
select pg_temp.expect_error($$insert into public.parties (name, gstin) values ('Bad GST', '123')$$, '%gstin%');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a5');
select pg_temp.check((select count(*) from public.materials) = 0, 'labour sees no materials');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from public.materials) = 1 and (select count(*) from public.parties) = 1, 'Beta sees only its masters');

-- ---------------------------------------------------------------------
-- 2. Material requests
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select set_config('test.mr1', (public.save_mr(jsonb_build_object(
  'project_id', current_setting('test.p1'), 'request_date', public.org_today(current_setting('test.org')::uuid),
  'required_by', public.org_today(current_setting('test.org')::uuid) + 3, 'remarks', 'For 2nd floor slab',
  'items', jsonb_build_array(
    jsonb_build_object('material_id', current_setting('test.cement'), 'qty', 200),
    jsonb_build_object('material_id', current_setting('test.steel'), 'qty', 4.5)))) ->> 'id'), false);
select pg_temp.check((select no from public.material_requests where id = current_setting('test.mr1')::uuid) = 'MR-001', 'first request is MR-001');
select pg_temp.check((select status from public.material_requests where id = current_setting('test.mr1')::uuid) = 'pending', 'engineer request waits for approval');
select pg_temp.expect_error($$insert into public.material_requests (org_id, project_id, no, request_date) values (current_setting('test.org')::uuid, current_setting('test.p1')::uuid, 'MR-999', current_date)$$, '%permission denied%');
select pg_temp.expect_error(format($$select public.save_mr(jsonb_build_object('project_id', %L, 'request_date', public.org_today(%L), 'items', jsonb_build_array(jsonb_build_object('material_id', %L, 'qty', 0))))$$,
  current_setting('test.p1'), current_setting('test.org'), current_setting('test.cement')), 'invalid_line');
select pg_temp.expect_error(format($$select public.save_mr(jsonb_build_object('project_id', %L, 'request_date', public.org_today(%L), 'items', jsonb_build_array(jsonb_build_object('material_id', %L, 'qty', 1))))$$,
  current_setting('test.p1'), current_setting('test.org'), current_setting('test.beta_mat')), 'invalid_material');
select pg_temp.expect_error(format($$select public.save_mr(jsonb_build_object('project_id', %L, 'request_date', public.org_today(%L), 'items', jsonb_build_array(jsonb_build_object('material_id', %L, 'qty', 1))))$$,
  current_setting('test.p2'), current_setting('test.org'), current_setting('test.cement')), 'not_allowed');
select pg_temp.expect_error(format($$select public.save_mr(jsonb_build_object('project_id', %L, 'request_date', public.org_today(%L) + 1, 'items', jsonb_build_array(jsonb_build_object('material_id', %L, 'qty', 1))))$$,
  current_setting('test.p1'), current_setting('test.org'), current_setting('test.cement')), 'invalid_date');
select pg_temp.expect_error($$select * from public.doc_counters$$, '%permission denied%');
select pg_temp.expect_error(format($$select public.decide_mr(%L, 'approved')$$, current_setting('test.mr1')), 'not_allowed');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.expect_error(format($$select public.decide_mr(%L, 'returned', '')$$, current_setting('test.mr1')), 'note_required');
select public.decide_mr(current_setting('test.mr1')::uuid, 'returned', 'Cut steel to 4 MT');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select public.save_mr(jsonb_build_object('id', current_setting('test.mr1'),
  'project_id', current_setting('test.p1'), 'request_date', public.org_today(current_setting('test.org')::uuid),
  'items', jsonb_build_array(
    jsonb_build_object('material_id', current_setting('test.cement'), 'qty', 200),
    jsonb_build_object('material_id', current_setting('test.steel'), 'qty', 4))));
select pg_temp.check((select status from public.material_requests where id = current_setting('test.mr1')::uuid) = 'pending', 'resubmitted request pending');
select pg_temp.check((select no from public.material_requests where id = current_setting('test.mr1')::uuid) = 'MR-001', 'number kept on edit');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select public.decide_mr(current_setting('test.mr1')::uuid, 'approved');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.expect_error(format($$select public.save_mr(jsonb_build_object('id', %L, 'project_id', %L, 'request_date', public.org_today(%L), 'items', jsonb_build_array(jsonb_build_object('material_id', %L, 'qty', 1))))$$,
  current_setting('test.mr1'), current_setting('test.p1'), current_setting('test.org'), current_setting('test.cement')), 'locked');
select pg_temp.check((select string_agg(action, ',' order by id) from public.approval_history where entity_id = current_setting('test.mr1')::uuid)
  = 'submitted,returned,resubmitted,approved', 'request approval history');

-- ---------------------------------------------------------------------
-- 3. Purchase orders
-- ---------------------------------------------------------------------
-- engineer can read POs but not raise them
select pg_temp.expect_error(format($$select public.save_po(jsonb_build_object('project_id', %L, 'po_date', public.org_today(%L), 'party_id', %L,
  'items', jsonb_build_array(jsonb_build_object('material_id', %L, 'qty', 1, 'rate', 1))))$$,
  current_setting('test.p1'), current_setting('test.org'), current_setting('test.supplier'), current_setting('test.cement')), 'not_allowed');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.expect_error(format($$select public.save_po(jsonb_build_object('project_id', %L, 'po_date', public.org_today(%L), 'party_id', %L,
  'items', jsonb_build_array(jsonb_build_object('material_id', %L, 'qty', 1, 'rate', 1))))$$,
  current_setting('test.p1'), current_setting('test.org'), current_setting('test.contractor'), current_setting('test.cement')), 'invalid_supplier');
select pg_temp.expect_error(format($$select public.save_po(jsonb_build_object('project_id', %L, 'po_date', public.org_today(%L), 'party_id', %L,
  'items', jsonb_build_array(jsonb_build_object('material_id', %L, 'qty', 1, 'rate', 1))))$$,
  current_setting('test.p1'), current_setting('test.org'), current_setting('test.beta_party'), current_setting('test.cement')), 'invalid_supplier');
select pg_temp.expect_error(format($$select public.save_po(jsonb_build_object('project_id', %L, 'po_date', public.org_today(%L), 'party_id', %L, 'cost_code_id', %L,
  'items', jsonb_build_array(jsonb_build_object('material_id', %L, 'qty', 1, 'rate', 1))))$$,
  current_setting('test.p1'), current_setting('test.org'), current_setting('test.supplier'), current_setting('test.cc2'), current_setting('test.cement')), 'invalid_boq_item');
select pg_temp.expect_error(format($$select public.save_po(jsonb_build_object('project_id', %L, 'po_date', public.org_today(%L), 'party_id', %L,
  'items', jsonb_build_array(jsonb_build_object('material_id', %L, 'qty', 1))))$$,
  current_setting('test.p1'), current_setting('test.org'), current_setting('test.supplier'), current_setting('test.cement')), 'invalid_line');

-- PM's PO against the request is approved at once and marks the request ordered
select set_config('test.po1', (public.save_po(jsonb_build_object(
  'project_id', current_setting('test.p1'), 'po_date', public.org_today(current_setting('test.org')::uuid),
  'party_id', current_setting('test.supplier'), 'mr_id', current_setting('test.mr1'), 'cost_code_id', current_setting('test.cc1'),
  'gst_pct', 28, 'terms', 'Delivery at site',
  'items', jsonb_build_array(
    jsonb_build_object('material_id', current_setting('test.cement'), 'qty', 200, 'rate', 380),
    jsonb_build_object('material_id', current_setting('test.steel'), 'qty', 4, 'rate', 62000)))) ->> 'id'), false);
select pg_temp.check((select no || status from public.purchase_orders where id = current_setting('test.po1')::uuid) = 'PO-001approved', 'PM PO approved as PO-001');
select pg_temp.check((select status from public.material_requests where id = current_setting('test.mr1')::uuid) = 'ordered', 'request marked ordered');
select pg_temp.expect_error(format($$select public.save_po(jsonb_build_object('project_id', %L, 'po_date', public.org_today(%L), 'party_id', %L, 'mr_id', %L,
  'items', jsonb_build_array(jsonb_build_object('material_id', %L, 'qty', 1, 'rate', 1))))$$,
  current_setting('test.p1'), current_setting('test.org'), current_setting('test.supplier'), current_setting('test.mr1'), current_setting('test.cement')), 'invalid_request');
delete from public.material_requests where id = current_setting('test.mr1')::uuid; -- RLS filters it out silently
select pg_temp.check(exists (select 1 from public.material_requests where id = current_setting('test.mr1')::uuid), 'ordered request not deleted');

-- with approvals on, a purchase-editor without Approve submits; the PM approves
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
update public.roles set permissions = permissions || '{"purchase":"vce"}' where key = 'engineer';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select set_config('test.po2', (public.save_po(jsonb_build_object(
  'project_id', current_setting('test.p1'), 'po_date', public.org_today(current_setting('test.org')::uuid),
  'party_id', current_setting('test.supplier'), 'gst_pct', 5,
  'items', jsonb_build_array(jsonb_build_object('material_id', current_setting('test.sand'), 'qty', 30, 'rate', 1800)))) ->> 'id'), false);
select pg_temp.check((select no || status from public.purchase_orders where id = current_setting('test.po2')::uuid) = 'PO-002pending', 'engineer PO pending as PO-002');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a7');
select pg_temp.expect_error(format($$select public.receive_grn(jsonb_build_object('project_id', %L, 'grn_date', public.org_today(%L), 'po_id', %L,
  'items', jsonb_build_array(jsonb_build_object('po_item_id', (select id from public.po_items where po_id = %L), 'qty', 1))))$$,
  current_setting('test.p1'), current_setting('test.org'), current_setting('test.po2'), current_setting('test.po2')), 'po_not_open');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select public.decide_po(current_setting('test.po2')::uuid, 'approved');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a3');
select pg_temp.expect_error(format($$select public.save_po(jsonb_build_object('id', %L, 'project_id', %L, 'po_date', public.org_today(%L), 'party_id', %L,
  'items', jsonb_build_array(jsonb_build_object('material_id', %L, 'qty', 1, 'rate', 1))))$$,
  current_setting('test.po2'), current_setting('test.p1'), current_setting('test.org'), current_setting('test.supplier'), current_setting('test.sand')), 'locked');

-- ---------------------------------------------------------------------
-- 4. Receiving against a PO, direct receipts, issues, stock
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a7');
select set_config('test.cement_line', (select id::text from public.po_items where po_id = current_setting('test.po1')::uuid and material_id = current_setting('test.cement')::uuid), false);
select set_config('test.grn1', (public.receive_grn(jsonb_build_object('project_id', current_setting('test.p1'),
  'grn_date', public.org_today(current_setting('test.org')::uuid), 'po_id', current_setting('test.po1'),
  'challan_no', 'CH-881', 'vehicle_no', 'od02ab1234',
  'items', jsonb_build_array(jsonb_build_object('po_item_id', current_setting('test.cement_line'), 'qty', 120)))) ->> 'id'), false);
select pg_temp.check((select no || coalesce(vehicle_no, '') from public.grns where id = current_setting('test.grn1')::uuid) = 'GRN-001OD02AB1234', 'GRN-001 saved, vehicle upper-cased');
select pg_temp.check((select rate from public.material_txns where grn_id = current_setting('test.grn1')::uuid) = 380, 'receipt takes the PO rate');
select pg_temp.check((select cost_code_id from public.material_txns where grn_id = current_setting('test.grn1')::uuid) = current_setting('test.cc1')::uuid, 'receipt carries the PO BOQ item');
select pg_temp.expect_error(format($$select public.receive_grn(jsonb_build_object('project_id', %L, 'grn_date', public.org_today(%L), 'po_id', %L,
  'items', jsonb_build_array(jsonb_build_object('po_item_id', %L, 'qty', 81))))$$,
  current_setting('test.p1'), current_setting('test.org'), current_setting('test.po1'), current_setting('test.cement_line')), 'over_receipt');
select pg_temp.check((select count(*) from public.grns) = 1, 'refused receipt left no GRN and used no number');
select public.receive_grn(jsonb_build_object('project_id', current_setting('test.p1'),
  'grn_date', public.org_today(current_setting('test.org')::uuid), 'po_id', current_setting('test.po1'), 'allow_excess', true,
  'items', jsonb_build_array(jsonb_build_object('po_item_id', current_setting('test.cement_line'), 'qty', 85))));
select pg_temp.check((select received from public.po_item_received(current_setting('test.p1')::uuid) where po_item_id = current_setting('test.cement_line')::uuid) = 205, 'PO line received 205 of 200');
select pg_temp.expect_error(format($$select public.receive_grn(jsonb_build_object('project_id', %L, 'grn_date', public.org_today(%L), 'po_id', %L,
  'items', jsonb_build_array(jsonb_build_object('po_item_id', (select id from public.po_items where po_id = %L), 'qty', 1))))$$,
  current_setting('test.p1'), current_setting('test.org'), current_setting('test.po1'), current_setting('test.po2')), 'invalid_line');
-- direct receipt without a PO
select public.receive_grn(jsonb_build_object('project_id', current_setting('test.p1'),
  'grn_date', public.org_today(current_setting('test.org')::uuid) - 1, 'party_id', current_setting('test.supplier'),
  'items', jsonb_build_array(jsonb_build_object('material_id', current_setting('test.cement'), 'qty', 50, 'rate', 400))));
select pg_temp.check((select string_agg(no, ',' order by no) from public.grns) = 'GRN-001,GRN-002,GRN-003', 'GRN numbers run in order');
select pg_temp.expect_error($$insert into public.material_txns (project_id, txn_date, kind, material_id, qty, rate, grn_id)
  select project_id, current_date, 'in', material_id, 1, 1, grn_id from public.material_txns limit 1$$, '%row-level security%');

-- issue to site
insert into public.material_txns (project_id, txn_date, kind, material_id, qty, used_for, issued_to)
  values (current_setting('test.p1')::uuid, public.org_today(current_setting('test.org')::uuid), 'out',
          current_setting('test.cement')::uuid, 175, '2nd floor slab', 'Jena Labour Co.');
select pg_temp.expect_error(format($$insert into public.material_txns (project_id, txn_date, kind, material_id, qty) values (%L, public.org_today(%L) + 1, 'out', %L, 1)$$,
  current_setting('test.p1'), current_setting('test.org'), current_setting('test.cement')), 'invalid_date');
select pg_temp.expect_error(format($$insert into public.material_txns (project_id, txn_date, kind, material_id, qty) values (%L, current_date, 'out', %L, 1)$$,
  current_setting('test.p1'), current_setting('test.beta_mat')), '%foreign key%');
-- stock: in 120 @380 + 85 @380 + 50 @400 = 255 bags worth 97,900; out 175 → 80 bags @ 383.92 avg
select pg_temp.check((select balance from public.stock_summary(current_setting('test.p1')::uuid) where material_id = current_setting('test.cement')::uuid) = 80, 'cement balance 80');
select pg_temp.check((select avg_rate from public.stock_summary(current_setting('test.p1')::uuid) where material_id = current_setting('test.cement')::uuid) = 383.92, 'weighted average rate');
select pg_temp.check((select value from public.stock_summary(current_setting('test.p1')::uuid) where material_id = current_setting('test.cement')::uuid) = 30713.73, 'stock value at average rate');
select pg_temp.check((select balance from public.stock_summary(current_setting('test.p1')::uuid, public.org_today(current_setting('test.org')::uuid) - 1) where material_id = current_setting('test.cement')::uuid) = 50, 'stock as of yesterday');
select pg_temp.check(not exists (select 1 from public.stock_summary(current_setting('test.p1')::uuid) where material_id = current_setting('test.sand')::uuid), 'untouched material without reorder level not listed');

-- accounts: reads stock and POs, cannot issue
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a4');
select pg_temp.check((select count(*) from public.stock_summary(current_setting('test.p1')::uuid)) >= 1, 'accounts sees stock');
select pg_temp.expect_error(format($$insert into public.material_txns (project_id, txn_date, kind, material_id, qty) values (%L, current_date, 'out', %L, 1)$$,
  current_setting('test.p1'), current_setting('test.cement')), '%row-level security%');

-- PO with receipts: locked, can't be returned or deleted, can be closed
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select pg_temp.expect_error(format($$select public.decide_po(%L, 'returned', 'change')$$, current_setting('test.po1')), 'invalid_state');
select pg_temp.expect_error(format($$select public.save_po(jsonb_build_object('id', %L, 'project_id', %L, 'po_date', public.org_today(%L), 'party_id', %L,
  'items', jsonb_build_array(jsonb_build_object('material_id', %L, 'qty', 1, 'rate', 1))))$$,
  current_setting('test.po1'), current_setting('test.p1'), current_setting('test.org'), current_setting('test.supplier'), current_setting('test.cement')), 'locked');
delete from public.purchase_orders where id = current_setting('test.po1')::uuid; -- PM has no delete right: filtered silently
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.expect_error(format($$delete from public.purchase_orders where id = %L$$, current_setting('test.po1')), '%violates foreign key%');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select public.set_po_closed(current_setting('test.po1')::uuid, true);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a7');
select pg_temp.expect_error(format($$select public.receive_grn(jsonb_build_object('project_id', %L, 'grn_date', public.org_today(%L), 'po_id', %L,
  'items', jsonb_build_array(jsonb_build_object('po_item_id', (select id from public.po_items where po_id = %L and material_id = %L), 'qty', 1))))$$,
  current_setting('test.p1'), current_setting('test.org'), current_setting('test.po1'), current_setting('test.po1'), current_setting('test.steel')), 'po_not_open');

-- deleting an unreceived PO releases its request
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a2');
select set_config('test.mr2', (public.save_mr(jsonb_build_object(
  'project_id', current_setting('test.p1'), 'request_date', public.org_today(current_setting('test.org')::uuid),
  'items', jsonb_build_array(jsonb_build_object('material_id', current_setting('test.sand'), 'qty', 10)))) ->> 'id'), false);
select pg_temp.check((select no || status from public.material_requests where id = current_setting('test.mr2')::uuid) = 'MR-002approved', 'approver request approved on save');
select set_config('test.po3', (public.save_po(jsonb_build_object(
  'project_id', current_setting('test.p1'), 'po_date', public.org_today(current_setting('test.org')::uuid),
  'party_id', current_setting('test.supplier'), 'mr_id', current_setting('test.mr2'),
  'items', jsonb_build_array(jsonb_build_object('material_id', current_setting('test.sand'), 'qty', 10, 'rate', 1700)))) ->> 'id'), false);
select pg_temp.check((select status from public.material_requests where id = current_setting('test.mr2')::uuid) = 'ordered', 'second request ordered');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
delete from public.purchase_orders where id = current_setting('test.po3')::uuid;
select pg_temp.check((select status from public.material_requests where id = current_setting('test.mr2')::uuid) = 'approved', 'deleting PO releases the request');

-- ---------------------------------------------------------------------
-- 5. Isolation, deletes, audit
-- ---------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select count(*) from public.purchase_orders) + (select count(*) from public.grns) + (select count(*) from public.material_txns) = 0, 'Beta sees no Acme purchase data');
select pg_temp.check((select count(*) from public.stock_summary(current_setting('test.p1')::uuid)) = 0, 'Beta gets no Acme stock');
select pg_temp.expect_error(format($$select public.decide_po(%L, 'approved')$$, current_setting('test.po2')), 'not_found');
select pg_temp.expect_error(format($$select public.receive_grn(jsonb_build_object('project_id', %L, 'grn_date', current_date, 'items', jsonb_build_array(jsonb_build_object('material_id', %L, 'qty', 1, 'rate', 1))))$$,
  current_setting('test.p1'), current_setting('test.beta_mat')), 'not_allowed');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000a1');
select pg_temp.expect_error(format($$delete from public.materials where id = %L$$, current_setting('test.cement')), '%violates foreign key%');
delete from public.grns where no = 'GRN-003';
select pg_temp.check((select balance from public.stock_summary(current_setting('test.p1')::uuid) where material_id = current_setting('test.cement')::uuid) = 30, 'deleting a GRN removes its stock');
select pg_temp.check(exists (select 1 from public.audit_log where entity = 'purchase_orders' and summary like '%PO-001%'), 'PO audit labelled by number');
select pg_temp.check(exists (select 1 from public.audit_log where entity = 'material_txns' and summary like '%Issue %'), 'issue audit labelled');

select pg_temp.reset_user();
select 'ALL PHASE 3 TESTS PASSED';
