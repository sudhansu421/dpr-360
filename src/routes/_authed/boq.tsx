import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Download, FileUp, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app/PageHeader";
import { ProjectRequired } from "@/components/app/ProjectRequired";
import { RequirePerm } from "@/components/app/RequirePerm";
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
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import type { Project } from "@/lib/current-project";
import { downloadCsv } from "@/lib/device";
import {
  boqItemSchema,
  emptyBoqItem,
  mapBoqSheet,
  parseAmount,
  parseCsv,
  planBoqImport,
  type BoqImportResult,
  type BoqItemForm,
  type Cell,
} from "@/lib/domain/boq";
import { formatQty } from "@/lib/domain/dpr";
import { friendlyError } from "@/lib/domain/errors";
import { formatInr } from "@/lib/domain/project";
import { siteKeys, useBoq, type BoqProgressRow } from "@/lib/site-data";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/_authed/boq")({
  head: () => ({ meta: [{ title: "BOQ · Nirvanta" }] }),
  component: () => (
    <RequirePerm module="budget">
      <ProjectRequired>{(project) => <BoqPage project={project} />}</ProjectRequired>
    </RequirePerm>
  ),
});

type Row = BoqProgressRow;

function BoqPage({ project }: { project: Project }) {
  const { can } = useSession();
  const boq = useBoq(project.id);
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [importing, setImporting] = useState(false);
  const [search, setSearch] = useState("");

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const all = boq.data ?? [];
    return q ? all.filter((r) => `${r.code} ${r.name}`.toLowerCase().includes(q)) : all;
  }, [boq.data, search]);

  const totals = useMemo(() => {
    const all = boq.data ?? [];
    const budget = all.reduce((s, r) => s + r.budget, 0);
    const earned = all.reduce(
      (s, r) => s + (r.qty > 0 ? Math.min(r.done_qty / r.qty, 1) * r.budget : 0),
      0,
    );
    return { budget, earned, pct: budget > 0 ? (earned / budget) * 100 : 0 };
  }, [boq.data]);

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error, count } = await supabase
        .from("cost_codes")
        .delete({ count: "exact" })
        .eq("id", id);
      if (error) {
        if (error.code === "23503") throw new Error("in_use");
        throw error;
      }
      if (count === 0) throw new Error("not_allowed");
    },
    onSuccess: async () => {
      toast.success("BOQ item deleted.");
      setDeleting(null);
      await queryClient.invalidateQueries({ queryKey: siteKeys.boq(project.id) });
    },
    onError: (err) =>
      toast.error(
        err instanceof Error && err.message === "in_use"
          ? "This item is used in DPRs, so it can't be deleted. Edit it instead."
          : friendlyError(err),
      ),
  });

  const exportCsv = () =>
    downloadCsv(`${project.name} BOQ.csv`, [
      ["Code", "Description", "Unit", "Qty", "Rate", "Amount", "Done qty", "% done"],
      ...(boq.data ?? []).map((r) => [
        r.code,
        r.name,
        r.unit,
        r.qty,
        r.rate,
        r.budget,
        r.done_qty,
        r.pct_done ?? "",
      ]),
    ]);

  return (
    <>
      <PageHeader
        title="BOQ items"
        description={`${project.name} · the items DPR work is reported against. Progress counts approved DPRs only.`}
        actions={
          <>
            {(boq.data?.length ?? 0) > 0 ? (
              <Button variant="outline" onClick={exportCsv}>
                <Download className="mr-1 size-4" /> Export
              </Button>
            ) : null}
            {can("budget", "c") ? (
              <>
                <Button variant="outline" onClick={() => setImporting(true)}>
                  <FileUp className="mr-1 size-4" /> Import Excel / CSV
                </Button>
                <Button onClick={() => setEditing("new")}>
                  <Plus className="mr-1 size-4" /> Add item
                </Button>
              </>
            ) : null}
          </>
        }
      />

      <div className="mb-4 grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">BOQ value</div>
          <div className="text-xl font-semibold tabular-nums">{formatInr(totals.budget)}</div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">Work done (by value)</div>
          <div className="text-xl font-semibold tabular-nums">
            {formatInr(Math.round(totals.earned))}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs text-muted-foreground">Overall progress</div>
          <div className="flex items-center gap-3">
            <div className="text-xl font-semibold tabular-nums">{totals.pct.toFixed(1)}%</div>
            <Progress value={Math.min(totals.pct, 100)} className="h-2" />
          </div>
        </Card>
      </div>

      <div className="mb-3">
        <Input
          placeholder="Search code or description"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-xs"
        />
      </div>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-20">Code</TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="w-16">Unit</TableHead>
              <TableHead className="text-right">BOQ qty</TableHead>
              <TableHead className="hidden text-right md:table-cell">Rate</TableHead>
              <TableHead className="hidden text-right md:table-cell">Amount</TableHead>
              <TableHead className="text-right">Done</TableHead>
              <TableHead className="w-36">Progress</TableHead>
              <TableHead className="w-20" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {boq.isPending ? (
              <TableRow>
                <TableCell colSpan={9} className="py-10 text-center text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="py-10 text-center text-muted-foreground">
                  {search
                    ? "No items match."
                    : "No BOQ items yet. Import your BOQ from Excel, or add items one by one."}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r) => (
                <TableRow key={r.cost_code_id}>
                  <TableCell className="font-mono text-xs">{r.code}</TableCell>
                  <TableCell className="max-w-md">
                    <div className="line-clamp-2">{r.name}</div>
                  </TableCell>
                  <TableCell>{r.unit}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatQty(r.qty)}</TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">
                    {formatInr(r.rate)}
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">
                    {formatInr(r.budget)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatQty(r.done_qty)}
                    {r.reported_qty > r.done_qty ? (
                      <div className="text-[11px] text-muted-foreground">
                        +{formatQty(r.reported_qty - r.done_qty)} pending
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    {r.pct_done === null ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Progress
                          value={Math.min(r.pct_done, 100)}
                          className={`h-1.5 ${r.pct_done > 100 ? "[&>div]:bg-red-500" : ""}`}
                        />
                        <span
                          className={`w-12 text-right text-xs tabular-nums ${r.pct_done > 100 ? "font-semibold text-red-600" : ""}`}
                          title={
                            r.pct_done > 100 ? "Done quantity exceeds the BOQ quantity" : undefined
                          }
                        >
                          {r.pct_done}%
                        </span>
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    {can("budget", "e") ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${r.code}`}
                        onClick={() => setEditing(r)}
                      >
                        <Pencil className="size-4" />
                      </Button>
                    ) : null}
                    {can("budget", "d") ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Delete ${r.code}`}
                        onClick={() => setDeleting(r)}
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
          {(boq.data?.length ?? 0) > 0 && !search ? (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={5} className="hidden font-medium md:table-cell">
                  {boq.data?.length} items
                </TableCell>
                <TableCell className="hidden text-right font-semibold tabular-nums md:table-cell">
                  {formatInr(totals.budget)}
                </TableCell>
                <TableCell colSpan={3} className="hidden md:table-cell" />
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </Card>

      {editing ? (
        <BoqItemDialog
          projectId={project.id}
          item={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {importing ? (
        <BoqImportDialog
          projectId={project.id}
          existing={(boq.data ?? []).map((r) => ({ id: r.cost_code_id, code: r.code }))}
          onClose={() => setImporting(false)}
        />
      ) : null}

      <AlertDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete item {deleting?.code}?</AlertDialogTitle>
            <AlertDialogDescription>
              Items already used in a DPR can't be deleted. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                if (deleting) remove.mutate(deleting.cost_code_id);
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

function toForm(r: Row): BoqItemForm {
  const computed = Math.round(r.qty * r.rate * 100) / 100;
  return {
    code: r.code,
    name: r.name,
    unit: r.unit,
    qty: String(r.qty),
    rate: String(r.rate),
    budget: Math.abs(r.budget - computed) >= 1 ? String(r.budget) : "",
  };
}

function BoqItemDialog({
  projectId,
  item,
  onClose,
}: {
  projectId: string;
  item: Row | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<BoqItemForm>(item ? toForm(item) : emptyBoqItem);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (key: keyof BoqItemForm, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const qty = parseAmount(form.qty) ?? 0;
  const rate = parseAmount(form.rate) ?? 0;

  const save = useMutation({
    mutationFn: async () => {
      const parsed = boqItemSchema.safeParse(form);
      if (!parsed.success) {
        const next: Record<string, string> = {};
        for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
        setErrors(next);
        throw new Error("invalid");
      }
      setErrors({});
      const values = {
        code: parsed.data.code,
        name: parsed.data.name,
        unit: parsed.data.unit,
        qty: parseAmount(parsed.data.qty) ?? 0,
        rate: parseAmount(parsed.data.rate) ?? 0,
        budget: parseAmount(parsed.data.budget),
      };
      if (item) {
        const { error } = await supabase
          .from("cost_codes")
          .update(values)
          .eq("id", item.cost_code_id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("cost_codes")
          .insert({ ...values, project_id: projectId, sort: Date.now() % 1_000_000_000 });
        if (error) throw error;
      }
    },
    onSuccess: async () => {
      toast.success(item ? "BOQ item updated." : "BOQ item added.");
      await queryClient.invalidateQueries({ queryKey: siteKeys.boq(projectId) });
      onClose();
    },
    onError: (err) => {
      if (err instanceof Error && err.message === "invalid") return;
      if ((err as { code?: string }).code === "23505") {
        setErrors({ code: "This code is already used in this project." });
        return;
      }
      toast.error(friendlyError(err));
    },
  });

  const field = (
    key: keyof BoqItemForm,
    label: string,
    props: React.ComponentProps<typeof Input> = {},
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={`boq-${key}`}>{label}</Label>
      <Input
        id={`boq-${key}`}
        value={form[key]}
        onChange={(e) => set(key, e.target.value)}
        aria-invalid={Boolean(errors[key])}
        {...props}
      />
      {errors[key] ? <p className="text-xs text-destructive">{errors[key]}</p> : null}
    </div>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{item ? `Edit ${item.code}` : "Add BOQ item"}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="sm:col-span-1">{field("code", "Code *", { autoFocus: !item })}</div>
            <div className="sm:col-span-3">{field("name", "Description *")}</div>
            {field("unit", "Unit *", { placeholder: "cum, sqm, nos" })}
            {field("qty", "BOQ qty", { inputMode: "decimal" })}
            {field("rate", "Rate (₹)", { inputMode: "decimal" })}
            {field("budget", "Amount (₹)", {
              inputMode: "decimal",
              placeholder: formatInr(Math.round(qty * rate * 100) / 100),
            })}
          </div>
          <p className="text-xs text-muted-foreground">
            Leave Amount empty to use qty × rate. Fill it for lump-sum items.
          </p>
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

async function readSpreadsheet(file: File): Promise<Cell[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || file.type === "text/csv") return parseCsv(await file.text());
  if (name.endsWith(".xlsx")) {
    const { readSheet } = await import("read-excel-file/universal-single-thread");
    return (await readSheet(await file.arrayBuffer())) as Cell[][];
  }
  throw new Error(
    "Use an .xlsx or .csv file. For an old .xls file, save it as .xlsx in Excel first.",
  );
}

function BoqImportDialog({
  projectId,
  existing,
  onClose,
}: {
  projectId: string;
  existing: { id: string; code: string }[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<BoqImportResult | null>(null);
  const [reading, setReading] = useState(false);
  const plan = useMemo(
    () => (result ? planBoqImport(result.rows, existing) : null),
    [result, existing],
  );

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error("That file is larger than 10 MB.");
      return;
    }
    setReading(true);
    setFileName(file.name);
    try {
      setResult(mapBoqSheet(await readSpreadsheet(file)));
    } catch (err) {
      setResult(null);
      toast.error(err instanceof Error ? err.message : "Could not read that file.");
    } finally {
      setReading(false);
    }
  };

  const run = useMutation({
    mutationFn: async () => {
      if (!plan) return;
      const base = Date.now() % 1_000_000_000;
      const order = new Map(result!.rows.map((r, i) => [r.line, base + i]));
      for (let i = 0; i < plan.inserts.length; i += 200) {
        const chunk = plan.inserts.slice(i, i + 200).map((r) => ({
          project_id: projectId,
          code: r.code,
          name: r.name,
          unit: r.unit,
          qty: r.qty,
          rate: r.rate,
          budget: r.budget,
          sort: order.get(r.line) ?? 0,
        }));
        const { error } = await supabase.from("cost_codes").insert(chunk);
        if (error) throw error;
      }
      for (const r of plan.updates) {
        const { error } = await supabase
          .from("cost_codes")
          .update({ name: r.name, unit: r.unit, qty: r.qty, rate: r.rate, budget: r.budget })
          .eq("id", r.id);
        if (error) throw error;
      }
    },
    onSuccess: async () => {
      toast.success(
        `Imported: ${plan?.inserts.length ?? 0} new, ${plan?.updates.length ?? 0} updated.`,
      );
      await queryClient.invalidateQueries({ queryKey: siteKeys.boq(projectId) });
      onClose();
    },
    onError: async (err) => {
      toast.error(friendlyError(err));
      await queryClient.invalidateQueries({ queryKey: siteKeys.boq(projectId) });
    },
  });

  return (
    <Dialog open onOpenChange={(o) => !o && !run.isPending && onClose()}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Import BOQ from Excel or CSV</DialogTitle>
          <DialogDescription>
            The sheet needs a header row with Description and Unit columns. Code, Qty, Rate and
            Amount columns are read when present. Section headings are skipped. Items whose code
            already exists are updated.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(e) => {
              void onFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={reading}>
            <FileUp className="mr-1 size-4" /> {reading ? "Reading…" : "Choose file"}
          </Button>
          <span className="text-sm text-muted-foreground">{fileName || "No file chosen"}</span>
          <Button
            variant="link"
            className="ml-auto px-0"
            onClick={() =>
              downloadCsv("BOQ template.csv", [
                ["Code", "Description", "Unit", "Qty", "Rate", "Amount"],
                ["A1", "Earthwork in excavation in ordinary soil", "cum", 1200, 180, ""],
                ["A2", "PCC 1:4:8 below foundations", "cum", 85, 4500, ""],
                ["B1", "Mobilisation (lump sum)", "LS", 1, "", 150000],
              ])
            }
          >
            Download template
          </Button>
        </div>

        {result && !result.headerFound ? (
          <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
            No header row found. The first rows of the sheet need columns named Description and
            Unit.
          </p>
        ) : null}

        {result?.headerFound ? (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-4 text-sm">
              <span>
                <b>{plan?.inserts.length ?? 0}</b> new
              </span>
              <span>
                <b>{plan?.updates.length ?? 0}</b> update existing codes
              </span>
              <span className="text-muted-foreground">
                {result.skipped} headings / blank lines skipped
              </span>
              {result.errors.length ? (
                <span className="text-destructive">
                  <b>{result.errors.length}</b> lines with problems
                </span>
              ) : null}
            </div>
            {result.errors.length ? (
              <div className="max-h-32 overflow-y-auto rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs">
                {result.errors.map((e) => (
                  <div key={e.line}>
                    {e.line ? `Line ${e.line}: ` : ""}
                    {e.message}
                  </div>
                ))}
              </div>
            ) : null}
            <div className="max-h-72 overflow-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Line</TableHead>
                    <TableHead>Code</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Unit</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Rate</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.rows.slice(0, 300).map((r) => (
                    <TableRow key={r.line}>
                      <TableCell className="text-xs text-muted-foreground">{r.line}</TableCell>
                      <TableCell className="font-mono text-xs">{r.code}</TableCell>
                      <TableCell className="max-w-xs truncate">{r.name}</TableCell>
                      <TableCell>{r.unit}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatQty(r.qty)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatInr(r.rate)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatInr(r.budget ?? Math.round(r.qty * r.rate * 100) / 100)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={run.isPending}>
            Cancel
          </Button>
          <Button
            onClick={() => run.mutate()}
            disabled={!plan || result!.rows.length === 0 || run.isPending}
          >
            {run.isPending
              ? "Importing…"
              : `Import ${result?.rows.length ?? 0} item${result?.rows.length === 1 ? "" : "s"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
