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
  invalid_date: "The date can't be in the future.",
  dpr_needs_items: "Add at least one work item.",
  too_many_items: "A DPR can have at most 200 work items.",
  dpr_exists: "A DPR for this project and date already exists. Open it from the list instead.",
  dpr_locked: "This DPR is approved and locked. Ask an approver to change it.",
  invalid_boq_item: "One of the work items uses a BOQ item that isn't in this project.",
  note_required: "Say what needs to change before sending it back.",
  invalid_state: "This has already been decided or changed. Refresh the page.",
  locked: "This document is approved or already in use, so it can't be changed.",
  needs_items: "Add at least one material.",
  invalid_line: "Check the lines: quantities must be more than 0 and rates 0 or more.",
  invalid_material: "One of the lines uses a material that no longer exists.",
  invalid_supplier: "Pick a supplier from the list.",
  invalid_request: "That material request isn't approved, or already has a PO.",
  invalid_decision: "Pick approve or send back.",
  po_not_open: "Material can only be received against an approved, open PO.",
  invalid_amount: "Enter an amount above 0.",
  invalid_party: "Pick a party from the list.",
  invalid_bill: "That bill belongs to another party or project.",
  invalid_mode: "Pick cash, bank, UPI or cheque.",
  bill_below_paid:
    "The payable amount can't be less than what is already paid or waiting for approval.",
  bill_has_payments: "This bill has payments. Delete or move those payments first.",
  over_receipt: "That's more than the quantity still pending on the PO.",
  already_punched_in: "Already punched in today.",
  not_punched_in: "Punch in first, or this worker has already punched out.",
  worker_inactive: "This worker is marked inactive.",
  invalid_gstin: "This GSTIN isn't valid. Check it against the GST certificate.",
  invalid_pan: "This PAN isn't valid. It looks like ABCPE1234F.",
  pan_gstin_mismatch: "The PAN must be the same as characters 3 to 12 of the GSTIN.",
  state_gstin_mismatch: "The GSTIN's first two digits must be the GST code of the selected state.",
  state_required: "Pick a state.",
  duplicate_gstin: "Another record already has this GSTIN.",
  state_in_use: "Vendors or customers use this state, so its GST code can't change.",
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
  if (message === "duplicate_gstin" && typeof e.hint === "string" && e.hint) return e.hint;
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
