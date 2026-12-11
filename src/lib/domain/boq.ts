/**
 * BOQ (bill of quantities) items: form rules and the spreadsheet import.
 *
 * Import accepts the shapes contractors actually send: a title block above
 * the header row, section headings without unit or quantity ("EARTHWORK"),
 * Indian digit grouping ("1,23,456.50"), currency symbols, and optional
 * code and amount columns. Every rejected line is reported with its line
 * number so the user can fix the sheet and try again.
 */
import { z } from "zod";

export type Cell = string | number | boolean | Date | null | undefined;

export const BOQ_LIMITS = { code: 30, name: 300, unit: 20, maxRows: 2000 } as const;

/** Parses a number written by hand or by Excel. Blank → null; not a number → NaN. */
export function parseAmount(value: Cell): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : Number.NaN;
  if (typeof value === "boolean" || value instanceof Date) return Number.NaN;
  const cleaned = value
    .replace(/[₹\s]/g, "")
    .replace(/^(rs\.?|inr)/i, "")
    .replace(/,/g, "");
  if (cleaned === "" || cleaned === "-") return null;
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return Number.NaN;
  return Number(cleaned);
}

/** RFC 4180 CSV: quoted fields, escaped quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && field === "") quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

type Column = "code" | "name" | "unit" | "qty" | "rate" | "budget";

const HEADER_ALIASES: Record<Column, string[]> = {
  code: [
    "code",
    "item code",
    "item no",
    "item no.",
    "sl no",
    "sl. no",
    "sl. no.",
    "s no",
    "s. no.",
    "sno",
    "s.no",
    "s.no.",
    "boq no",
    "boq item",
    "ref",
    "id",
  ],
  name: [
    "description",
    "item description",
    "description of item",
    "description of work",
    "name",
    "item",
    "item name",
    "particulars",
    "work",
    "work item",
  ],
  unit: ["unit", "units", "uom", "u.o.m", "unit of measurement"],
  qty: ["qty", "qty.", "quantity", "boq qty", "total qty", "estimated qty"],
  rate: ["rate", "unit rate", "rate (rs)", "rate (inr)", "rate (₹)", "rate in rs"],
  budget: [
    "amount",
    "budget",
    "value",
    "total",
    "total amount",
    "amount (rs)",
    "amount (inr)",
    "amount (₹)",
    "budget amount",
  ],
};

function normaliseHeader(value: Cell): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function findColumns(row: Cell[]): Partial<Record<Column, number>> | null {
  const found: Partial<Record<Column, number>> = {};
  row.forEach((cell, index) => {
    const h = normaliseHeader(cell);
    if (!h) return;
    for (const col of Object.keys(HEADER_ALIASES) as Column[]) {
      if (found[col] === undefined && HEADER_ALIASES[col].includes(h)) {
        found[col] = index;
        return;
      }
    }
  });
  return found.name !== undefined && found.unit !== undefined ? found : null;
}

export interface BoqImportRow {
  line: number;
  code: string;
  name: string;
  unit: string;
  qty: number;
  rate: number;
  budget: number | null;
}

export interface BoqImportResult {
  rows: BoqImportRow[];
  errors: { line: number; message: string }[];
  /** Section headings and blank lines that were left out. */
  skipped: number;
  headerFound: boolean;
}

const text = (value: Cell): string => {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).replace(/\s+/g, " ").trim();
};

