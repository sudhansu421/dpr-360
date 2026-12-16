/**
 * Money rules shared by the screens: cash book categories and running
 * balance, bills and what is still payable on them, payments, party
 * ledger, and budget totals.
 *
 * The database is the authority (database/phase-4-money.sql); these mirror
 * its checks so users see problems before they press Save.
 */
import { z } from "zod";

import { parseAmount } from "@/lib/domain/boq";
import { isIsoDate } from "@/lib/domain/dates";
import { round2, type Tone } from "@/lib/domain/purchase";

// ---------------------------------------------------------------------------
// Reference lists
// ---------------------------------------------------------------------------

export const PAY_MODES = [
  { value: "cash", label: "Cash" },
  { value: "bank", label: "Bank" },
  { value: "upi", label: "UPI" },
  { value: "cheque", label: "Cheque" },
] as const;
export type PayMode = (typeof PAY_MODES)[number]["value"];
export const PAY_MODE_LABEL: Record<string, string> = Object.fromEntries(
  PAY_MODES.map((m) => [m.value, m.label]),
);

/** What each cash book mode's balance is called ("Not enough cash in hand"). */
export const BALANCE_LABEL: Record<string, string> = {
  cash: "cash in hand",
  bank: "bank balance",
  upi: "UPI balance",
  cheque: "cheque balance",
};

/**
 * How much can still go out in a mode today. When editing a money-out row
 * of the same mode, its current amount is already in the balance, so it is
 * added back. The database checks every later date too (phase 11).
 */
export function spendable(
  closing: number,
  mode: string,
  editing?: { kind: string; mode: string; amount: number } | null,
): number {
  const back = editing && editing.kind === "out" && editing.mode === mode ? editing.amount : 0;
  return Math.round((closing + back) * 100) / 100;
}

/** Category the database uses for cash rows posted from an approved payment. */
export const PAYMENT_CATEGORY = "Payment to party";

export const BILL_KINDS = [
  { value: "invoice", label: "Invoice" },
  { value: "ra_bill", label: "RA bill" },
  { value: "other", label: "Other" },
] as const;
export const BILL_KIND_LABEL: Record<string, string> = Object.fromEntries(
  BILL_KINDS.map((k) => [k.value, k.label]),
);

