import { describe, expect, it } from "vitest";

import { buildRegister, dayCredit, manpowerByTrade, registerTotals, wageFor } from "./attendance";

const rules = { full_day_hours: 8, half_day_hours: 4, ot_rate: 1.5 };
const at = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 5, h, m)).toISOString();

describe("dayCredit", () => {
  it("full day with overtime rounded down to the half hour", () => {
    expect(dayCredit({ in_at: at(3, 30), out_at: at(13, 10) }, rules)).toEqual({
      hours: 9.67,
      days: 1,
      otHours: 1.5,
      open: false,
    });
  });
  it("half day and short day", () => {
    expect(dayCredit({ in_at: at(3), out_at: at(8) }, rules).days).toBe(0.5);
    expect(dayCredit({ in_at: at(3), out_at: at(6, 59) }, rules).days).toBe(0);
  });
  it("exactly the threshold counts", () => {
    expect(dayCredit({ in_at: at(3), out_at: at(11) }, rules)).toMatchObject({
      days: 1,
      otHours: 0,
    });
    expect(dayCredit({ in_at: at(3), out_at: at(7) }, rules).days).toBe(0.5);
  });
  it("open punch counts one day, flagged", () => {
    expect(dayCredit({ in_at: at(3), out_at: null }, rules)).toEqual({
      hours: 0,
      days: 1,
      otHours: 0,
      open: true,
    });
  });
});

describe("wages", () => {
  it("adds overtime at the OT rate", () => {
    // 800/day → 100/hour; 2 OT hours × 100 × 1.5 = 300
    expect(wageFor({ days: 1, otHours: 2 }, 800, rules)).toBe(1100);
    expect(wageFor({ days: 0.5, otHours: 0 }, 750, rules)).toBe(375);
  });
  it("builds a register with totals", () => {
    const workers = [
      { id: "w1", name: "Ramu", trade: "Mason", daily_wage: 800 },
      { id: "w2", name: "Shyam", trade: "Helper", daily_wage: 600 },
    ];
    const punches = [
      { worker_id: "w1", work_date: "2026-12-05", in_at: at(3), out_at: at(13) },
      { worker_id: "w1", work_date: "2026-12-06", in_at: at(3), out_at: null },
      { worker_id: "w2", work_date: "2026-12-05", in_at: at(3), out_at: at(8) },
    ];
    const rows = buildRegister(workers, punches, rules);
    expect(rows[0]).toMatchObject({ days: 2, otHours: 2, wage: 1900, openDays: 1 });
    expect(rows[1]).toMatchObject({ days: 0.5, wage: 300 });
    expect(registerTotals(rows)).toEqual({ days: 2.5, otHours: 2, wage: 2200, openDays: 1 });
  });
});

describe("manpowerByTrade", () => {
  it("counts each worker once, biggest trade first", () => {
    const workers = [
      { id: "a", trade: "Mason" },
      { id: "b", trade: "Helper" },
      { id: "c", trade: "Helper" },
    ];
    expect(
      manpowerByTrade(workers, [
        { worker_id: "a" },
        { worker_id: "b" },
        { worker_id: "c" },
        { worker_id: "c" },
      ]),
    ).toEqual([
      { trade: "Helper", count: 2 },
      { trade: "Mason", count: 1 },
    ]);
  });
});
