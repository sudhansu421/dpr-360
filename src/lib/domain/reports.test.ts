import { describe, expect, it } from "vitest";

import { auditChanges } from "./audit";
import { buildRegister } from "./attendance";
import {
  buildBudget,
  buildCashBook,
  buildDprSummary,
  buildDues,
  buildMovement,
  buildPoRegister,
  buildProgress,
  buildRollout,
  buildStockRegister,
  buildWageSheet,
  formatCell,
  normalizePeriod,
  periodPresets,
  reportsFor,
  rolloutStage,
  tableToCsv,
  type RolloutForReport,
} from "./reports";
import type { ModuleKey } from "./permissions";

const TODAY = "2026-12-12";

describe("report access", () => {
  const canOnly =
    (...mods: ModuleKey[]) =>
    (m: ModuleKey) =>
      mods.includes(m);
  it("needs Reports view", () => {
    expect(reportsFor(canOnly("dpr", "cash"))).toEqual([]);
  });
  it("lists only reports whose module the role can see", () => {
    const ids = reportsFor(canOnly("reports", "material")).map((r) => r.id);
    expect(ids).toEqual(["stock", "movement", "rollout"]);
  });
  it("store keeper with purchase view also gets the PO register", () => {
    const ids = reportsFor(canOnly("reports", "material", "purchase")).map((r) => r.id);
    expect(ids).toContain("po");
    expect(ids).not.toContain("cash");
  });
});

describe("period", () => {
  it("defaults to this month to date", () => {
    expect(normalizePeriod(undefined, undefined, TODAY)).toEqual({ from: "2026-12-01", to: TODAY });
  });
  it("swaps a reversed range and caps at today", () => {
    expect(normalizePeriod("2026-12-10", "2026-12-05", TODAY)).toEqual({
      from: "2026-12-05",
      to: "2026-12-10",
    });
    expect(normalizePeriod("2026-12-01", "2027-01-05", TODAY).to).toBe(TODAY);
  });
  it("ignores junk and keeps at most a year", () => {
    expect(normalizePeriod("2026-02-30", "x", TODAY)).toEqual({ from: "2026-12-01", to: TODAY });
    expect(normalizePeriod("2020-01-01", TODAY, TODAY).from).toBe("2025-12-12");
  });
  it("financial year starts in April", () => {
    expect(periodPresets(TODAY).find((p) => p.label === "This financial year")?.from).toBe(
      "2026-04-01",
    );
    expect(periodPresets("2027-02-01").find((p) => p.label === "This financial year")?.from).toBe(
      "2026-04-01",
    );
    expect(periodPresets(TODAY).find((p) => p.label === "Last month")).toMatchObject({
      from: "2026-11-01",
      to: "2026-11-30",
    });
  });
});

describe("cells and CSV", () => {
  it("formats Indian money and quantities", () => {
    expect(formatCell(1234567.5, "money")).toBe("12,34,567.50");
    expect(formatCell(2.125, "qty")).toBe("2.125");
    expect(formatCell(12.34, "pct")).toBe("12.3%");
    expect(formatCell("2026-12-05", "date")).toBe("05-12-2026");
    expect(formatCell(null, "money")).toBe("");
  });
  it("CSV keeps plain numbers and adds a header block", () => {
    const t = buildDues([
      {
        name: "A",
        kind: "supplier",
        bills_count: 1,
        billed: 1000,
        deductions: 0,
        payable: 1000,
        paid: 400,
        pending: 0,
        outstanding: 600,
        overdue: 0,
        last_bill: "2026-12-01",
      },
    ]);
    const rows = tableToCsv(t, ["Acme", "Outstanding dues"]);
    expect(rows[0]).toEqual(["Acme"]);
    expect(rows[2]).toEqual([]);
    const header = rows[3]!;
    const line = rows[4]!;
    expect(line[header.indexOf("Outstanding")]).toBe(600);
    expect(line[header.indexOf("Last bill")]).toBe("01-12-2026");
  });
});

describe("DPR summary", () => {
  it("one row per work item, DPR details on the first, sorted by date", () => {
    const t = buildDprSummary(
      [
        {
          report_date: "2026-12-03",
          status: "approved",
          weather: "Sunny",
          prepared_by: null,
          hindrance: "Rain",
          manpower: 12,
          items: [
            {
              sort: 2,
              code: "B2",
              name: "Brickwork",
              unit: "cum",
              location: "L1",
              qty: 4,
              labour_nos: 6,
              remarks: null,
            },
            {
              sort: 1,
              code: "B1",
              name: "RCC",
              unit: "cum",
              location: null,
              qty: 2.5,
              labour_nos: 4,
              remarks: "ok",
            },
          ],
        },
        {
          report_date: "2026-12-01",
          status: "pending",
          weather: "Cloudy",
          prepared_by: null,
          hindrance: null,
          manpower: 0,
          items: [],
        },
      ],
      "2026-12-01",
      "2026-12-03",
    );
    expect(t.rows.map((r) => [r["date"], r["code"], r["manpower"]])).toEqual([
      ["2026-12-01", "", 0],
      ["2026-12-03", "B1", 12],
      ["2026-12-03", "B2", null],
    ]);
    expect(t.summary?.find((s) => s.label === "DPRs filed")?.value).toBe(2);
    expect(t.notes).toEqual(["No DPR on 1 of 3 days."]);
  });
});

