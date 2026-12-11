import { describe, expect, it } from "vitest";

import { dprFormSchema, emptyDprForm, toSavePayload } from "./dpr";

const uuid = "4b1f3a2e-9c55-4d7e-8f00-1a2b3c4d5e6f";

describe("DPR form", () => {
  const schema = dprFormSchema("2026-12-11");
  const item = {
    cost_code_id: uuid,
    location: "Block A",
    qty: "1,250.5",
    labour_nos: "6",
    remarks: "",
  };
  const base = { ...emptyDprForm("2026-12-11", "Eshan"), items: [item] };

  it("accepts a normal report", () => {
    expect(schema.safeParse(base).success).toBe(true);
  });
  it("rejects future dates, missing items and bad numbers", () => {
    expect(schema.safeParse({ ...base, report_date: "2026-12-12" }).success).toBe(false);
    expect(schema.safeParse({ ...base, items: [] }).success).toBe(false);
    expect(schema.safeParse({ ...base, items: [{ ...item, qty: "" }] }).success).toBe(false);
    expect(schema.safeParse({ ...base, items: [{ ...item, qty: "-1" }] }).success).toBe(false);
    expect(schema.safeParse({ ...base, items: [{ ...item, labour_nos: "2.5" }] }).success).toBe(
      false,
    );
    expect(schema.safeParse({ ...base, items: [{ ...item, cost_code_id: "" }] }).success).toBe(
      false,
    );
  });
  it("builds the save payload with numbers", () => {
    const payload = toSavePayload(base, "p1", "d1");
    expect(payload).toMatchObject({ id: "d1", project_id: "p1", report_date: "2026-12-11" });
    expect(payload.items[0]).toEqual({
      cost_code_id: uuid,
      location: "Block A",
      qty: 1250.5,
      labour_nos: 6,
      remarks: "",
    });
    expect(
      toSavePayload({ ...base, items: [{ ...item, labour_nos: "" }] }, "p1").items[0]?.labour_nos,
    ).toBeNull();
    expect("id" in toSavePayload(base, "p1")).toBe(false);
  });
});
