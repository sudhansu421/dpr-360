-- =====================================================================
-- Nirvanta (DPR 360) · Phase 11 · No negative balance in the cash book
--
-- Each mode of a site's cash book (cash in hand, bank, UPI, cheque) keeps
-- its own running balance, in the order the cash book shows it: by date,
-- then by when the row was entered. A save that would take any of those
-- balances below zero, on its own date or on any later row, is refused
-- with `negative_balance` and a hint naming the mode, the date and the
-- amount it would drop to.
--
-- Checked on every write that can lower a balance: money out added, money
-- in deleted, an amount, mode, kind or date changed, and an approved
-- payment posted to the cash book (save_payment / decide_payment write
-- that row, so the approval itself is refused).
--
-- Changes that only raise a balance (money in added, money out deleted or
-- reduced on the same date) are always allowed, so a site that already
-- went negative before this phase can be put right, and edits that don't
-- touch the amount (narration, reference, head) never trip the check.
-- A per-site, per-mode advisory lock stops two saves at the same moment
-- from both getting through.
--
-- Run after phases 1-10 (see database/README.md).
-- =====================================================================
begin;

create or replace function public.check_cash_balance(p_project_id uuid, p_mode text, p_from date)
returns void
language plpgsql
security definer  -- sees every row of the site, whatever RLS shows the user
set search_path = ''
as $$
declare
  low_date date;
  low_bal numeric;
begin
  perform pg_advisory_xact_lock(hashtextextended('cash:' || p_project_id::text || ':' || p_mode, 0));
  select t.entry_date, t.bal into low_date, low_bal
  from (
    select e.entry_date, e.created_at, e.id,
           sum(case e.kind when 'in' then e.amount else -e.amount end)
             over (order by e.entry_date, e.created_at, e.id) as bal
    from public.cash_entries e
    where e.project_id = p_project_id and e.mode = p_mode
  ) t
  where t.entry_date >= p_from and t.bal < 0
  order by t.entry_date, t.created_at, t.id
  limit 1;

  if low_date is not null then
    raise exception 'negative_balance' using errcode = 'check_violation',
      hint = format('Not enough %s. The balance on %s would drop to ₹%s. Add the money in first, or lower the amount.',
        case p_mode when 'cash' then 'cash in hand' when 'bank' then 'bank balance'
                    when 'upi' then 'UPI balance' else 'cheque balance' end,
        to_char(low_date, 'DD-MM-YYYY'),
        to_char(low_bal, 'FM999999999999990.00'));
  end if;
end;
$$;

create or replace function public.tg_cash_balance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.kind = 'out' then
      perform public.check_cash_balance(new.project_id, new.mode, new.entry_date);
    end if;
  elsif tg_op = 'DELETE' then
    if old.kind = 'in' then
      perform public.check_cash_balance(old.project_id, old.mode, old.entry_date);
    end if;
  else
    if new.project_id = old.project_id and new.mode = old.mode and new.entry_date = old.entry_date then
      -- same place in the book: only a lower signed amount can hurt
      if (case new.kind when 'in' then new.amount else -new.amount end)
         < (case old.kind when 'in' then old.amount else -old.amount end) then
        perform public.check_cash_balance(new.project_id, new.mode, new.entry_date);
      end if;
    elsif new.project_id = old.project_id and new.mode = old.mode then
      perform public.check_cash_balance(new.project_id, new.mode, least(new.entry_date, old.entry_date));
    else
      if new.kind = 'out' then
        perform public.check_cash_balance(new.project_id, new.mode, new.entry_date);
      end if;
      if old.kind = 'in' then
        perform public.check_cash_balance(old.project_id, old.mode, old.entry_date);
      end if;
    end if;
  end if;
  return null;
end;
$$;

create trigger cash_balance
  after insert or delete or update of project_id, entry_date, kind, amount, mode
  on public.cash_entries
  for each row execute function public.tg_cash_balance();

create index cash_entries_balance_idx on public.cash_entries (project_id, mode, entry_date, created_at, id);

revoke all on function public.check_cash_balance(uuid, text, date) from public, anon, authenticated;
revoke all on function public.tg_cash_balance() from public, anon, authenticated;

commit;
