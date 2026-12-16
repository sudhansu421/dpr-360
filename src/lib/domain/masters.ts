/**
 * Master data the organisation keeps once and every entry screen picks from:
 * customers, employees (staff) and expense / income heads. Vendors and
 * materials live in purchase.ts; projects in project.ts.
 * The database is the authority (database/phase-6-masters.sql).
 */
import { z } from "zod";

import { partySchema } from "@/lib/domain/purchase";

const optionalText = (max: number) => z.string().trim().max(max, "Too long");
const n = (v: string) => (v.trim() === "" ? null : v.trim());

// ---------------------------------------------------------------------------
// Customers (clients the organisation builds for)
// ---------------------------------------------------------------------------

export const customerSchema = partySchema.omit({ kind: true });
export type CustomerForm = z.input<typeof customerSchema>;

export const emptyCustomer: CustomerForm = {
  name: "",
  contact: "",
  phone: "",
  email: "",
  gstin: "",
  pan: "",
  state_id: "",
  address: "",
};

export function customerRow(values: z.output<typeof customerSchema>) {
  return {
    name: values.name,
    contact: n(values.contact),
    phone: n(values.phone),
    email: n(values.email),
    gstin: n(values.gstin),
    pan: n(values.pan),
    state_id: values.state_id,
    address: n(values.address),
  };
}

// ---------------------------------------------------------------------------
// Employees (staff; daily-wage labour stays in the labour register)
// ---------------------------------------------------------------------------

export const DESIGNATIONS = [
  "Project Manager",
  "Site Engineer",
  "Site In-charge",
  "Supervisor",
  "Store Keeper",
  "Accountant",
  "Surveyor",
  "Safety Officer",
  "Driver",
  "Office Staff",
];

/**
 * Which designations each role-specific employee field accepts. A picker for
 * one of these fields lists only employees whose designation matches, and
 * "Add new" fills in the first designation.
 */
export const EMPLOYEE_ROLES = {
  siteEngineer: ["Site Engineer"],
  projectManager: ["Project Manager"],
  /** Who may be named as the author of a DPR: the site staff. */
  dprPreparer: ["Site Engineer", "Site In-charge", "Supervisor", "Project Manager"],
} as const satisfies Record<string, readonly string[]>;

const normDesignation = (v: string | null | undefined) =>
  ` ${(v ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()} `;

/**
 * True when a designation is one of the roles. Matching ignores case and
 * punctuation and accepts a prefix such as "Senior Site Engineer".
 */
export function designationMatches(
  designation: string | null | undefined,
  roles: readonly string[] | undefined,
) {
  if (!roles || roles.length === 0) return true;
  const d = normDesignation(designation);
  if (d.trim() === "") return false;
  return roles.some((r) => d.endsWith(normDesignation(r)));
}

/** "Site Engineer", or "Site Engineer, Supervisor or Project Manager". */
export function rolesLabel(roles: readonly string[]) {
  return roles.length <= 1
    ? (roles[0] ?? "")
    : `${roles.slice(0, -1).join(", ")} or ${roles[roles.length - 1]}`;
}

/**
 * Error text when a picked employee doesn't hold the role, or null. Only a
 * value that changed is checked, so an older record can still be saved as is.
 */
export function employeeRoleError(
  employees: { id: string; designation: string | null }[] | undefined,
  id: string,
  saved: string,
  roles: readonly string[],
) {
  if (!id || id === saved || !employees) return null;
  const e = employees.find((x) => x.id === id);
  if (!e || designationMatches(e.designation, roles)) return null;
  return `Pick an employee whose designation is ${rolesLabel(roles)}.`;
}

export const employeeSchema = z.object({
  name: z.string().trim().min(2, "At least 2 characters").max(120, "Too long"),
  code: optionalText(30),
  designation: optionalText(60),
  phone: z
    .string()
    .trim()
    .refine((v) => v === "" || /^[0-9+\-\s]{6,20}$/.test(v), "Enter a phone number"),
  email: z
    .string()
    .trim()
    .refine((v) => v === "" || z.email().safeParse(v).success, "Enter an email address"),
});
export type EmployeeForm = z.input<typeof employeeSchema>;

export const emptyEmployee: EmployeeForm = {
  name: "",
  code: "",
  designation: "",
  phone: "",
  email: "",
};

export function employeeRow(values: z.output<typeof employeeSchema>) {
  return {
    name: values.name,
    code: n(values.code),
    designation: n(values.designation),
    phone: n(values.phone),
    email: n(values.email),
  };
}

// ---------------------------------------------------------------------------
// Expense and income heads (cash book and direct payments)
// ---------------------------------------------------------------------------

export const HEAD_KINDS = [
  { value: "expense", label: "Expense (money out)" },
  { value: "income", label: "Income (money in)" },
] as const;
export type HeadKind = (typeof HEAD_KINDS)[number]["value"];
export const HEAD_KIND_LABEL: Record<string, string> = { expense: "Expense", income: "Income" };

export const headSchema = z.object({
  name: z.string().trim().min(2, "At least 2 characters").max(60, "Too long"),
  kind: z.enum(["expense", "income"]),
});
export type HeadForm = z.input<typeof headSchema>;
export const emptyHead: HeadForm = { name: "", kind: "expense" };

/** Cash money in takes an income head, money out an expense head. */
export function headKindFor(cashKind: "in" | "out"): HeadKind {
  return cashKind === "in" ? "income" : "expense";
}

// ---------------------------------------------------------------------------
// States (GST state codes; vendors and customers pick theirs from here)
// ---------------------------------------------------------------------------

export const stateSchema = z.object({
  name: z.string().trim().min(2, "At least 2 characters").max(60, "Too long"),
  gst_code: z
    .string()
    .trim()
    .regex(/^[0-9]{2}$/, "GST state code is 2 digits, like 21"),
  short_code: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(/^[A-Z]{2,5}$/, "Short code is 2 to 5 letters, like OD")),
  is_union_territory: z.boolean(),
});
export type StateForm = z.input<typeof stateSchema>;
export const emptyState: StateForm = {
  name: "",
  gst_code: "",
  short_code: "",
  is_union_territory: false,
};
