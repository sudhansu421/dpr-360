import { describe, expect, it } from "vitest";

import {
  designationMatches,
  EMPLOYEE_ROLES,
  employeeRoleError,
  rolesLabel,
} from "@/lib/domain/masters";

describe("designationMatches", () => {
  it("matches the role ignoring case, spaces and punctuation", () => {
    expect(designationMatches("Site Engineer", EMPLOYEE_ROLES.siteEngineer)).toBe(true);
    expect(designationMatches("  site   engineer ", EMPLOYEE_ROLES.siteEngineer)).toBe(true);
    expect(designationMatches("Sr. Site Engineer", EMPLOYEE_ROLES.siteEngineer)).toBe(true);
  });
  it("rejects other designations and blanks", () => {
    expect(designationMatches("Project Manager", EMPLOYEE_ROLES.siteEngineer)).toBe(false);
    expect(designationMatches("Site Engineer Trainee", EMPLOYEE_ROLES.siteEngineer)).toBe(false);
    expect(designationMatches("", EMPLOYEE_ROLES.projectManager)).toBe(false);
    expect(designationMatches(null, EMPLOYEE_ROLES.projectManager)).toBe(false);
  });
  it("accepts anyone when no role is asked", () => {
    expect(designationMatches(null, undefined)).toBe(true);
    expect(designationMatches("Driver", [])).toBe(true);
  });
  it("accepts any of several roles", () => {
    expect(designationMatches("Supervisor", EMPLOYEE_ROLES.dprPreparer)).toBe(true);
    expect(designationMatches("Store Keeper", EMPLOYEE_ROLES.dprPreparer)).toBe(false);
  });
});

describe("employeeRoleError", () => {
  const staff = [
    { id: "a", designation: "Site Engineer" },
    { id: "b", designation: "Accountant" },
  ];
  it("flags a newly picked employee of another designation", () => {
    expect(employeeRoleError(staff, "b", "", EMPLOYEE_ROLES.siteEngineer)).toMatch(/Site Engineer/);
    expect(employeeRoleError(staff, "a", "", EMPLOYEE_ROLES.siteEngineer)).toBeNull();
  });
  it("lets an unchanged older value through", () => {
    expect(employeeRoleError(staff, "b", "b", EMPLOYEE_ROLES.siteEngineer)).toBeNull();
  });
});

it("rolesLabel joins roles", () => {
  expect(rolesLabel(["A", "B", "C"])).toBe("A, B or C");
  expect(rolesLabel(["A"])).toBe("A");
});
