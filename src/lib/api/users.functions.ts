/**
 * Server functions for managing users inside an organisation.
 *
 * Creating a login and changing a password need the Supabase service key,
 * so they run here and never in the browser. Every function first checks
 * the caller's rights with the caller's own token (RLS applies), and only
 * then uses the admin client for the one step that needs it.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import {
  LOGIN_NAME_PATTERN,
  normalizeLoginName,
  orgUserAuthEmail,
} from "@/lib/domain/login-identity";

const password = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(72, "Password must be at most 72 characters.");

const createUserInput = z.object({
  fullName: z.string().trim().min(2, "Enter the full name.").max(120),
  loginName: z
    .string()
    .transform(normalizeLoginName)
    .refine(
      (v) => LOGIN_NAME_PATTERN.test(v),
      "Login name must be 2 to 32 lowercase letters, digits, dot, dash or underscore.",
    ),
  password,
  roleId: z.string().uuid(),
  phone: z.string().trim().max(20).optional(),
  allProjects: z.boolean(),
  projectIds: z.array(z.string().uuid()).max(500),
});

const resetPasswordInput = z.object({ userId: z.string().uuid(), password });
const setActiveInput = z.object({ userId: z.string().uuid(), active: z.boolean() });

type UserClient = SupabaseClient<Database>;

interface CallerContext {
  orgId: string;
  orgCode: string;
  isAdmin: boolean;
  fullName: string;
}

class UserFacingError extends Error {}

async function loadCaller(supabase: UserClient): Promise<CallerContext> {
  const { data, error } = await supabase.rpc("get_my_context");
  if (error) throw new UserFacingError("Could not check your access. Please sign in again.");
  const ctx = data as {
    blocked?: string | null;
    needs_onboarding?: boolean;
    org?: { id: string; org_code: string };
    role?: { is_locked: boolean };
    profile?: { full_name: string };
  } | null;
  if (!ctx?.org || !ctx.role || !ctx.profile || ctx.needs_onboarding || ctx.blocked) {
    throw new UserFacingError("Your account can't manage users right now.");
  }
  return {
    orgId: ctx.org.id,
    orgCode: ctx.org.org_code,
    isAdmin: ctx.role.is_locked,
    fullName: ctx.profile.full_name,
  };
}

async function requirePerm(supabase: UserClient, action: "c" | "e"): Promise<void> {
  const { data, error } = await supabase.rpc("has_perm", { p_module: "users", p_action: action });
  if (error || data !== true) throw new UserFacingError("You don't have permission to do that.");
}

async function adminClient() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function audit(
  caller: CallerContext,
  callerId: string,
  action: string,
  entityId: string,
  summary: string,
): Promise<void> {
  const admin = await adminClient();
  // Best effort: a failed audit write must not undo a completed change.
  await admin.from("audit_log").insert({
    org_id: caller.orgId,
    user_id: callerId,
    user_name: caller.fullName,
    action,
    entity: "profiles",
    entity_id: entityId,
    summary,
  });
}

/** Creates a `name@orgcode` login, its profile and its project access, all or nothing. */
export const createOrgUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => createUserInput.parse(input))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as UserClient;
    await requirePerm(supabase, "c");
    const caller = await loadCaller(supabase);

    // The role must be visible to the caller (same org, via RLS).
    const { data: role, error: roleError } = await supabase
      .from("roles")
      .select("id, is_locked")
      .eq("id", data.roleId)
      .maybeSingle();
    if (roleError || !role) throw new UserFacingError("Pick a valid role.");
    if (role.is_locked && !caller.isAdmin)
      throw new UserFacingError("Only an Admin can create another Admin.");

    const projectIds = data.allProjects || role.is_locked ? [] : [...new Set(data.projectIds)];
    if (projectIds.length > 0) {
      const { count, error } = await supabase
        .from("projects")
        .select("id", { count: "exact", head: true })
        .in("id", projectIds);
      if (error || count !== projectIds.length)
        throw new UserFacingError("One of the selected projects is not available.");
    }

    const admin = await adminClient();
    const email = orgUserAuthEmail(data.loginName, caller.orgCode);
    const created = await admin.auth.admin.createUser({
      email,
      password: data.password,
      email_confirm: true,
      user_metadata: { full_name: data.fullName },
      app_metadata: { org_id: caller.orgId },
    });
    if (created.error || !created.data.user) {
      const taken = /already|exists|registered/i.test(created.error?.message ?? "");
      throw new UserFacingError(
        taken
          ? `The login ${data.loginName}@${caller.orgCode} is already taken.`
          : "Could not create the login.",
      );
    }
    const newUserId = created.data.user.id;

    const rollback = async () => {
      await admin.auth.admin.deleteUser(newUserId); // profile and memberships cascade
    };

    const { error: profileError } = await admin.from("profiles").insert({
      id: newUserId,
      org_id: caller.orgId,
      login_name: data.loginName,
      full_name: data.fullName,
      phone: data.phone || null,
      role_id: role.id,
      all_projects: data.allProjects || role.is_locked,
      created_by: context.userId,
    });
    if (profileError) {
      await rollback();
      throw new UserFacingError(
        profileError.code === "23505"
          ? `The login ${data.loginName}@${caller.orgCode} is already taken.`
          : "Could not create the user.",
      );
    }

    if (projectIds.length > 0) {
      const { error: membersError } = await admin.from("project_members").insert(
        projectIds.map((projectId) => ({
          org_id: caller.orgId,
          project_id: projectId,
          user_id: newUserId,
          created_by: context.userId,
        })),
      );
      if (membersError) {
        await rollback();
        throw new UserFacingError("Could not give project access. The user was not created.");
      }
    }

    return { id: newUserId, login: `${data.loginName}@${caller.orgCode}` };
  });

