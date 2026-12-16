-- Phase 10 tests: no two vendors (or two customers) of an org share a
-- GSTIN; a shared PAN with different GSTINs is fine. Run after phases 1-9,
-- the phase 9 fixture and tests, and phase 10 (see
-- database/README.md).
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

-- A duplicate saved before phase 10 (trigger off to stand in for an older row)
alter table public.parties disable trigger unique_gstin;
insert into public.parties (org_id, name, gstin)
select id, 'Old duplicate', '21ABCPM1234F1ZF' from public.organizations where org_code = 'oldgst';
alter table public.parties enable trigger unique_gstin;

select pg_temp.as_user('00000000-0000-0000-0000-0000000057a1');
select pg_temp.check((select count(*) from public.parties where gstin = '21ABCPM1234F1ZF') = 2, 'legacy duplicate is there');
update public.parties set phone = '9111111111' where name = 'Old duplicate';
select pg_temp.check(true, 'legacy duplicate can still be edited');

select pg_temp.expect_error($$insert into public.parties (name, gstin) values ('Second Vendor', '21ABCPM1234F1ZF')$$, 'duplicate_gstin');
select pg_temp.expect_error($$insert into public.parties (name, gstin) values ('Lower Case', '21abcpm1234f1zf')$$, 'duplicate_gstin');
select pg_temp.expect_error($$update public.parties set gstin = '21ABCPM1234F1ZF' where name = 'Old no-gst vendor'$$, 'duplicate_gstin');

-- Same PAN, another state / another registration: allowed
insert into public.parties (name, gstin) values ('Branch WB', '19ABCPM1234F1Z0');
insert into public.parties (name, gstin) values ('Branch OD 2', '21ABCPM1234F2ZE');
select pg_temp.check((select count(*) from public.parties where pan = 'ABCPM1234F') = 4, 'same PAN with different GSTINs is allowed');

-- Customers: separate from vendors, but no duplicates among themselves
insert into public.customers (name, gstin) values ('Vendor Too', '21ABCPM1234F1ZF');
select pg_temp.check(true, 'a customer may share a vendor''s GSTIN');
select pg_temp.expect_error($$insert into public.customers (name, gstin) values ('Copy', '21ABCPM1234F1ZF')$$, 'duplicate_gstin');
select pg_temp.reset_user();

-- Another org may use the same GSTIN
select pg_temp.as_user('00000000-0000-0000-0000-0000000057a2');
insert into public.parties (name, gstin) values ('Other Org Vendor', '21ABCPM1234F1ZF');
select pg_temp.check(true, 'another org can have the same GSTIN');
select pg_temp.reset_user();

select 'ALL PHASE 10 TESTS PASSED';
