import { describe, expect, it } from "vitest";

import { orgSettingsSchema } from "./settings";

const base = {
  address: "",
  phone: "",
  email: "",
  gstin: "",
  full_day_hours: "8",
  half_day_hours: "4",
  ot_rate: "1",
  idle_minutes: "60",
  time_zone: "Asia/Kolkata",
  approve_dpr: true,
  approve_mr: true,
  approve_po: true,
  approve_payment: true,
};

describe("orgSettingsSchema", () => {
  it("accepts defaults and normalises GSTIN and email", () => {
    const r = orgSettingsSchema.parse({
      ...base,
      gstin: "21abcde1234f1z5",
      email: "Office@Acme.in",
    });
    expect(r.gstin).toBe("21ABCDE1234F1Z5");
    expect(r.email).toBe("office@acme.in");
    expect(r.full_day_hours).toBe(8);
  });
  it("rejects a half day that is not shorter than a full day", () => {
    const r = orgSettingsSchema.safeParse({ ...base, half_day_hours: "8" });
    expect(r.success).toBe(false);
  });
  it("rejects an unknown time zone", () => {
    expect(orgSettingsSchema.safeParse({ ...base, time_zone: "Mars/Olympus" }).success).toBe(false);
  });
  it("rejects a malformed GSTIN", () => {
    expect(orgSettingsSchema.safeParse({ ...base, gstin: "123" }).success).toBe(false);
  });
});
