-- Phase 9 fixture: vendors and customers saved before the state master
-- and the GSTIN checks existed. Run after phases 1-8, before phase 9.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000057a1', 'old@gst.test', now());
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-0000000057a1', 'role', 'authenticated')::text, false);
set role authenticated;
select public.create_organization('Legacy Gst', 'oldgst', 'Ola Old', 'ola') is not null;
insert into public.parties (name, gstin, pan) values
  ('Old valid vendor', '21ABCPM1234F1ZF', 'ABCPM1234F'),        -- state filled from GSTIN
  ('Old wrong vendor', '19AAAHJHJKANMZO', 'ABCDE1234F'),        -- invalid GSTIN, kept and flagged
  ('Old no-gst vendor', null, null);                            -- no state can be found
insert into public.customers (name, gstin) values
  ('Old customer', '27AAPFU0939F1ZV');
reset role;
select set_config('request.jwt.claims', '', false);
