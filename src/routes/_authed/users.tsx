import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { KeyRound, Pencil, Plus, Trash2, UserCheck, UserX } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app/PageHeader";
import { RequirePerm } from "@/components/app/RequirePerm";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { useCurrentProject } from "@/lib/current-project";
import { friendlyError } from "@/lib/domain/errors";
import { displayLogin, isValidLoginName, normalizeLoginName } from "@/lib/domain/login-identity";
import {
  ACTION_KEYS,
  ACTIONS,
  isValidPermissions,
  MODULE_KEYS,
  MODULES,
  togglePermission,
  type Permissions,
} from "@/lib/domain/permissions";
import { createOrgUser, resetUserPassword, setUserActive } from "@/lib/api/users.functions";
import { useMe, useSession } from "@/lib/session";

export const Route = createFileRoute("/_authed/users")({
  head: () => ({ meta: [{ title: "Users & Access · Nirvanta" }] }),
  component: () => (
    <RequirePerm module="users">
      <UsersPage />
    </RequirePerm>
  ),
});

type Role = Tables<"roles">;
type Profile = Tables<"profiles">;
type Member = Pick<Tables<"project_members">, "project_id" | "user_id">;

const ROLES_KEY = ["roles"] as const;
const PEOPLE_KEY = ["people"] as const;

function useRoles() {
  return useQuery({
    queryKey: ROLES_KEY,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("roles")
        .select("*")
        .order("is_locked", { ascending: false })
        .order("name");
      if (error) throw error;
      return data;
    },
  });
}

function usePeople() {
  return useQuery({
    queryKey: PEOPLE_KEY,
    queryFn: async () => {
      const [profiles, members] = await Promise.all([
        supabase.from("profiles").select("*").order("full_name"),
        supabase.from("project_members").select("project_id, user_id"),
      ]);
      if (profiles.error) throw profiles.error;
      if (members.error) throw members.error;
      return { profiles: profiles.data, members: members.data as Member[] };
    },
  });
}

const fmtTs = (ts: string | null) =>
  ts
    ? new Date(ts).toLocaleString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Never";

function UsersPage() {
  const me = useMe();
  return (
    <>
      <PageHeader
        title="Users & Access"
        description={
          <>
            Team members sign in as <b>name@{me.org.org_code}</b> with the password you set.
          </>
        }
      />
      <Tabs defaultValue="users">
        <TabsList>
          <TabsTrigger value="users">Users</TabsTrigger>
          <TabsTrigger value="roles">Roles & permissions</TabsTrigger>
        </TabsList>
        <TabsContent value="users" className="mt-4">
          <UsersTab />
        </TabsContent>
        <TabsContent value="roles" className="mt-4">
          <RolesTab />
        </TabsContent>
      </Tabs>
    </>
  );
}

/* ------------------------------- Users -------------------------------- */

