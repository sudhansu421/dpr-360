import { describe, expect, it } from "vitest";

import { orgCodeProblem, orgUserAuthEmail, parseLoginIdentifier } from "./login-identity";

describe("parseLoginIdentifier", () => {
  it("reads name@orgcode as an org user", () => {
    expect(parseLoginIdentifier(" Ravi@Sambhranta ")).toEqual({
      kind: "org_user",
      loginName: "ravi",
      orgCode: "sambhranta",
      email: "ravi@sambhranta.login.dpr360.app",
    });
  });
  it("reads a normal address as an admin email", () => {
    expect(parseLoginIdentifier("Owner@Company.co.in")).toEqual({
      kind: "email",
      email: "owner@company.co.in",
    });
  });
  it("accepts the internal address as the org user it names", () => {
    expect(parseLoginIdentifier("ravi@sambhranta.login.dpr360.app")).toMatchObject({
      kind: "org_user",
      loginName: "ravi",
      orgCode: "sambhranta",
    });
  });
  it("rejects malformed input", () => {
    for (const bad of [
      "",
      "ravi",
      "@acme",
      "ravi@",
      "ra vi@acme",
      "r@acme",
      "ravi@ac",
      "a@b@c",
      "ravi@acme-co",
    ]) {
      expect(parseLoginIdentifier(bad), bad).toBeNull();
    }
  });
});

describe("orgUserAuthEmail", () => {
  it("builds the internal address and refuses bad parts", () => {
    expect(orgUserAuthEmail("site.eng-1", "acme")).toBe("site.eng-1@acme.login.dpr360.app");
    expect(() => orgUserAuthEmail("x", "acme")).toThrow();
    expect(() => orgUserAuthEmail("ravi", "ACME CO")).toThrow();
  });
});

describe("orgCodeProblem", () => {
  it("matches the database rules", () => {
    expect(orgCodeProblem("sambhranta")).toBeNull();
    expect(orgCodeProblem("SAMBHRANTA ")).toBeNull();
    expect(orgCodeProblem("ab")).toBe("format");
    expect(orgCodeProblem("acme-co")).toBe("format");
    expect(orgCodeProblem("admin")).toBe("reserved");
  });
});
