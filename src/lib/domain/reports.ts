/**
 * Reports: one shape for every report (columns, rows, totals) so the screen,
 * the printout and the CSV always show the same numbers. The builders here
 * are pure; src/lib/report-data.ts fetches with the user's own rights (RLS)
 * and hands the rows in.
 */
import type { ModuleKey } from "./permissions";
import { DPR_STATUS, type DprStatus } from "./dpr";
import { addDays, datesBetween, formatDate, isIsoDate } from "./dates";
import { PARTY_KIND_LABEL, PO_STATE, round2, round3, stockFlag, type PoState } from "./purchase";
import { budgetTotals, usedPct, PAY_MODE_LABEL } from "./finance";
import type { RegisterRow } from "./attendance";

// ---------------------------------------------------------------------------
// Catalogue
// ---------------------------------------------------------------------------

export type ReportId =
  | "dpr"
  | "progress"
  | "wages"
  | "stock"
  | "movement"
  | "po"
  | "budget"
  | "cash"
  | "dues"
  | "rollout";

export interface ReportDef {
  id: ReportId;
  title: string;
  description: string;
  /** the user needs View on any one of these modules (and on Reports) */
  modules: ModuleKey[];
  /** "range" uses from/to; "asof" is a snapshot as of today */
  period: "range" | "asof";
  /** org-wide reports don't need a current project */
  scope: "project" | "org";
  /** wide tables print in landscape */
  landscape?: boolean;
}

export const REPORTS: ReportDef[] = [
  {
    id: "dpr",
    title: "DPR summary",
    description: "Every DPR in the period with work done, manpower and hindrances.",
    modules: ["dpr"],
    period: "range",
    scope: "project",
    landscape: true,
  },
  {
    id: "progress",
    title: "Work progress by BOQ item",
    description: "Quantity done in the period and to date against each BOQ item (approved DPRs).",
    modules: ["dpr"],
    period: "range",
    scope: "project",
  },
  {
    id: "wages",
    title: "Attendance & wage sheet",
    description: "Days, overtime and wages per worker, less labour advances.",
    modules: ["labour"],
    period: "range",
    scope: "project",
  },
  {
    id: "stock",
    title: "Stock register",
    description: "Opening, received, issued and closing stock of every material.",
    modules: ["material", "purchase"],
    period: "range",
    scope: "project",
    landscape: true,
  },
  {
    id: "movement",
    title: "Material movement",
    description: "Every receipt (GRN) and issue in the period.",
    modules: ["material"],
    period: "range",
    scope: "project",
    landscape: true,
  },
  {
    id: "po",
    title: "PO register",
    description: "Purchase orders raised in the period with value and delivery status.",
    modules: ["purchase"],
    period: "range",
    scope: "project",
    landscape: true,
  },
  {
    id: "budget",
    title: "Budget vs committed vs actual",
    description: "Per BOQ item, as of today.",
    modules: ["budget"],
    period: "asof",
    scope: "project",
    landscape: true,
  },
  {
    id: "cash",
    title: "Cash book",
    description: "Receipts, payments and running balance for the period.",
    modules: ["cash"],
    period: "range",
    scope: "project",
  },
  {
    id: "dues",
    title: "Outstanding dues",
    description: "Billed, paid and balance for each supplier and contractor, as of today.",
    modules: ["payments"],
    period: "asof",
    scope: "project",
    landscape: true,
  },
  {
    id: "rollout",
    title: "Site rollout status",
    description: "Which sites are set up and filing DPRs and attendance, across all your sites.",
    modules: ["reports"],
    period: "asof",
    scope: "org",
    landscape: true,
  },
];

export function isReportId(value: string): value is ReportId {
  return REPORTS.some((r) => r.id === value);
}

export function reportDef(id: ReportId): ReportDef {
  return REPORTS.find((r) => r.id === id)!;
}

/** Reports the user may open: Reports view plus view on one of the report's modules. */
export function reportsFor(can: (m: ModuleKey) => boolean): ReportDef[] {
  if (!can("reports")) return [];
  return REPORTS.filter((r) => r.modules.some((m) => can(m)));
}

// ---------------------------------------------------------------------------
// Period
// ---------------------------------------------------------------------------

export const MAX_RANGE_DAYS = 366;

