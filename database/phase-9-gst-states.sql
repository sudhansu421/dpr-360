-- =====================================================================
-- Nirvanta (DPR 360) · Phase 9 · State master and GSTIN / PAN checks
--
-- 1. A State master (states): name, GST state code ("21"), short code
--    ("OD") and a union territory flag. Each organisation gets its own
--    copy, seeded with every Indian state and union territory, kept in
--    Masters like the other lists (Masters create / edit / delete).
-- 2. Vendors (parties) and customers get a State, picked from that
--    master. It is required for every new record and can't be cleared.
-- 3. GSTIN and PAN are checked to the official format, server side:
--      PAN    AAAAA9999A, 4th letter = holder type (P, C, H, F, A, T, B,
--             L, J, G, K).
--      GSTIN  2-digit state code + PAN + entity number (1-9, A-Z) + 'Z'
--             + check character (base-36 Luhn checksum).
--    The PAN inside a GSTIN must match the PAN field, and the GSTIN's
--    first two digits must be the GST code of the record's State. A
--    missing PAN or State is filled from the GSTIN.
--
-- Existing records: the State is filled from the GSTIN where it can be.
-- Nothing already saved is rejected; the checks run only on a new
-- record or when the GSTIN, PAN or State is changed, so a record with
-- an old, wrong GSTIN can still be edited (the app flags it).
--
-- Run after phases 1-8 (see database/README.md).
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- 1. Format checks (pure functions, usable by anyone)
-- ---------------------------------------------------------------------
create or replace function public.is_valid_pan(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null and p ~ '^[A-Z]{3}[ABCFGHJLPTK][A-Z][0-9]{4}[A-Z]$';
$$;

create or replace function public.gstin_check_char(p text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  alphabet constant text := '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  total int := 0;
  v int;
  i int;
begin
  if p is null or char_length(p) < 14 then
    return null;
  end if;
  for i in 1..14 loop
    v := strpos(alphabet, substr(p, i, 1)) - 1;
    if v < 0 then
      return null;
    end if;
    -- weight 1 on odd positions, 2 on even ones (counting from 1)
    v := v * (case when i % 2 = 0 then 2 else 1 end);
    total := total + (v / 36) + (v % 36);
  end loop;
  return substr(alphabet, ((36 - (total % 36)) % 36) + 1, 1);
end;
$$;

create or replace function public.is_valid_gstin(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is not null
     and p ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'
     and public.is_valid_pan(substr(p, 3, 10))
     and substr(p, 15, 1) = public.gstin_check_char(p);
$$;

-- ---------------------------------------------------------------------
-- 2. State master
-- ---------------------------------------------------------------------
create table public.states (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null default public.current_org_id() references public.organizations (id) on delete cascade,
  name               text not null check (char_length(btrim(name)) between 2 and 60),
  gst_code           text not null check (gst_code ~ '^[0-9]{2}$'),
  short_code         text not null check (short_code ~ '^[A-Z]{2,5}$'),
  is_union_territory boolean not null default false,
  is_active          boolean not null default true,
  created_at         timestamptz not null default now(),
  created_by         uuid,
  updated_at         timestamptz not null default now(),
  updated_by         uuid,
  unique (id, org_id)
);
create unique index states_org_gst_code_uniq on public.states (org_id, gst_code);
create unique index states_org_short_code_uniq on public.states (org_id, short_code);
create unique index states_org_name_uniq on public.states (org_id, lower(btrim(name)));
comment on table public.states is 'State / union territory master with GST state codes. Vendors and customers pick their State from here.';

create trigger stamp_row before insert or update on public.states
  for each row execute function public.tg_stamp_row();

create or replace function public.seed_states(p_org_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.states (org_id, gst_code, name, short_code, is_union_territory)
  select p_org_id, d.code, d.name, d.short, d.ut
  from (values
    ('01', 'Jammu and Kashmir', 'JK', true),
    ('02', 'Himachal Pradesh', 'HP', false),
    ('03', 'Punjab', 'PB', false),
    ('04', 'Chandigarh', 'CH', true),
    ('05', 'Uttarakhand', 'UK', false),
    ('06', 'Haryana', 'HR', false),
    ('07', 'Delhi', 'DL', true),
    ('08', 'Rajasthan', 'RJ', false),
    ('09', 'Uttar Pradesh', 'UP', false),
    ('10', 'Bihar', 'BR', false),
    ('11', 'Sikkim', 'SK', false),
    ('12', 'Arunachal Pradesh', 'AR', false),
    ('13', 'Nagaland', 'NL', false),
    ('14', 'Manipur', 'MN', false),
    ('15', 'Mizoram', 'MZ', false),
    ('16', 'Tripura', 'TR', false),
    ('17', 'Meghalaya', 'ML', false),
    ('18', 'Assam', 'AS', false),
    ('19', 'West Bengal', 'WB', false),
    ('20', 'Jharkhand', 'JH', false),
    ('21', 'Odisha', 'OD', false),
    ('22', 'Chhattisgarh', 'CG', false),
    ('23', 'Madhya Pradesh', 'MP', false),
    ('24', 'Gujarat', 'GJ', false),
    ('26', 'Dadra and Nagar Haveli and Daman and Diu', 'DH', true),
    ('27', 'Maharashtra', 'MH', false),
    ('29', 'Karnataka', 'KA', false),
    ('30', 'Goa', 'GA', false),
    ('31', 'Lakshadweep', 'LD', true),
    ('32', 'Kerala', 'KL', false),
    ('33', 'Tamil Nadu', 'TN', false),
    ('34', 'Puducherry', 'PY', true),
    ('35', 'Andaman and Nicobar Islands', 'AN', true),
    ('36', 'Telangana', 'TS', false),
    ('37', 'Andhra Pradesh', 'AP', false),
    ('38', 'Ladakh', 'LA', true),
    ('96', 'Other Country', 'OC', false),
    ('97', 'Other Territory', 'OT', true)
  ) as d(code, name, short, ut)
  where not exists (
    select 1 from public.states s
    where s.org_id = p_org_id
      and (s.gst_code = d.code or s.short_code = d.short or lower(btrim(s.name)) = lower(d.name)));
end;
$$;

-- New organisations get the states along with the default heads.
create or replace function public.tg_seed_org_masters()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.seed_expense_heads(new.org_id);
  perform public.seed_states(new.org_id);
  return new;
end;
$$;

do $$
begin
  perform public.seed_states(o.id) from public.organizations o;
end;
$$;

-- A state's GST code can't change once a vendor or customer uses it,
-- or their GSTINs would stop matching.
create or replace function public.tg_guard_state_code()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.gst_code is distinct from old.gst_code
     and (exists (select 1 from public.parties where state_id = old.id)
          or exists (select 1 from public.customers where state_id = old.id)) then
    raise exception 'state_in_use' using errcode = 'check_violation',
      hint = 'Vendors or customers use this state, so its GST code can''t change.';
  end if;
  return new;
end;
$$;
create trigger guard_state_code before update of gst_code on public.states
  for each row execute function public.tg_guard_state_code();

-- ---------------------------------------------------------------------
-- 3. State on vendors and customers
-- ---------------------------------------------------------------------
alter table public.parties
  add column state_id uuid,
  add constraint parties_state_fk foreign key (state_id, org_id)
    references public.states (id, org_id) on delete restrict;
alter table public.customers
  add column state_id uuid,
  add constraint customers_state_fk foreign key (state_id, org_id)
    references public.states (id, org_id) on delete restrict;
create index parties_state_idx on public.parties (state_id);
create index customers_state_idx on public.customers (state_id);

-- Fill the State of existing records from their GSTIN (before the checks
-- below switch on, so nothing old is rejected).
update public.parties p set state_id = s.id
from public.states s
where p.state_id is null and p.gstin ~ '^[0-9]{2}'
  and s.org_id = p.org_id and s.gst_code = left(p.gstin, 2);
update public.customers c set state_id = s.id
from public.states s
where c.state_id is null and c.gstin ~ '^[0-9]{2}'
  and s.org_id = c.org_id and s.gst_code = left(c.gstin, 2);

-- ---------------------------------------------------------------------
-- 4. GSTIN / PAN / State checks on vendors and customers
-- ---------------------------------------------------------------------
create or replace function public.tg_check_tax_ids()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  is_new boolean := tg_op = 'INSERT';
  gstin_changed boolean;
  pan_changed boolean;
  state_changed boolean;
  state_code text;
begin
  new.gstin := nullif(upper(regexp_replace(coalesce(new.gstin, ''), '\s', '', 'g')), '');
  new.pan := nullif(upper(regexp_replace(coalesce(new.pan, ''), '\s', '', 'g')), '');

  gstin_changed := is_new or new.gstin is distinct from old.gstin;
  pan_changed := is_new or new.pan is distinct from old.pan;
  state_changed := is_new or new.state_id is distinct from old.state_id;

  if gstin_changed and new.gstin is not null and not public.is_valid_gstin(new.gstin) then
    raise exception 'invalid_gstin' using errcode = 'check_violation',
      hint = 'GSTIN is not valid. It has 15 characters: state code, PAN, entity number, Z and a check character.';
  end if;

  -- Fill what the GSTIN already tells us.
  if public.is_valid_gstin(new.gstin) then
    if new.pan is null then
      new.pan := substr(new.gstin, 3, 10);
      pan_changed := true;
    end if;
    if new.state_id is null then
      select s.id into new.state_id
      from public.states s
      where s.org_id = new.org_id and s.gst_code = left(new.gstin, 2) and s.is_active;
      state_changed := state_changed or new.state_id is not null;
    end if;
  end if;

  if pan_changed and new.pan is not null and not public.is_valid_pan(new.pan) then
    raise exception 'invalid_pan' using errcode = 'check_violation',
      hint = 'PAN is not valid. It looks like ABCDE1234F, and the 4th letter is the holder type (P, C, H, F, A, T, B, L, J, G or K).';
  end if;

  if new.state_id is null and (is_new or old.state_id is not null) then
    raise exception 'state_required' using errcode = 'check_violation', hint = 'Pick a state.';
  end if;

  if (gstin_changed or pan_changed or state_changed) and public.is_valid_gstin(new.gstin) then
    if new.pan is distinct from substr(new.gstin, 3, 10) then
      raise exception 'pan_gstin_mismatch' using errcode = 'check_violation',
        hint = 'The PAN must be the same as characters 3 to 12 of the GSTIN.';
    end if;
    select s.gst_code into state_code
    from public.states s where s.id = new.state_id and s.org_id = new.org_id;
    if state_code is distinct from left(new.gstin, 2) then
      raise exception 'state_gstin_mismatch' using errcode = 'check_violation',
        hint = 'The first two digits of the GSTIN must be the GST code of the selected state.';
    end if;
  end if;

  return new;
end;
$$;

create trigger check_tax_ids before insert or update on public.parties
  for each row execute function public.tg_check_tax_ids();
create trigger check_tax_ids before insert or update on public.customers
  for each row execute function public.tg_check_tax_ids();

-- ---------------------------------------------------------------------
-- 5. Row Level Security: like the other masters
-- ---------------------------------------------------------------------
alter table public.states enable row level security;
create policy states_select on public.states for select to authenticated
  using (org_id = public.current_org_id());
create policy states_insert on public.states for insert to authenticated
  with check (org_id = public.current_org_id() and public.has_perm('masters', 'c'));
create policy states_update on public.states for update to authenticated
  using (org_id = public.current_org_id() and public.has_perm('masters', 'e'))
  with check (org_id = public.current_org_id());
create policy states_delete on public.states for delete to authenticated
  using (org_id = public.current_org_id() and public.has_perm('masters', 'd'));

-- ---------------------------------------------------------------------
-- 6. Privileges
-- ---------------------------------------------------------------------
revoke all on public.states from anon;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.seed_states(uuid)', 'public.tg_seed_org_masters()',
    'public.tg_guard_state_code()', 'public.tg_check_tax_ids()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', fn);
  end loop;
  foreach fn in array array[
    'public.is_valid_pan(text)', 'public.is_valid_gstin(text)', 'public.gstin_check_char(text)'
  ] loop
    execute format('revoke all on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated', fn);
  end loop;
end;
$$;

commit;
