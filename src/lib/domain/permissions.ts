/**
 * Modules, actions and the permission check.
 * Mirrors public.module_actions() and public.has_perm() in
 * database/phase-1-foundation.sql. The database is the real gate (RLS);
 * this copy only decides what the UI shows.
 */

export const ACTIONS = {
  v: "View",
  c: "Create",
  e: "Edit",
  d: "Delete",
  a: "Approve",
} as const;
export type Action = keyof typeof ACTIONS;
export const ACTION_KEYS = Object.keys(ACTIONS) as Action[];

export const MODULES = {
  dashboard: { label: "Dashboard", actions: "v" },
  dpr: { label: "Daily Progress (DPR)", actions: "vceda" },
  myatt: { label: "My Attendance", actions: "vc" },
  labour: { label: "Labour & Attendance", actions: "vced" },
  material: { label: "Material & Stores", actions: "vceda" },
  purchase: { label: "Purchase Orders", actions: "vceda" },
  budget: { label: "BOQ & Budget", actions: "vced" },
  cash: { label: "Cash Book", actions: "vced" },
  payments: { label: "Bills & Payments", actions: "vceda" },
  projects: { label: "Masters: Projects / Sites", actions: "vced" },
  masters: { label: "Masters: Vendors, Customers, Materials, Employees, Heads", actions: "vced" },
  reports: { label: "Reports", actions: "v" },
  users: { label: "Users & Access", actions: "vced" },
  settings: { label: "Settings", actions: "ve" },
} as const satisfies Record<string, { label: string; actions: string }>;
export type ModuleKey = keyof typeof MODULES;
export const MODULE_KEYS = Object.keys(MODULES) as ModuleKey[];

/** module -> string of action letters, e.g. { dpr: "vce" } */
export type Permissions = Partial<Record<ModuleKey, string>>;

export interface RoleLike {
  is_locked: boolean;
  permissions: unknown;
}

export function isModuleKey(value: string): value is ModuleKey {
  return Object.prototype.hasOwnProperty.call(MODULES, value);
}

export function actionsFor(module: ModuleKey): Action[] {
  return [...MODULES[module].actions] as Action[];
}

/** Same rules as public.is_valid_permissions(). */
export function isValidPermissions(value: unknown): value is Permissions {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  for (const [module, actions] of Object.entries(value as Record<string, unknown>)) {
    if (!isModuleKey(module) || typeof actions !== "string") return false;
    const allowed = MODULES[module].actions;
    const seen = new Set<string>();
    for (const ch of actions) {
      if (!allowed.includes(ch) || seen.has(ch)) return false;
      seen.add(ch);
    }
  }
  return true;
}

/**
 * Same rules as public.has_perm(). The locked Admin role can do every action
 * (View, Create, Edit, Delete, Approve) on every module, including modules
 * added later, without anything stored in its permissions.
 */
export function can(
  role: RoleLike | null | undefined,
  module: ModuleKey,
  action: Action = "v",
): boolean {
  if (!role) return false;
  if (role.is_locked) return isModuleKey(module) && action in ACTIONS;
  if (!isValidPermissions(role.permissions)) return false;
  return (role.permissions[module] ?? "").includes(action);
}

/** Returns a new permissions object with one action switched on or off, in canonical order. */
export function togglePermission(
  permissions: Permissions,
  module: ModuleKey,
  action: Action,
  on: boolean,
): Permissions {
  const allowed = MODULES[module].actions;
  if (!allowed.includes(action)) return permissions;
  const current = new Set(permissions[module] ?? "");
  if (on) current.add(action);
  else current.delete(action);
  // Without View the other rights are meaningless, so View follows them.
  if (on && action !== "v") current.add("v");
  if (!on && action === "v") current.clear();
  const next = [...allowed].filter((a) => current.has(a)).join("");
  const result: Permissions = { ...permissions };
  if (next) result[module] = next;
  else delete result[module];
  return result;
}
