import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { MasterPicker } from "@/components/masters/MasterPicker";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import { supabase } from "@/integrations/supabase/client";
import { PROJECTS_QUERY_KEY, useCurrentProject, type Project } from "@/lib/current-project";
import { friendlyError } from "@/lib/domain/errors";
import { EMPLOYEE_ROLES, employeeRoleError } from "@/lib/domain/masters";
import {
  emptyProjectForm,
  formatInr,
  PROJECT_STATUSES,
  projectFormSchema,
  type ProjectFormValues,
} from "@/lib/domain/project";
import { useEmployees } from "@/lib/master-data";
import { useSession } from "@/lib/session";

function toForm(p: Project): ProjectFormValues {
  return {
    name: p.name,
    code: p.code ?? "",
    location: p.location ?? "",
    customer_id: p.customer_id ?? "",
    start_date: p.start_date ?? "",
    end_date: p.end_date ?? "",
    contract_value: p.contract_value === null ? "" : String(p.contract_value),
    status: p.status as ProjectFormValues["status"],
    engineer_id: p.engineer_id ?? "",
    pm_id: p.pm_id ?? "",
  };
}

const fmtDate = (d: string | null) => (d ? d.split("-").reverse().join("-") : "—");

/** Projects master. Each project is one site; there is no separate site list. */
export function ProjectsTab() {
  const { can } = useSession();
  const { projects, loading } = useCurrentProject();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Project | "new" | null>(null);
  const [deleting, setDeleting] = useState<Project | null>(null);

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error, count } = await supabase
        .from("projects")
        .delete({ count: "exact" })
        .eq("id", id);
      if (error) throw error;
      if (count === 0) throw new Error("not_allowed");
    },
    onSuccess: async () => {
      toast.success("Project deleted.");
      setDeleting(null);
      await queryClient.invalidateQueries({ queryKey: PROJECTS_QUERY_KEY });
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground">
          Each project is one site. Users see only the projects they're given, unless they have
          access to all.
        </p>
        <div className="flex-1" />
        {can("projects", "c") ? (
          <Button onClick={() => setEditing("new")}>
            <Plus className="mr-1 size-4" /> New project
          </Button>
        ) : null}
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="hidden md:table-cell">Location</TableHead>
              <TableHead className="hidden lg:table-cell">Client</TableHead>
              <TableHead className="hidden lg:table-cell">Start → Target</TableHead>
              <TableHead className="hidden md:table-cell text-right">Contract value</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            ) : projects.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  No projects yet.
                </TableCell>
              </TableRow>
            ) : (
              projects.map((p) => (
                <TableRow key={p.id}>
                  <TableCell>
                    <div className="font-medium">{p.name}</div>
                    {p.code ? <div className="text-xs text-muted-foreground">{p.code}</div> : null}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{p.location || "—"}</TableCell>
                  <TableCell className="hidden lg:table-cell">{p.client || "—"}</TableCell>
                  <TableCell className="hidden lg:table-cell whitespace-nowrap">
                    {fmtDate(p.start_date)} → {fmtDate(p.end_date)}
                  </TableCell>
                  <TableCell className="hidden md:table-cell text-right tabular-nums">
                    {formatInr(p.contract_value)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={p.status === "ongoing" ? "default" : "secondary"}>
                      {PROJECT_STATUSES.find((s) => s.value === p.status)?.label ?? p.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {can("projects", "e") ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${p.name}`}
                        onClick={() => setEditing(p)}
                      >
                        <Pencil className="size-4" />
                      </Button>
                    ) : null}
                    {can("projects", "d") ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${p.name}`}
                        onClick={() => setDeleting(p)}
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>

      {editing ? (
        <ProjectDialog
          project={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <AlertDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the project and everyone's access to it. Later, its DPRs and entries will
              be deleted with it. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                if (deleting) remove.mutate(deleting.id);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

export function ProjectDialog({
  project,
  onClose,
  onCreated,
}: {
  project: Project | null;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const { setCurrent, projects } = useCurrentProject();
  const [form, setForm] = useState<ProjectFormValues>(project ? toForm(project) : emptyProjectForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const employees = useEmployees({ includeInactive: true });

  const set = <K extends keyof ProjectFormValues>(key: K, value: ProjectFormValues[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const save = useMutation({
    mutationFn: async () => {
      const parsed = projectFormSchema.safeParse(form);
      if (!parsed.success) {
        const next: Record<string, string> = {};
        for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
        setErrors(next);
        throw new Error("invalid");
      }
      const saved = project ? toForm(project) : emptyProjectForm;
      const roleErrors: Record<string, string> = {};
      const eng = employeeRoleError(
        employees.data,
        form.engineer_id,
        saved.engineer_id,
        EMPLOYEE_ROLES.siteEngineer,
      );
      if (eng) roleErrors["engineer_id"] = eng;
      const pm = employeeRoleError(
        employees.data,
        form.pm_id,
        saved.pm_id,
        EMPLOYEE_ROLES.projectManager,
      );
      if (pm) roleErrors["pm_id"] = pm;
      if (Object.keys(roleErrors).length > 0) {
        setErrors(roleErrors);
        throw new Error("invalid");
      }
      setErrors({});
      if (project) {
        const { error } = await supabase.from("projects").update(parsed.data).eq("id", project.id);
        if (error) throw error;
        return project.id;
      }
      // The id is made here and the row is not read back: the read policy asks
      // can_access_project(id), which can't see a row that is still being inserted.
      const id = crypto.randomUUID();
      const { error } = await supabase.from("projects").insert({ ...parsed.data, id });
      if (error) throw error;
      return id;
    },
    onSuccess: async (id) => {
      toast.success(project ? "Project updated." : "Project created.");
      await queryClient.invalidateQueries({ queryKey: PROJECTS_QUERY_KEY });
      if (!project && projects.length === 0) setCurrent(id);
      if (!project) onCreated?.(id);
      onClose();
    },
    onError: (err) => {
      if (err instanceof Error && err.message === "invalid") return;
      toast.error(friendlyError(err));
    },
  });

  const field = (
    key: keyof ProjectFormValues,
    label: string,
    props: React.ComponentProps<typeof Input> = {},
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={`pf-${key}`}>{label}</Label>
      <Input
        id={`pf-${key}`}
        value={form[key]}
        onChange={(e) => set(key, e.target.value as never)}
        aria-invalid={Boolean(errors[key])}
        {...props}
      />
      {errors[key] ? <p className="text-xs text-destructive">{errors[key]}</p> : null}
    </div>
  );

  const picker = (
    key: "customer_id" | "engineer_id" | "pm_id",
    label: string,
    kind: "customer" | "employee",
    placeholder: string,
    roles?: readonly string[],
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={`pf-${key}`}>{label}</Label>
      <div className="flex gap-1">
        <MasterPicker
          id={`pf-${key}`}
          kind={kind}
          value={form[key]}
          onChange={(id) => set(key, id)}
          placeholder={placeholder}
          invalid={Boolean(errors[key])}
          {...(roles ? { roles } : {})}
        />
        {form[key] ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => set(key, "")}>
            Clear
          </Button>
        ) : null}
      </div>
      {errors[key] ? <p className="text-xs text-destructive">{errors[key]}</p> : null}
    </div>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{project ? "Edit project" : "New project"}</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              {field("name", "Project / site name *", { autoFocus: true })}
            </div>
            {field("code", "Project code")}
            {picker("customer_id", "Client (from Customers)", "customer", "Pick a customer")}
            <div className="sm:col-span-2">{field("location", "Location / address")}</div>
            {field("start_date", "Start date", { type: "date" })}
            {field("end_date", "Target completion", { type: "date" })}
            {field("contract_value", "Contract value (₹)", { inputMode: "decimal" })}
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select
                value={form.status}
                onValueChange={(v) => set("status", v as ProjectFormValues["status"])}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PROJECT_STATUSES.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {picker(
              "engineer_id",
              "Site engineer (printed on DPR)",
              "employee",
              "Pick a site engineer",
              EMPLOYEE_ROLES.siteEngineer,
            )}
            {picker(
              "pm_id",
              "Project manager (printed on DPR)",
              "employee",
              "Pick a project manager",
              EMPLOYEE_ROLES.projectManager,
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