/** Clamps a requested period to valid dates, from ≤ to ≤ today, at most a year long. */
export function normalizePeriod(
  from: string | undefined,
  to: string | undefined,
  today: string,
): { from: string; to: string } {
  let t = to && isIsoDate(to) && to <= today ? to : today;
  let f = from && isIsoDate(from) ? from : `${t.slice(0, 7)}-01`;
  if (f > t) [f, t] = [t, f];
  const earliest = addDays(t, -(MAX_RANGE_DAYS - 1));
  if (f < earliest) f = earliest;
  return { from: f, to: t };
}

export interface PeriodPreset {
  label: string;
  from: string;
  to: string;
}

export function periodPresets(today: string): PeriodPreset[] {
  const month = today.slice(0, 7);
  const [y, m] = month.split("-").map(Number) as [number, number];
  const prevMonthEnd = addDays(`${month}-01`, -1);
  const fyStartYear = m >= 4 ? y : y - 1;
  return [
    { label: "Today", from: today, to: today },
    { label: "Last 7 days", from: addDays(today, -6), to: today },
    { label: "This month", from: `${month}-01`, to: today },
    { label: "Last month", from: `${prevMonthEnd.slice(0, 7)}-01`, to: prevMonthEnd },
    { label: "This financial year", from: `${fyStartYear}-04-01`, to: today },
  ];
}

// ---------------------------------------------------------------------------
// Table shape
// ---------------------------------------------------------------------------

export type ColKind = "text" | "date" | "qty" | "num" | "money" | "pct";
export type CellValue = string | number | null;

export interface Column {
  key: string;
  label: string;
  kind?: ColKind;
  /** keep narrow columns off the phone screen; they still print and export */
  wide?: boolean;
}

export type Row = Record<string, CellValue> & { _tone?: string | null; _group?: string | null };

export interface ReportTable {
  columns: Column[];
  rows: Row[];
  totals?: Record<string, CellValue> | null;
  /** short headline figures shown above the table */
  summary?: { label: string; value: CellValue; kind?: ColKind }[];
  /** lines printed under the table, e.g. how a figure is worked out */
  notes?: string[];
}

const RIGHT: ColKind[] = ["qty", "num", "money", "pct"];
export const alignRight = (c: Column) => RIGHT.includes(c.kind ?? "text");

export function formatCell(value: CellValue | undefined, kind: ColKind = "text"): string {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "string") return kind === "date" ? formatDate(value) : value;
  switch (kind) {
    case "money":
      return value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case "qty":
      return value.toLocaleString("en-IN", { maximumFractionDigits: 3 });
    case "pct":
      return `${value.toLocaleString("en-IN", { maximumFractionDigits: 1 })}%`;
    default:
      return value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  }
}

/** Rows for downloadCsv: plain numbers (no ₹ or grouping) so Excel can add them up. */
export function tableToCsv(
  t: ReportTable,
  header: string[] = [],
): (string | number | null | undefined)[][] {
  const out: (string | number | null | undefined)[][] = header.map((h) => [h]);
  if (header.length) out.push([]);
  out.push(t.columns.map((c) => c.label));
  for (const r of t.rows) {
    out.push(t.columns.map((c) => csvValue(r[c.key], c.kind)));
  }
  if (t.totals) out.push(t.columns.map((c) => csvValue(t.totals?.[c.key] ?? null, c.kind)));
  return out;
}

function csvValue(v: CellValue | undefined, kind: ColKind = "text") {
  if (v === null || v === undefined) return "";
  if (kind === "date" && typeof v === "string") return formatDate(v);
  return v;
}

