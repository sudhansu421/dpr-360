import { describe, expect, it } from "vitest";

import { emptyProjectForm, formatInr, projectFormSchema } from "./project";

describe("projectFormSchema", () => {
  it("turns blanks into nulls and parses Indian-formatted amounts", () => {
    const r = projectFormSchema.parse({
      ...emptyProjectForm,
      name: "  Acme Mall ",
      contract_value: "1,25,00,000.505",
    });
    expect(r.name).toBe("Acme Mall");
    expect(r.location).toBeNull();
    expect(r.contract_value).toBe(12500000.51);
  });
  it("rejects a completion date before the start", () => {
    const r = projectFormSchema.safeParse({
      ...emptyProjectForm,
      name: "Site",
      start_date: "2026-05-01",
      end_date: "2026-04-30",
    });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(["end_date"]);
  });
  it("rejects negative or non-numeric amounts and short names", () => {
    expect(
      projectFormSchema.safeParse({ ...emptyProjectForm, name: "Site", contract_value: "-5" })
        .success,
    ).toBe(false);
    expect(
      projectFormSchema.safeParse({ ...emptyProjectForm, name: "Site", contract_value: "abc" })
        .success,
    ).toBe(false);
    expect(projectFormSchema.safeParse({ ...emptyProjectForm, name: "S" }).success).toBe(false);
  });
});

describe("formatInr", () => {
  it("uses Indian digit grouping", () => {
    expect(formatInr(12500000)).toBe("₹1,25,00,000");
    expect(formatInr(null)).toBe("—");
  });
});
