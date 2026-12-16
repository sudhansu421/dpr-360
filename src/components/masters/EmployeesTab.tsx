import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { PROJECTS_QUERY_KEY } from "@/lib/current-project";
import { friendlyError } from "@/lib/domain/errors";
import {
  DESIGNATIONS,
  emptyEmployee,
  employeeRow,
  employeeSchema,
  type EmployeeForm,
} from "@/lib/domain/masters";
import { masterKeys, useEmployees, type Employee } from "@/lib/master-data";
import { useSession } from "@/lib/session";

/** Staff: engineers, managers, store keepers. Daily-wage labour is in Labour & Attendance. */
export function EmployeesTab() {
  const { can } = useSession();
  const employees = useEmployees({ includeInactive: true });
  const [editing, setEditing] = useState<Employee | "new" | null>(null);
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const list = (employees.data ?? []).filter(
    (e) =>
      !q ||
      e.name.toLowerCase().includes(q) ||
      (e.code ?? "").toLowerCase().includes(q) ||
      (e.designation ?? "").toLowerCase().includes(q),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          className="max-w-xs"
          placeholder="Search name, code or designation"
          aria-label="Search employees"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <p className="text-sm text-muted-foreground">
          Staff only. Daily-wage workers are added under Labour &amp; Attendance.
        </p>
        <div className="flex-1" />
        {can("masters", "c") ? (
          <Button onClick={() => setEditing("new")}>
            <Plus className="mr-1 size-4" /> Add employee
          </Button>
        ) : null}
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Designation</TableHead>
              <TableHead className="hidden md:table-cell">Phone</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  {employees.isPending
                    ? "Loading…"
                    : q
                      ? "No employee matches."
                      : "No employees yet. Add your engineers, managers and store keepers."}
                </TableCell>
              </TableRow>
            ) : (
              list.map((e) => (
                <TableRow key={e.id} className={e.is_active ? "" : "opacity-60"}>
                  <TableCell>
                    <div className="font-medium">{e.name}</div>
                    {e.code ? <div className="text-xs text-muted-foreground">{e.code}</div> : null}
                  </TableCell>
                  <TableCell>{e.designation ?? "—"}</TableCell>
                  <TableCell className="hidden md:table-cell">{e.phone ?? "—"}</TableCell>
                  <TableCell>
                    <Badge variant={e.is_active ? "default" : "secondary"}>
                      {e.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {can("masters", "e") ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${e.name}`}
                        onClick={() => setEditing(e)}
                      >
                        <Pencil className="size-4" />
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
        <EmployeeDialog
          employee={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}

export function EmployeeDialog({
  employee,
  onClose,
  onCreated,
  defaultDesignation,
}: {
  employee: Employee | null;
  onClose: () => void;
  onCreated?: (id: string) => void;
  /** For a new employee added from a role picker, e.g. "Site Engineer". */
  defaultDesignation?: string;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<EmployeeForm>(
    employee
      ? {
          name: employee.name,
          code: employee.code ?? "",
          designation: employee.designation ?? "",
          phone: employee.phone ?? "",
          email: employee.email ?? "",
        }
      : { ...emptyEmployee, designation: defaultDesignation ?? "" },
  );
  const [active, setActive] = useState(employee?.is_active ?? true);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof EmployeeForm>(k: K, v: EmployeeForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const save = useMutation({
    mutationFn: async () => {
      const parsed = employeeSchema.safeParse(form);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the form.");
      const values = employeeRow(parsed.data);
      if (employee) {
        const { error: e } = await supabase
          .from("employees")
          .update({ ...values, is_active: active })
          .eq("id", employee.id);
        if (e) throw e;
        return employee.id;
      }
      const { data, error: e } = await supabase
        .from("employees")
        .insert(values)
        .select("id")
        .single();
      if (e) throw e;
      return data.id;
    },
    onSuccess: async (id) => {
      toast.success(employee ? `${employee.name} updated.` : "Employee added.");
      await queryClient.invalidateQueries({ queryKey: masterKeys.employees });
      await queryClient.invalidateQueries({ queryKey: PROJECTS_QUERY_KEY });
      if (!employee) onCreated?.(id);
      onClose();
    },
    onError: (err) => setError(friendlyError(err)),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{employee ? `Edit ${employee.name}` : "Add employee"}</DialogTitle>
          <DialogDescription>
            Employees are picked as site engineer, project manager, DPR author and for material
            issues.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            save.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="em-name">Name *</Label>
              <Input
                id="em-name"
                value={form.name}
                autoFocus={!employee}
                maxLength={120}
                onChange={(e) => set("name", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="em-code">Employee code</Label>
              <Input
                id="em-code"
                value={form.code}
                maxLength={30}
                onChange={(e) => set("code", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="em-desig">Designation</Label>
              <Input
                id="em-desig"
                list="em-desigs"
                value={form.designation}
                maxLength={60}
                onChange={(e) => set("designation", e.target.value)}
              />
              <datalist id="em-desigs">
                {DESIGNATIONS.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="em-phone">Phone</Label>
              <Input
                id="em-phone"
                inputMode="tel"
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="em-email">Email</Label>
              <Input
                id="em-email"
                type="email"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
              />
            </div>
            {employee ? (
              <div className="flex items-center gap-2">
                <Switch id="em-active" checked={active} onCheckedChange={setActive} />
                <Label htmlFor="em-active">Active</Label>
              </div>
            ) : null}
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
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
