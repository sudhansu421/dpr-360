/**
 * Queries for Phase 3: materials, suppliers, requests, purchase orders,
 * receipts and stock. RLS decides what each user gets back.
 */
import { useQuery, type QueryClient } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { poState, poTotals, type PoState } from "@/lib/domain/purchase";
import { useMe } from "@/lib/session";

export type Material = Tables<"materials">;
export type Party = Tables<"parties">;

export const matKeys = {
  materials: ["materials"] as const,
  parties: ["parties"] as const,
  stock: (projectId: string, upto: string) => ["stock", projectId, upto] as const,
  mrs: (projectId: string) => ["mrs", projectId] as const,
  pos: (projectId: string) => ["pos", projectId] as const,
  po: (id: string) => ["po", id] as const,
  grns: (projectId: string) => ["grns", projectId] as const,
  issues: (projectId: string, from: string, to: string) => ["issues", projectId, from, to] as const,
  pendingMrs: (orgId: string) => ["mr-pending", orgId] as const,
  pendingPos: (orgId: string) => ["po-pending", orgId] as const,
};

/** Everything a stock movement can change. */
export async function invalidateMaterial(queryClient: QueryClient) {
  await Promise.all(
    ["stock", "mrs", "pos", "po", "grns", "issues", "mr-pending", "po-pending"].map((k) =>
      queryClient.invalidateQueries({ queryKey: [k] }),
    ),
  );
}

export function useMaterials(opts: { includeInactive?: boolean; enabled?: boolean } = {}) {
  return useQuery({
    enabled: opts.enabled ?? true,
    queryKey: [...matKeys.materials, opts.includeInactive ?? false],
    queryFn: async () => {
      let q = supabase.from("materials").select("*").order("category").order("name");
      if (!opts.includeInactive) q = q.eq("is_active", true);
      const { data, error } = await q;
      if (error) throw error;
      return data.map((m) => ({ ...m, min_stock: Number(m.min_stock) }));
    },
  });
}