function UsersTab() {
  const me = useMe();
  const { can } = useSession();
  const queryClient = useQueryClient();
  const people = usePeople();
  const roles = useRoles();
  const { projects } = useCurrentProject();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Profile | null>(null);
  const [resetting, setResetting] = useState<Profile | null>(null);

  const roleById = useMemo(() => new Map((roles.data ?? []).map((r) => [r.id, r])), [roles.data]);
  const projectCount = (p: Profile) => {
    if (p.all_projects || roleById.get(p.role_id)?.is_locked) return "All projects";
    const n = (people.data?.members ?? []).filter((m) => m.user_id === p.id).length;
    return n === 1 ? "1 project" : `${n} projects`;
  };

  const toggleActive = useMutation({
    mutationFn: (p: Profile) => setUserActive({ data: { userId: p.id, active: !p.is_active } }),
    onSuccess: async (_d, p) => {
      toast.success(
        p.is_active ? `${p.full_name} can no longer sign in.` : `${p.full_name} can sign in again.`,
      );
      await queryClient.invalidateQueries({ queryKey: PEOPLE_KEY });
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  return (
    <>
      {can("users", "c") ? (
        <div className="mb-3 flex justify-end">
          <Button onClick={() => setCreating(true)}>
            <Plus className="mr-1 size-4" /> Add user
          </Button>
        </div>
      ) : null}
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Login</TableHead>
              <TableHead>Role</TableHead>
              <TableHead className="hidden md:table-cell">Projects</TableHead>
              <TableHead className="hidden lg:table-cell">Last sign-in</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-32" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {people.isPending ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            ) : (
              (people.data?.profiles ?? []).map((p) => {
                const isSelf = p.id === me.profile.id;
                return (
                  <TableRow key={p.id} className={p.is_active ? "" : "opacity-60"}>
                    <TableCell className="font-medium">
                      {p.full_name}{" "}
                      {isSelf ? <span className="text-xs text-muted-foreground">(you)</span> : null}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {p.email ?? displayLogin(p.login_name, me.org.org_code)}
                    </TableCell>
                    <TableCell>{roleById.get(p.role_id)?.name ?? "—"}</TableCell>
                    <TableCell className="hidden md:table-cell">{projectCount(p)}</TableCell>
                    <TableCell className="hidden lg:table-cell text-xs">
                      {fmtTs(p.last_login_at)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={p.is_active ? "default" : "secondary"}>
                        {p.is_active ? "Active" : "Disabled"}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      {can("users", "e") ? (
                        <>
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Edit ${p.full_name}`}
                            onClick={() => setEditing(p)}
                          >
                            <Pencil className="size-4" />
                          </Button>
                          {!p.email ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Reset password for ${p.full_name}`}
                              onClick={() => setResetting(p)}
                            >
                              <KeyRound className="size-4" />
                            </Button>
                          ) : null}
                          {!isSelf ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={
                                p.is_active ? `Disable ${p.full_name}` : `Enable ${p.full_name}`
                              }
                              disabled={toggleActive.isPending}
                              onClick={() => toggleActive.mutate(p)}
                            >
                              {p.is_active ? (
                                <UserX className="size-4 text-destructive" />
                              ) : (
                                <UserCheck className="size-4" />
                              )}
                            </Button>
                          ) : null}
                        </>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>

      {creating ? (
        <UserDialog
          roles={roles.data ?? []}
          projects={projects}
          onClose={() => setCreating(false)}
        />
      ) : null}
      {editing ? (
        <UserDialog
          roles={roles.data ?? []}
          projects={projects}
          profile={editing}
          memberProjectIds={(people.data?.members ?? [])
            .filter((m) => m.user_id === editing.id)
            .map((m) => m.project_id)}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {resetting ? (
        <ResetPasswordDialog profile={resetting} onClose={() => setResetting(null)} />
      ) : null}
    </>
  );
}

function UserDialog({
  roles,
  projects,
  profile,
  memberProjectIds = [],
  onClose,
}: {
  roles: Role[];
  projects: { id: string; name: string }[];
  profile?: Profile;
  memberProjectIds?: string[];
  onClose: () => void;
}) {
  const me = useMe();
  const queryClient = useQueryClient();
  const isEdit = Boolean(profile);
  const isSelf = profile?.id === me.profile.id;
  const assignableRoles = roles.filter((r) => !r.is_locked || me.role.is_locked);

  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [loginName, setLoginName] = useState(profile?.login_name ?? "");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [roleId, setRoleId] = useState(
    profile?.role_id ?? roles.find((r) => r.key === "engineer")?.id ?? "",
  );
  const [allProjects, setAllProjects] = useState(profile?.all_projects ?? false);
  const [projectIds, setProjectIds] = useState<string[]>(memberProjectIds);
  const [workerId, setWorkerId] = useState<string>(profile?.worker_id ?? "");

  const role = roles.find((r) => r.id === roleId);
  const projectsLocked = Boolean(role?.is_locked);
  const punchesSelf = Boolean(
    role && !role.is_locked && (role.permissions as Permissions).myatt?.includes("c"),
  );

  const workers = useQuery({
    queryKey: ["workers-for-link", me.org.id],
    enabled: punchesSelf && !isSelf,
    queryFn: async () => {
      const [w, linked] = await Promise.all([
        supabase
          .from("workers")
          .select("id, name, trade, projects(name)")
          .eq("is_active", true)
          .order("name"),
        supabase.from("profiles").select("id, worker_id").not("worker_id", "is", null),
      ]);
      if (w.error) throw w.error;
      if (linked.error) throw linked.error;
      const taken = new Set(
        linked.data.filter((p) => p.id !== profile?.id).map((p) => p.worker_id),
      );
      return w.data.filter((x) => !taken.has(x.id));
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      if (fullName.trim().length < 2) throw new Error("Enter the full name.");
      if (!roleId) throw new Error("Pick a role.");
      if (!isEdit) {
        if (!isValidLoginName(loginName))
          throw new Error(
            "Login name must be 2 to 32 lowercase letters, digits, dot, dash or underscore.",
          );
        if (password.length < 8) throw new Error("Password must be at least 8 characters.");
        const created = await createOrgUser({
          data: {
            fullName: fullName.trim(),
            loginName: normalizeLoginName(loginName),
            password,
            roleId,
            phone: phone.trim() || undefined,
            allProjects,
            projectIds: allProjects ? [] : projectIds,
          },
        });
        if (punchesSelf && workerId) {
          const { error: linkError } = await supabase
            .from("profiles")
            .update({ worker_id: workerId })
            .eq("id", created.id);
          if (linkError)
            toast.error("User created, but linking the worker failed: " + friendlyError(linkError));
        }
        return created;
      }
      const update: Partial<Profile> = { full_name: fullName.trim(), phone: phone.trim() || null };
      if (!isSelf) {
        update.role_id = roleId;
        update.all_projects = allProjects || projectsLocked;
        const nextWorker = punchesSelf && workerId ? workerId : null;
        if (nextWorker !== (profile!.worker_id ?? null)) update.worker_id = nextWorker;
      }
      const { error } = await supabase.from("profiles").update(update).eq("id", profile!.id);
      if (error) throw error;
      if (!isSelf) {
        const { error: pErr } = await supabase.rpc("set_user_projects", {
          p_user_id: profile!.id,
          p_project_ids: allProjects || projectsLocked ? [] : projectIds,
        });
        if (pErr) throw pErr;
      }
      return null;
    },
    onSuccess: async (result) => {
      toast.success(
        result && "login" in result
          ? `User created. They sign in as ${result.login}.`
          : "User updated.",
      );
      await queryClient.invalidateQueries({ queryKey: PEOPLE_KEY });
      onClose();
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Edit ${profile!.full_name}` : "Add user"}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="uf-name">Full name *</Label>
              <Input
                id="uf-name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoFocus
                required
              />
            </div>
            {!isEdit ? (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="uf-login">Login name *</Label>
                  <Input
                    id="uf-login"
                    value={loginName}
                    onChange={(e) => setLoginName(e.target.value.toLowerCase().replace(/\s/g, ""))}
                    autoCapitalize="none"
                    spellCheck={false}
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    Signs in as {loginName || "name"}@{me.org.org_code}
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="uf-pw">Password *</Label>
                  <Input
                    id="uf-pw"
                    type="text"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                  />
                  <p className="text-xs text-muted-foreground">
                    At least 8 characters. Share it with them privately.
                  </p>
                </div>
              </>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="uf-phone">Mobile</Label>
              <Input
                id="uf-phone"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Role *</Label>
              <Select value={roleId} onValueChange={setRoleId} disabled={isSelf}>
                <SelectTrigger>
                  <SelectValue placeholder="Pick a role" />
                </SelectTrigger>
                <SelectContent>
                  {assignableRoles.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {isSelf ? (
                <p className="text-xs text-muted-foreground">You can't change your own role.</p>
              ) : null}
            </div>
          </div>

          {punchesSelf && !isSelf ? (
            <div className="space-y-1.5 rounded-md border p-3">
              <Label className="font-medium">Linked worker</Label>
              <Select
                value={workerId || "none"}
                onValueChange={(v) => setWorkerId(v === "none" ? "" : v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Pick the worker this login punches for" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not linked</SelectItem>
                  {(workers.data ?? []).map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name} · {w.trade}
                      {w.projects?.name ? ` · ${w.projects.name}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                This login can punch in and out only for this worker. Add workers under Labour
                first.
              </p>
            </div>
          ) : null}

          {!isSelf ? (
            <div className="space-y-2 rounded-md border p-3">
              <Label className="font-medium">Project access</Label>
              {projectsLocked ? (
                <p className="text-sm text-muted-foreground">Admins see every project.</p>
              ) : (
                <>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={allProjects}
                      onCheckedChange={(v) => setAllProjects(v === true)}
                    />{" "}
                    All projects, including future ones
                  </label>
                  {!allProjects ? (
                    projects.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        No projects yet. You can give access after adding one.
                      </p>
                    ) : (
                      <div className="grid max-h-44 gap-1.5 overflow-y-auto pl-1 sm:grid-cols-2">
                        {projects.map((p) => (
                          <label key={p.id} className="flex items-center gap-2 text-sm">
                            <Checkbox
                              checked={projectIds.includes(p.id)}
                              onCheckedChange={(v) =>
                                setProjectIds((ids) =>
                                  v === true ? [...ids, p.id] : ids.filter((x) => x !== p.id),
                                )
                              }
                            />
                            {p.name}
                          </label>
                        ))}
                      </div>
                    )
                  ) : null}
                </>
              )}
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : isEdit ? "Save" : "Create user"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const reset = useMutation({
    mutationFn: async () => {
      if (password.length < 8) throw new Error("Password must be at least 8 characters.");
      return resetUserPassword({ data: { userId: profile.id, password } });
    },
    onSuccess: () => {
      toast.success(`New password set for ${profile.full_name}. Share it with them privately.`);
      onClose();
    },
    onError: (err) => toast.error(friendlyError(err)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Reset password for {profile.full_name}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            reset.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="rp-new">New password</Label>
            <Input
              id="rp-new"
              type="text"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={8}
              required
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={reset.isPending}>
              {reset.isPending ? "Saving…" : "Set password"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------- Roles -------------------------------- */

function RolesTab() {
  const me = useMe();
  const roles = useRoles();
  const queryClient = useQueryClient();
  const isAdmin = me.role.is_locked;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const list = roles.data ?? [];
  const selected = list.find((r) => r.id === selectedId) ?? list[0] ?? null;

  const remove = useMutation({
    mutationFn: async (r: Role) => {
      const { error } = await supabase.from("roles").delete().eq("id", r.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("Role deleted.");
      setSelectedId(null);
      await queryClient.invalidateQueries({ queryKey: ROLES_KEY });
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  return (
    <div className="grid gap-4 lg:grid-cols-[16rem_1fr]">
      <Card className="h-fit p-2">
        {list.map((r) => (
          <button
            key={r.id}
            onClick={() => setSelectedId(r.id)}
            className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm ${
              selected?.id === r.id ? "bg-muted font-medium" : "hover:bg-muted/60"
            }`}
          >
            {r.name}
            {r.is_locked ? <Badge variant="secondary">Full access</Badge> : null}
          </button>
        ))}
        {isAdmin ? (
          <Button
            variant="outline"
            size="sm"
            className="mt-2 w-full"
            onClick={() => setCreating(true)}
          >
            <Plus className="mr-1 size-4" /> New role
          </Button>
        ) : null}
      </Card>

      {selected ? (
        <RoleEditor
          key={selected.id}
          role={selected}
          canEdit={isAdmin && !selected.is_locked}
          onDelete={() => remove.mutate(selected)}
        />
      ) : null}
      {creating ? (
        <NewRoleDialog onClose={() => setCreating(false)} onCreated={(id) => setSelectedId(id)} />
      ) : null}
    </div>
  );
}

function RoleEditor({
  role,
  canEdit,
  onDelete,
}: {
  role: Role;
  canEdit: boolean;
  onDelete: () => void;
}) {
  const queryClient = useQueryClient();
  const initial = isValidPermissions(role.permissions) ? role.permissions : {};
  const [perms, setPerms] = useState<Permissions>(initial);
  const [name, setName] = useState(role.name);
  const [description, setDescription] = useState(role.description ?? "");

  useEffect(() => {
    setPerms(isValidPermissions(role.permissions) ? role.permissions : {});
    setName(role.name);
    setDescription(role.description ?? "");
  }, [role]);

  const dirty =
    JSON.stringify(perms) !== JSON.stringify(initial) ||
    name !== role.name ||
    description !== (role.description ?? "");

  const save = useMutation({
    mutationFn: async () => {
      if (name.trim().length < 2) throw new Error("Enter a role name.");
      const { error } = await supabase
        .from("roles")
        .update({ name: name.trim(), description: description.trim() || null, permissions: perms })
        .eq("id", role.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("Role saved. Users with this role get the change on their next page load.");
      await queryClient.invalidateQueries({ queryKey: ROLES_KEY });
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  return (
    <Card className="p-4">
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="role-name">Role name</Label>
          <Input
            id="role-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={!canEdit}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="role-desc">Description</Label>
          <Textarea
            id="role-desc"
            rows={1}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={!canEdit}
          />
        </div>
      </div>
      {role.is_locked ? (
        <p className="mb-3 text-sm text-muted-foreground">
          The Admin role has full access and can't be changed.
        </p>
      ) : null}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="py-2 pr-4 font-medium">Module</th>
              {ACTION_KEYS.map((a) => (
                <th key={a} className="px-2 py-2 text-center font-medium">
                  {ACTIONS[a]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MODULE_KEYS.map((m) => (
              <tr key={m} className="border-b last:border-0">
                <td className="py-2 pr-4">{MODULES[m].label}</td>
                {ACTION_KEYS.map((a) => {
                  // The Admin role has every action on every module, so all its boxes are ticked.
                  const supported = role.is_locked || MODULES[m].actions.includes(a);
                  const checked = role.is_locked || (perms[m] ?? "").includes(a);
                  return (
                    <td key={a} className="px-2 py-2 text-center">
                      {supported ? (
                        <Checkbox
                          aria-label={`${MODULES[m].label}: ${ACTIONS[a]}`}
                          checked={checked}
                          disabled={!canEdit}
                          onCheckedChange={(v) =>
                            setPerms((p) => togglePermission(p, m, a, v === true))
                          }
                        />
                      ) : (
                        <span className="text-muted-foreground/40">·</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {canEdit ? (
        <div className="mt-4 flex justify-between">
          <Button variant="ghost" className="text-destructive" onClick={onDelete}>
            <Trash2 className="mr-1 size-4" /> Delete role
          </Button>
          <Button onClick={() => save.mutate()} disabled={!dirty || save.isPending}>
            {save.isPending ? "Saving…" : "Save changes"}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}

function NewRoleDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const create = useMutation({
    mutationFn: async () => {
      const trimmed = name.trim();
      if (trimmed.length < 2) throw new Error("Enter a role name.");
      const base =
        trimmed
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_+|_+$/g, "")
          .slice(0, 24) || "role";
      const key = /^[a-z]/.test(base) ? base : `r_${base}`;
      const { data, error } = await supabase
        .from("roles")
        .insert({
          key: `${key}_${Math.random().toString(36).slice(2, 6)}`,
          name: trimmed,
          permissions: { dashboard: "v" },
        })
        .select("id")
        .single();
      if (error) throw error;
      return data.id;
    },
    onSuccess: async (id) => {
      await queryClient.invalidateQueries({ queryKey: ROLES_KEY });
      onCreated(id);
      onClose();
    },
    onError: (err) => toast.error(friendlyError(err)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>New role</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="nr-name">Role name</Label>
            <Input
              id="nr-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Quantity Surveyor"
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              Create
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
