# Database

The schema for DPR 360 lives here as plain SQL, one file per phase. Each file is
applied once, in order, as one migration (applied directly to Supabase so far).
`supabase/migrations/` is not edited by hand (see `AGENTS.md`).

| File | What it creates |
| --- | --- |
| `phase-1-foundation.sql` | Organisations, settings, roles, profiles, projects, project members, audit log, RLS, sign-up RPCs |
| `phase-2-site-operations.sql` | BOQ items, workers, attendance, DPRs with BOQ work rows, photos (private storage bucket), approval history, `save_dpr` / `decide_dpr` / `punch_worker` / `punch_all` / `boq_progress` |
| `phase-3-material-purchase.sql` | Suppliers and contractors, material master, material requests, purchase orders with GST, goods receipts (GRN), stock issues, document numbers (MR-001, PO-001, GRN-001), `save_mr` / `decide_mr` / `save_po` / `decide_po` / `set_po_closed` / `receive_grn` / `stock_summary` / `po_item_received` |
| `phase-4-money.sql` | Bills (invoices and RA bills with deductions), payments with approval (PAY-001), cash book, `save_payment` / `decide_payment` / `cash_summary` / `party_dues` / `budget_summary` |
| `phase-5-reports-rollout.sql` | Site tag on every audit log row (`audit_log.project_id`, back-filled), private `org-assets` bucket for the company logo, `site_rollout_status()` |
| `phase-6-masters.sql` | Masters: customers, employees, expense / income heads (17 defaults per org), a `masters` permission, id links replacing typed names (project client / engineer / PM, DPR prepared by, worker contractor, material issued to, cash category), payments to a vendor or an expense head |
| `phase-7-remove-audit-log.sql` | Removes the audit log completely: drops every audit trigger, the Audit right from all roles and the permission list, `tg_audit()`, `write_audit()` and the `audit_log` table (**deletes all audit history**). `create_organization()`, `record_login()` and `seed_default_roles()` re-created without audit writes |
| `phase-8-cloudinary-images.sql` | New DPR photos and company logos go to Cloudinary and are stored as `cloudinary:<public_id>`. Widens `dpr_photos.photo_path_matches` and `org_settings.logo_path_in_org_folder` so a Cloudinary ref must sit in `nirvanta/<org_id>/dpr/<project_id>/<dpr_id>/` or `nirvanta/<org_id>/logo/`. Older Supabase Storage paths still pass |
| `phase-9-gst-states.sql` | State master (`states`: name, GST state code, short code, union territory flag; 38 Indian states / UTs seeded per org), a required State on vendors and customers (filled from the GSTIN for existing rows), and GSTIN / PAN checks to the GST portal format incl. the check character, PAN inside the GSTIN and state code match (`is_valid_gstin`, `is_valid_pan`, `tg_check_tax_ids`) |
| `phase-10-unique-gstin.sql` | No two vendors (or two customers) of an org may share a GSTIN (`tg_unique_gstin`, checked when a GSTIN is added or changed). Several may share a PAN with different GSTINs; a vendor and a customer may share a GSTIN |
| `phase-11-no-negative-cash.sql` | No cash book mode (cash in hand, bank, UPI, cheque) may go below zero on any date (`tg_cash_balance` / `check_cash_balance`). Covers money out, edits, deletes of money in, and approved payments posted to cash. Changes that only raise a balance are always allowed |

## Phase 2 rules worth knowing

- DPRs are written only through `save_dpr()` and `decide_dpr()`; direct inserts and
  updates are revoked. A DPR from someone without Approve waits as `pending` when
  the org requires DPR approval; an approved DPR is locked except for approvers.
- Work rows must use a BOQ item of the same project (composite foreign key), and a
  BOQ item used in any DPR can't be deleted.
- Punches use the database clock and the organisation's time zone
  (`org_settings.time_zone`, default Asia/Kolkata) to decide the work date. Labour
  users punch only for the worker linked to their login (`profiles.worker_id`).
- BOQ progress counts approved DPRs only; `reported_qty` also includes pending ones.
- Photos live in the private `dpr-photos` bucket under `org_id/project_id/dpr_id/`.
  Storage policies check the same rights as the DPR.

## Phase 3 rules worth knowing

