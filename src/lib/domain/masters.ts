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
