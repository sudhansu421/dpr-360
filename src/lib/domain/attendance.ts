/**
 * Attendance → days, overtime and wages. One rule, used by the register,
 * the wage sheet and the worker's own view, so the numbers always agree.
 *
 * - Hours = out − in. A day with no punch-out is open: it counts as one
 *   full day with no overtime and is flagged so a supervisor can correct it.
 * - Day credit: 1 if hours ≥ full-day hours, ½ if ≥ half-day hours, else 0.
 * - Overtime: hours beyond a full day, rounded down to the half hour.
 * - Wage: days × daily wage + OT hours × (daily wage ÷ full-day hours) × OT rate.
 */

export interface WageRules {
  full_day_hours: number;
  half_day_hours: number;
  ot_rate: number;
}

export interface Punch {
  worker_id: string;
  work_date: string;
  in_at: string;
  out_at: string | null;
}

export interface DayCredit {
  hours: number;
  days: 0 | 0.5 | 1;
  otHours: number;
  open: boolean;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function hoursWorked(inAt: string, outAt: string | null): number | null {
  if (!outAt) return null;
  const ms = new Date(outAt).getTime() - new Date(inAt).getTime();
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return round2(ms / 3_600_000);
}

export function dayCredit(punch: Pick<Punch, "in_at" | "out_at">, rules: WageRules): DayCredit {
  const hours = hoursWorked(punch.in_at, punch.out_at);
  if (hours === null) return { hours: 0, days: 1, otHours: 0, open: true };
  const days = hours >= rules.full_day_hours ? 1 : hours >= rules.half_day_hours ? 0.5 : 0;
  const otHours = days === 1 ? Math.floor((hours - rules.full_day_hours) * 2) / 2 : 0;
  return { hours, days, otHours, open: false };
}

export function wageFor(
  credit: Pick<DayCredit, "days" | "otHours">,
  dailyWage: number,
  rules: WageRules,
): number {
  const hourly = rules.full_day_hours > 0 ? dailyWage / rules.full_day_hours : 0;
  return round2(credit.days * dailyWage + credit.otHours * hourly * rules.ot_rate);
}

export interface WorkerLike {
  id: string;
  name: string;
  trade: string;
  daily_wage: number;
  contractor_name?: string | null;
}

export interface RegisterRow<W extends WorkerLike = WorkerLike> {
  worker: W;
  /** credit per date, for the days the worker punched in */
  byDate: Record<string, DayCredit>;
  days: number;
  otHours: number;
  wage: number;
  openDays: number;
}

export function buildRegister<W extends WorkerLike>(
  workers: W[],
  punches: Punch[],
  rules: WageRules,
): RegisterRow<W>[] {
  const byWorker = new Map<string, Punch[]>();
  for (const p of punches) {
    const list = byWorker.get(p.worker_id) ?? [];
    list.push(p);
    byWorker.set(p.worker_id, list);
  }
  return workers.map((worker) => {
    const row: RegisterRow<W> = { worker, byDate: {}, days: 0, otHours: 0, wage: 0, openDays: 0 };
    for (const p of byWorker.get(worker.id) ?? []) {
      const credit = dayCredit(p, rules);
      row.byDate[p.work_date] = credit;
      row.days += credit.days;
      row.otHours += credit.otHours;
      row.wage += wageFor(credit, worker.daily_wage, rules);
      if (credit.open) row.openDays++;
    }
    row.wage = round2(row.wage);
    return row;
  });
}

export function registerTotals(rows: RegisterRow[]) {
  return rows.reduce(
    (t, r) => ({
      days: t.days + r.days,
      otHours: t.otHours + r.otHours,
      wage: round2(t.wage + r.wage),
      openDays: t.openDays + r.openDays,
    }),
    { days: 0, otHours: 0, wage: 0, openDays: 0 },
  );
}

/** Head-count by trade for one day: the manpower section of the DPR. */
export function manpowerByTrade(
  workers: Pick<WorkerLike, "id" | "trade">[],
  punches: Pick<Punch, "worker_id">[],
): { trade: string; count: number }[] {
  const tradeOf = new Map(workers.map((w) => [w.id, w.trade]));
  const counts = new Map<string, number>();
  const seen = new Set<string>();
  for (const p of punches) {
    if (seen.has(p.worker_id)) continue;
    seen.add(p.worker_id);
    const trade = tradeOf.get(p.worker_id) ?? "Other";
    counts.set(trade, (counts.get(trade) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([trade, count]) => ({ trade, count }))
    .sort((a, b) => b.count - a.count || a.trade.localeCompare(b.trade));
}

export const TRADES = [
  "Mason",
  "Helper",
  "Carpenter",
  "Bar Bender",
  "Electrician",
  "Plumber",
  "Painter",
  "Welder",
  "Fitter",
  "Operator",
  "Driver",
  "Supervisor",
  "Other",
] as const;
