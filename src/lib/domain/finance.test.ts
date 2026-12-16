import { describe, expect, it } from "vitest";

import {
  spendable,
  billRow,
  billSchema,
  billStatus,
  budgetFlag,
  budgetTotals,
  cashEntrySchema,
  cashRow,
  cashTotals,
  emptyBill,
  emptyCashEntry,
  emptyPayment,
  partyLedger,
  paymentPayload,
  paymentProblem,
  paymentSchema,
  usedPct,
  withRunningBalance,
} from "./finance";

const TODAY = "2026-12-12";
const PARTY = "4f0c1a52-6a3e-4d6b-9b1e-2a7b8c9d0e1f";
const PROJECT = "7c2d9e10-3b4a-4c5d-8e6f-1a2b3c4d5e6f";

describe("cash book", () => {
  it("runs the balance from the opening", () => {
    const rows = withRunningBalance(
      [
        { kind: "in", amount: 100000 },
        { kind: "out", amount: 5000.5 },
        { kind: "out", amount: 3000.25 },
      ],
      1000,
    );
    expect(rows.map((r) => r.balance)).toEqual([101000, 95999.5, 92999.25]);
    expect(cashTotals(rows)).toEqual({ totalIn: 100000, totalOut: 8000.75 });
  });

  it("validates entries and needs a head from Masters", () => {
    const schema = cashEntrySchema(TODAY);
    const ok = { ...emptyCashEntry(TODAY), amount: "1,500", head_id: PARTY };
    expect(schema.safeParse(ok).success).toBe(true);
    expect(schema.safeParse({ ...ok, amount: "0" }).success).toBe(false);
    expect(schema.safeParse({ ...ok, entry_date: "2026-12-13" }).success).toBe(false);
    expect(schema.safeParse({ ...ok, head_id: "" }).success).toBe(false);
    expect(cashRow(ok).head_id).toBe(PARTY);
  });

  it("drops the worker from money in", () => {
    const row = cashRow({
      ...emptyCashEntry(TODAY, "in"),
      amount: "₹2,000",
      head_id: PARTY,
      worker_id: PARTY,
      ref: "  ",
    });
    expect(row).toMatchObject({ amount: 2000, worker_id: null, ref: null, cost_code_id: null });
  });
});

describe("spendable", () => {
  it("is the closing balance for a new entry", () => {
    expect(spendable(1000, "cash")).toBe(1000);
    expect(spendable(-10000, "cash")).toBe(-10000);
  });
  it("adds back the amount of the money-out row being edited in the same mode", () => {
    expect(spendable(200, "cash", { kind: "out", mode: "cash", amount: 300 })).toBe(500);
    expect(spendable(200, "bank", { kind: "out", mode: "cash", amount: 300 })).toBe(200);
    expect(spendable(200, "cash", { kind: "in", mode: "cash", amount: 300 })).toBe(200);
  });
});

describe("bills", () => {
  it("checks dates, GST and deductions against the amount", () => {
    const schema = billSchema(TODAY);
    const ok = { ...emptyBill(TODAY), party_id: PARTY, bill_no: "RA-1", gross_amount: "50000" };
    expect(schema.safeParse(ok).success).toBe(true);
    expect(schema.safeParse({ ...ok, deductions: "50001" }).success).toBe(false);
    expect(schema.safeParse({ ...ok, gst_amount: "60000" }).success).toBe(false);
    expect(schema.safeParse({ ...ok, due_date: "2026-12-01" }).success).toBe(false);
    expect(schema.safeParse({ ...ok, bill_date: "2027-01-01" }).success).toBe(false);
    expect(billRow({ ...ok, deductions: "5,000", po_id: "" })).toMatchObject({
      gross_amount: 50000,
      deductions: 5000,
      gst_amount: 0,
      po_id: null,
      due_date: null,
    });
  });

  it("works out paid, pending and overdue", () => {
    const bill = { gross_amount: 50000, deductions: 5000, due_date: "2026-12-11" };
    const s = billStatus(
      bill,
      [
        { amount: 20000, status: "approved" },
        { amount: 10000, status: "pending" },
        { amount: 99999, status: "returned" },
      ],
      TODAY,
    );
    expect(s).toEqual({
      payable: 45000,
      paid: 20000,
      pending: 10000,
      balance: 25000,
      payableNow: 15000,
      state: "part",
      overdue: true,
    });
    expect(billStatus(bill, [{ amount: 45000, status: "approved" }], TODAY)).toMatchObject({
      state: "paid",
      overdue: false,
    });
    expect(billStatus({ ...bill, due_date: null }, [], TODAY)).toMatchObject({
      state: "unpaid",
      overdue: false,
    });
  });
});

