-- =====================================================================
-- Nirvanta (DPR 360) · Phase 10 · One vendor / customer per GSTIN
--
-- Two vendors in the same organisation can't have the same GSTIN, and
-- neither can two customers. Several vendors (or customers) may share a
-- PAN when their GSTINs differ (one business registered in several
-- states, or several registrations in one state). A vendor and a customer
-- may share a GSTIN (the same business can be both).
--
-- Checked when a GSTIN is added or changed, like the phase 9 checks, so
-- duplicates saved before this phase don't block other edits; the app
-- flags them. A per-org, per-GSTIN advisory lock stops two saves at the
-- same moment from both getting through.
--
-- Run after phases 1-9 (see database/README.md).
-- =====================================================================
begin;

create or replace function public.tg_unique_gstin()
returns trigger
language plpgsql
security definer  -- sees every row of the org, whatever RLS shows the user
set search_path = ''
as $$
declare
  taken text;
begin
  if new.gstin is null or (tg_op = 'UPDATE' and new.gstin is not distinct from old.gstin) then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(tg_table_name || ':' || new.org_id::text || ':' || new.gstin, 0));
  if tg_table_name = 'parties' then
    select p.name into taken from public.parties p
    where p.org_id = new.org_id and p.gstin = new.gstin and p.id <> new.id limit 1;
  else
    select c.name into taken from public.customers c
    where c.org_id = new.org_id and c.gstin = new.gstin and c.id <> new.id limit 1;
  end if;
  if taken is not null then
    raise exception 'duplicate_gstin' using errcode = 'check_violation',
      hint = format('%s already has GSTIN %s. Use that record, or check the number.', taken, new.gstin);
  end if;
  return new;
end;
$$;

-- Runs after check_tax_ids ('u' > 'c'), so the GSTIN is already cleaned up.
create trigger unique_gstin before insert or update of gstin on public.parties
  for each row execute function public.tg_unique_gstin();
create trigger unique_gstin before insert or update of gstin on public.customers
  for each row execute function public.tg_unique_gstin();

create index parties_org_gstin_idx on public.parties (org_id, gstin) where gstin is not null;
create index customers_org_gstin_idx on public.customers (org_id, gstin) where gstin is not null;

revoke all on function public.tg_unique_gstin() from public, anon, authenticated;

commit;
