/**
 * Queries for the masters added in Phase 6: customers, employees and
 * expense / income heads. Vendors and materials are in material-data.ts.
 * Every signed-in user of the organisation can read masters (RLS).
 */
import { useQuery } from "@tanstack/react-query";

import type { PickerOption } from "@/components/app/SearchPicker";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentProject } from "@/lib/current-project";
import { designationMatches } from "@/lib/domain/masters";
import { PARTY_KIND_LABEL } from "@/lib/domain/purchase";
import { useMaterials, useParties } from "@/lib/material-data";
import type { Tables } from "@/integrations/supabase/types";

export type Customer = Tables<"customers">;
export type Employee = Tables<"employees">;
export type ExpenseHead = Tables<"expense_heads">;
export type State = Tables<"states">;

export const masterKeys = {
  customers: ["customers"] as const,
  employees: ["employees"] as const,
  heads: ["expense-heads"] as const,
  states: ["states"] as const,
};

type Opts = { includeInactive?: boolean; enabled?: boolean };

export function useCustomers(opts: Opts = {}) {
  return useQuery({
    enabled: opts.enabled ?? true,
    queryKey: [...masterKeys.customers, opts.includeInactive ?? false],
    queryFn: async () => {
      let q = supabase.from("customers").select("*").order("name");
      if (!opts.includeInactive) q = q.eq("is_active", true);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
}

export function useEmployees(opts: Opts = {}) {
  return useQuery({
    enabled: opts.enabled ?? true,
    queryKey: [...masterKeys.employees, opts.includeInactive ?? false],
    queryFn: async () => {
      let q = supabase.from("employees").select("*").order("name");
      if (!opts.includeInactive) q = q.eq("is_active", true);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
}

export function useExpenseHeads(opts: Opts = {}) {
  return useQuery({
    enabled: opts.enabled ?? true,
    queryKey: [...masterKeys.heads, opts.includeInactive ?? false],
    queryFn: async () => {
      let q = supabase.from("expense_heads").select("*").order("kind").order("name");
      if (!opts.includeInactive) q = q.eq("is_active", true);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
}

export function useStates(opts: Opts = {}) {
  return useQuery({
    enabled: opts.enabled ?? true,
    staleTime: 5 * 60_000,
    queryKey: [...masterKeys.states, opts.includeInactive ?? false],
    queryFn: async () => {
      let q = supabase.from("states").select("*").order("name");
      if (!opts.includeInactive) q = q.eq("is_active", true);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
}

/** A state id's 2-digit GST code, for checking a GSTIN against it. */
export function useStateCodeOf() {
  const states = useStates({ includeInactive: true });
  const byId = new Map((states.data ?? []).map((s) => [s.id, s]));
  return {
    stateOf: (id: string | null | undefined) => (id ? byId.get(id) : undefined),
    codeOf: (id: string) => byId.get(id)?.gst_code,
    states: states.data ?? [],
  };
}

/**
 * Picker options from a master list. A record that has since been made
 * inactive still shows when it is the current value, so editing an old
 * entry doesn't silently drop it.
 */
export function masterOptions<T extends { id: string; name: string; is_active: boolean }>(
  rows: T[] | undefined,
  current: string | null | undefined,
  hint?: (row: T) => string | null | undefined,
) {
  return (rows ?? [])
    .filter((r) => r.is_active || r.id === current)
    .map((r): PickerOption => {
      const extra = hint?.(r);
      return {
        id: r.id,
        label: r.is_active ? r.name : `${r.name} (inactive)`,
        ...(extra ? { hint: extra, keywords: extra } : {}),
      };
    });
}

// ---------------------------------------------------------------------------
// One shape for every master, so one picker can serve them all
// ---------------------------------------------------------------------------

export type MasterKind =
  "vendor" | "material" | "customer" | "employee" | "head" | "project" | "state";

export const MASTER_NOUN: Record<MasterKind, { one: string; many: string }> = {
  vendor: { one: "vendor", many: "vendors" },
  material: { one: "material", many: "materials" },
  customer: { one: "customer", many: "customers" },
  employee: { one: "employee", many: "employees" },
  head: { one: "head", many: "heads" },
  project: { one: "project", many: "projects" },
  state: { one: "state", many: "states" },
};

/** The Masters tab that holds each kind. */
export const MASTER_TAB: Record<MasterKind, string> = {
  vendor: "vendors",
  material: "materials",
  customer: "customers",
  employee: "employees",
  head: "heads",
  project: "projects",
  state: "states",
};

/**
 * Contractors are vendors, but a picker for them should say "contractor";
 * a picker for one employee role says that role ("site engineer").
 */
export function nounFor(kind: MasterKind, filter: MasterFilter = {}) {
  if (kind === "vendor" && filter.vendorType === "contractor")
    return { one: "contractor", many: "contractors" };
  if (kind === "employee" && filter.roles?.length === 1) {
    const one = (filter.roles[0] ?? "employee").toLowerCase();
    return { one, many: `${one}s` };
  }
  return MASTER_NOUN[kind];
}

export interface MasterFilter {
  /** vendor: only suppliers (also "both") or only contractors (also "both"). */
  vendorType?: "supplier" | "contractor";
  /** head: expense (money out) or income (money in). */
  headKind?: "expense" | "income";
  /** employee: only these designations (see EMPLOYEE_ROLES). */
  roles?: readonly string[];
}

export interface MasterRow {
  id: string;
  label: string;
  /** Short text for the picker next to the name. */
  hint?: string;
  /** Longer text for the full list. */
  detail: string;
  /** Extra words the picker search matches. */
  keywords: string;
  active: boolean;
  /** Outside the picker's role filter: shown only while it is the current value. */
  offRole?: boolean;
}

const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");

/** Every record of one master the caller may see, with the filter applied. Inactive ones are included. */
export function useMasterRows(kind: MasterKind, filter: MasterFilter = {}) {
  const vendors = useParties({ includeInactive: true, enabled: kind === "vendor" });
  const materials = useMaterials({ includeInactive: true, enabled: kind === "material" });
  const customers = useCustomers({ includeInactive: true, enabled: kind === "customer" });
  const employees = useEmployees({ includeInactive: true, enabled: kind === "employee" });
  const heads = useExpenseHeads({ includeInactive: true, enabled: kind === "head" });
  const states = useStates({ includeInactive: true, enabled: kind === "state" });
  const { projects, loading: projectsLoading } = useCurrentProject();

  let rows: MasterRow[] = [];
  let pending = false;
  switch (kind) {
    case "vendor":
      pending = vendors.isPending;
      rows = (vendors.data ?? [])
        .filter((p) =>
          filter.vendorType === "supplier"
            ? p.kind !== "contractor"
            : filter.vendorType === "contractor"
              ? p.kind !== "supplier"
              : true,
        )
        .map((p) => ({
          id: p.id,
          label: p.name,
          detail: join(PARTY_KIND_LABEL[p.kind] ?? p.kind, p.gstin, p.phone),
          keywords: join(p.gstin, p.phone, p.contact),
          active: p.is_active,
        }));
      break;
    case "material":
      pending = materials.isPending;
      rows = (materials.data ?? []).map((m) => ({
        id: m.id,
        label: m.name,
        hint: m.unit,
        detail: join(m.category, m.unit),
        keywords: m.category,
        active: m.is_active,
      }));
      break;
    case "customer":
      pending = customers.isPending;
      rows = (customers.data ?? []).map((c) => ({
        id: c.id,
        label: c.name,
        detail: join(c.contact, c.phone, c.gstin),
        keywords: join(c.gstin, c.phone, c.contact),
        active: c.is_active,
      }));
      break;
    case "employee":
      pending = employees.isPending;
      rows = (employees.data ?? []).map((e) => ({
        id: e.id,
        label: e.name,
        ...(e.designation ? { hint: e.designation } : {}),
        detail: join(e.designation, e.code, e.phone),
        keywords: join(e.designation, e.code),
        active: e.is_active,
        ...(designationMatches(e.designation, filter.roles) ? {} : { offRole: true }),
      }));
      break;
    case "head":
      pending = heads.isPending;
      rows = (heads.data ?? [])
        .filter((h) => !filter.headKind || h.kind === filter.headKind)
        .map((h) => ({
          id: h.id,
          label: h.name,
          detail: h.kind === "income" ? "Income (money in)" : "Expense (money out)",
          keywords: h.kind,
          active: h.is_active,
        }));
      break;
    case "state":
      pending = states.isPending;
      rows = (states.data ?? []).map((st) => ({
        id: st.id,
        label: st.name,
        hint: `${st.gst_code} · ${st.short_code}`,
        detail: join(
          `GST code ${st.gst_code}`,
          st.short_code,
          st.is_union_territory ? "Union territory" : "State",
        ),
        keywords: join(st.gst_code, st.short_code),
        active: st.is_active,
      }));
      break;
    case "project":
      pending = projectsLoading;
      rows = projects.map((p) => ({
        id: p.id,
        label: p.name,
        detail: join(p.code, p.location, p.client),
        keywords: join(p.code, p.location, p.client),
        active: p.status !== "completed",
      }));
      break;
  }
  return { rows, pending };
}

/** Picker options from rows: inactive ones show only while they are the current value. */
export function rowsToOptions(
  rows: MasterRow[],
  current: string | null | undefined,
): PickerOption[] {
  return rows
    .filter((r) => (r.active && !r.offRole) || r.id === current)
    .map((r): PickerOption => ({
      id: r.id,
      label: !r.active
        ? `${r.label} (inactive)`
        : r.offRole
          ? `${r.label} (other designation)`
          : r.label,
      ...(r.hint ? { hint: r.hint } : {}),
      ...(r.keywords ? { keywords: r.keywords } : {}),
    }));
}
