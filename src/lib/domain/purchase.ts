/**
 * Material and purchase rules shared by the screens: PO totals with GST,
 * what state a PO is in once receipts come in, stock flags, and the form
 * schemas for suppliers, materials and document lines.
 *
 * The database is the authority (database/phase-3-material-purchase.sql);
 * these mirror its checks so users see problems before they press Save.
 */
import { z } from "zod";

import { parseAmount } from "@/lib/domain/boq";
import { isIsoDate } from "@/lib/domain/dates";

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;

export const GST_RATES = [0, 5, 12, 18, 28] as const;
export const MATERIAL_UNITS = [
  "bag",
  "kg",
  "MT",
  "cum",
  "sqm",
  "rmt",
  "nos",
  "ltr",
  "brass",
  "trip",
  "set",
] as const;

export const MATERIAL_CATEGORIES = [
  "Cement",
  "Steel",
  "Aggregate",
  "Sand",
  "Bricks & Blocks",
  "Electrical",
  "Plumbing",
  "Finishing",
  "Hardware",
  "Consumables",
  "General",
];

/** Labels for approval_history.action, shared by DPRs, requests and POs. */
export const HISTORY_LABEL: Record<string, string> = {
  submitted: "Submitted for approval",
  resubmitted: "Edited and sent again",
  saved: "Saved",
  approved: "Approved",
  returned: "Sent back",
};

// ---------------------------------------------------------------------------
// Totals and states
// ---------------------------------------------------------------------------

export interface PoTotals {
  subtotal: number;
  gst: number;
  total: number;
}

/** Line amounts rounded to paise, GST on the subtotal, as printed on the PO. */
export function poTotals(lines: { qty: number; rate: number }[], gstPct: number): PoTotals {
  const subtotal = round2(lines.reduce((sum, l) => sum + round2(l.qty * l.rate), 0));
  const gst = round2((subtotal * gstPct) / 100);
  return { subtotal, gst, total: round2(subtotal + gst) };
}

export type MrStatus = "pending" | "approved" | "returned" | "ordered";
export type PoState = "pending" | "returned" | "open" | "part" | "received" | "closed";
export type Tone = "warning" | "success" | "danger" | "info" | "muted";