export type PaymentStatus = "pending" | "approved" | "returned";
export const PAYMENT_STATUS: Record<PaymentStatus, { label: string; tone: Tone }> = {
  pending: { label: "Waiting for approval", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  returned: { label: "Sent back", tone: "danger" },
};

// ---------------------------------------------------------------------------
// Form helpers
// ---------------------------------------------------------------------------

const MAX_AMOUNT = 1e13;

const money = (message: string, opts: { positive?: boolean; optional?: boolean } = {}) =>
  z
    .string()
    .trim()
    .refine((v) => {
      if (v === "") return opts.optional === true;
      const n = parseAmount(v);
      return n !== null && !Number.isNaN(n) && (opts.positive ? n > 0 : n >= 0) && n < MAX_AMOUNT;
    }, message);

const date = (today: string, label: string) =>
  z
    .string()
    .refine(isIsoDate, "Pick a date")
    .refine((d) => d <= today, `${label} can't be in the future`);

const optionalDate = z.string().refine((v) => v === "" || isIsoDate(v), "Pick a date");
const optionalText = (max: number) => z.string().trim().max(max, "Too long");
const amountOf = (v: string) => round2(parseAmount(v) ?? 0);
const orNull = (v: string) => (v.trim() === "" ? null : v.trim());

// ---------------------------------------------------------------------------
// Cash book
// ---------------------------------------------------------------------------

export function cashEntrySchema(today: string) {
  return z.object({
    entry_date: date(today, "The date"),
    kind: z.enum(["in", "out"]),
    amount: money("Enter an amount above 0", { positive: true }),
    mode: z.enum(["cash", "bank", "upi", "cheque"]),
    /** Expense or income head from Masters. */
    head_id: z.string().uuid("Pick a head"),
    ref: optionalText(60),
    narration: optionalText(500),
    cost_code_id: z.string(),
    worker_id: z.string(),
    party_id: z.string(),
  });
}
export type CashEntryForm = z.input<ReturnType<typeof cashEntrySchema>>;

export function emptyCashEntry(today: string, kind: "in" | "out" = "out"): CashEntryForm {
  return {
    entry_date: today,
    kind,
    amount: "",
    mode: "cash",
    head_id: "",
    ref: "",
    narration: "",
    cost_code_id: "",
    worker_id: "",
    party_id: "",
  };
}

export function cashRow(form: CashEntryForm) {
  return {
    entry_date: form.entry_date,
    kind: form.kind,
    amount: amountOf(form.amount),
    mode: form.mode,
    head_id: form.head_id,
    ref: orNull(form.ref),
    narration: orNull(form.narration),
    cost_code_id: form.cost_code_id || null,
    // money in never belongs to a worker or BOQ item
    worker_id: form.kind === "out" ? form.worker_id || null : null,
    party_id: form.party_id || null,
  };
}

export interface CashLike {
  kind: string;
  amount: number;
}

/** Adds the balance after each row, starting from the opening balance. */
export function withRunningBalance<T extends CashLike>(
  rows: T[],
  opening: number,
): (T & { balance: number })[] {
  let balance = opening;
  return rows.map((r) => {
    balance = round2(balance + (r.kind === "in" ? r.amount : -r.amount));
    return { ...r, balance };
  });
}

export function cashTotals(rows: CashLike[]) {
  let totalIn = 0;
  let totalOut = 0;
  for (const r of rows) {
    if (r.kind === "in") totalIn += r.amount;
    else totalOut += r.amount;
  }
  return { totalIn: round2(totalIn), totalOut: round2(totalOut) };
}

// ---------------------------------------------------------------------------
// Bills
// ---------------------------------------------------------------------------

export function billSchema(today: string) {
  return z
    .object({
      party_id: z.string().uuid("Pick a party"),
      kind: z.enum(["invoice", "ra_bill", "other"]),
      bill_no: z.string().trim().min(1, "Enter the bill number").max(60, "Too long"),
      bill_date: date(today, "The bill date"),
      due_date: optionalDate,
      gross_amount: money("Enter the bill amount", { positive: true }),
      gst_amount: money("Enter GST as an amount", { optional: true }),
      deductions: money("Enter deductions as an amount", { optional: true }),
      po_id: z.string(),
      cost_code_id: z.string(),
      description: optionalText(1000),
    })
    .refine((f) => f.due_date === "" || f.due_date >= f.bill_date, {
      path: ["due_date"],
      message: "The due date can't be before the bill date",
    })
    .refine((f) => amountOf(f.gst_amount) <= amountOf(f.gross_amount), {
      path: ["gst_amount"],
      message: "GST can't be more than the bill amount",
    })
    .refine((f) => amountOf(f.deductions) <= amountOf(f.gross_amount), {
      path: ["deductions"],
      message: "Deductions can't be more than the bill amount",
    });
}
export type BillForm = z.input<ReturnType<typeof billSchema>>;

export function emptyBill(today: string): BillForm {
  return {
    party_id: "",
    kind: "invoice",
    bill_no: "",
    bill_date: today,
    due_date: "",
    gross_amount: "",
    gst_amount: "",
    deductions: "",
    po_id: "",
    cost_code_id: "",
    description: "",
  };
}

export function billRow(form: BillForm) {
  return {
    party_id: form.party_id,
    kind: form.kind,
    bill_no: form.bill_no.trim(),
    bill_date: form.bill_date,
    due_date: form.due_date || null,
    gross_amount: amountOf(form.gross_amount),
    gst_amount: amountOf(form.gst_amount),
    deductions: amountOf(form.deductions),
    po_id: form.po_id || null,
    cost_code_id: form.cost_code_id || null,
    description: orNull(form.description),
  };
}

export interface BillLike {
  gross_amount: number;
  deductions: number;
  due_date: string | null;
}
export interface PaymentLike {
  amount: number;
  status: string;
}

export function billPayable(b: BillLike): number {
  return round2(b.gross_amount - b.deductions);
}

export type BillState = "unpaid" | "part" | "paid";
export const BILL_STATE: Record<BillState | "overdue", { label: string; tone: Tone }> = {
  unpaid: { label: "Unpaid", tone: "warning" },
  part: { label: "Part paid", tone: "info" },
  paid: { label: "Paid", tone: "success" },
  overdue: { label: "Overdue", tone: "danger" },
};

/**
 * What has been paid against a bill (approved payments), what is waiting
 * for approval, and what is still free to pay. Mirrors save_payment(),
 * which counts pending payments too so a bill is never paid twice.
 */
export function billStatus(b: BillLike, payments: PaymentLike[], today: string) {
  const payable = billPayable(b);
  const paid = round2(
    payments.filter((p) => p.status === "approved").reduce((s, p) => s + p.amount, 0),
  );
  const pending = round2(
    payments.filter((p) => p.status === "pending").reduce((s, p) => s + p.amount, 0),
  );
  const balance = round2(payable - paid);
  const payableNow = round2(Math.max(0, payable - paid - pending));
  const state: BillState = paid <= 0 ? "unpaid" : balance <= 0 ? "paid" : "part";
  const overdue = balance > 0 && b.due_date !== null && b.due_date < today;
  return { payable, paid, pending, balance, payableNow, state, overdue };
}

// ---------------------------------------------------------------------------
// Payments
// ---------------------------------------------------------------------------

export type PayeeType = "vendor" | "head";

/** A payment goes to a vendor (optionally against a bill) or to an expense head, both from Masters. */
export function paymentSchema(today: string) {
  return z
    .object({
      payee_type: z.enum(["vendor", "head"]),
      party_id: z.string(),
      head_id: z.string(),
      cost_code_id: z.string(),
      bill_id: z.string(),
      pay_date: date(today, "The payment date"),
      amount: money("Enter an amount above 0", { positive: true }),
      mode: z.enum(["cash", "bank", "upi", "cheque"]),
      ref: optionalText(60),
      remarks: optionalText(500),
      post_to_cash: z.boolean(),
    })
    .refine((f) => f.payee_type !== "vendor" || z.string().uuid().safeParse(f.party_id).success, {
      path: ["party_id"],
      message: "Pick a vendor",
    })
    .refine((f) => f.payee_type !== "head" || z.string().uuid().safeParse(f.head_id).success, {
      path: ["head_id"],
      message: "Pick an expense head",
    });
}
export type PaymentForm = z.input<ReturnType<typeof paymentSchema>>;

export function emptyPayment(today: string): PaymentForm {
  return {
    payee_type: "vendor",
    party_id: "",
    head_id: "",
    cost_code_id: "",
    bill_id: "",
    pay_date: today,
    amount: "",
    mode: "bank",
    ref: "",
    remarks: "",
    post_to_cash: false,
  };
}

/** Problem with the amount against the chosen bill, or null. */
export function paymentProblem(amount: number | null, payableNow: number | null): string | null {
  if (amount === null || Number.isNaN(amount) || amount <= 0) return "Enter an amount above 0";
  if (payableNow !== null && round2(amount) > round2(payableNow))
    return `Only ${payableNow.toLocaleString("en-IN")} is still due on this bill`;
  return null;
}

export function paymentPayload(form: PaymentForm, projectId: string, id?: string) {
  return {
    ...(id ? { id } : {}),
    project_id: projectId,
    party_id: form.payee_type === "vendor" ? form.party_id : "",
    head_id: form.payee_type === "head" ? form.head_id : "",
    bill_id: form.payee_type === "vendor" ? form.bill_id : "",
    cost_code_id: form.payee_type === "head" ? form.cost_code_id : "",
    pay_date: form.pay_date,
    amount: amountOf(form.amount),
    mode: form.mode,
    ref: form.ref.trim(),
    remarks: form.remarks.trim(),
    post_to_cash: form.post_to_cash,
  };
}

// ---------------------------------------------------------------------------
// Party ledger
// ---------------------------------------------------------------------------

export interface LedgerLine {
  date: string;
  kind: "bill" | "payment";
  ref: string;
  detail: string;
  /** what the party is owed (bill payable) */
  credit: number;
  /** what was paid to the party */
  debit: number;
  balance: number;
}

/**
 * Bills (payable after deductions) and approved payments for one party,
 * oldest first, with the running amount still owed. Bills come before
 * payments on the same day.
 */
export function partyLedger(
  bills: (BillLike & { bill_date: string; bill_no: string; description?: string | null })[],
  payments: (PaymentLike & { pay_date: string; no: string; mode: string; ref?: string | null })[],
): LedgerLine[] {
  const lines: Omit<LedgerLine, "balance">[] = [
    ...bills.map((b) => ({
      date: b.bill_date,
      kind: "bill" as const,
      ref: b.bill_no,
      detail: b.description ?? "",
      credit: billPayable(b),
      debit: 0,
    })),
    ...payments
      .filter((p) => p.status === "approved")
      .map((p) => ({
        date: p.pay_date,
        kind: "payment" as const,
        ref: p.no,
        detail: [PAY_MODE_LABEL[p.mode] ?? p.mode, p.ref].filter(Boolean).join(" · "),
        credit: 0,
        debit: p.amount,
      })),
  ].sort((a, b) =>
    a.date === b.date
      ? a.kind === b.kind
        ? 0
        : a.kind === "bill"
          ? -1
          : 1
      : a.date < b.date
        ? -1
        : 1,
  );
  let balance = 0;
  return lines.map((l) => {
    balance = round2(balance + l.credit - l.debit);
    return { ...l, balance };
  });
}

// ---------------------------------------------------------------------------
// Budget
// ---------------------------------------------------------------------------

export interface BudgetLike {
  budget: number;
  committed: number;
  billed: number;
  cash: number;
  actual: number;
  balance: number;
}

export function budgetTotals(rows: BudgetLike[]): BudgetLike {
  const t = { budget: 0, committed: 0, billed: 0, cash: 0, actual: 0, balance: 0 };
  for (const r of rows) {
    t.budget += r.budget;
    t.committed += r.committed;
    t.billed += r.billed;
    t.cash += r.cash;
    t.actual += r.actual;
    t.balance += r.balance;
  }
  return {
    budget: round2(t.budget),
    committed: round2(t.committed),
    billed: round2(t.billed),
    cash: round2(t.cash),
    actual: round2(t.actual),
    balance: round2(t.balance),
  };
}

/** Share of the budget spent plus committed, in %; null without a budget. */
export function usedPct(r: Pick<BudgetLike, "budget" | "committed" | "actual">): number | null {
  if (r.budget <= 0) return null;
  return Math.round(((r.actual + r.committed) / r.budget) * 1000) / 10;
}

export type BudgetFlag = "ok" | "warn" | "over";
/** Over budget once spent + committed passes 100%; a warning from 90%. */
export function budgetFlag(r: Pick<BudgetLike, "budget" | "committed" | "actual">): BudgetFlag {
  const used = r.actual + r.committed;
  if (r.budget <= 0) return used > 0 ? "over" : "ok";
  if (used > r.budget) return "over";
  if (used >= r.budget * 0.9) return "warn";
  return "ok";
}
