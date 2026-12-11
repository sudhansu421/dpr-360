# Database

The schema for DPR 360 lives here as plain SQL, one file per phase. Each file is
applied once, as one migration, through Lovable (see `AGENTS.md`: schema changes
go through Lovable, not `supabase/migrations/` by hand).

| File | What it creates |
| --- | --- |
| `phase-1-foundation.sql` | Organisations, settings, roles, profiles, projects, project members, audit log, RLS, sign-up RPCs |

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
```