describe("work progress", () => {
  it("splits period and to-date, flags over-runs", () => {
    const t = buildProgress(
      [
        { id: "a", code: "B1", name: "RCC", unit: "cum", qty: 10, sort: 1 },
        { id: "b", code: "B2", name: "Brick", unit: "cum", qty: 5, sort: 2 },
      ],
      [
        { cost_code_id: "a", report_date: "2026-11-20", qty: 3 },
        { cost_code_id: "a", report_date: "2026-12-02", qty: 2 },
        { cost_code_id: "b", report_date: "2026-12-05", qty: 6 },
        { cost_code_id: "b", report_date: "2026-12-20", qty: 9 },
      ],
      "2026-12-01",
      "2026-12-10",
    );
    expect(t.rows[0]).toMatchObject({
      period_qty: 2,
      todate_qty: 5,
      balance_qty: 5,
      pct: 50,
      _tone: null,
    });
    expect(t.rows[1]).toMatchObject({ period_qty: 6, todate_qty: 6, pct: 120, _tone: "danger" });
  });
});

describe("wage sheet", () => {
  const rules = { full_day_hours: 8, half_day_hours: 4, ot_rate: 1 };
  const workers = [
    { id: "w1", name: "Ramesh", trade: "Mason", daily_wage: 800 },
    { id: "w2", name: "Idle", trade: "Helper", daily_wage: 500 },
  ];
  const punches = [
    {
      worker_id: "w1",
      work_date: "2026-12-01",
      in_at: "2026-12-01T03:30:00Z",
      out_at: "2026-12-01T13:30:00Z",
    },
    { worker_id: "w1", work_date: "2026-12-02", in_at: "2026-12-02T03:30:00Z", out_at: null },
  ];
  it("nets advances and skips workers with nothing in the period", () => {
    const t = buildWageSheet(buildRegister(workers, punches, rules), new Map([["w1", 300]]));
    expect(t.rows).toHaveLength(1);
    // 10 h day: 1 day + 2 h OT at 100/h, plus an open day = 2 days
    expect(t.rows[0]).toMatchObject({
      days: 2,
      ot: 2,
      wage: 1800,
      advance: 300,
      net: 1500,
      open: 1,
      _tone: "warning",
    });
    expect(t.totals).toMatchObject({ wage: 1800, advance: 300, net: 1500 });
  });
  it("hides advance columns without cash rights", () => {
    const t = buildWageSheet(buildRegister(workers, punches, rules), null);
    expect(t.columns.map((c) => c.key)).not.toContain("advance");
    expect(t.notes?.some((n) => n.includes("can't see the cash book"))).toBe(true);
  });
});

describe("stock register", () => {
  it("period movement is closing minus opening", () => {
    const base = {
      name: "Cement",
      category: "Cement",
      unit: "bag",
      min_stock: 50,
      avg_rate: 0,
      value: 0,
    };
    const t = buildStockRegister(
      [{ ...base, material_id: "m", in_qty: 100, out_qty: 40, balance: 60 }],
      [
        {
          ...base,
          material_id: "m",
          in_qty: 150,
          out_qty: 120,
          balance: 30,
          avg_rate: 400,
          value: 12000,
        },
        {
          ...base,
          material_id: "n",
          name: "Sand",
          in_qty: 0,
          out_qty: 0,
          balance: 0,
          min_stock: 10,
        },
      ],
    );
    expect(t.rows[0]).toMatchObject({
      opening: 60,
      received: 50,
      issued: 80,
      closing: 30,
      flag: "Low",
    });
    expect(t.rows[1]).toMatchObject({ opening: 0, received: 0, flag: "Out of stock" });
    expect(t.totals?.["value"]).toBe(12000);
  });
});

