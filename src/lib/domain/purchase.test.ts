import { describe, expect, it } from "vitest";

import {
  gstKind,
  rupeesInWords,
  issueProblem,
  materialRow,
  materialSchema,
  mrFormSchema,
  mrPayload,
  normalizeTaxId,
  partyRow,
  partySchema,
  pendingQty,
  poFormSchema,
  poPayload,
  poState,
  poTotals,
  stockFlag,
} from "./purchase";

const M1 = "4f0c1a52-6a3e-4d6b-9b1e-2a7b8c9d0e1f";
const P1 = "7c2d9e10-3b4a-4c5d-8e6f-1a2b3c4d5e6f";

describe("poTotals", () => {
  it("adds GST on the subtotal", () => {
    expect(
      poTotals(
        [
          { qty: 200, rate: 380 },
          { qty: 4, rate: 62000 },
        ],
        18,
      ),
    ).toEqual({ subtotal: 324000, gst: 58320, total: 382320 });
  });
  it("rounds each line to paise before adding", () => {
    // 3 × 33.333 = 99.999 → 100.00 per line
    expect(poTotals([{ qty: 3, rate: 33.333 }], 0).subtotal).toBe(100);
    expect(poTotals([{ qty: 1, rate: 10.05 }], 5)).toEqual({
      subtotal: 10.05,
      gst: 0.5,
      total: 10.55,
    });
  });
  it("is zero for no lines", () => {
    expect(poTotals([], 18)).toEqual({ subtotal: 0, gst: 0, total: 0 });
  });
});

describe("poState", () => {
  const lines = (received: number[]) => received.map((r) => ({ qty: 10, received: r }));
  it("follows approval first", () => {
    expect(poState({ status: "pending", closed: false }, lines([0]))).toBe("pending");
    expect(poState({ status: "returned", closed: false }, lines([0]))).toBe("returned");
  });
  it("tracks receipts on approved POs", () => {
    expect(poState({ status: "approved", closed: false }, lines([0, 0]))).toBe("open");
    expect(poState({ status: "approved", closed: false }, lines([10, 0]))).toBe("part");
    expect(poState({ status: "approved", closed: false }, lines([10, 12]))).toBe("received");
  });
  it("closed wins over receipts", () => {
    expect(poState({ status: "approved", closed: true }, lines([4]))).toBe("closed");
  });
  it("pending qty never goes negative", () => {
    expect(pendingQty({ qty: 10, received: 12 })).toBe(0);
    expect(pendingQty({ qty: 10, received: 2.5 })).toBe(7.5);
  });
});

describe("stock", () => {
  it("flags out and low stock", () => {
    expect(stockFlag(0, 10)).toBe("out");
    expect(stockFlag(-1, 0)).toBe("out");
    expect(stockFlag(5, 10)).toBe("low");
    expect(stockFlag(5, 0)).toBe("ok");
    expect(stockFlag(10, 10)).toBe("ok");
  });
  it("blocks issues above the balance", () => {
    expect(issueProblem(null, 5)).toBe("Enter a quantity");
    expect(issueProblem(0, 5)).toBe("Enter a quantity");
    expect(issueProblem(5.001, 5)).toBe("Only 5 in stock");
    expect(issueProblem(5, 5)).toBeNull();
  });
});

describe("parties", () => {
  it("normalises GSTIN and PAN", () => {
    expect(normalizeTaxId(" 21abcde1234f1z5 ")).toBe("21ABCDE1234F1Z5");
    const parsed = partySchema.parse({
      name: "Jagannath Traders",
      kind: "supplier",
      contact: "",
      phone: "",
      email: "",
      gstin: "21abcde1234f1z5",
      pan: "abcde1234f",
      state_id: "8d6c1a7e-3f5b-4c2d-9e1a-2b3c4d5e6f70",
      address: "",
    });
    expect(partyRow(parsed)).toMatchObject({
      gstin: "21ABCDE1234F1Z5",
      pan: "ABCDE1234F",
      phone: null,
    });
  });
  it("needs a state", () => {
    const r = partySchema.safeParse({
      name: "X Traders",
      kind: "supplier",
      contact: "",
      phone: "",
      email: "",
      gstin: "",
      pan: "",
      state_id: "",
      address: "",
    });
    expect(r.success).toBe(false);
  });
});

describe("materials", () => {
  it("defaults reorder level to 0", () => {
    const parsed = materialSchema.parse({
      name: "OPC 53 cement",
      category: "Cement",
      unit: "bag",
      min_stock: "",
      hsn: "2523",
    });
    expect(materialRow(parsed)).toEqual({
      name: "OPC 53 cement",
      category: "Cement",
      unit: "bag",
      min_stock: 0,
      hsn: "2523",
    });
  });
});

describe("documents", () => {
  const today = "2026-12-11";
  it("validates request dates and lines", () => {
    const schema = mrFormSchema(today);
    const ok = {
      request_date: today,
      required_by: "",
      remarks: "",
      items: [{ material_id: M1, qty: "1,200", note: "" }],
    };
    expect(schema.safeParse(ok).success).toBe(true);
    expect(schema.safeParse({ ...ok, request_date: "2026-12-12" }).success).toBe(false);
    expect(schema.safeParse({ ...ok, required_by: "2026-12-10" }).success).toBe(false);
    expect(schema.safeParse({ ...ok, items: [] }).success).toBe(false);
    expect(
      schema.safeParse({ ...ok, items: [{ material_id: M1, qty: "0", note: "" }] }).success,
    ).toBe(false);
    expect(mrPayload(ok, P1).items[0]?.qty).toBe(1200);
  });
  it("validates PO GST and lines", () => {
    const schema = poFormSchema(today);
    const ok = {
      po_date: today,
      party_id: P1,
      mr_id: "",
      cost_code_id: "",
      delivery_by: "",
      gst_pct: "18",
      terms: "",
      items: [{ material_id: M1, qty: "10", rate: "380" }],
    };
    expect(schema.safeParse(ok).success).toBe(true);
    expect(schema.safeParse({ ...ok, gst_pct: "41" }).success).toBe(false);
    expect(schema.safeParse({ ...ok, party_id: "" }).success).toBe(false);
    expect(schema.safeParse({ ...ok, delivery_by: "2026-12-01" }).success).toBe(false);
    expect(poPayload(ok, P1, "abc")).toMatchObject({
      id: "abc",
      gst_pct: 18,
      items: [{ qty: 10, rate: 380 }],
    });
  });
});

describe("printing", () => {
  it("picks CGST+SGST inside a state, IGST across states", () => {
    expect(gstKind("21AAAAA0000A1Z5", "21BBBBB1111B1Z5")).toBe("cgst_sgst");
    expect(gstKind("21AAAAA0000A1Z5", "20BBBBB1111B1Z5")).toBe("igst");
    expect(gstKind(null, "20BBBBB1111B1Z5")).toBe("gst");
  });
  it("writes rupees the Indian way", () => {
    expect(rupeesInWords(382320)).toBe(
      "Rupees Three Lakh Eighty Two Thousand Three Hundred Twenty Only",
    );
    expect(rupeesInWords(12500000.5)).toBe(
      "Rupees One Crore Twenty Five Lakh and Fifty Paise Only",
    );
    expect(rupeesInWords(0)).toBe("Rupees Zero Only");
    expect(rupeesInWords(1011)).toBe("Rupees One Thousand Eleven Only");
  });
});
