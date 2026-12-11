/**
 * Sign-in identities.
 *
 * Org admins sign in with their real, verified email.
 * Everyone else signs in as `name@orgcode` (for example `ravi@sambhranta`).
 * Supabase Auth needs an email for every user, so `name@orgcode` is stored as
 * `name@orgcode.<LOGIN_EMAIL_DOMAIN>`. That address never receives mail: these
 * users are created with email already confirmed, and their passwords are
 * reset by their admin.
 */

export const LOGIN_EMAIL_DOMAIN = "login.dpr360.app";

export const LOGIN_NAME_PATTERN = /^[a-z0-9][a-z0-9._-]{1,31}$/;
export const ORG_CODE_PATTERN = /^[a-z0-9]{3,20}$/;

const RESERVED_ORG_CODES = new Set([
  "admin",
  "administrator",
  "api",
  "app",
  "www",
  "mail",
  "support",
  "help",
  "dpr",
  "dpr360",
  "system",
  "root",
  "test",
  "demo",
  "login",
  "signup",
]);

export function normalizeOrgCode(code: string): string {
  return code.trim().toLowerCase();
}

export function normalizeLoginName(name: string): string {
  return name.trim().toLowerCase();
}

export type OrgCodeProblem = "format" | "reserved";

/** Same rules as public.is_org_code_available(), minus the uniqueness check. */
export function orgCodeProblem(code: string): OrgCodeProblem | null {
  const c = normalizeOrgCode(code);
  if (!ORG_CODE_PATTERN.test(c)) return "format";
  if (RESERVED_ORG_CODES.has(c)) return "reserved";
  return null;
}

export function isValidLoginName(name: string): boolean {
  return LOGIN_NAME_PATTERN.test(normalizeLoginName(name));
}

export type LoginIdentifier =
  | { kind: "email"; email: string }
  | { kind: "org_user"; loginName: string; orgCode: string; email: string };

/** Auth email for an org user. Throws on invalid parts, so callers validate first. */
export function orgUserAuthEmail(loginName: string, orgCode: string): string {
  const name = normalizeLoginName(loginName);
  const code = normalizeOrgCode(orgCode);
  if (!LOGIN_NAME_PATTERN.test(name)) throw new Error("Invalid login name");
  if (!ORG_CODE_PATTERN.test(code)) throw new Error("Invalid organisation code");
  return `${name}@${code}.${LOGIN_EMAIL_DOMAIN}`;
}

/**
 * Reads what a person typed in the sign-in box.
 * `ravi@sambhranta` (no dot after @) is an org user; anything with a domain
 * such as `owner@company.com` is an admin email. Returns null if neither.
 */
export function parseLoginIdentifier(input: string): LoginIdentifier | null {
  const value = input.trim().toLowerCase();
  const at = value.lastIndexOf("@");
  if (at <= 0 || at === value.length - 1 || value.indexOf("@") !== at) return null;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);

  if (!domain.includes(".")) {
    if (!LOGIN_NAME_PATTERN.test(local) || !ORG_CODE_PATTERN.test(domain)) return null;
    return {
      kind: "org_user",
      loginName: local,
      orgCode: domain,
      email: orgUserAuthEmail(local, domain),
    };
  }
  // Someone pasting the internal address still works, as the org user it names.
  if (domain.endsWith(`.${LOGIN_EMAIL_DOMAIN}`)) {
    const orgCode = domain.slice(0, -(LOGIN_EMAIL_DOMAIN.length + 1));
    if (!LOGIN_NAME_PATTERN.test(local) || !ORG_CODE_PATTERN.test(orgCode)) return null;
    return { kind: "org_user", loginName: local, orgCode, email: value };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) return null;
  return { kind: "email", email: value };
}

/** How a user's login is shown in the app, e.g. "ravi@sambhranta". */
export function displayLogin(loginName: string, orgCode: string): string {
  return `${loginName}@${orgCode}`;
}
