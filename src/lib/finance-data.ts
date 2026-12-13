/**
 * Queries for Phase 4: cash book, bills, payments, party dues and the
 * budget. RLS decides what each user gets back.
 */
import { useQuery, type QueryClient } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { billStatus } from "@/lib/domain/finance";
import { useMe } from "@/lib/session";

export const finKeys = {
  cash: (projectId: string, from: string, to: string) => ["cash", projectId, from, to] as const,
  cashSummary: (projectId: string, from: string, to: string) =>
    ["cash-summary", projectId, from, to] as const,
  bills: (projectId: string) => ["bills", projectId] as const,
  payments: (projectId: string) => ["payments", projectId] as const,
  dues: (projectId: string) => ["dues", projectId] as const,
  budget: (projectId: string) => ["budget", projectId] as const,
  pendingPayments: (orgId: string) => ["payment-pending", orgId] as const,
};

/** Everything a bill, payment or cash entry can change. */
export async function invalidateFinance(queryClient: QueryClient) {
  await Promise.all(
    ["cash", "cash-summary", "bills", "payments", "dues", "budget", "payment-pending"].map((k) =>
      queryClient.invalidateQueries({ queryKey: [k] }),
    ),
  );
}

const num = (v: number | string | null | undefined) => Number(v ?? 0);

export function useCashEntries(projectId: string | undefined, from: string, to: string) {
  return useQuery({
    queryKey: finKeys.cash(projectId ?? "", from, to),
    enabled: Boolean(projectId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cash_entries")
        .select("*, workers(name), parties(name), cost_codes(code, name), payments(no)")
        .eq("project_id", projectId!)
        .gte("entry_date", from)
        .lte("entry_date", to)
        .order("entry_date")
        .order("created_at");
      if (error) throw error;
      return data.map((e) => ({ ...e, amount: num(e.amount) }));
    },
  });
}
export type CashEntryRow = NonNullable<ReturnType<typeof useCashEntries>["data"]>[number];

export function useCashSummary(projectId: string | undefined, from: string, to: string) {
  return useQuery({
    queryKey: finKeys.cashSummary(projectId ?? "", from, to),
    enabled: Boolean(projectId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("cash_summary", {
        p_project_id: projectId!,
        p_from: from,
        p_to: to,
      });
      if (error) throw error;
      return (data ?? []).map((r) => ({
        mode: r.mode,
        opening: num(r.opening),
        total_in: num(r.total_in),
        total_out: num(r.total_out),
        closing: num(r.closing),
      }));
    },
  });
}

export function useBills(projectId: string | undefined, today: string) {
  return useQuery({
    queryKey: finKeys.bills(projectId ?? ""),
    enabled: Boolean(projectId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bills")
        .select(
          "*, parties(name, kind), purchase_orders(no), cost_codes(code, name), payments(id, no, amount, status, pay_date)",
        )
        .eq("project_id", projectId!)
        .order("bill_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data.map((b) => {
        const shaped = {
          ...b,
          gross_amount: num(b.gross_amount),
          gst_amount: num(b.gst_amount),
          deductions: num(b.deductions),
          payments: b.payments.map((p) => ({ ...p, amount: num(p.amount) })),
        };
        return { ...shaped, status: billStatus(shaped, shaped.payments, today) };
      });
    },
  });
}
export type BillRow = NonNullable<ReturnType<typeof useBills>["data"]>[number];

export function usePayments(projectId: string | undefined) {
  return useQuery({
    queryKey: finKeys.payments(projectId ?? ""),
    enabled: Boolean(projectId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("payments")
        .select("*, parties(name), expense_heads(name), cost_codes(code, name), bills(bill_no)")
        .eq("project_id", projectId!)
        .order("pay_date", { ascending: false })
        .order("no", { ascending: false });
      if (error) throw error;
      return data.map((p) => ({ ...p, amount: num(p.amount) }));
    },
  });
}
export type PaymentRow = NonNullable<ReturnType<typeof usePayments>["data"]>[number];

export function usePaymentHistory(id: string | null) {
  return useQuery({
    queryKey: ["payment-history", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("approval_history")
        .select("*")
        .eq("entity", "payment")
        .eq("entity_id", id!)
        .order("at");
      if (error) throw error;
      return data;
    },
  });
}

export function useDues(projectId: string | undefined) {
  return useQuery({
    queryKey: finKeys.dues(projectId ?? ""),
    enabled: Boolean(projectId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("party_dues", { p_project_id: projectId! });
      if (error) throw error;
      return (data ?? []).map((d) => ({
        ...d,
        bills_count: num(d.bills_count),
        billed: num(d.billed),
        deductions: num(d.deductions),
        payable: num(d.payable),
        paid: num(d.paid),
        pending: num(d.pending),
        outstanding: num(d.outstanding),
        overdue: num(d.overdue),
      }));
    },
  });
}
export type DuesRow = NonNullable<ReturnType<typeof useDues>["data"]>[number];

export function useBudget(projectId: string | undefined) {
  return useQuery({
    queryKey: finKeys.budget(projectId ?? ""),
    enabled: Boolean(projectId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("budget_summary", { p_project_id: projectId! });
      if (error) throw error;
      return (data ?? []).map((r) => ({
        ...r,
        qty: r.qty === null ? null : num(r.qty),
        rate: r.rate === null ? null : num(r.rate),
        budget: num(r.budget),
        committed: num(r.committed),
        billed: num(r.billed),
        cash: num(r.cash),
        actual: num(r.actual),
        balance: num(r.balance),
      }));
    },
  });
}
export type BudgetRow = NonNullable<ReturnType<typeof useBudget>["data"]>[number];

export function usePendingPayments(enabled: boolean) {
  const me = useMe();
  return useQuery({
    queryKey: finKeys.pendingPayments(me.org.id),
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("payments")
        .select("*, projects(name), parties(name), expense_heads(name), bills(bill_no)")
        .eq("status", "pending")
        .order("pay_date");
      if (error) throw error;
      return data.map((p) => ({ ...p, amount: num(p.amount) }));
    },
  });
}
