/**
 * Fetches the rows for each report with the user's own rights (RLS decides
 * what comes back) and shapes them with the pure builders in
 * src/lib/domain/reports.ts.
 */
import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { buildRegister, type WageRules } from "@/lib/domain/attendance";
import { addDays } from "@/lib/domain/dates";
import { PAYMENT_CATEGORY } from "@/lib/domain/finance";
import { poState, poTotals, round2 } from "@/lib/domain/purchase";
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
  type ReportId,
  type ReportTable,
  type StockLike,
} from "@/lib/domain/reports";

const num = (v: number | string | null | undefined) => Number(v ?? 0);

export interface ReportContext {
  projectId: string | null;
  from: string;
  to: string;
  today: string;
  rules: WageRules;
  canCash: boolean;
}

function fail(error: { message: string } | null): asserts error is null {
  if (error) throw error;
}

async function dprSummary(c: ReportContext): Promise<ReportTable> {
  const [dprs, att] = await Promise.all([
    supabase
      .from("dprs")
      .select(
        "report_date, status, weather, prepared_by, hindrance, dpr_items(sort, location, qty, labour_nos, remarks, cost_codes(code, name, unit))",
      )
      .eq("project_id", c.projectId!)
      .gte("report_date", c.from)
      .lte("report_date", c.to)
      .order("report_date"),
    supabase
      .from("attendance")
      .select("worker_id, work_date")
      .eq("project_id", c.projectId!)
      .gte("work_date", c.from)
      .lte("work_date", c.to),
  ]);
  fail(dprs.error);
  // Attendance may be hidden from roles without Labour or DPR view; then manpower shows 0.
  const perDay = new Map<string, Set<string>>();
  for (const a of att.data ?? []) {
    const s = perDay.get(a.work_date) ?? new Set<string>();
    s.add(a.worker_id);
    perDay.set(a.work_date, s);
  }
  return buildDprSummary(
    dprs.data.map((d) => ({
      ...d,
      manpower: perDay.get(d.report_date)?.size ?? 0,
      items: d.dpr_items.map((i) => ({
        sort: i.sort,
        code: i.cost_codes?.code ?? "",
        name: i.cost_codes?.name ?? "",
        unit: i.cost_codes?.unit ?? "",
        location: i.location,
        qty: num(i.qty),
        labour_nos: i.labour_nos,
        remarks: i.remarks,
      })),
    })),
    c.from,
    c.to,
  );
}

async function progress(c: ReportContext): Promise<ReportTable> {
  const [boq, done] = await Promise.all([
    supabase.rpc("boq_progress", { p_project_id: c.projectId! }),
    supabase
      .from("dpr_items")
      .select("cost_code_id, qty, dprs!inner(report_date, status)")
      .eq("project_id", c.projectId!)
      .eq("dprs.status", "approved")
      .lte("dprs.report_date", c.to),
  ]);
  fail(boq.error);
  // Without DPR view the period split isn't readable; fall back to nothing done in period.
  return buildProgress(
    (boq.data ?? []).map((b) => ({
      id: b.cost_code_id,
      code: b.code,
      name: b.name,
      unit: b.unit,
      qty: num(b.qty),
      sort: b.sort,
    })),
    (done.data ?? []).map((d) => ({
      cost_code_id: d.cost_code_id,
      qty: num(d.qty),
      report_date: d.dprs.report_date,
    })),
    c.from,
    c.to,
  );
}

