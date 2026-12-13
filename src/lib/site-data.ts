/**
 * Queries for Phase 2 site data, shared by the pages that show them.
 * RLS decides what each user gets back; these only shape the requests.
 */
import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import type { Database, Tables } from "@/integrations/supabase/types";
import { useMe } from "@/lib/session";

export type CostCode = Tables<"cost_codes">;
export type Worker = Tables<"workers">;
export type Attendance = Tables<"attendance">;
export type Dpr = Tables<"dprs">;
export type DprItem = Tables<"dpr_items">;
export type DprPhoto = Tables<"dpr_photos">;
type BoqProgressRpcRow = Database["public"]["Functions"]["boq_progress"]["Returns"][number];
/** A BOQ item with its progress; pct_done is null when the item has no quantity. */
export type BoqProgressRow = Omit<BoqProgressRpcRow, "pct_done"> & { pct_done: number | null };

export const siteKeys = {
  boq: (projectId: string) => ["boq", projectId] as const,
  workers: (projectId: string) => ["workers", projectId] as const,
  attendance: (projectId: string, from: string, to: string) =>
    ["attendance", projectId, from, to] as const,
  attendanceAll: ["attendance"] as const,
  dprs: (projectId: string, from: string, to: string) => ["dprs", projectId, from, to] as const,
  dprsAll: ["dprs"] as const,
  dpr: (id: string) => ["dpr", id] as const,
  pending: (orgId: string) => ["dpr-pending", orgId] as const,
};

/** The organisation's calendar date (the database decides it). */
export function useToday(): string {
  const me = useMe();
  return me.today ?? new Date().toISOString().slice(0, 10);
}

export function useBoq(projectId: string | undefined) {
  return useQuery({
    queryKey: siteKeys.boq(projectId ?? ""),
    enabled: Boolean(projectId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc("boq_progress", { p_project_id: projectId! });
      if (error) throw error;
      return (data ?? []).map((r) => ({
        ...r,
        qty: Number(r.qty),
        rate: Number(r.rate),
        budget: Number(r.budget),
        done_qty: Number(r.done_qty),
        reported_qty: Number(r.reported_qty),
        pct_done: r.pct_done === null ? null : Number(r.pct_done),
      }));
    },
  });
}

export function useWorkers(
  projectId: string | undefined,
  opts: { includeInactive?: boolean } = {},
) {
  return useQuery({
    queryKey: [...siteKeys.workers(projectId ?? ""), opts.includeInactive ?? false],
    enabled: Boolean(projectId),
    queryFn: async () => {
      let q = supabase.from("workers").select("*").eq("project_id", projectId!).order("name");
      if (!opts.includeInactive) q = q.eq("is_active", true);
      const { data, error } = await q;
      if (error) throw error;
      return data.map((w) => ({ ...w, daily_wage: Number(w.daily_wage) }));
    },
  });
}

export function useAttendance(projectId: string | undefined, from: string, to: string) {
  return useQuery({
    queryKey: siteKeys.attendance(projectId ?? "", from, to),
    enabled: Boolean(projectId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("attendance")
        .select("*")
        .eq("project_id", projectId!)
        .gte("work_date", from)
        .lte("work_date", to)
        .order("work_date");
      if (error) throw error;
      return data;
    },
  });
}

export function useDprs(projectId: string | undefined, from: string, to: string) {
  return useQuery({
    queryKey: siteKeys.dprs(projectId ?? "", from, to),
    enabled: Boolean(projectId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("dprs")
        .select("*, dpr_items(count), dpr_photos(count)")
        .eq("project_id", projectId!)
        .gte("report_date", from)
        .lte("report_date", to)
        .order("report_date", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

export function usePendingDprs(enabled: boolean) {
  const me = useMe();
  return useQuery({
    queryKey: siteKeys.pending(me.org.id),
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("dprs")
        .select("*, projects(name), dpr_items(count)")
        .eq("status", "pending")
        .order("report_date");
      if (error) throw error;
      return data;
    },
  });
}

/** One DPR with its work rows (and their BOQ items), photos and approval history. */
export function useDpr(id: string) {
  return useQuery({
    queryKey: siteKeys.dpr(id),
    queryFn: async () => {
      const [dpr, history] = await Promise.all([
        supabase
          .from("dprs")
          .select("*, dpr_items(*, cost_codes(code, name, unit, qty)), dpr_photos(*)")
          .eq("id", id)
          .maybeSingle(),
        supabase
          .from("approval_history")
          .select("*")
          .eq("entity", "dpr")
          .eq("entity_id", id)
          .order("at"),
      ]);
      if (dpr.error) throw dpr.error;
      if (history.error) throw history.error;
      if (!dpr.data) return null;
      const { data: canEdit } = await supabase.rpc("can_edit_dpr", { p_dpr_id: id });
      return {
        ...dpr.data,
        dpr_items: [...dpr.data.dpr_items].sort((a, b) => a.sort - b.sort),
        history: history.data,
        canEdit: canEdit === true,
      };
    },
  });
}
export type DprDetail = NonNullable<ReturnType<typeof useDpr>["data"]>;