describe("movement, POs, budget, cash, dues", () => {
  it("movement amounts only for receipts", () => {
    const t = buildMovement([
      {
        txn_date: "2026-12-02",
        kind: "out",
        qty: 5,
        rate: null,
        material: "Cement",
        unit: "bag",
        grn_no: null,
        challan: null,
        supplier: null,
        po_no: null,
        used_for: "Columns",
        issued_to: "Mason gang",
        boq: "B1 RCC",
      },
      {
        txn_date: "2026-12-01",
        kind: "in",
        qty: 10,
        rate: 400,
        material: "Cement",
        unit: "bag",
        grn_no: "GRN-001",
        challan: "C9",
        supplier: "KCA",
        po_no: "PO-001",
        used_for: null,
        issued_to: null,
        boq: null,
      },
    ]);
    expect(t.rows[0]).toMatchObject({
      type: "Receipt",
      ref: "GRN-001 / PO-001",
      amount: 4000,
      party: "KCA",
    });
    expect(t.rows[1]).toMatchObject({
      type: "Issue",
      amount: null,
      party: "Mason gang",
      detail: "Columns · B1 RCC",
    });
    expect(t.totals?.["amount"]).toBe(4000);
  });
  it("PO register totals and received share", () => {
    const t = buildPoRegister([
      {
        no: "PO-002",
        po_date: "2026-12-05",
        supplier: "B",
        mr_no: null,
        state: "pending",
        subtotal: 100,
        gst: 18,
        total: 118,
        received_value: 0,
        lines: 1,
      },
      {
        no: "PO-001",
        po_date: "2026-12-01",
        supplier: "A",
        mr_no: "MR-001",
        state: "part",
        subtotal: 1000,
        gst: 180,
        total: 1180,
        received_value: 250,
        lines: 2,
      },
    ]);
    expect(t.rows[0]).toMatchObject({ no: "PO-001", pct: 25, status: "Partly received" });
    expect(t.totals).toMatchObject({ total: 1298 });
    expect(t.summary?.[1]?.value).toBe(1180);
  });
  it("budget flags over 90% and untagged spend", () => {
    const t = buildBudget([
      {
        code: "B1",
        name: "RCC",
        unit: "cum",
        budget: 1000,
        committed: 200,
        billed: 500,
        cash: 250,
        actual: 750,
        balance: 50,
      },
      {
        code: null,
        name: "Not tagged",
        unit: null,
        budget: 0,
        committed: 0,
        billed: 0,
        cash: 90,
        actual: 90,
        balance: -90,
      },
    ]);
    expect(t.rows[0]).toMatchObject({ used: 95, _tone: "warning" });
    expect(t.rows[1]).toMatchObject({ _tone: "danger" });
    expect(t.totals).toMatchObject({ actual: 840, used: 104 });
  });
  it("cash book runs from the opening", () => {
    const t = buildCashBook(
      [
        {
          entry_date: "2026-12-02",
          kind: "out",
          amount: 700,
          category: "Fuel",
          mode: "cash",
          ref: null,
          particulars: "",
        },
        {
          entry_date: "2026-12-01",
          kind: "in",
          amount: 500,
          category: "Cash from office",
          mode: "cash",
          ref: null,
          particulars: "",
        },
      ],
      300,
    );
    expect(t.rows.map((r) => r["balance"])).toEqual([300, 800, 100]);
    expect(t.totals).toMatchObject({ in: 500, out: 700, balance: 100 });
  });
  it("dues sorted by outstanding, overdue flagged", () => {
    const d = {
      kind: "contractor",
      bills_count: 1,
      billed: 0,
      deductions: 0,
      payable: 0,
      paid: 0,
      pending: 0,
      last_bill: null,
    };
    const t = buildDues([
      { ...d, name: "Small", outstanding: 10, overdue: 0 },
      { ...d, name: "Big", outstanding: 900, overdue: 100 },
    ]);
    expect(t.rows.map((r) => r["party"])).toEqual(["Big", "Small"]);
    expect(t.rows[0]?._tone).toBe("danger");
    expect(t.rows[0]?.["kind"]).toBe("Contractor");
  });
});

describe("rollout", () => {
  const site: RolloutForReport = {
    name: "Mall",
    status: "ongoing",
    boq_items: 10,
    active_workers: 5,
    members: 3,
    first_dpr_date: "2026-12-01",
    last_dpr_date: "2026-12-11",
    dprs_7d: 6,
    approved_7d: 5,
    pending_dprs: 1,
    last_punch_date: TODAY,
    punch_days_7d: 7,
  };
  it("stages", () => {
    expect(rolloutStage(site, TODAY)).toBe("live");
    expect(rolloutStage({ ...site, last_dpr_date: "2026-12-09" }, TODAY)).toBe("lapsed");
    expect(rolloutStage({ ...site, last_dpr_date: null }, TODAY)).toBe("not_started");
    expect(rolloutStage({ ...site, boq_items: 0 }, TODAY)).toBe("setup");
    expect(rolloutStage({ ...site, status: "completed" }, TODAY)).toBe("closed");
  });
  it("says what is missing", () => {
    const t = buildRollout([{ ...site, boq_items: 0, active_workers: 0 }, site], TODAY);
    expect(t.rows[0]?.["todo"]).toBe("Add BOQ, workers");
    expect(t.summary?.map((s) => s.value)).toEqual([2, 1, 1]);
  });
});

describe("audit changes", () => {
  it("lists changed fields only, hides bookkeeping", () => {
    const c = auditChanges(
      { id: "x", name: "Old", qty: 1, updated_at: "a", is_active: true },
      { id: "x", name: "New", qty: 1, updated_at: "b", is_active: false },
    );
    expect(c).toEqual([
      { field: "is_active", label: "Is active", before: "Yes", after: "No" },
      { field: "name", label: "Name", before: "Old", after: "New" },
    ]);
  });
  it("a new row lists what it set", () => {
    const c = auditChanges(null, { name: "Cement", party_id: "p", remarks: null });
    expect(c.map((x) => x.label)).toEqual(["Name", "Party"]);
  });
});
