import { describe, expect, it } from "vitest";

import {
  addDays,
  datesBetween,
  formatDate,
  isIsoDate,
  monthBounds,
  shiftMonth,
  zonedToIso,
} from "./dates";

describe("dates", () => {
  it("validates ISO dates", () => {
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("28-02-2026")).toBe(false);
  });
  it("formats as DD-MM-YYYY", () => {
    expect(formatDate("2026-12-05")).toBe("05-12-2026");
    expect(formatDate(null)).toBe("—");
  });
  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2024-03-01", -1)).toBe("2024-02-29");
  });
  it("gives month bounds", () => {
    expect(monthBounds("2026-02")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthBounds("2024-02").to).toBe("2024-02-29");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
  });
  it("lists dates inclusively", () => {
    expect(datesBetween("2026-12-30", "2027-01-02")).toEqual([
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
    ]);
  });
});

describe("zonedToIso", () => {
  it("converts India time to UTC", () => {
    expect(zonedToIso("2026-12-05", "09:00", "Asia/Kolkata")).toBe("2026-12-05T03:30:00.000Z");
    expect(zonedToIso("2026-12-05", "02:00", "Asia/Kolkata")).toBe("2026-12-04T20:30:00.000Z");
  });
  it("handles daylight saving zones", () => {
    expect(zonedToIso("2026-07-01", "09:00", "Europe/London")).toBe("2026-07-01T08:00:00.000Z");
    expect(zonedToIso("2026-01-01", "09:00", "Europe/London")).toBe("2026-01-01T09:00:00.000Z");
  });
});
