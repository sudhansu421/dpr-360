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
    client: optionalText(160),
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
    engineer_name: optionalText(120),
    pm_name: optionalText(120),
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
  client: "",
  start_date: "",
  end_date: "",
  contract_value: "",
  status: "ongoing",
  engineer_name: "",
  pm_name: "",
};

/** Formats rupees the Indian way, e.g. ₹1,25,00,000. */
export function formatInr(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return "₹" + value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}
