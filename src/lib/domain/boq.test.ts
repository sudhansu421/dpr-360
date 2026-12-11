import { describe, expect, it } from "vitest";

import { itemBudget, mapBoqSheet, parseAmount, parseCsv, planBoqImport } from "./boq";

describe("parseAmount", () => {
  it("reads Indian grouping and currency", () => {
    expect(parseAmount("1,23,456.50")).toBe(123456.5);
    expect(parseAmount("₹ 4,500")).toBe(4500);
    expect(parseAmount("Rs. 75")).toBe(75);
    expect(parseAmount(12)).toBe(12);
  });
  it("treats blanks as missing and junk as invalid", () => {
    expect(parseAmount("")).toBeNull();
    expect(parseAmount(" - ")).toBeNull();
    expect(parseAmount(null)).toBeNull();
    expect(parseAmount("12 bags")).toBeNaN();
    expect(parseAmount("1.2.3")).toBeNaN();
  });
});

describe("parseCsv", () => {
  it("handles quotes, commas and newlines in fields", () => {
    const csv =
      '\uFEFFCode,Description,Unit\r\nC1,"PCC 1:4:8, 100 mm",cum\nC2,"Say ""hello""\nthere",nos\n';
    expect(parseCsv(csv)).toEqual([
      ["Code", "Description", "Unit"],
      ["C1", "PCC 1:4:8, 100 mm", "cum"],
      ["C2", 'Say "hello"\nthere', "nos"],
    ]);
  });
  it("keeps a last line without newline", () => {
    expect(parseCsv("a,b\n1,2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
});

describe("mapBoqSheet", () => {
  const sheet = [
    ["Acme Mall – BOQ", null, null],
    [],
    ["Sl. No.", "Description of Item", "Unit", "Qty", "Rate", "Amount"],
    [null, "A. EARTHWORK", null, null, null, null],
    [1, "Excavation in ordinary soil", "cum", "1,200", 180, 216000],
    ["2", "Backfilling", "cum", 400, "₹ 95", 50000],
    ["3", "", "cum", 10, 1, null],
    ["4", "Anti-termite", "sqm", "ten", 1, null],
    ["2", "Repeated code", "nos", 1, 1, null],
    ["5", "Lump sum item", "LS", "", "", "1,50,000"],
  ];
  const result = mapBoqSheet(sheet);

  it("finds the header below a title block", () => {
    expect(result.headerFound).toBe(true);
  });
  it("skips section headings and blank lines", () => {
    expect(result.skipped).toBe(1);
  });
  it("keeps good rows, with an amount only when it overrides qty × rate", () => {
    expect(result.rows.map((r) => r.code)).toEqual(["1", "2", "5"]);
    expect(result.rows[0]).toMatchObject({ qty: 1200, rate: 180, budget: null, line: 5 });
    expect(result.rows[1]).toMatchObject({ rate: 95, budget: 50000 });
    expect(result.rows[2]).toMatchObject({ qty: 0, rate: 0, budget: 150000 });
  });
  it("reports bad lines by line number", () => {
    expect(result.errors).toEqual([
      { line: 7, message: "description is missing" },
      { line: 8, message: "quantity is not a valid number" },
      { line: 9, message: "code 2 is repeated (first on line 6)" },
    ]);
  });
  it("numbers items when there is no code column", () => {
    const r = mapBoqSheet([
      ["Description", "Unit", "Quantity"],
      ["Brickwork", "cum", 10],
      ["Plaster", "sqm", 40],
    ]);
    expect(r.rows.map((x) => x.code)).toEqual(["1", "2"]);
  });
  it("says when no header row is found", () => {
    expect(
      mapBoqSheet([
        ["a", "b"],
        [1, 2],
      ]).headerFound,
    ).toBe(false);
  });
});

describe("planBoqImport and itemBudget", () => {
  it("matches existing codes case-insensitively", () => {
    const plan = planBoqImport(
      [
        { line: 2, code: "c1", name: "x", unit: "u", qty: 1, rate: 1, budget: null },
        { line: 3, code: "C9", name: "y", unit: "u", qty: 1, rate: 1, budget: null },
      ],
      [{ id: "id-1", code: " C1 " }],
    );
    expect(plan.updates.map((u) => u.id)).toEqual(["id-1"]);
    expect(plan.inserts.map((u) => u.code)).toEqual(["C9"]);
  });
  it("defaults budget to qty × rate", () => {
    expect(itemBudget({ qty: 2.5, rate: 101.01, budget: null })).toBe(252.53);
    expect(itemBudget({ qty: 1, rate: 1, budget: 9 })).toBe(9);
  });
});
