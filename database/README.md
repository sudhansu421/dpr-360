# Database

The schema for DPR 360 lives here as plain SQL, one file per phase. Each file is
applied once, in order, as one migration (applied directly to Supabase so far).
`supabase/migrations/` is not edited by hand (see `AGENTS.md`).

| File | What it creates |
| --- | --- |
| `phase-1-foundation.sql` | Organisations, settings, roles, profiles, projects, project members, audit log, RLS, sign-up RPCs |
| `phase-2-site-operations.sql` | BOQ items, workers, attendance, DPRs with BOQ work rows, photos (private storage bucket), approval history, `save_dpr` / `decide_dpr` / `punch_worker` / `punch_all` / `boq_progress` |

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
- `created_by`, `updated_by` and the audit log are written by the database.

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
```