export function useParties(opts: { includeInactive?: boolean; enabled?: boolean } = {}) {
  return useQuery({
    enabled: opts.enabled ?? true,
    queryKey: [...matKeys.parties, opts.includeInactive ?? false],
    queryFn: async () => {
      let q = supabase.from("parties").select("*").order("name");
      if (!opts.includeInactive) q = q.eq("is_active", true);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
}

export function useStock(projectId: string | undefined, upto = "") {
  return useQuery({
    queryKey: matKeys.stock(projectId ?? "", upto),
    enabled: Boolean(projectId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("stock_summary", {
        p_project_id: projectId!,
        ...(upto ? { p_upto: upto } : {}),
      });
      if (error) throw error;
      return (data ?? []).map((r) => ({
        ...r,
        min_stock: Number(r.min_stock),
        in_qty: Number(r.in_qty),
        out_qty: Number(r.out_qty),
        balance: Number(r.balance),
        avg_rate: Number(r.avg_rate),
        value: Number(r.value),
      }));
    },
  });
}
export type StockRow = NonNullable<ReturnType<typeof useStock>["data"]>[number];

export function useMrs(projectId: string | undefined) {
  return useQuery({
    queryKey: matKeys.mrs(projectId ?? ""),
    enabled: Boolean(projectId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("material_requests")
        .select("*, mr_items(*, materials(name, unit))")
        .eq("project_id", projectId!)
        .order("request_date", { ascending: false })
        .order("no", { ascending: false });
      if (error) throw error;
      return data.map((mr) => ({
        ...mr,
        mr_items: [...mr.mr_items]
          .sort((a, b) => a.sort - b.sort)
          .map((i) => ({ ...i, qty: Number(i.qty) })),
      }));
    },
  });
}
export type MrWithItems = NonNullable<ReturnType<typeof useMrs>["data"]>[number];

async function receivedMap(projectId: string): Promise<Map<string, number>> {
  const { data, error } = await supabase.rpc("po_item_received", { p_project_id: projectId });
  if (error) throw error;
  return new Map((data ?? []).map((r) => [r.po_item_id, Number(r.received)]));
}

function shapePo<
  P extends {
    status: string;
    closed: boolean;
    gst_pct: number;
    po_items: { id: string; sort: number; qty: number; rate: number }[];
  },
>(po: P, received: Map<string, number>) {
  const lines = [...po.po_items]
    .sort((a, b) => a.sort - b.sort)
    .map((l) => ({
      ...l,
      qty: Number(l.qty),
      rate: Number(l.rate),
      received: received.get(l.id) ?? 0,
    }));
  const gstPct = Number(po.gst_pct);
  const shaped: Omit<P, "po_items" | "gst_pct"> & {
    gst_pct: number;
    po_items: (P["po_items"][number] & { received: number })[];
    totals: ReturnType<typeof poTotals>;
    state: PoState;
  } = {
    ...po,
    gst_pct: gstPct,
    po_items: lines,
    totals: poTotals(lines, gstPct),
    state: poState(po, lines),
  };
  return shaped;
}

export function usePos(projectId: string | undefined) {
  return useQuery({
    queryKey: matKeys.pos(projectId ?? ""),
    enabled: Boolean(projectId),
    queryFn: async () => {
      const [pos, received] = await Promise.all([
        supabase
          .from("purchase_orders")
          .select("*, parties(name), material_requests(no), po_items(*, materials(name, unit))")
          .eq("project_id", projectId!)
          .order("po_date", { ascending: false })
          .order("no", { ascending: false }),
        receivedMap(projectId!),
      ]);
      if (pos.error) throw pos.error;
      return pos.data.map((po) => shapePo(po, received));
    },
  });
}
export type PoWithItems = NonNullable<ReturnType<typeof usePos>["data"]>[number];

/** One PO with supplier details, receipts against it and its approval history. */
export function usePo(id: string) {
  return useQuery({
    queryKey: matKeys.po(id),
    queryFn: async () => {
      const [po, history] = await Promise.all([
        supabase
          .from("purchase_orders")
          .select(
            "*, parties(*), material_requests(no), cost_codes(code, name), po_items(*, materials(name, unit, hsn)), grns(id, no, grn_date, challan_no)",
          )
          .eq("id", id)
          .maybeSingle(),
        supabase
          .from("approval_history")
          .select("*")
          .eq("entity", "po")
          .eq("entity_id", id)
          .order("at"),
      ]);
      if (po.error) throw po.error;
      if (history.error) throw history.error;
      if (!po.data) return null;
      const received = await receivedMap(po.data.project_id);
      return { ...shapePo(po.data, received), history: history.data };
    },
  });
}
export type PoDetail = NonNullable<ReturnType<typeof usePo>["data"]>;

export function useGrns(projectId: string | undefined) {
  return useQuery({
    queryKey: matKeys.grns(projectId ?? ""),
    enabled: Boolean(projectId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("grns")
        .select(
          "*, parties(name), purchase_orders(no), material_txns(qty, rate, materials(name, unit))",
        )
        .eq("project_id", projectId!)
        .order("grn_date", { ascending: false })
        .order("no", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data;
    },
  });
}

export function useIssues(projectId: string | undefined, from: string, to: string) {
  return useQuery({
    queryKey: matKeys.issues(projectId ?? "", from, to),
    enabled: Boolean(projectId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("material_txns")
        .select("*, materials(name, unit), cost_codes(code, name)")
        .eq("project_id", projectId!)
        .eq("kind", "out")
        .gte("txn_date", from)
        .lte("txn_date", to)
        .order("txn_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data.map((t) => ({ ...t, qty: Number(t.qty) }));
    },
  });
}

export function usePendingMrs(enabled: boolean) {
  const me = useMe();
  return useQuery({
    queryKey: matKeys.pendingMrs(me.org.id),
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("material_requests")
        .select("*, projects(name), mr_items(count)")
        .eq("status", "pending")
        .order("request_date");
      if (error) throw error;
      return data;
    },
  });
}

export function usePendingPos(enabled: boolean) {
  const me = useMe();
  return useQuery({
    queryKey: matKeys.pendingPos(me.org.id),
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("purchase_orders")
        .select("*, projects(name), parties(name), po_items(qty, rate)")
        .eq("status", "pending")
        .order("po_date");
      if (error) throw error;
      return data.map((po) => ({
        ...po,
        totals: poTotals(
          po.po_items.map((l) => ({ qty: Number(l.qty), rate: Number(l.rate) })),
          Number(po.gst_pct),
        ),
      }));
    },
  });
}
