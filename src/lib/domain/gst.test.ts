import { describe, expect, it } from "vitest";

import {
  checkTaxIds,
  gstinCheckChar,
  gstinError,
  isValidGstin,
  panError,
  taxIdFlag,
} from "@/lib/domain/gst";

const codes: Record<string, string> = { od: "21", wb: "19", mh: "27" };
const codeOf = (id: string) => codes[id];

describe("PAN", () => {
  it("accepts a valid PAN and checks the holder type", () => {
    expect(panError("ABCPM1234F")).toBeNull();
    expect(panError("AAGCB7383J")).toBeNull();
    expect(panError("ABCDE1234F")).toMatch(/4th letter/);
    expect(panError("ABCP1234F")).toMatch(/10 characters/);
    expect(panError("ABCP11234F")).toMatch(/5 letters/);
    expect(panError("")).toBeNull();
  });
});

describe("GSTIN", () => {
  it("computes the check character", () => {
    expect(gstinCheckChar("27AAPFU0939F1Z")).toBe("V");
    expect(gstinCheckChar("29AAGCB7383J1Z")).toBe("4");
    expect(gstinCheckChar("21ABCPM1234F1Z")).toBe("F");
  });
  it("accepts valid GSTINs", () => {
    expect(isValidGstin("27AAPFU0939F1ZV")).toBe(true);
    expect(isValidGstin("29AAGCB7383J1Z4")).toBe(true);
  });
  it("rejects the sample from the bug report", () => {
    expect(gstinError("19AAAHJHJKANMZO")).toMatch(/valid PAN/);
  });
  it("explains what is wrong", () => {
    expect(gstinError("27AAPFU0939F1Z")).toMatch(/15 characters/);
    expect(gstinError("A7AAPFU0939F1ZV")).toMatch(/state code/);
    expect(gstinError("27AAPFU0939F0ZV")).toMatch(/13th/);
    expect(gstinError("27AAPFU0939F1YV")).toMatch(/always Z/);
    expect(gstinError("27AAPFU0939F1ZW")).toMatch(/check character/);
  });
});

describe("checkTaxIds", () => {
  it("needs a state", () => {
    expect(checkTaxIds({ gstin: "", pan: "", stateId: "" }, codeOf).errors.stateId).toBe(
      "Pick a state.",
    );
  });
  it("checks PAN and state against the GSTIN", () => {
    const p = checkTaxIds({ gstin: "27aapfu0939f1zv", pan: "ABCPM1234F", stateId: "od" }, codeOf);
    expect(p.errors.pan).toMatch(/AAPFU0939F/);
    expect(p.errors.stateId).toMatch(/state code 27, not 21/);
    const ok = checkTaxIds({ gstin: "27AAPFU0939F1ZV", pan: "AAPFU0939F", stateId: "mh" }, codeOf);
    expect(ok.errors).toEqual({});
  });
  it("only warns about an older saved value that wasn't changed", () => {
    const saved = { gstin: "19AAAHJHJKANMZO", pan: "ABCDE1234F", stateId: "wb" };
    const same = checkTaxIds(saved, codeOf, saved);
    expect(same.errors).toEqual({});
    expect(same.warnings.gstin).toBeTruthy();
    expect(same.warnings.pan).toBeTruthy();
    const edited = checkTaxIds({ ...saved, gstin: "19AAAHJHJKANMZP" }, codeOf, saved);
    expect(edited.errors.gstin).toBeTruthy();
  });
  it("flags saved records for the list", () => {
    expect(taxIdFlag({ gstin: "19AAAHJHJKANMZO", pan: null, state_id: "wb" }, codeOf)).toMatch(
      /PAN/,
    );
    expect(taxIdFlag({ gstin: null, pan: null, state_id: null }, codeOf)).toBe("State not set.");
    expect(taxIdFlag({ gstin: "27AAPFU0939F1ZV", pan: null, state_id: "mh" }, codeOf)).toBeNull();
  });
});