- Document numbers run per project and per kind, from a counter table users can't
  read or write (`next_doc_no`). Numbers are never reused, even after a delete.
- A request (MR) from someone without Material Approve waits as `pending` when the
  org requires MR approval. A PO can only be raised against an `approved` request,
  which then becomes `ordered`; deleting the PO releases it back to `approved`.
- A PO from someone without Purchase Approve waits as `pending` when the org
  requires PO approval. Once anything is received against it the PO is locked: it
  can't be edited, returned or deleted, only closed.
- Receipts (stock `in`) are written only by `receive_grn()`, against an approved,
  open PO (no more than ordered unless `allow_excess`) or directly without a PO.
  Issues (stock `out`) are plain inserts guarded by RLS. Dates can't be in the future.
- `stock_summary()` gives balance and value at weighted average receipt rate,
  optionally as of a date, and lists materials below their reorder level.

## Phase 4 rules worth knowing

- Payments are written only through `save_payment()` and `decide_payment()`. A payment
  from someone without Payments Approve waits as `pending` when the org requires payment
  approval. Only approved payments count as paid; approved ones are locked except for
  approvers, and deleting one needs Approve as well as Delete.
- A payment against a bill must be for the same project and party, and can't take the
  bill past its payable amount (gross less deductions), counting payments still waiting.
  A bill can't be cut below what's already paid, can't change party once paid against,
  and can't be deleted while it has payments.
- A payment marked `post_to_cash` writes one cash book row when approved (category
  "Payment to party"); sending it back or deleting it removes that row. Those rows can't be
  edited or deleted directly. Other cash rows are plain inserts guarded by RLS.
- Bill and cash dates can't be in the future.
- `budget_summary()` gives per BOQ item: budget, committed (approved open POs minus bills
  raised against them), billed, cash spent (excluding payment postings, which settle bills
  already counted), actual and balance, plus one row for money not tagged to any item.
  It is `security definer`, so a role with Budget view sees totals without reading bills.
- `cash_summary()` and `party_dues()` run with the caller's rights, so RLS decides.
- Cash users can now read parties and the project's workers (for labour advances).

## Phase 5 rules worth knowing

- Reports read existing tables and functions with the user's own rights, so a report
  never shows more than the screens do. The app lists a report only when the role has
  Reports view and view on the module behind it.
- (Removed in phase 7) `audit_log.project_id` was filled by `write_audit()` from the row's `project_id` (or the
  project's own id). It has no foreign key, so a deleted site's history stays readable.
- The company logo lives at `org-assets/<org_id>/logo-*.png|jpg|webp` (private, 1 MB).
  Everyone in the org can read it for printing; only Settings Edit can add, change or
  remove it. `org_settings.logo_path` must point inside the org's own folder.
- `site_rollout_status()` returns counts only (BOQ items, workers, users, DPRs and
  attendance days in the last 7 days) for each site the caller can open, to roles with
  Reports or Projects view. It is `security definer` so an owner sees set-up gaps without
  rights on every module.

## Phase 6 rules worth knowing

- Masters are org-wide: projects (each project is one site), vendors (`parties`), customers,
  materials, employees (staff, not daily-wage labour) and expense / income heads. Every user
  of the org can read them; only the new **Masters** right (create / edit / delete) changes
  them. Projects keep their own Projects right. Records are deactivated, not deleted, once used
  (foreign keys restrict deletes).
- Names are never typed on transactions. `projects.client / engineer_name / pm_name`,
  `dprs.prepared_by`, `workers.contractor_name`, `material_txns.issued_to` and
  `cash_entries.category` are now labels a trigger fills from the linked master id; whatever
  the client sends in them is ignored. Renaming a customer, employee, vendor or head renames
  the labels on projects, workers and cash rows (DPRs and issues keep the name they were saved
  with until edited).
- A cash row needs a head: money in an income head, money out an expense head. A head's type
  can't change once used.
- `save_payment()` takes exactly one of `party_id` (vendor) or `head_id` (expense head). Only a
  vendor payment can be against a bill; a head payment can carry a BOQ item, and once approved it
  counts in `budget_summary()` under cash spent (its cash book posting is not counted twice).