/** Maps spreadsheet cells (from CSV or Excel) to BOQ rows. Line numbers are 1-based. */
export function mapBoqSheet(cells: Cell[][]): BoqImportResult {
  const result: BoqImportResult = { rows: [], errors: [], skipped: 0, headerFound: false };
  let headerIndex = -1;
  let cols: Partial<Record<Column, number>> | null = null;
  for (let i = 0; i < Math.min(cells.length, 15); i++) {
    cols = findColumns(cells[i] ?? []);
    if (cols) {
      headerIndex = i;
      break;
    }
  }
  if (!cols) return result;
  result.headerFound = true;

  const seen = new Map<string, number>();
  let autoCode = 0;
  for (let i = headerIndex + 1; i < cells.length; i++) {
    const line = i + 1;
    const row = cells[i] ?? [];
    const get = (col: Column) => (cols[col] === undefined ? undefined : row[cols[col]!]);
    const name = text(get("name"));
    const unit = text(get("unit"));
    const qtyRaw = get("qty");
    if (row.every((c) => text(c) === "")) {
      result.skipped++;
      continue;
    }
    if (!unit && text(qtyRaw) === "") {
      result.skipped++; // a section heading such as "A. EARTHWORK"
      continue;
    }
    const problems: string[] = [];
    let code = text(get("code")).replace(/\.0+$/, "");
    if (!code) code = String(++autoCode);
    if (code.length > BOQ_LIMITS.code)
      problems.push(`code is longer than ${BOQ_LIMITS.code} characters`);
    if (name.length < 2) problems.push("description is missing");
    if (name.length > BOQ_LIMITS.name)
      problems.push(`description is longer than ${BOQ_LIMITS.name} characters`);
    if (!unit) problems.push("unit is missing");
    if (unit.length > BOQ_LIMITS.unit)
      problems.push(`unit is longer than ${BOQ_LIMITS.unit} characters`);
    const qty = parseAmount(qtyRaw);
    const rate = parseAmount(get("rate"));
    const budget = parseAmount(get("budget"));
    if (qty !== null && (Number.isNaN(qty) || qty < 0))
      problems.push("quantity is not a valid number");
    if (rate !== null && (Number.isNaN(rate) || rate < 0))
      problems.push("rate is not a valid number");
    if (budget !== null && (Number.isNaN(budget) || budget < 0))
      problems.push("amount is not a valid number");
    const key = code.toLowerCase();
    if (seen.has(key)) problems.push(`code ${code} is repeated (first on line ${seen.get(key)})`);
    else seen.set(key, line);

    if (problems.length) {
      result.errors.push({ line, message: problems.join("; ") });
      continue;
    }
    const q = qty ?? 0;
    const r = rate ?? 0;
    // Keep an amount only when it differs from qty × rate, so it stays a real override.
    const b = budget !== null && Math.abs(budget - round2(q * r)) >= 1 ? round2(budget) : null;
    result.rows.push({ line, code, name, unit, qty: round3(q), rate: round2(r), budget: b });
  }
  if (result.rows.length > BOQ_LIMITS.maxRows) {
    result.errors.push({
      line: 0,
      message: `A BOQ import can have at most ${BOQ_LIMITS.maxRows} items.`,
    });
    result.rows = [];
  }
  return result;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function itemBudget(item: { qty: number; rate: number; budget: number | null }): number {
  return item.budget ?? round2(item.qty * item.rate);
}

const optionalAmount = z
  .string()
  .trim()
  .refine((v) => v === "" || (parseAmount(v) ?? 0) >= 0, "Enter a number, 0 or more");

export const boqItemSchema = z.object({
  code: z.string().trim().min(1, "Required").max(BOQ_LIMITS.code),
  name: z.string().trim().min(2, "Required").max(BOQ_LIMITS.name),
  unit: z.string().trim().min(1, "Required").max(BOQ_LIMITS.unit),
  qty: optionalAmount,
  rate: optionalAmount,
  budget: optionalAmount,
});
export type BoqItemForm = z.infer<typeof boqItemSchema>;

export const emptyBoqItem: BoqItemForm = {
  code: "",
  name: "",
  unit: "",
  qty: "",
  rate: "",
  budget: "",
};

/** Splits the import into rows to add and rows that update an existing code. */
export function planBoqImport(
  rows: BoqImportRow[],
  existing: { id: string; code: string }[],
): { inserts: BoqImportRow[]; updates: (BoqImportRow & { id: string })[] } {
  const byCode = new Map(existing.map((e) => [e.code.trim().toLowerCase(), e.id]));
  const inserts: BoqImportRow[] = [];
  const updates: (BoqImportRow & { id: string })[] = [];
  for (const row of rows) {
    const id = byCode.get(row.code.toLowerCase());
    if (id) updates.push({ ...row, id });
    else inserts.push(row);
  }
  return { inserts, updates };
}
