import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Download, PackageMinus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { SearchPicker } from "@/components/app/SearchPicker";
import { masterEmpty, useMasterActions } from "@/components/masters/MasterPicker";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import type { Project } from "@/lib/current-project";
import { downloadCsv } from "@/lib/device";
import { parseAmount } from "@/lib/domain/boq";
import { formatDate, monthBounds, monthLabel, monthOf, shiftMonth } from "@/lib/domain/dates";
import { formatQty } from "@/lib/domain/dpr";
import { friendlyError } from "@/lib/domain/errors";
import { issueProblem } from "@/lib/domain/purchase";
import { invalidateMaterial, useIssues, useStock } from "@/lib/material-data";
import { rowsToOptions, useMasterRows } from "@/lib/master-data";
import { useSession } from "@/lib/session";
import { useBoq, useToday } from "@/lib/site-data";

export function IssuesTab({ project }: { project: Project }) {
  const { can } = useSession();
  const today = useToday();
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(monthOf(today));
  const { from, to } = monthBounds(month);
  const issues = useIssues(project.id, from, to);
  const [issuing, setIssuing] = useState(false);
  const list = issues.data ?? [];

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error, count } = await supabase
        .from("material_txns")
        .delete({ count: "exact" })
        .eq("id", id);
      if (error) throw error;
      if (count === 0) throw new Error("not_allowed");
    },
    onSuccess: async () => {
      toast.success("Issue deleted. Stock is back.");
      await invalidateMaterial(queryClient);
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  const exportCsv = () =>
    downloadCsv(`${project.name} issues ${month}.csv`, [
      ["Date", "Material", "Qty", "Unit", "BOQ item", "Used for", "Issued to", "Remarks"],
      ...list.map((t) => [
        t.txn_date,
        t.materials?.name,
        t.qty,
        t.materials?.unit,
        t.cost_codes ? `${t.cost_codes.code} ${t.cost_codes.name}` : "",
        t.used_for,
        t.issued_to,
        t.remarks,
      ]),
    ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Previous month"
          onClick={() => setMonth((m) => shiftMonth(m, -1))}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <span className="w-36 text-center font-medium">{monthLabel(month)}</span>
        <Button
          variant="outline"
          size="icon"
          aria-label="Next month"
          disabled={month >= monthOf(today)}
          onClick={() => setMonth((m) => shiftMonth(m, 1))}
        >
          <ChevronRight className="size-4" />
        </Button>
        <div className="flex-1" />
        <Button variant="outline" onClick={exportCsv} disabled={list.length === 0}>
          <Download className="mr-1 size-4" /> CSV
        </Button>
        {can("material", "c") ? (
          <Button onClick={() => setIssuing(true)}>
            <PackageMinus className="mr-1 size-4" /> Issue material
          </Button>
        ) : null}
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Material</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead className="hidden md:table-cell">BOQ item / use</TableHead>
              <TableHead className="hidden sm:table-cell">Issued to</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                  {issues.isPending ? "Loading…" : "No material issued this month."}
                </TableCell>
              </TableRow>
            ) : (
              list.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="whitespace-nowrap">{formatDate(t.txn_date)}</TableCell>
                  <TableCell className="font-medium">{t.materials?.name}</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">
                    {formatQty(t.qty)} {t.materials?.unit}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {t.cost_codes ? (
                      <span>
                        <span className="font-mono text-xs">{t.cost_codes.code}</span>{" "}
                        {t.cost_codes.name}
                      </span>
                    ) : null}
                    {t.used_for ? (
                      <div className="text-xs text-muted-foreground">{t.used_for}</div>
                    ) : null}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{t.issued_to ?? "—"}</TableCell>
                  <TableCell>
                    {can("material", "d") ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Delete issue"
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(t.id)}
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
      {issuing ? <IssueDialog project={project} onClose={() => setIssuing(false)} /> : null}
    </div>
  );
}

function IssueDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const today = useToday();
  const queryClient = useQueryClient();
  const stock = useStock(project.id);
  const boq = useBoq(project.id);
  const employees = useMasterRows("employee");
  const contractors = useMasterRows("vendor", { vendorType: "contractor" });
  const [form, setForm] = useState({
    txn_date: today,
    material_id: "",
    qty: "",
    cost_code_id: "",
    used_for: "",
    issued_to: "",
    remarks: "",
  });
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  /** "Issued to" is an employee or a contractor vendor, kept as "e:<id>" / "p:<id>". */
  const employeeActions = useMasterActions("employee", {
    named: true,
    current: form.issued_to.startsWith("e:") ? form.issued_to.slice(2) : "",
    onPick: (id) => set("issued_to", `e:${id}`),
  });
  const contractorActions = useMasterActions("vendor", {
    named: true,
    vendorType: "contractor",
    current: form.issued_to.startsWith("p:") ? form.issued_to.slice(2) : "",
    onPick: (id) => set("issued_to", `p:${id}`),
  });
  const issuedToOptions = [
    ...rowsToOptions(employees.rows, form.issued_to.slice(2)).map((o) => ({
      ...o,
      id: `e:${o.id}`,
      hint: o.hint ?? "Employee",
    })),
    ...rowsToOptions(contractors.rows, form.issued_to.slice(2)).map((o) => ({
      ...o,
      id: `p:${o.id}`,
      hint: "Contractor",
    })),
  ];

  const inStock = useMemo(() => (stock.data ?? []).filter((s) => s.balance > 0), [stock.data]);
  const selected = inStock.find((s) => s.material_id === form.material_id);

  const save = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error("Pick a material that is in stock.");
      const problem = issueProblem(parseAmount(form.qty), selected.balance);
      if (problem) throw new Error(problem);
      if (form.txn_date > today) throw new Error("The date can't be in the future.");
      const { error: e } = await supabase.from("material_txns").insert({
        project_id: project.id,
        txn_date: form.txn_date,
        kind: "out",
        material_id: form.material_id,
        qty: parseAmount(form.qty) ?? 0,
        cost_code_id: form.cost_code_id || null,
        used_for: form.used_for.trim() || null,
        issued_to_employee_id: form.issued_to.startsWith("e:") ? form.issued_to.slice(2) : null,
        issued_to_party_id: form.issued_to.startsWith("p:") ? form.issued_to.slice(2) : null,
        remarks: form.remarks.trim() || null,
      });
      if (e) throw e;
    },
    onSuccess: async () => {
      toast.success("Material issued.");
      await invalidateMaterial(queryClient);
      onClose();
    },
    onError: (err) => setError(friendlyError(err)),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Issue material</DialogTitle>
          <DialogDescription>
            Material handed out from the store for work. Link it to a BOQ item to track consumption.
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
          <div className="space-y-1.5">
            <Label>Material *</Label>
            <SearchPicker
              options={inStock.map((s) => ({
                id: s.material_id,
                label: s.name,
                keywords: s.category,
                hint: `${formatQty(s.balance)} ${s.unit}`,
              }))}
              value={form.material_id}
              placeholder="Pick a material in stock"
              empty="Nothing in stock."
              onChange={(id) => set("material_id", id)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="is-qty">
                Quantity *
                {selected ? ` (${formatQty(selected.balance)} ${selected.unit} in stock)` : ""}
              </Label>
              <Input
                id="is-qty"
                inputMode="decimal"
                value={form.qty}
                onChange={(e) => set("qty", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="is-date">Date</Label>
              <Input
                id="is-date"
                type="date"
                max={today}
                value={form.txn_date}
                onChange={(e) => set("txn_date", e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>BOQ item</Label>
            <SearchPicker
              options={(boq.data ?? []).map((b) => ({
                id: b.cost_code_id,
                label: `${b.code} · ${b.name}`,
              }))}
              value={form.cost_code_id}
              placeholder="Optional"
              onChange={(id) => set("cost_code_id", id)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="is-use">Used for</Label>
              <Input
                id="is-use"
                maxLength={200}
                placeholder="Slab casting, 2nd floor"
                value={form.used_for}
                onChange={(e) => set("used_for", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="is-to">Issued to</Label>
              <SearchPicker
                id="is-to"
                options={issuedToOptions}
                value={form.issued_to}
                placeholder="Employee or contractor"
                empty={masterEmpty("employee", employeeActions.canAdd)}
                actions={[...employeeActions.actions, ...contractorActions.actions]}
                onChange={(id) => set("issued_to", id)}
              />
              {employeeActions.dialogs}
              {contractorActions.dialogs}
            </div>
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Issue"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