- The migration moved typed values into masters (matching names case-insensitively within the
  org, a supplier named as a worker's contractor becomes "both"), seeded default heads for
  every org (and for each new org via `org_settings`), and gave existing roles Masters view plus
  create / edit / delete where they could already manage suppliers or materials.

## Phase 9 rules worth knowing

- Each org has its own State master, seeded with every state and union territory (codes 01-38,
  96 Other Country, 97 Other Territory) and kept in Masters with the Masters right. A state's
  GST code can't change once a vendor or customer uses it; a used state can't be deleted.
- A new vendor or customer needs a State. A valid GSTIN fills an empty PAN and State. The PAN
  must equal characters 3-12 of the GSTIN and the GSTIN must start with the State's GST code.
- Checks run on insert and when GSTIN, PAN or State change, so older rows with a wrong GSTIN or
  no State can still be edited otherwise (the app flags them as "Check GST details").

## Phase 11 rules worth knowing

- Each mode of a site's cash book has its own running balance, ordered by date and then by
  entry time, as the cash book shows it. A write that takes any of them below zero, on its date
  or any later one, fails with `negative_balance` and a hint naming the mode, date and amount.
- Approving a payment marked "post to cash" (or saving one that is approved at once) fails the
  same way when that mode has too little money; the payment is not saved or approved.
- Sites already negative before phase 11 are not blocked from being fixed: money in, deleting
  or reducing money out, and edits that don't touch amount, mode, kind or date always go through.

## Tenancy and security model

- Every row carries `org_id`. `public.current_org_id()` reads the caller's org from
  `profiles` using `auth.uid()`; nothing the browser sends can change it.
- Every table has Row Level Security on. Policies combine three checks: same org,
  project access (`can_access_project`), and the role's right (`has_perm(module, action)`).
- The locked **Admin** role has every right. Other roles carry a `permissions` JSON
  such as `{"dpr": "vce"}` (v view, c create, e edit, d delete, a approve). A check
  constraint rejects unknown modules or actions.
- Triggers keep integrity rules RLS can't express: the org code never changes,
  the Admin role can't be edited, users can't change their own role or status,
  and an organisation always keeps one active Admin.
- `created_by` and `updated_by` are written by the database. (There is no audit log since phase 7.)

## Sign-in model

- A company admin signs up with email and password; Supabase sends the
  verification link. After verifying, `create_organization()` creates the org,
  its settings, the 8 default roles and the admin's profile in one transaction.
- The admin creates everyone else (server function `createOrgUser`). They sign in
  as `name@orgcode`, stored in Supabase Auth as `name@orgcode.login.dpr360.app`
  with the email already confirmed. That address never receives mail.

## Running the security tests locally

The tests need PostgreSQL 15+ and use a small stand-in for Supabase's `auth` schema.

```sh
createdb dpr360_test
psql -d dpr360_test -v ON_ERROR_STOP=1 \
  -f database/tests/supabase-shim.sql \
  -f database/phase-1-foundation.sql \
  -f database/tests/phase-1-rls.test.sql
# last line printed: ALL PHASE 1 TESTS PASSED

createdb dpr360_test2
psql -d dpr360_test2 -v ON_ERROR_STOP=1 \
  -f database/tests/supabase-shim.sql \
  -f database/phase-1-foundation.sql \
  -f database/phase-2-site-operations.sql \
  -f database/tests/phase-2-site-ops.test.sql
# last line printed: ALL PHASE 2 TESTS PASSED

createdb dpr360_test3
psql -d dpr360_test3 -v ON_ERROR_STOP=1 \
  -f database/tests/supabase-shim.sql \
  -f database/phase-1-foundation.sql \
  -f database/phase-2-site-operations.sql \
  -f database/phase-3-material-purchase.sql \
  -f database/tests/phase-3-material.test.sql
# last line printed: ALL PHASE 3 TESTS PASSED

createdb dpr360_test4
psql -d dpr360_test4 -v ON_ERROR_STOP=1 \
  -f database/tests/supabase-shim.sql \
  -f database/phase-1-foundation.sql \
  -f database/phase-2-site-operations.sql \
  -f database/phase-3-material-purchase.sql \
  -f database/phase-4-money.sql \
  -f database/tests/phase-4-money.test.sql
# last line printed: ALL PHASE 4 TESTS PASSED

createdb dpr360_test5
psql -d dpr360_test5 -v ON_ERROR_STOP=1 \
  -f database/tests/supabase-shim.sql \
  -f database/phase-1-foundation.sql \
  -f database/phase-2-site-operations.sql \
  -f database/phase-3-material-purchase.sql \
  -f database/phase-4-money.sql \
  -f database/phase-5-reports-rollout.sql \
  -f database/tests/phase-5-reports.test.sql
# last line printed: ALL PHASE 5 TESTS PASSED

createdb dpr360_test6
psql -d dpr360_test6 -v ON_ERROR_STOP=1 \
  -f database/tests/supabase-shim.sql \
  -f database/phase-1-foundation.sql \
  -f database/phase-2-site-operations.sql \
  -f database/phase-3-material-purchase.sql \
  -f database/phase-4-money.sql \
  -f database/phase-5-reports-rollout.sql \
  -f database/tests/phase-6-legacy-fixture.sql \
  -f database/phase-6-masters.sql \
  -f database/tests/phase-6-masters.test.sql
# last line printed: ALL PHASE 6 TESTS PASSED

createdb dpr360_test7
psql -d dpr360_test7 -v ON_ERROR_STOP=1 \
  -f database/tests/supabase-shim.sql \
  -f database/phase-1-foundation.sql \
  -f database/phase-2-site-operations.sql \
  -f database/phase-3-material-purchase.sql \
  -f database/phase-4-money.sql \
  -f database/phase-5-reports-rollout.sql \
  -f database/tests/phase-6-legacy-fixture.sql \
  -f database/phase-6-masters.sql \
  -f database/phase-7-remove-audit-log.sql \
  -f database/tests/phase-6-masters.test.sql \
  -f database/tests/phase-7-remove-audit-log.test.sql
# last two lines printed: ALL PHASE 6 TESTS PASSED, ALL PHASE 7 TESTS PASSED
# (tests for phases 1-5 still reference audit_log; they test those phases as they were)

createdb dpr360_test8
psql -d dpr360_test8 -v ON_ERROR_STOP=1 \
  -f database/tests/supabase-shim.sql \
  -f database/phase-1-foundation.sql \
  -f database/phase-2-site-operations.sql \
  -f database/phase-3-material-purchase.sql \
  -f database/phase-4-money.sql \
  -f database/phase-5-reports-rollout.sql \
  -f database/tests/phase-6-legacy-fixture.sql \
  -f database/phase-6-masters.sql \
  -f database/phase-7-remove-audit-log.sql \
  -f database/phase-8-cloudinary-images.sql \
  -f database/tests/phase-8-cloudinary-images.test.sql
# last line printed: ALL PHASE 8 TESTS PASSED

createdb dpr360_test9
psql -d dpr360_test9 -v ON_ERROR_STOP=1 \
  -f database/tests/supabase-shim.sql \
  -f database/phase-1-foundation.sql \
  -f database/phase-2-site-operations.sql \
  -f database/phase-3-material-purchase.sql \
  -f database/phase-4-money.sql \
  -f database/phase-5-reports-rollout.sql \
  -f database/tests/phase-6-legacy-fixture.sql \
  -f database/phase-6-masters.sql \
  -f database/phase-7-remove-audit-log.sql \
  -f database/phase-8-cloudinary-images.sql \
  -f database/tests/phase-9-legacy-fixture.sql \
  -f database/phase-9-gst-states.sql \
  -f database/tests/phase-9-gst-states.test.sql
# last line printed: ALL PHASE 9 TESTS PASSED

# Phase 10: same database, then
psql -d dpr360_test9 -v ON_ERROR_STOP=1 \
  -f database/phase-10-unique-gstin.sql \
  -f database/tests/phase-10-unique-gstin.test.sql
# last line printed: ALL PHASE 10 TESTS PASSED

# Phase 11: same database, then
psql -d dpr360_test9 -v ON_ERROR_STOP=1 \
  -f database/phase-11-no-negative-cash.sql \
  -f database/tests/phase-11-no-negative-cash.test.sql
# last line printed: ALL PHASE 11 TESTS PASSED
```