export function reportFileName(title: string, scope: string, from?: string, to?: string) {
  const period = from && to ? (from === to ? ` ${from}` : ` ${from} to ${to}`) : "";
  return `${scope} ${title}${period}.csv`.replace(/[\\/:*?"<>|]+/g, "-");
}

const n = (r: Row, k: string) => Number(r[k] ?? 0);
const sum = (xs: number[]) => round2(xs.reduce((a, b) => a + b, 0));

// ---------------------------------------------------------------------------
// 1. DPR summary
// ---------------------------------------------------------------------------

export interface DprForReport {
  report_date: string;
  status: string;
  weather: string;
  prepared_by: string | null;
  hindrance: string | null;
  manpower: number;
  items: {
    sort: number;
    code: string;
    name: string;
    unit: string;
    location: string | null;
    qty: number;
    labour_nos: number | null;
    remarks: string | null;
  }[];
}

export function buildDprSummary(dprs: DprForReport[], from: string, to: string): ReportTable {
  const sorted = [...dprs].sort((a, b) => a.report_date.localeCompare(b.report_date));
  const rows: Row[] = [];
  for (const d of sorted) {
    const items = [...d.items].sort((a, b) => a.sort - b.sort);
    const status = DPR_STATUS[d.status as DprStatus]?.label ?? d.status;
    const base = {
      date: d.report_date,
      status,
      weather: d.weather,
      manpower: d.manpower,
      hindrance: d.hindrance ?? "",
      _group: d.report_date,
    };
    if (items.length === 0) {
      rows.push({
        ...base,
        code: "",
        item: "",
        location: "",
        qty: null,
        unit: "",
        labour: null,
        remarks: "",
      });
      continue;
    }
    items.forEach((i, n) =>
      rows.push({
        ...(n === 0
          ? base
          : {
              date: d.report_date,
              status: "",
              weather: "",
              manpower: null,
              hindrance: "",
              _group: d.report_date,
            }),
        code: i.code,
        item: i.name,
        location: i.location ?? "",
        qty: i.qty,
        unit: i.unit,
        labour: i.labour_nos,
        remarks: i.remarks ?? "",
      }),
    );
  }
  const days = datesBetween(from, to).length;
  const filed = sorted.length;
  return {
    columns: [
      { key: "date", label: "Date", kind: "date" },
      { key: "status", label: "Status", wide: true },
      { key: "weather", label: "Weather", wide: true },
      { key: "manpower", label: "Manpower", kind: "num" },
      { key: "code", label: "BOQ code", wide: true },
      { key: "item", label: "Work done" },
      { key: "location", label: "Location", wide: true },
      { key: "qty", label: "Qty", kind: "qty" },
      { key: "unit", label: "Unit" },
      { key: "labour", label: "Labour", kind: "num", wide: true },
      { key: "remarks", label: "Remarks", wide: true },
      { key: "hindrance", label: "Hindrances", wide: true },
    ],
    rows,
    summary: [
      { label: "Days in period", value: days, kind: "num" },
      { label: "DPRs filed", value: filed, kind: "num" },
      {
        label: "Approved",
        value: sorted.filter((d) => d.status === "approved").length,
        kind: "num",
      },
      { label: "Man-days (attendance)", value: sum(sorted.map((d) => d.manpower)), kind: "num" },
    ],
    notes: days > filed ? [`No DPR on ${days - filed} of ${days} days.`] : [],
  };
}

// ---------------------------------------------------------------------------
// 2. Work progress by BOQ item
// ---------------------------------------------------------------------------

export interface BoqItemForReport {
  id: string;
  code: string;
  name: string;
  unit: string;
  qty: number;
  sort: number;
}

/** done: approved DPR work rows dated on or before `to`. */
export function buildProgress(
  items: BoqItemForReport[],
  done: { cost_code_id: string; report_date: string; qty: number }[],
  from: string,
  to: string,
): ReportTable {
  const period = new Map<string, number>();
  const toDate = new Map<string, number>();
  for (const d of done) {
    if (d.report_date > to) continue;
    toDate.set(d.cost_code_id, (toDate.get(d.cost_code_id) ?? 0) + d.qty);
    if (d.report_date >= from)
      period.set(d.cost_code_id, (period.get(d.cost_code_id) ?? 0) + d.qty);
  }
  const rows: Row[] = [...items]
    .sort((a, b) => a.sort - b.sort || a.code.localeCompare(b.code))
    .map((i) => {
      const cum = round3(toDate.get(i.id) ?? 0);
      return {
        code: i.code,
        item: i.name,
        unit: i.unit,
        boq_qty: i.qty,
        period_qty: round3(period.get(i.id) ?? 0),
        todate_qty: cum,
        balance_qty: round3(i.qty - cum),
        pct: i.qty > 0 ? Math.round((cum / i.qty) * 1000) / 10 : null,
        _tone: i.qty > 0 && cum > i.qty ? "danger" : cum > 0 && cum >= i.qty ? "success" : null,
      };
    });
  const worked = rows.filter((r) => n(r, "period_qty") > 0).length;
  return {
    columns: [
      { key: "code", label: "Code" },
      { key: "item", label: "BOQ item" },
      { key: "unit", label: "Unit" },
      { key: "boq_qty", label: "BOQ qty", kind: "qty", wide: true },
      { key: "period_qty", label: "Done in period", kind: "qty" },
      { key: "todate_qty", label: "Done to date", kind: "qty", wide: true },
      { key: "balance_qty", label: "Balance", kind: "qty", wide: true },
      { key: "pct", label: "% done", kind: "pct" },
    ],
    rows,
    summary: [
      { label: "BOQ items", value: rows.length, kind: "num" },
      { label: "Worked on in period", value: worked, kind: "num" },
      { label: "Complete", value: rows.filter((r) => r._tone === "success").length, kind: "num" },
    ],
    notes: ["Only approved DPRs count. Quantities above the BOQ quantity are marked in red."],
  };
}

// ---------------------------------------------------------------------------
// 3. Attendance & wage sheet
// ---------------------------------------------------------------------------

export function buildWageSheet(
  register: RegisterRow[],
  advances: Map<string, number> | null,
): ReportTable {
  const rows: Row[] = register
    .filter((r) => r.days > 0 || r.openDays > 0 || (advances?.get(r.worker.id) ?? 0) > 0)
    .sort(
      (a, b) =>
        a.worker.trade.localeCompare(b.worker.trade) || a.worker.name.localeCompare(b.worker.name),
    )
    .map((r) => {
      const adv = advances ? round2(advances.get(r.worker.id) ?? 0) : null;
      return {
        worker: r.worker.name,
        trade: r.worker.trade,
        contractor: r.worker.contractor_name ?? "",
        days: r.days,
        ot: r.otHours,
        rate: r.worker.daily_wage,
        wage: r.wage,
        ...(advances ? { advance: adv, net: round2(r.wage - (adv ?? 0)) } : {}),
        open: r.openDays || null,
        _tone: r.openDays > 0 ? "warning" : null,
      };
    });
  const columns: Column[] = [
    { key: "worker", label: "Worker" },
    { key: "trade", label: "Trade", wide: true },
    { key: "contractor", label: "Contractor", wide: true },
    { key: "days", label: "Days", kind: "num" },
    { key: "ot", label: "OT hours", kind: "num", wide: true },
    { key: "rate", label: "Daily wage", kind: "money", wide: true },
    { key: "wage", label: "Wage", kind: "money" },
  ];
  if (advances) {
    columns.push(
      { key: "advance", label: "Advance", kind: "money" },
      { key: "net", label: "Net payable", kind: "money" },
    );
  }
  columns.push({ key: "open", label: "No punch-out", kind: "num", wide: true });
  const totals: Record<string, CellValue> = {
    worker: "Total",
    days: sum(rows.map((r) => n(r, "days"))),
    ot: sum(rows.map((r) => n(r, "ot"))),
    wage: sum(rows.map((r) => n(r, "wage"))),
    open: sum(rows.map((r) => n(r, "open"))) || null,
  };
  if (advances) {
    totals["advance"] = sum(rows.map((r) => n(r, "advance")));
    totals["net"] = sum(rows.map((r) => n(r, "net")));
  }
  const notes = [
    "A day with no punch-out counts as one full day without overtime; check those rows.",
  ];
  if (!advances)
    notes.push("Labour advances are not shown because your role can't see the cash book.");
  return {
    columns,
    rows,
    totals,
    summary: [
      { label: "Workers", value: rows.length, kind: "num" },
      { label: "Man-days", value: totals["days"] ?? 0, kind: "num" },
      { label: "Wages", value: totals["wage"] ?? 0, kind: "money" },
      ...(advances
        ? [{ label: "Net payable", value: totals["net"] ?? 0, kind: "money" as const }]
        : []),
    ],
    notes,
  };
}

// ---------------------------------------------------------------------------
// 4. Stock register
// ---------------------------------------------------------------------------

export interface StockLike {
  material_id: string;
  name: string;
  category: string;
  unit: string;
  min_stock: number;
  in_qty: number;
  out_qty: number;
  balance: number;
  avg_rate: number;
  value: number;
}

/** opening = stock_summary up to the day before `from`; closing = up to `to`. */
export function buildStockRegister(opening: StockLike[], closing: StockLike[]): ReportTable {
  const open = new Map(opening.map((o) => [o.material_id, o]));
  const rows: Row[] = closing.map((c) => {
    const o = open.get(c.material_id);
    const flag = stockFlag(c.balance, c.min_stock);
    return {
      category: c.category,
      material: c.name,
      unit: c.unit,
      opening: o?.balance ?? 0,
      received: round3(c.in_qty - (o?.in_qty ?? 0)),
      issued: round3(c.out_qty - (o?.out_qty ?? 0)),
      closing: c.balance,
      min: c.min_stock || null,
      rate: c.avg_rate,
      value: c.value,
      flag: flag === "out" ? "Out of stock" : flag === "low" ? "Low" : "",
      _tone: flag === "out" ? "danger" : flag === "low" ? "warning" : null,
    };
  });
  const value = sum(rows.map((r) => n(r, "value")));
  return {
    columns: [
      { key: "category", label: "Category", wide: true },
      { key: "material", label: "Material" },
      { key: "unit", label: "Unit" },
      { key: "opening", label: "Opening", kind: "qty", wide: true },
      { key: "received", label: "Received", kind: "qty" },
      { key: "issued", label: "Issued", kind: "qty" },
      { key: "closing", label: "Closing", kind: "qty" },
      { key: "min", label: "Reorder level", kind: "qty", wide: true },
      { key: "rate", label: "Avg rate", kind: "money", wide: true },
      { key: "value", label: "Value", kind: "money" },
      { key: "flag", label: "Alert", wide: true },
    ],
    rows,
    totals: { material: "Total", value },
    summary: [
      { label: "Materials", value: rows.length, kind: "num" },
      { label: "Below reorder level", value: rows.filter((r) => r._tone).length, kind: "num" },
      { label: "Closing stock value", value, kind: "money" },
    ],
    notes: [
      "Value is closing quantity at the weighted average rate of all receipts to the end of the period.",
    ],
  };
}

// ---------------------------------------------------------------------------
// 5. Material movement
// ---------------------------------------------------------------------------

export interface TxnForReport {
  txn_date: string;
  kind: string;
  qty: number;
  rate: number | null;
  material: string;
  unit: string;
  grn_no: string | null;
  challan: string | null;
  supplier: string | null;
  po_no: string | null;
  used_for: string | null;
  issued_to: string | null;
  boq: string | null;
}

export function buildMovement(txns: TxnForReport[]): ReportTable {
  const rows: Row[] = [...txns]
    .sort((a, b) => a.txn_date.localeCompare(b.txn_date) || a.kind.localeCompare(b.kind))
    .map((t) => ({
      date: t.txn_date,
      type: t.kind === "in" ? "Receipt" : "Issue",
      ref: t.kind === "in" ? [t.grn_no, t.po_no].filter(Boolean).join(" / ") : "",
      material: t.material,
      unit: t.unit,
      in_qty: t.kind === "in" ? t.qty : null,
      out_qty: t.kind === "out" ? t.qty : null,
      rate: t.kind === "in" ? t.rate : null,
      amount: t.kind === "in" && t.rate !== null ? round2(t.qty * t.rate) : null,
      party: t.kind === "in" ? (t.supplier ?? "") : (t.issued_to ?? ""),
      detail:
        t.kind === "in"
          ? t.challan
            ? `Challan ${t.challan}`
            : ""
          : [t.used_for, t.boq].filter(Boolean).join(" · "),
    }));
  const received = sum(rows.map((r) => n(r, "amount")));
  return {
    columns: [
      { key: "date", label: "Date", kind: "date" },
      { key: "type", label: "Type" },
      { key: "ref", label: "GRN / PO", wide: true },
      { key: "material", label: "Material" },
      { key: "unit", label: "Unit", wide: true },
      { key: "in_qty", label: "Received", kind: "qty" },
      { key: "out_qty", label: "Issued", kind: "qty" },
      { key: "rate", label: "Rate", kind: "money", wide: true },
      { key: "amount", label: "Amount", kind: "money", wide: true },
      { key: "party", label: "Supplier / issued to", wide: true },
      { key: "detail", label: "Challan / used for", wide: true },
    ],
    rows,
    totals: { date: "Total", amount: received },
    summary: [
      { label: "Receipts", value: rows.filter((r) => r["type"] === "Receipt").length, kind: "num" },
      { label: "Issues", value: rows.filter((r) => r["type"] === "Issue").length, kind: "num" },
      { label: "Value received", value: received, kind: "money" },
    ],
  };
}

// ---------------------------------------------------------------------------
// 6. PO register
// ---------------------------------------------------------------------------

export interface PoForReport {
  no: string;
  po_date: string;
  supplier: string;
  mr_no: string | null;
  state: PoState;
  subtotal: number;
  gst: number;
  total: number;
  /** value of what has arrived, at PO rates before GST */
  received_value: number;
  lines: number;
}

export function buildPoRegister(pos: PoForReport[]): ReportTable {
  const rows: Row[] = [...pos]
    .sort((a, b) => a.po_date.localeCompare(b.po_date) || a.no.localeCompare(b.no))
    .map((p) => ({
      no: p.no,
      date: p.po_date,
      supplier: p.supplier,
      mr: p.mr_no ?? "",
      lines: p.lines,
      subtotal: p.subtotal,
      gst: p.gst,
      total: p.total,
      received: p.received_value,
      pct: p.subtotal > 0 ? Math.round((p.received_value / p.subtotal) * 1000) / 10 : null,
      status: PO_STATE[p.state].label,
      _tone:
        p.state === "pending" || p.state === "part"
          ? "warning"
          : p.state === "returned"
            ? "danger"
            : null,
    }));
  const live = pos.filter((p) => p.state !== "returned" && p.state !== "pending");
  return {
    columns: [
      { key: "no", label: "PO no" },
      { key: "date", label: "Date", kind: "date" },
      { key: "supplier", label: "Supplier" },
      { key: "mr", label: "Request", wide: true },
      { key: "lines", label: "Items", kind: "num", wide: true },
      { key: "subtotal", label: "Value", kind: "money", wide: true },
      { key: "gst", label: "GST", kind: "money", wide: true },
      { key: "total", label: "Total", kind: "money" },
      { key: "received", label: "Received value", kind: "money", wide: true },
      { key: "pct", label: "% received", kind: "pct", wide: true },
      { key: "status", label: "Status" },
    ],
    rows,
    totals: {
      no: "Total",
      subtotal: sum(rows.map((r) => n(r, "subtotal"))),
      gst: sum(rows.map((r) => n(r, "gst"))),
      total: sum(rows.map((r) => n(r, "total"))),
      received: sum(rows.map((r) => n(r, "received"))),
    },
    summary: [
      { label: "POs", value: rows.length, kind: "num" },
      { label: "Approved value (with GST)", value: sum(live.map((p) => p.total)), kind: "money" },
      {
        label: "Waiting for approval",
        value: pos.filter((p) => p.state === "pending").length,
        kind: "num",
      },
    ],
    notes: ["Received value is quantity received × PO rate, before GST."],
  };
}

// ---------------------------------------------------------------------------
// 7. Budget
// ---------------------------------------------------------------------------

export interface BudgetForReport {
  code: string | null;
  name: string;
  unit: string | null;
  budget: number;
  committed: number;
  billed: number;
  cash: number;
  actual: number;
  balance: number;
}

export function buildBudget(lines: BudgetForReport[]): ReportTable {
  const rows: Row[] = lines.map((r) => {
    const used = usedPct(r);
    return {
      code: r.code ?? "",
      item: r.name,
      budget: r.budget,
      committed: r.committed,
      billed: r.billed,
      cash: r.cash,
      actual: r.actual,
      balance: r.balance,
      used,
      _tone:
        used === null
          ? r.actual + r.committed > 0
            ? "danger"
            : null
          : used > 100
            ? "danger"
            : used >= 90
              ? "warning"
              : null,
    };
  });
  const t = budgetTotals(lines);
  return {
    columns: [
      { key: "code", label: "Code" },
      { key: "item", label: "BOQ item" },
      { key: "budget", label: "Budget", kind: "money" },
      { key: "committed", label: "Committed", kind: "money", wide: true },
      { key: "billed", label: "Billed", kind: "money", wide: true },
      { key: "cash", label: "Cash spent", kind: "money", wide: true },
      { key: "actual", label: "Actual", kind: "money" },
      { key: "balance", label: "Balance", kind: "money", wide: true },
      { key: "used", label: "% used", kind: "pct" },
    ],
    rows,
    totals: { code: "Total", ...t, used: usedPct(t) },
    summary: [
      { label: "Budget", value: t.budget, kind: "money" },
      { label: "Committed", value: t.committed, kind: "money" },
      { label: "Actual", value: t.actual, kind: "money" },
      { label: "Balance", value: t.balance, kind: "money" },
    ],
    notes: [
      "Committed = approved open POs less bills raised against them. Actual = bills + cash spent (payments to parties excluded, as their bills already count).",
      "% used = (actual + committed) ÷ budget; 90% and above is flagged.",
    ],
  };
}

// ---------------------------------------------------------------------------
// 8. Cash book
// ---------------------------------------------------------------------------

export interface CashForReport {
  entry_date: string;
  kind: string;
  amount: number;
  category: string;
  mode: string;
  ref: string | null;
  particulars: string;
}

export function buildCashBook(entries: CashForReport[], opening: number): ReportTable {
  let balance = opening;
  const rows: Row[] = [
    {
      date: null,
      category: "Opening balance",
      particulars: "",
      mode: "",
      ref: "",
      in: null,
      out: null,
      balance: round2(opening),
    },
  ];
  const sorted = [...entries].sort((a, b) => a.entry_date.localeCompare(b.entry_date));
  for (const e of sorted) {
    balance = round2(balance + (e.kind === "in" ? e.amount : -e.amount));
    rows.push({
      date: e.entry_date,
      category: e.category,
      particulars: e.particulars,
      mode: PAY_MODE_LABEL[e.mode] ?? e.mode,
      ref: e.ref ?? "",
      in: e.kind === "in" ? e.amount : null,
      out: e.kind === "out" ? e.amount : null,
      balance,
      _tone: balance < 0 ? "danger" : null,
    });
  }
  const totalIn = sum(sorted.filter((e) => e.kind === "in").map((e) => e.amount));
  const totalOut = sum(sorted.filter((e) => e.kind === "out").map((e) => e.amount));
  return {
    columns: [
      { key: "date", label: "Date", kind: "date" },
      { key: "category", label: "Category" },
      { key: "particulars", label: "Particulars", wide: true },
      { key: "mode", label: "Mode", wide: true },
      { key: "ref", label: "Ref", wide: true },
      { key: "in", label: "In", kind: "money" },
      { key: "out", label: "Out", kind: "money" },
      { key: "balance", label: "Balance", kind: "money" },
    ],
    rows,
    totals: {
      category: "Closing balance",
      in: totalIn,
      out: totalOut,
      balance: round2(opening + totalIn - totalOut),
    },
    summary: [
      { label: "Opening", value: round2(opening), kind: "money" },
      { label: "Money in", value: totalIn, kind: "money" },
      { label: "Money out", value: totalOut, kind: "money" },
      { label: "Closing", value: round2(opening + totalIn - totalOut), kind: "money" },
    ],
  };
}

// ---------------------------------------------------------------------------
// 9. Outstanding dues
// ---------------------------------------------------------------------------

export interface DuesForReport {
  name: string;
  kind: string;
  bills_count: number;
  billed: number;
  deductions: number;
  payable: number;
  paid: number;
  pending: number;
  outstanding: number;
  overdue: number;
  last_bill: string | null;
}

export function buildDues(dues: DuesForReport[]): ReportTable {
  const rows: Row[] = [...dues]
    .sort((a, b) => b.outstanding - a.outstanding || a.name.localeCompare(b.name))
    .map((d) => ({
      party: d.name,
      kind: PARTY_KIND_LABEL[d.kind] ?? d.kind,
      bills: d.bills_count,
      billed: d.billed,
      deductions: d.deductions,
      payable: d.payable,
      paid: d.paid,
      pending: d.pending || null,
      outstanding: d.outstanding,
      overdue: d.overdue || null,
      last_bill: d.last_bill,
      _tone: d.overdue > 0 ? "danger" : null,
    }));
  const total = (k: keyof DuesForReport) => sum(dues.map((d) => Number(d[k])));
  return {
    columns: [
      { key: "party", label: "Party" },
      { key: "kind", label: "Type", wide: true },
      { key: "bills", label: "Bills", kind: "num", wide: true },
      { key: "billed", label: "Billed", kind: "money", wide: true },
      { key: "deductions", label: "Deductions", kind: "money", wide: true },
      { key: "payable", label: "Payable", kind: "money" },
      { key: "paid", label: "Paid", kind: "money" },
      { key: "pending", label: "Awaiting approval", kind: "money", wide: true },
      { key: "outstanding", label: "Outstanding", kind: "money" },
      { key: "overdue", label: "Overdue", kind: "money", wide: true },
      { key: "last_bill", label: "Last bill", kind: "date", wide: true },
    ],
    rows,
    totals: {
      party: "Total",
      billed: total("billed"),
      deductions: total("deductions"),
      payable: total("payable"),
      paid: total("paid"),
      pending: total("pending") || null,
      outstanding: total("outstanding"),
      overdue: total("overdue") || null,
    },
    summary: [
      { label: "Parties", value: rows.length, kind: "num" },
      { label: "Outstanding", value: total("outstanding"), kind: "money" },
      { label: "Overdue", value: total("overdue"), kind: "money" },
    ],
    notes: ["Payable = billed less deductions. Only approved payments count as paid."],
  };
}

// ---------------------------------------------------------------------------
// 10. Site rollout status
// ---------------------------------------------------------------------------

export interface RolloutForReport {
  name: string;
  status: string;
  boq_items: number;
  active_workers: number;
  members: number;
  first_dpr_date: string | null;
  last_dpr_date: string | null;
  dprs_7d: number;
  approved_7d: number;
  pending_dprs: number;
  last_punch_date: string | null;
  punch_days_7d: number;
}

export type RolloutStage = "setup" | "not_started" | "live" | "lapsed" | "closed";

export const ROLLOUT_STAGE: Record<RolloutStage, { label: string; tone: string | null }> = {
  setup: { label: "Needs set-up", tone: "warning" },
  not_started: { label: "Ready, no DPR yet", tone: "warning" },
  live: { label: "Live", tone: "success" },
  lapsed: { label: "DPRs stopped", tone: "danger" },
  closed: { label: "Not ongoing", tone: null },
};

/** Live = a DPR filed in the last 3 days. Set-up = BOQ, users and workers in place. */
export function rolloutStage(r: RolloutForReport, today: string): RolloutStage {
  if (r.status !== "ongoing") return "closed";
  if (r.boq_items === 0 || r.members === 0 || r.active_workers === 0) return "setup";
  if (!r.last_dpr_date) return "not_started";
  return r.last_dpr_date >= addDays(today, -2) ? "live" : "lapsed";
}

export function buildRollout(sites: RolloutForReport[], today: string): ReportTable {
  const STATUS: Record<string, string> = {
    ongoing: "Ongoing",
    on_hold: "On hold",
    completed: "Completed",
  };
  const rows: Row[] = sites.map((s) => {
    const stage = rolloutStage(s, today);
    const missing = [
      s.boq_items === 0 ? "BOQ" : null,
      s.members === 0 ? "users" : null,
      s.active_workers === 0 ? "workers" : null,
    ].filter(Boolean);
    return {
      site: s.name,
      status: STATUS[s.status] ?? s.status,
      stage: ROLLOUT_STAGE[stage].label,
      boq: s.boq_items,
      users: s.members,
      workers: s.active_workers,
      first_dpr: s.first_dpr_date,
      last_dpr: s.last_dpr_date,
      dprs_7d: s.dprs_7d,
      pending: s.pending_dprs || null,
      punch_days: s.punch_days_7d,
      todo:
        stage === "setup"
          ? `Add ${missing.join(", ")}`
          : stage === "not_started"
            ? "File the first DPR"
            : stage === "lapsed"
              ? "Follow up: no DPR in 3 days"
              : "",
      _tone: ROLLOUT_STAGE[stage].tone,
    };
  });
  const ongoing = sites.filter((s) => s.status === "ongoing");
  return {
    columns: [
      { key: "site", label: "Site" },
      { key: "status", label: "Project status", wide: true },
      { key: "stage", label: "Rollout" },
      { key: "boq", label: "BOQ items", kind: "num", wide: true },
      { key: "users", label: "Users", kind: "num", wide: true },
      { key: "workers", label: "Workers", kind: "num", wide: true },
      { key: "first_dpr", label: "First DPR", kind: "date", wide: true },
      { key: "last_dpr", label: "Last DPR", kind: "date" },
      { key: "dprs_7d", label: "DPRs, last 7 days", kind: "num" },
      { key: "pending", label: "DPRs awaiting approval", kind: "num", wide: true },
      { key: "punch_days", label: "Attendance days, last 7", kind: "num", wide: true },
      { key: "todo", label: "Next step" },
    ],
    rows,
    summary: [
      { label: "Ongoing sites", value: ongoing.length, kind: "num" },
      {
        label: "Live",
        value: ongoing.filter((s) => rolloutStage(s, today) === "live").length,
        kind: "num",
      },
      {
        label: "Need attention",
        value: ongoing.filter((s) => rolloutStage(s, today) !== "live").length,
        kind: "num",
      },
    ],
    notes: [
      "Live = a DPR filed in the last 3 days. Set-up needs BOQ items, at least one user with access and active workers.",
    ],
  };
}