describe("payments", () => {
  it("validates and builds the payload", () => {
    const form = { ...emptyPayment(TODAY), party_id: PARTY, amount: "12,500.50", ref: " UTR1 " };
    expect(paymentSchema(TODAY).safeParse(form).success).toBe(true);
    expect(paymentSchema(TODAY).safeParse({ ...form, party_id: "" }).success).toBe(false);
    expect(paymentPayload(form, PROJECT)).toEqual({
      project_id: PROJECT,
      party_id: PARTY,
      head_id: "",
      bill_id: "",
      cost_code_id: "",
      pay_date: TODAY,
      amount: 12500.5,
      mode: "bank",
      ref: "UTR1",
      remarks: "",
      post_to_cash: false,
    });
    expect(paymentPayload(form, PROJECT, "x")).toHaveProperty("id", "x");
  });

  it("pays an expense head instead of a vendor, never both", () => {
    const form = {
      ...emptyPayment(TODAY),
      payee_type: "head" as const,
      party_id: PARTY,
      bill_id: PARTY,
      head_id: PROJECT,
      amount: "500",
    };
    expect(paymentSchema(TODAY).safeParse(form).success).toBe(true);
    expect(paymentSchema(TODAY).safeParse({ ...form, head_id: "" }).success).toBe(false);
    expect(paymentPayload(form, PROJECT)).toMatchObject({
      party_id: "",
      bill_id: "",
      head_id: PROJECT,
    });
  });

  it("stops paying more than is due on a bill", () => {
    expect(paymentProblem(15000, 15000)).toBeNull();
    expect(paymentProblem(15000.01, 15000)).toMatch(/15,000/);
    expect(paymentProblem(0, null)).toMatch(/above 0/);
    expect(paymentProblem(1e9, null)).toBeNull();
  });
});

describe("party ledger", () => {
  it("lists bills and approved payments with the running amount owed", () => {
    const lines = partyLedger(
      [
        {
          bill_no: "RA-2",
          bill_date: "2026-12-05",
          gross_amount: 30000,
          deductions: 0,
          due_date: null,
        },
        {
          bill_no: "RA-1",
          bill_date: "2026-12-01",
          gross_amount: 50000,
          deductions: 5000,
          due_date: null,
        },
      ],
      [
        {
          no: "PAY-001",
          pay_date: "2026-12-05",
          amount: 20000,
          status: "approved",
          mode: "bank",
          ref: "UTR",
        },
        { no: "PAY-002", pay_date: "2026-12-06", amount: 1000, status: "pending", mode: "cash" },
      ],
    );
    expect(lines.map((l) => [l.ref, l.balance])).toEqual([
      ["RA-1", 45000],
      ["RA-2", 75000],
      ["PAY-001", 55000],
    ]);
    expect(lines[2]?.detail).toBe("Bank · UTR");
  });
});

describe("budget", () => {
  const row = (budget: number, committed: number, actual: number) => ({
    budget,
    committed,
    billed: actual,
    cash: 0,
    actual,
    balance: budget - committed - actual,
  });

  it("totals and flags", () => {
    expect(budgetTotals([row(100, 10, 20), row(50, 0, 60)])).toEqual({
      budget: 150,
      committed: 10,
      billed: 80,
      cash: 0,
      actual: 80,
      balance: 60,
    });
    expect(usedPct(row(200, 50, 50))).toBe(50);
    expect(usedPct(row(0, 0, 10))).toBeNull();
    expect(budgetFlag(row(100, 10, 20))).toBe("ok");
    expect(budgetFlag(row(100, 40, 50))).toBe("warn");
    expect(budgetFlag(row(100, 40, 61))).toBe("over");
    expect(budgetFlag(row(0, 0, 1))).toBe("over");
    expect(budgetFlag(row(0, 0, 0))).toBe("ok");
  });
});