/** Sets a new password for a user in the caller's organisation. */
export const resetUserPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => resetPasswordInput.parse(input))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as UserClient;
    await requirePerm(supabase, "e");
    const caller = await loadCaller(supabase);

    // RLS only returns profiles from the caller's own organisation.
    const { data: target, error } = await supabase
      .from("profiles")
      .select("id, full_name, login_name, email, roles!profiles_role_id_org_id_fkey(is_locked)")
      .eq("id", data.userId)
      .maybeSingle();
    if (error || !target) throw new UserFacingError("User not found.");
    const targetIsAdmin = (target.roles as { is_locked: boolean } | null)?.is_locked ?? false;
    if (targetIsAdmin && !caller.isAdmin)
      throw new UserFacingError("Only an Admin can reset an Admin's password.");
    if (target.email && target.id !== context.userId) {
      throw new UserFacingError(
        "This user signs in with email. They can reset it from the sign-in page.",
      );
    }

    const admin = await adminClient();
    const { error: updateError } = await admin.auth.admin.updateUserById(target.id, {
      password: data.password,
    });
    if (updateError) throw new UserFacingError("Could not set the new password.");
    await audit(
      caller,
      context.userId,
      "password_reset",
      target.id,
      `Password reset for ${target.full_name}`,
    );
    return { ok: true as const };
  });

/**
 * Activates or deactivates a user. The profile update goes through RLS and
 * the database guards (no self-deactivation, last Admin stays); the auth
 * ban then stops any open session from refreshing.
 */
export const setUserActive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => setActiveInput.parse(input))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as UserClient;
    await requirePerm(supabase, "e");

    const { data: updated, error } = await supabase
      .from("profiles")
      .update({ is_active: data.active })
      .eq("id", data.userId)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!updated) throw new UserFacingError("User not found.");

    const admin = await adminClient();
    const { error: banError } = await admin.auth.admin.updateUserById(data.userId, {
      ban_duration: data.active ? "none" : "876000h",
    });
    if (banError)
      throw new UserFacingError("Status saved, but open sessions could not be ended. Try again.");
    return { ok: true as const };
  });