export const MR_STATUS: Record<MrStatus, { label: string; tone: Tone }> = {
  pending: { label: "Waiting for approval", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  returned: { label: "Sent back", tone: "danger" },
  ordered: { label: "PO raised", tone: "info" },
};

export const PO_STATE: Record<PoState, { label: string; tone: Tone }> = {
  pending: { label: "Waiting for approval", tone: "warning" },
  returned: { label: "Sent back", tone: "danger" },
  open: { label: "Approved, not received", tone: "info" },
  part: { label: "Partly received", tone: "warning" },
  received: { label: "Fully received", tone: "success" },
  closed: { label: "Closed", tone: "muted" },
};

/**
 * Where a PO stands. A PO is "received" once every line has at least its
 * ordered quantity in; "closed" means someone closed it by hand (short supply
 * accepted, or cancelled after a part delivery).
 */
export function poState(
  po: { status: string; closed: boolean },
  lines: { qty: number; received: number }[],
): PoState {
  if (po.status === "pending") return "pending";
  if (po.status === "returned") return "returned";
  if (po.closed) return "closed";
  const anyIn = lines.some((l) => l.received > 0);
  const allIn = lines.length > 0 && lines.every((l) => l.received >= l.qty);
  if (allIn) return "received";
  return anyIn ? "part" : "open";
}

export function pendingQty(line: { qty: number; received: number }): number {
  return Math.max(0, round3(line.qty - line.received));
}

export type StockFlag = "ok" | "low" | "out";

export function stockFlag(balance: number, minStock: number): StockFlag {
  if (balance <= 0) return "out";
  if (minStock > 0 && balance < minStock) return "low";
  return "ok";
}

// ---------------------------------------------------------------------------
// Masters
// ---------------------------------------------------------------------------

const optionalText = (max: number) => z.string().trim().max(max, "Too long");

/** Uppercases and strips spaces, the way GSTIN and PAN are usually typed in. */
export function normalizeTaxId(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

export const PARTY_KINDS = [
  { value: "supplier", label: "Supplier" },
  { value: "contractor", label: "Contractor" },
  { value: "both", label: "Supplier and contractor" },
] as const;

export const partySchema = z.object({
  name: z.string().trim().min(2, "At least 2 characters").max(160, "Too long"),
  kind: z.enum(["supplier", "contractor", "both"]),
  contact: optionalText(120),
  phone: z
    .string()
    .trim()
    .refine((v) => v === "" || /^[0-9+\-\s]{6,20}$/.test(v), "Enter a phone number"),
  email: z
    .string()
    .trim()
    .refine((v) => v === "" || z.email().safeParse(v).success, "Enter an email address"),
  gstin: z
    .string()
    .transform(normalizeTaxId)
    .refine((v) => v === "" || /^[0-9]{2}[0-9A-Z]{13}$/.test(v), "GSTIN has 15 characters"),
  pan: z
    .string()
    .transform(normalizeTaxId)
    .refine((v) => v === "" || /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(v), "PAN looks like ABCDE1234F"),
  address: optionalText(400),
});
export type PartyForm = z.input<typeof partySchema>;

export const emptyParty: PartyForm = {
  name: "",
  kind: "supplier",
  contact: "",
  phone: "",
  email: "",
  gstin: "",
  pan: "",
  address: "",
};

/** Columns for parties insert/update; empty strings become null. */
export function partyRow(values: z.output<typeof partySchema>) {
  const n = (v: string) => (v === "" ? null : v);
  return {
    name: values.name,
    kind: values.kind,
    contact: n(values.contact),
    phone: n(values.phone),
    email: n(values.email),
    gstin: n(values.gstin),
    pan: n(values.pan),
    address: n(values.address),
  };
}

const amount = (message: string, opts: { positive?: boolean; optional?: boolean } = {}) =>
  z
    .string()
    .trim()
    .refine((v) => {
      if (v === "") return opts.optional === true;
      const n = parseAmount(v);
      return n !== null && !Number.isNaN(n) && (opts.positive ? n > 0 : n >= 0);
    }, message);

export const materialSchema = z.object({
  name: z.string().trim().min(2, "At least 2 characters").max(160, "Too long"),
  category: z.string().trim().min(2, "At least 2 characters").max(60, "Too long"),
  unit: z.string().trim().min(1, "Required").max(20, "Too long"),
  min_stock: amount("Enter 0 or more", { optional: true }),
  hsn: z
    .string()
    .trim()
    .refine((v) => v === "" || /^[0-9]{4,8}$/.test(v), "HSN is 4 to 8 digits"),
});
export type MaterialForm = z.input<typeof materialSchema>;

export const emptyMaterial: MaterialForm = {
  name: "",
  category: "General",
  unit: "",
  min_stock: "",
  hsn: "",
};

export function materialRow(values: z.output<typeof materialSchema>) {
  return {
    name: values.name,
    category: values.category,
    unit: values.unit,
    min_stock: parseAmount(values.min_stock) ?? 0,
    hsn: values.hsn === "" ? null : values.hsn,
  };
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------

const date = (today: string, label: string) =>
  z
    .string()
    .refine(isIsoDate, "Pick a date")
    .refine((d) => d <= today, `${label} can't be in the future`);

const optionalDate = z.string().refine((v) => v === "" || isIsoDate(v), "Pick a date");

export const mrLineSchema = z.object({
  material_id: z.string().uuid("Pick a material"),
  qty: amount("Enter a quantity", { positive: true }),
  note: optionalText(200),
});
export type MrLine = z.input<typeof mrLineSchema>;
export const emptyMrLine: MrLine = { material_id: "", qty: "", note: "" };

export function mrFormSchema(today: string) {
  return z
    .object({
      request_date: date(today, "The request date"),
      required_by: optionalDate,
      remarks: optionalText(1000),
      items: z
        .array(mrLineSchema)
        .min(1, "Add at least one material")
        .max(100, "At most 100 lines"),
    })
    .refine((f) => f.required_by === "" || f.required_by >= f.request_date, {
      path: ["required_by"],
      message: "Can't be before the request date",
    });
}
export type MrForm = z.input<ReturnType<typeof mrFormSchema>>;

export function mrPayload(form: MrForm, projectId: string, id?: string) {
  return {
    ...(id ? { id } : {}),
    project_id: projectId,
    request_date: form.request_date,
    required_by: form.required_by,
    remarks: form.remarks.trim(),
    items: form.items.map((l) => ({
      material_id: l.material_id,
      qty: parseAmount(l.qty) ?? 0,
      note: l.note.trim(),
    })),
  };
}

export const poLineSchema = z.object({
  material_id: z.string().uuid("Pick a material"),
  qty: amount("Enter a quantity", { positive: true }),
  rate: amount("Enter a rate"),
});
export type PoLine = z.input<typeof poLineSchema>;
export const emptyPoLine: PoLine = { material_id: "", qty: "", rate: "" };

export function poFormSchema(today: string) {
  return z
    .object({
      po_date: date(today, "The PO date"),
      party_id: z.string().uuid("Pick a supplier"),
      mr_id: z.string(),
      cost_code_id: z.string(),
      delivery_by: optionalDate,
      gst_pct: amount("Enter GST %").refine((v) => (parseAmount(v) ?? 0) <= 40, "At most 40%"),
      terms: optionalText(2000),
      items: z
        .array(poLineSchema)
        .min(1, "Add at least one material")
        .max(100, "At most 100 lines"),
    })
    .refine((f) => f.delivery_by === "" || f.delivery_by >= f.po_date, {
      path: ["delivery_by"],
      message: "Can't be before the PO date",
    });
}
export type PoForm = z.input<ReturnType<typeof poFormSchema>>;

export function poPayload(form: PoForm, projectId: string, id?: string) {
  return {
    ...(id ? { id } : {}),
    project_id: projectId,
    po_date: form.po_date,
    party_id: form.party_id,
    mr_id: form.mr_id,
    cost_code_id: form.cost_code_id,
    delivery_by: form.delivery_by,
    gst_pct: parseAmount(form.gst_pct) ?? 0,
    terms: form.terms.trim(),
    items: form.items.map((l) => ({
      material_id: l.material_id,
      qty: parseAmount(l.qty) ?? 0,
      rate: parseAmount(l.rate) ?? 0,
    })),
  };
}

/** Numbers from a PO form, for the live total while typing. */
export function formLineNumbers(items: PoLine[]) {
  return items.map((l) => ({ qty: parseAmount(l.qty) ?? 0, rate: parseAmount(l.rate) ?? 0 }));
}

/** Issues can't take stock below zero; the store sees the balance while typing. */
export function issueProblem(qty: number | null, balance: number): string | null {
  if (qty === null || Number.isNaN(qty) || qty <= 0) return "Enter a quantity";
  if (round3(qty) > round3(balance)) return `Only ${round3(Math.max(0, balance))} in stock`;
  return null;
}

export const PARTY_KIND_LABEL: Record<string, string> = Object.fromEntries(
  PARTY_KINDS.map((k) => [k.value, k.label]),
);

// ---------------------------------------------------------------------------
// Printing
// ---------------------------------------------------------------------------

/**
 * Intra-state supply is taxed as CGST + SGST (half each), inter-state as
 * IGST. The state is the first two digits of a GSTIN; without both GSTINs
 * we can't tell, and the PO shows plain "GST".
 */
export function gstKind(
  orgGstin: string | null | undefined,
  partyGstin: string | null | undefined,
) {
  const a = orgGstin?.slice(0, 2);
  const b = partyGstin?.slice(0, 2);
  if (!a || !b || !/^\d\d$/.test(a) || !/^\d\d$/.test(b)) return "gst" as const;
  return a === b ? ("cgst_sgst" as const) : ("igst" as const);
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function below1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const parts: string[] = [];
  if (h) parts.push(`${ONES[h]} Hundred`);
  if (r)
    parts.push(
      r < 20 ? (ONES[r] ?? "") : `${TENS[Math.floor(r / 10)]}${r % 10 ? ` ${ONES[r % 10]}` : ""}`,
    );
  return parts.join(" ");
}

/** Whole number in the Indian system: crore, lakh, thousand. */
function indianWords(n: number): string {
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 1e7);
  n %= 1e7;
  const lakh = Math.floor(n / 1e5);
  n %= 1e5;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) parts.push(`${indianWords(crore)} Crore`);
  if (lakh) parts.push(`${below1000(lakh)} Lakh`);
  if (thousand) parts.push(`${below1000(thousand)} Thousand`);
  if (n) parts.push(below1000(n));
  return parts.join(" ");
}

/** "Rupees Three Lakh Eighty Two Thousand Three Hundred Twenty and Fifty Paise Only" */
export function rupeesInWords(amount: number): string {
  const paiseTotal = Math.round(Math.abs(amount) * 100);
  const rupees = Math.floor(paiseTotal / 100);
  const paise = paiseTotal % 100;
  return `Rupees ${indianWords(rupees)}${paise ? ` and ${below1000(paise)} Paise` : ""} Only`;
}
