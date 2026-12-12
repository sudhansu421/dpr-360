/**
 * Labels for the audit log and a readable before/after list for one entry.
 * The log stores whole rows (old_data, new_data) as JSON.
 */

export const AUDIT_ENTITY_LABEL: Record<string, string> = {
  organizations: "Organisation",
  org_settings: "Settings",
  roles: "Role",
  profiles: "User",
  projects: "Project",
  project_members: "Project access",
  cost_codes: "BOQ item",
  workers: "Worker",
  attendance: "Attendance",
  dprs: "DPR",
  materials: "Material",
  parties: "Supplier / contractor",
  material_requests: "Material request",
  purchase_orders: "Purchase order",
  grns: "Goods receipt (GRN)",
  material_txns: "Stock entry",
  bills: "Bill",
  payments: "Payment",
  cash_entries: "Cash entry",
};

/** Bookkeeping columns that only add noise to a change list. */
const HIDDEN = new Set([
  "id",
  "org_id",
  "project_id",
  "created_at",
  "created_by",
  "updated_at",
  "updated_by",
  "last_login_at",
]);

export interface AuditChange {
  field: string;
  label: string;
  before: string;
  after: string;
}

function label(field: string): string {
  const s = field.replace(/_id$/, "").replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function show(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Fields that differ between the old and new row. A new row lists every field
 * it set; a deleted row lists every field it had.
 */
export function auditChanges(oldData: unknown, newData: unknown): AuditChange[] {
  const o = isObj(oldData) ? oldData : {};
  const n = isObj(newData) ? newData : {};
  const keys = [...new Set([...Object.keys(o), ...Object.keys(n)])].filter((k) => !HIDDEN.has(k));
  const out: AuditChange[] = [];
  for (const k of keys) {
    const before = show(o[k]);
    const after = show(n[k]);
    if (before === after) continue;
    if (!isObj(oldData) && after === "—") continue;
    if (!isObj(newData) && before === "—") continue;
    out.push({ field: k, label: label(k), before, after });
  }
  return out.sort((a, b) => a.label.localeCompare(b.label));
}
