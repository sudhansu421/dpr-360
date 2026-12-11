/**
 * Turns database and auth errors into sentences a site user can act on.
 * The database raises short codes (see database/phase-1-foundation.sql)
 * with a hint; we prefer our own wording, then the hint, then a fallback.
 */

const NOT_ALLOWED = "You don't have permission to do that.";

const MESSAGES: Record<string, string> = {
  not_authenticated: "Your session has ended. Please sign in again.",
  email_not_verified: "Verify your email address first, using the link we sent you.",
  already_in_org: "This account already belongs to an organisation.",
  invalid_org_code: "Organisation code must be 3 to 20 lowercase letters or digits.",
  org_code_reserved: "That organisation code is reserved. Pick another.",
  org_code_taken: "That organisation code is already taken. Pick another.",
  invalid_login_name:
    "Login name must be 2 to 32 lowercase letters, digits, dot, dash or underscore.",
  org_code_immutable: "The organisation code can't be changed.",
  role_locked: "The Admin role can't be changed or deleted.",
  role_in_use: "This role still has users. Move them to another role first.",
  cannot_change_self: "You can't change your own role, project access or status.",
  last_admin: "The organisation needs at least one active Admin.",
  not_allowed: NOT_ALLOWED,
  not_found: "This record no longer exists. Refresh the page.",
  invalid_date: "A DPR can't be dated in the future.",
  dpr_needs_items: "Add at least one work item.",
  too_many_items: "A DPR can have at most 200 work items.",
  dpr_exists: "A DPR for this project and date already exists. Open it from the list instead.",
  dpr_locked: "This DPR is approved and locked. Ask an approver to change it.",
  invalid_boq_item: "One of the work items uses a BOQ item that isn't in this project.",
  note_required: "Say what needs to change before sending it back.",
  invalid_state: "This DPR has already been decided. Refresh the page.",
  already_punched_in: "Already punched in today.",
  not_punched_in: "Punch in first, or this worker has already punched out.",
  worker_inactive: "This worker is marked inactive.",
  "Invalid login credentials": "Wrong login or password.",
  "Email not confirmed": "Verify your email address first, using the link we sent you.",
  "User already registered": "An account with this email already exists. Sign in instead.",
};

interface ErrorLike {
  message?: unknown;
  hint?: unknown;
  code?: unknown;
}

export function friendlyError(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  if (!error) return fallback;
  const e = (typeof error === "object" ? error : { message: String(error) }) as ErrorLike;
  const message = typeof e.message === "string" ? e.message : "";
  const known = message ? MESSAGES[message] : undefined;
  if (known) return known;
  if (e.code === "42501" || /row-level security|permission denied/i.test(message))
    return NOT_ALLOWED;
  if (e.code === "23505") return "That already exists. Use a different name.";
  if (typeof e.hint === "string" && e.hint) return e.hint;
  if (/fetch|network/i.test(message))
    return "No connection to the server. Check your internet and try again.";
  return message || fallback;
}