async function wages(c: ReportContext): Promise<ReportTable> {
  const [workers, att, adv] = await Promise.all([
    supabase.from("workers").select("*").eq("project_id", c.projectId!).order("name"),
    supabase
      .from("attendance")
      .select("worker_id, work_date, in_at, out_at")
      .eq("project_id", c.projectId!)
      .gte("work_date", c.from)
      .lte("work_date", c.to),
    c.canCash
      ? supabase
          .from("cash_entries")
          .select("worker_id, amount")
          .eq("project_id", c.projectId!)
          .eq("kind", "out")
          .not("worker_id", "is", null)
          .gte("entry_date", c.from)
          .lte("entry_date", c.to)
      : Promise.resolve({ data: null, error: null }),
  ]);
  fail(workers.error);
  fail(att.error);
  fail(adv.error);
  const register = buildRegister(
    workers.data.map((w) => ({ ...w, daily_wage: num(w.daily_wage) })),
    att.data,
    c.rules,
  );
  let advances: Map<string, number> | null = null;
  if (adv.data) {
    advances = new Map();
    for (const a of adv.data) {
      if (!a.worker_id) continue;
      advances.set(a.worker_id, round2((advances.get(a.worker_id) ?? 0) + num(a.amount)));
    }
  }
  return buildWageSheet(register, advances);
}

async function stock(c: ReportContext): Promise<ReportTable> {
  type StockRpc = Database["public"]["Functions"]["stock_summary"]["Returns"];
  const shape = (rows: StockRpc | null): StockLike[] =>
    (rows ?? []).map((r) => ({
      ...r,
      min_stock: num(r.min_stock),
      in_qty: num(r.in_qty),
      out_qty: num(r.out_qty),
      balance: num(r.balance),
      avg_rate: num(r.avg_rate),
      value: num(r.value),
    }));
  const [opening, closing] = await Promise.all([
    supabase.rpc("stock_summary", { p_project_id: c.projectId!, p_upto: addDays(c.from, -1) }),
    supabase.rpc("stock_summary", { p_project_id: c.projectId!, p_upto: c.to }),
  ]);
  fail(opening.error);
  fail(closing.error);
  return buildStockRegister(shape(opening.data), shape(closing.data));
}

async function movement(c: ReportContext): Promise<ReportTable> {
  const { data, error } = await supabase
    .from("material_txns")
    .select(
      "txn_date, kind, qty, rate, used_for, issued_to, materials(name, unit), cost_codes(code, name), grns(no, challan_no, parties(name), purchase_orders(no))",
    )
    .eq("project_id", c.projectId!)
    .gte("txn_date", c.from)
    .lte("txn_date", c.to)
    .order("txn_date")
    .order("created_at");
  fail(error);
  return buildMovement(
    data.map((t) => ({
      txn_date: t.txn_date,
      kind: t.kind,
      qty: num(t.qty),
      rate: t.rate === null ? null : num(t.rate),
      material: t.materials?.name ?? "",
      unit: t.materials?.unit ?? "",
      grn_no: t.grns?.no ?? null,
      challan: t.grns?.challan_no ?? null,
      supplier: t.grns?.parties?.name ?? null,
      po_no: t.grns?.purchase_orders?.no ?? null,
      used_for: t.used_for,
      issued_to: t.issued_to,
      boq: t.cost_codes ? `${t.cost_codes.code} ${t.cost_codes.name}` : null,
    })),
  );
}

async function poRegister(c: ReportContext): Promise<ReportTable> {
  const [pos, rec] = await Promise.all([
    supabase
      .from("purchase_orders")
      .select(
        "id, no, po_date, status, closed, gst_pct, parties(name), material_requests(no), po_items(id, qty, rate)",
      )
      .eq("project_id", c.projectId!)
      .gte("po_date", c.from)
      .lte("po_date", c.to)
      .order("po_date"),
    supabase.rpc("po_item_received", { p_project_id: c.projectId! }),
  ]);
  fail(pos.error);
  fail(rec.error);
  const received = new Map((rec.data ?? []).map((r) => [r.po_item_id, num(r.received)]));
  return buildPoRegister(
    pos.data.map((p) => {
      const lines = p.po_items.map((l) => ({
        qty: num(l.qty),
        rate: num(l.rate),
        received: received.get(l.id) ?? 0,
      }));
      const t = poTotals(lines, num(p.gst_pct));
      return {
        no: p.no,
        po_date: p.po_date,
        supplier: p.parties?.name ?? "",
        mr_no: p.material_requests?.no ?? null,
        state: poState(p, lines),
        subtotal: t.subtotal,
        gst: t.gst,
        total: t.total,
        received_value: round2(
          lines.reduce((s, l) => s + round2(Math.min(l.received, l.qty) * l.rate), 0),
        ),
        lines: lines.length,
      };
    }),
  );
}

