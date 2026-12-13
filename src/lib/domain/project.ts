import { z } from "zod";

export const PROJECT_STATUSES = [
  { value: "ongoing", label: "Ongoing" },
  { value: "on_hold", label: "On hold" },
  { value: "completed", label: "Completed" },
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]["value"];

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));

/** An id picked from a master list; blank means none. */
const optionalId = z
  .string()
  .refine((v) => v === "" || /^[0-9a-f-]{36}$/i.test(v), "Pick from the list.")
  .transform((v) => (v === "" ? null : v));

const optionalDate = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\d{4}-\d{2}-\d{2}$/.test(v), "Use a valid date.")
  .transform((v) => (v === "" ? null : v));

/** Form values (all strings) -> a row for public.projects. Same limits as the table checks. */
export const projectFormSchema = z
  .object({
    name: z.string().trim().min(2, "Enter the project name.").max(160),
    code: optionalText(30),
    location: optionalText(300),
    customer_id: optionalId,
    start_date: optionalDate,
    end_date: optionalDate,
    contract_value: z
      .string()
      .trim()
      .transform((v, ctx) => {
        if (v === "") return null;
        const n = Number(v.replace(/,/g, ""));
        if (!Number.isFinite(n) || n < 0 || n >= 1e14) {
          ctx.addIssue({ code: "custom", message: "Enter a valid amount." });
          return z.NEVER;
        }
        return Math.round(n * 100) / 100;
      }),
    status: z.enum(["ongoing", "on_hold", "completed"]),
    engineer_id: optionalId,
    pm_id: optionalId,
  })
  .refine((p) => !p.start_date || !p.end_date || p.end_date >= p.start_date, {
    message: "Target completion can't be before the start date.",
    path: ["end_date"],
  });

export type ProjectFormValues = z.input<typeof projectFormSchema>;
export type ProjectRowInput = z.output<typeof projectFormSchema>;

export const emptyProjectForm: ProjectFormValues = {
  name: "",
  code: "",
  location: "",
  customer_id: "",
  start_date: "",
  end_date: "",
  contract_value: "",
  status: "ongoing",
  engineer_id: "",
  pm_id: "",
};

/** Formats rupees the Indian way, e.g. ₹1,25,00,000. */
export function formatInr(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return "₹" + value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}
