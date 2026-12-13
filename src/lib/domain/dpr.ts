/**
 * Daily progress report: form rules and the payload sent to save_dpr().
 * The database re-checks everything (dates, BOQ items, permissions).
 */
import { z } from "zod";

import { isIsoDate } from "./dates";
import { parseAmount } from "./boq";

export const WEATHER = [
  "Sunny",
  "Cloudy",
  "Light Rain",
  "Heavy Rain",
  "Hot",
  "Windy",
  "Foggy",
] as const;
export type Weather = (typeof WEATHER)[number];

export type DprStatus = "pending" | "approved" | "returned";

export const DPR_STATUS: Record<
  DprStatus,
  { label: string; tone: "warning" | "success" | "danger" }
> = {
  pending: { label: "Waiting for approval", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  returned: { label: "Sent back", tone: "danger" },
};

const longText = z.string().trim().max(4000, "Too long");

export const dprItemSchema = z.object({
  cost_code_id: z.string().uuid("Pick a BOQ item"),
  location: z.string().trim().max(120, "Too long"),
  qty: z
    .string()
    .trim()
    .refine((v) => {
      const n = parseAmount(v);
      return n !== null && !Number.isNaN(n) && n >= 0;
    }, "Enter the quantity done"),
  labour_nos: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{1,5}$/.test(v), "Whole number"),
  remarks: z.string().trim().max(500, "Too long"),
});

export function dprFormSchema(today: string) {
  return z.object({
    report_date: z
      .string()
      .refine(isIsoDate, "Pick a date")
      .refine((d) => d <= today, "A DPR can't be dated in the future"),
    weather: z.enum(WEATHER),
    /** Employee from Masters; blank for none. */
    prepared_by_id: z.string(),
    hindrance: longText,
    plan_tomorrow: longText,
    safety: longText,
    visitors: longText,
    items: z
      .array(dprItemSchema)
      .min(1, "Add at least one work item")
      .max(200, "At most 200 work items"),
  });
}
export type DprForm = z.infer<ReturnType<typeof dprFormSchema>>;
export type DprItemForm = z.infer<typeof dprItemSchema>;

export const emptyDprItem: DprItemForm = {
  cost_code_id: "",
  location: "",
  qty: "",
  labour_nos: "",
  remarks: "",
};

export function emptyDprForm(date: string, preparedById = ""): DprForm {
  return {
    report_date: date,
    weather: "Sunny",
    prepared_by_id: preparedById,
    hindrance: "",
    plan_tomorrow: "",
    safety: "",
    visitors: "",
    items: [{ ...emptyDprItem }],
  };
}

/** The JSON that save_dpr() expects. */
export function toSavePayload(form: DprForm, projectId: string, id?: string) {
  return {
    ...(id ? { id } : {}),
    project_id: projectId,
    report_date: form.report_date,
    weather: form.weather,
    prepared_by_id: form.prepared_by_id,
    hindrance: form.hindrance,
    plan_tomorrow: form.plan_tomorrow,
    safety: form.safety,
    visitors: form.visitors,
    items: form.items.map((item) => ({
      cost_code_id: item.cost_code_id,
      location: item.location,
      qty: parseAmount(item.qty) ?? 0,
      labour_nos: item.labour_nos === "" ? null : Number(item.labour_nos),
      remarks: item.remarks,
    })),
  };
}

export function formatQty(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return n.toLocaleString("en-IN", { maximumFractionDigits: 3 });
}
