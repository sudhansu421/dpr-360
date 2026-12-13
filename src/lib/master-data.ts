/**
 * Queries for the masters added in Phase 6: customers, employees and
 * expense / income heads. Vendors and materials are in material-data.ts.
 * Every signed-in user of the organisation can read masters (RLS).
 */
import { useQuery } from "@tanstack/react-query";

import type { PickerOption } from "@/components/app/SearchPicker";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";

export type Customer = Tables<"customers">;
export type Employee = Tables<"employees">;
export type ExpenseHead = Tables<"expense_heads">;

export const masterKeys = {
  customers: ["customers"] as const,
  employees: ["employees"] as const,
  heads: ["expense-heads"] as const,
};

type Opts = { includeInactive?: boolean };

export function useCustomers(opts: Opts = {}) {
  return useQuery({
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