async function budget(c: ReportContext): Promise<ReportTable> {
  const { data, error } = await supabase.rpc("budget_summary", { p_project_id: c.projectId! });
  fail(error);
  return buildBudget(
    (data ?? []).map((r) => ({
      code: r.code,
      name: r.name,
      unit: r.unit,
      budget: num(r.budget),
      committed: num(r.committed),
      billed: num(r.billed),
      cash: num(r.cash),
      actual: num(r.actual),
      balance: num(r.balance),
    })),
  );
}

async function cash(c: ReportContext): Promise<ReportTable> {
  const [summary, entries] = await Promise.all([
    supabase.rpc("cash_summary", { p_project_id: c.projectId!, p_from: c.from, p_to: c.to }),
    supabase
      .from("cash_entries")
      .select(
        "entry_date, kind, amount, category, mode, ref, narration, created_at, workers(name), parties(name), cost_codes(code, name)",
      )
      .eq("project_id", c.projectId!)
      .gte("entry_date", c.from)
      .lte("entry_date", c.to)
      .order("entry_date")
      .order("created_at"),
  ]);
  fail(summary.error);
  fail(entries.error);
  const opening = round2((summary.data ?? []).reduce((s, m) => s + num(m.opening), 0));
  return buildCashBook(
    entries.data.map((e) => ({
      entry_date: e.entry_date,
      kind: e.kind,
      amount: num(e.amount),
      category: e.category === PAYMENT_CATEGORY ? "Payment to party" : e.category,
      mode: e.mode,
      ref: e.ref,
      particulars: [
        e.workers?.name,
        e.parties?.name,
        e.cost_codes ? `${e.cost_codes.code} ${e.cost_codes.name}` : null,
        e.narration,
      ]
        .filter(Boolean)
        .join(" · "),
    })),
    opening,
  );
}

async function dues(c: ReportContext): Promise<ReportTable> {
  const { data, error } = await supabase.rpc("party_dues", { p_project_id: c.projectId! });
  fail(error);
  return buildDues(
    (data ?? []).map((d) => ({
      name: d.name,
      kind: d.kind,
      bills_count: num(d.bills_count),
      billed: num(d.billed),
      deductions: num(d.deductions),
      payable: num(d.payable),
      paid: num(d.paid),
      pending: num(d.pending),
      outstanding: num(d.outstanding),
      overdue: num(d.overdue),
      last_bill: d.last_bill,
    })),
  );
}

async function rollout(c: ReportContext): Promise<ReportTable> {
  const { data, error } = await supabase.rpc("site_rollout_status");
  fail(error);
  return buildRollout(
    (data ?? []).map((r) => ({
      ...r,
      boq_items: num(r.boq_items),
      active_workers: num(r.active_workers),
      members: num(r.members),
      dprs_7d: num(r.dprs_7d),
      approved_7d: num(r.approved_7d),
      pending_dprs: num(r.pending_dprs),
      punch_days_7d: num(r.punch_days_7d),
    })),
    c.today,
  );
}

const FETCH: Record<ReportId, (c: ReportContext) => Promise<ReportTable>> = {
  dpr: dprSummary,
  progress,
  wages,
  stock,
  movement,
  po: poRegister,
  budget,
  cash,
  dues,
  rollout,
};

export function useReport(id: ReportId, c: ReportContext, enabled = true) {
  return useQuery({
    queryKey: ["report", id, c.projectId, c.from, c.to, c.canCash, c.rules],
    enabled: enabled && (id === "rollout" || Boolean(c.projectId)),
    queryFn: () => FETCH[id](c),
  });
}
