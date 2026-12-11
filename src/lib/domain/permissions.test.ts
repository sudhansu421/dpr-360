import { describe, expect, it } from "vitest";

import { can, isValidPermissions, togglePermission } from "./permissions";

const engineer = { is_locked: false, permissions: { dashboard: "v", dpr: "vce", labour: "vce" } };
const admin = { is_locked: true, permissions: {} };

describe("can", () => {
  it("follows the role's permission letters", () => {
    expect(can(engineer, "dpr", "c")).toBe(true);
    expect(can(engineer, "dpr", "a")).toBe(false);
    expect(can(engineer, "projects", "v")).toBe(false);
  });
  it("lets the Admin do every action a module supports, and nothing else", () => {
    expect(can(admin, "settings", "e")).toBe(true);
    expect(can(admin, "settings", "d")).toBe(false);
    expect(can(admin, "reports", "c")).toBe(false);
  });
  it("denies everything for a missing or malformed role", () => {
    expect(can(null, "dashboard")).toBe(false);
    expect(can({ is_locked: false, permissions: { dpr: "vz" } }, "dpr", "v")).toBe(false);
    expect(can({ is_locked: false, permissions: "dpr" }, "dpr", "v")).toBe(false);
  });
});

describe("isValidPermissions", () => {
  it("accepts known modules with supported, unique actions", () => {
    expect(isValidPermissions({ dpr: "vceda", myatt: "vc" })).toBe(true);
    expect(isValidPermissions({})).toBe(true);
  });
  it("rejects unknown modules, unsupported or repeated actions, and non-objects", () => {
    expect(isValidPermissions({ nosuch: "v" })).toBe(false);
    expect(isValidPermissions({ cash: "va" })).toBe(false);
    expect(isValidPermissions({ dpr: "vv" })).toBe(false);
    expect(isValidPermissions([])).toBe(false);
    expect(isValidPermissions(null)).toBe(false);
  });
});

describe("togglePermission", () => {
  it("adds View with any other right and keeps canonical order", () => {
    expect(togglePermission({}, "dpr", "a", true)).toEqual({ dpr: "va" });
    expect(togglePermission({ dpr: "va" }, "dpr", "c", true)).toEqual({ dpr: "vca" });
  });
  it("removing View removes the module entirely", () => {
    expect(togglePermission({ dpr: "vce", cash: "v" }, "dpr", "v", false)).toEqual({ cash: "v" });
  });
  it("ignores actions a module does not support", () => {
    expect(togglePermission({}, "reports", "e", true)).toEqual({});
  });
});
