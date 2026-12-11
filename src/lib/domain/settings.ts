import { z } from "zod";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v));

export const TIME_ZONES = [
  { value: "Asia/Kolkata", label: "India (IST)" },
  { value: "Asia/Kathmandu", label: "Nepal" },
  { value: "Asia/Dhaka", label: "Bangladesh" },
  { value: "Asia/Colombo", label: "Sri Lanka" },
  { value: "Asia/Dubai", label: "UAE / Oman" },
  { value: "Asia/Riyadh", label: "Saudi Arabia / Kuwait / Qatar" },
  { value: "Asia/Singapore", label: "Singapore / Malaysia" },
  { value: "Africa/Nairobi", label: "East Africa" },
  { value: "Europe/London", label: "United Kingdom" },
  { value: "UTC", label: "UTC" },
] as const;

export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return value.length > 0;
  } catch {
    return false;
  }
}

/** Same limits as the checks on public.org_settings. */
export const orgSettingsSchema = z
  .object({
    address: optionalText(400),
    phone: optionalText(30),
    email: z
      .string()
      .trim()
      .refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v), "Enter a valid email.")
      .transform((v) => (v === "" ? null : v.toLowerCase())),
    gstin: z
      .string()
      .trim()
      .toUpperCase()
      .refine((v) => v === "" || /^[0-9A-Z]{15}$/.test(v), "GSTIN has 15 letters and digits.")
      .transform((v) => (v === "" ? null : v)),
    full_day_hours: z.coerce.number().gt(0, "Must be more than 0.").lte(24, "At most 24 hours."),
    half_day_hours: z.coerce.number().gt(0, "Must be more than 0."),
    ot_rate: z.coerce.number().gte(0).lte(5, "At most 5×."),
    idle_minutes: z.coerce.number().int("Whole minutes only.").gte(0).lte(1440),
    time_zone: z.string().refine(isTimeZone, "Pick a time zone."),
    approve_dpr: z.boolean(),
    approve_mr: z.boolean(),
    approve_po: z.boolean(),
    approve_payment: z.boolean(),
  })
  .refine((s) => s.half_day_hours < s.full_day_hours, {
    message: "Half day must be shorter than a full day.",
    path: ["half_day_hours"],
  });

export type OrgSettingsInput = z.input<typeof orgSettingsSchema>;
