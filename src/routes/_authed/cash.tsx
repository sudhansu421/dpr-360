import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Minus,
  Pencil,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app/PageHeader";
import { ProjectRequired } from "@/components/app/ProjectRequired";
import { RequirePerm } from "@/components/app/RequirePerm";
import { MasterPicker } from "@/components/masters/MasterPicker";
import { SearchPicker } from "@/components/app/SearchPicker";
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
import { Card, CardContent } from "@/components/ui/card";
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
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Project } from "@/lib/current-project";
import { downloadCsv } from "@/lib/device";
import { formatDate, monthBounds, monthLabel, monthOf, shiftMonth } from "@/lib/domain/dates";
import { friendlyError } from "@/lib/domain/errors";
import {
  BALANCE_LABEL,
  cashEntrySchema,
  cashRow,
  cashTotals,
  emptyCashEntry,
  PAY_MODE_LABEL,
  PAY_MODES,
  spendable,
  withRunningBalance,
  type CashEntryForm,
} from "@/lib/domain/finance";
import { formatInr } from "@/lib/domain/project";
import {
  invalidateFinance,
  useCashEntries,
  useCashSummary,
  type CashEntryRow,
} from "@/lib/finance-data";
import { useParties } from "@/lib/material-data";
import { headKindFor } from "@/lib/domain/masters";
import { masterOptions, useExpenseHeads } from "@/lib/master-data";
import { useMe, useSession } from "@/lib/session";
import { useBoq, useToday, useWorkers } from "@/lib/site-data";

export const Route = createFileRoute("/_authed/cash")({
  head: () => ({ meta: [{ title: "Cash book · Nirvanta" }] }),
  component: () => (
    <RequirePerm module="cash">
      <ProjectRequired>{(project) => <CashPage project={project} />}</ProjectRequired>
    </RequirePerm>
  ),
});

type ModeFilter = "all" | "cash" | "bank" | "upi" | "cheque";

function CashPage({ project }: { project: Project }) {
  const { can } = useSession();
  const me = useMe();
  const today = useToday();
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(monthOf(today));
  const [mode, setMode] = useState<ModeFilter>("all");
  const { from, to } = monthBounds(month);
  const entries = useCashEntries(project.id, from, to);
  const summary = useCashSummary(project.id, from, to);
  const [editing, setEditing] = useState<CashEntryRow | "in" | "out" | null>(null);
  const [deleting, setDeleting] = useState<CashEntryRow | null>(null);

  const modes = summary.data ?? [];
  const opening =
    mode === "all"
      ? modes.reduce((s, m) => s + m.opening, 0)
      : (modes.find((m) => m.mode === mode)?.opening ?? 0);
  const rows = useMemo(
    () =>
      withRunningBalance(
        (entries.data ?? []).filter((e) => mode === "all" || e.mode === mode),
        opening,
      ),
    [entries.data, mode, opening],
  );
  const totals = cashTotals(rows);
  const closing = opening + totals.totalIn - totals.totalOut;

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error, count } = await supabase
        .from("cash_entries")
        .delete({ count: "exact" })
        .eq("id", id);
      if (error) throw error;
      if (count === 0) throw new Error("not_allowed");
    },
    onSuccess: async () => {
      toast.success("Entry deleted.");
      setDeleting(null);
      await invalidateFinance(queryClient);
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  const exportCsv = () =>
    downloadCsv(`${project.name} cash book ${month}${mode === "all" ? "" : ` ${mode}`}.csv`, [
      ["Date", "Category", "Narration", "Mode", "Ref", "In", "Out", "Balance"],
      ["", "Opening balance", "", "", "", "", "", opening],
      ...rows.map((r) => [
        r.entry_date,
        r.category,
        describe(r),
        PAY_MODE_LABEL[r.mode] ?? r.mode,
        r.ref,
        r.kind === "in" ? r.amount : "",
        r.kind === "out" ? r.amount : "",
        r.balance,
      ]),
      ["", "Closing balance", "", "", "", totals.totalIn, totals.totalOut, closing],
    ]);

  return (
    <>
      <PageHeader
        title="Cash book"
        description={`${project.name} · money in and out of the site, with a running balance.`}
        actions={
          can("cash", "c") ? (
            <div className="flex gap-2 print:hidden">
              <Button variant="outline" onClick={() => setEditing("in")}>
                <Plus className="mr-1 size-4" /> Money in
              </Button>
              <Button onClick={() => setEditing("out")}>
                <Minus className="mr-1 size-4" /> Money out
              </Button>
            </div>
          ) : null
        }
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 print:hidden">
        {PAY_MODES.map((m) => {
          const s = modes.find((x) => x.mode === m.value);
          return (
            <button
              key={m.value}
              type="button"
              onClick={() => setMode(mode === m.value ? "all" : m.value)}
              className={`rounded-lg border bg-card p-4 text-left transition-colors hover:border-primary/50 ${
                mode === m.value ? "border-primary ring-1 ring-primary" : ""
              }`}
            >
              <div className="text-xs text-muted-foreground">
                {m.value === "cash" ? "Cash in hand" : `${m.label} balance`} · end of{" "}
                {monthLabel(month)}
              </div>
              <div
                className={`text-lg font-semibold tabular-nums ${(s?.closing ?? 0) < 0 ? "text-destructive" : ""}`}
              >
                {formatInr(s?.closing ?? 0)}
              </div>
            </button>
          );
        })}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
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
        <Select value={mode} onValueChange={(v) => setMode(v as ModeFilter)}>
          <SelectTrigger className="h-9 w-36" aria-label="Mode">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All modes</SelectItem>
            {PAY_MODES.map((m) => (
              <SelectItem key={m.value} value={m.value}>
                {m.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex-1" />
        <Button variant="outline" onClick={() => window.print()}>
          <Printer className="mr-1 size-4" /> Print
        </Button>
        <Button variant="outline" onClick={exportCsv} disabled={entries.isPending}>
          <Download className="mr-1 size-4" /> CSV
        </Button>
      </div>

      <div className="mb-3 hidden print:block">
        <div className="text-lg font-semibold">{me.org.name}</div>
        <div className="text-sm">
          Cash book · {project.name} · {monthLabel(month)}
          {mode === "all" ? "" : ` · ${PAY_MODE_LABEL[mode]}`}
        </div>
      </div>

      <Card className="overflow-hidden print:border-0 print:shadow-none">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-24">Date</TableHead>
              <TableHead>Particulars</TableHead>
              <TableHead className="hidden sm:table-cell">Mode</TableHead>
              <TableHead className="text-right">In</TableHead>
              <TableHead className="text-right">Out</TableHead>
              <TableHead className="hidden text-right md:table-cell">Balance</TableHead>
              <TableHead className="w-20 print:hidden" />
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow className="bg-muted/40">
              <TableCell />
              <TableCell className="font-medium">Opening balance</TableCell>
              <TableCell className="hidden sm:table-cell" />
              <TableCell />
              <TableCell />
              <TableCell className="hidden text-right font-medium tabular-nums md:table-cell">
                {formatInr(opening)}
              </TableCell>
              <TableCell className="print:hidden" />
            </TableRow>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                  {entries.isPending ? "Loading…" : "No entries this month."}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap">{formatDate(r.entry_date)}</TableCell>
                  <TableCell>
                    <div className="font-medium">{r.category}</div>
                    {describe(r) ? (
                      <div className="text-xs text-muted-foreground">{describe(r)}</div>
                    ) : null}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {PAY_MODE_LABEL[r.mode] ?? r.mode}
                    {r.ref ? <div className="text-xs text-muted-foreground">{r.ref}</div> : null}
                  </TableCell>
                  <TableCell className="text-right tabular-nums text-green-700">
                    {r.kind === "in" ? formatInr(r.amount) : ""}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.kind === "out" ? formatInr(r.amount) : ""}
                  </TableCell>
                  <TableCell
                    className={`hidden text-right tabular-nums md:table-cell ${r.balance < 0 ? "text-destructive" : ""}`}
                  >
                    {formatInr(r.balance)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right print:hidden">
                    {r.payment_id ? (
                      <span
                        className="text-xs text-muted-foreground"
                        title="Change it from Bills & Payments"
                      >
                        {r.payments?.no ?? "Payment"}
                      </span>
                    ) : (
                      <>
                        {can("cash", "e") ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Edit entry"
                            onClick={() => setEditing(r)}
                          >
                            <Pencil className="size-4" />
                          </Button>
                        ) : null}
                        {can("cash", "d") ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Delete entry"
                            onClick={() => setDeleting(r)}
                          >
                            <Trash2 className="size-4 text-destructive" />
                          </Button>
                        ) : null}
                      </>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell />
              <TableCell className="font-medium">Closing balance</TableCell>
              <TableCell className="hidden sm:table-cell" />
              <TableCell className="text-right tabular-nums">{formatInr(totals.totalIn)}</TableCell>
              <TableCell className="text-right tabular-nums">
                {formatInr(totals.totalOut)}
              </TableCell>
              <TableCell
                className={`hidden text-right font-semibold tabular-nums md:table-cell ${closing < 0 ? "text-destructive" : ""}`}
              >
                {formatInr(closing)}
              </TableCell>
              <TableCell className="print:hidden" />
            </TableRow>
          </TableFooter>
        </Table>
      </Card>
      <p className="mt-3 text-xs text-muted-foreground print:hidden">
        Approved party payments marked "post to cash book" appear here on their own. Change them
        from Bills &amp; Payments.
      </p>

      {editing ? (
        <CashEntryDialog
          project={project}
          entry={typeof editing === "string" ? null : editing}
          kind={typeof editing === "string" ? editing : editing.kind === "in" ? "in" : "out"}
          defaultMode={mode === "all" ? "cash" : mode}
          onClose={() => setEditing(null)}
        />
      ) : null}

      <AlertDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this entry?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting
                ? `${deleting.category}, ${formatInr(deleting.amount)} on ${formatDate(deleting.entry_date)}. The balance changes from that day on.`
                : null}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleting && remove.mutate(deleting.id)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function describe(r: CashEntryRow): string {
  return [
    r.workers?.name,
    r.parties?.name,
    r.cost_codes ? `${r.cost_codes.code} ${r.cost_codes.name}` : null,
    r.narration,
  ]
    .filter(Boolean)
    .join(" · ");
}

const NONE = "__none";

function CashEntryDialog({
  project,
  entry,
  kind,
  defaultMode,
  onClose,
}: {
  project: Project;
  entry: CashEntryRow | null;
  kind: "in" | "out";
  defaultMode: "cash" | "bank" | "upi" | "cheque";
  onClose: () => void;
}) {
  const today = useToday();
  const queryClient = useQueryClient();
  const workers = useWorkers(project.id, { includeInactive: Boolean(entry?.worker_id) });
  const parties = useParties({ includeInactive: true });
  const boq = useBoq(project.id);
  const [form, setForm] = useState<CashEntryForm>(() =>
    entry
      ? {
          entry_date: entry.entry_date,
          kind,
          amount: String(entry.amount),
          mode: entry.mode as CashEntryForm["mode"],
          head_id: entry.head_id ?? "",
          ref: entry.ref ?? "",
          narration: entry.narration ?? "",
          cost_code_id: entry.cost_code_id ?? "",
          worker_id: entry.worker_id ?? "",
          party_id: entry.party_id ?? "",
        }
      : { ...emptyCashEntry(today, kind), mode: defaultMode },
  );
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof CashEntryForm>(k: K, v: CashEntryForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const heads = useExpenseHeads({ includeInactive: true });
  const headKind = headKindFor(form.kind);
  const headName = heads.data?.find((h) => h.id === form.head_id)?.name ?? "";
  const forLabour = form.kind === "out" && /labour/i.test(headName);

  // Balance of the picked mode as of today, for money out
  const balances = useCashSummary(project.id, today, today);
  const closing = balances.data?.find((m) => m.mode === form.mode)?.closing;
  const available =
    form.kind === "out" && closing !== undefined
      ? spendable(closing, form.mode, entry ? { ...entry, kind } : null)
      : undefined;
  const amountNum = Number(form.amount);
  const short = available !== undefined && amountNum > 0 && amountNum > available;

  const save = useMutation({
    mutationFn: async () => {
      const parsed = cashEntrySchema(today).safeParse(form);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the form.");
      if (short)
        throw new Error(
          `Not enough ${BALANCE_LABEL[form.mode]}. Only ${formatInr(Math.max(available ?? 0, 0))} is available. Add the money in first, or lower the amount.`,
        );
      const values = cashRow(form);
      if (entry) {
        const { error: e, count } = await supabase
          .from("cash_entries")
          .update(values, { count: "exact" })
          .eq("id", entry.id);
        if (e) throw e;
        if (count === 0) throw new Error("not_allowed");
      } else {
        const { error: e } = await supabase
          .from("cash_entries")
          // the database replaces category with the head's name on save
          .insert({ ...values, project_id: project.id, category: headName });
        if (e) throw e;
      }
    },
    onSuccess: async () => {
      toast.success(entry ? "Entry updated." : "Entry added.");
      await invalidateFinance(queryClient);
      onClose();
    },
    onError: (err) => setError(friendlyError(err)),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {entry ? "Edit entry" : form.kind === "in" ? "Money in" : "Money out"}
          </DialogTitle>
          <DialogDescription>
            {form.kind === "in"
              ? "Cash or bank money received at site."
              : "Money spent at site. Link it to a BOQ item to count it against the budget."}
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
            <div className="space-y-1.5">
              <Label htmlFor="ce-amount">Amount (₹) *</Label>
              <Input
                id="ce-amount"
                inputMode="decimal"
                autoFocus
                value={form.amount}
                onChange={(e) => set("amount", e.target.value)}
              />
              {available !== undefined ? (
                <p
                  className={`text-xs ${short || available <= 0 ? "text-destructive" : "text-muted-foreground"}`}
                >
                  Available {BALANCE_LABEL[form.mode]}: {formatInr(available)}
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ce-date">Date</Label>
              <Input
                id="ce-date"
                type="date"
                max={today}
                value={form.entry_date}
                onChange={(e) => set("entry_date", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ce-head">
                {form.kind === "in" ? "Income head *" : "Expense head *"}
              </Label>
              <MasterPicker
                id="ce-head"
                kind="head"
                headKind={headKind}
                value={form.head_id}
                placeholder="Pick a head"
                onChange={(id) => set("head_id", id)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Mode</Label>
              <Select
                value={form.mode}
                onValueChange={(v) => set("mode", v as CashEntryForm["mode"])}
              >
                <SelectTrigger aria-label="Mode">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAY_MODES.map((m) => (
                    <SelectItem key={m.value} value={m.value}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {forLabour ? (
            <div className="space-y-1.5">
              <Label>Worker</Label>
              <SearchPicker
                options={(workers.data ?? []).map((w) => ({
                  id: w.id,
                  label: w.name,
                  keywords: w.trade,
                  hint: w.trade,
                }))}
                value={form.worker_id}
                placeholder="Optional: who got the money"
                onChange={(id) => set("worker_id", id)}
              />
            </div>
          ) : null}

          {form.kind === "out" ? (
            <>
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
              <div className="space-y-1.5">
                <Label>Paid to (vendor)</Label>
                <MasterPicker
                  kind="vendor"
                  value={form.party_id}
                  extraOptions={[{ id: "", label: "No vendor" }]}
                  placeholder="No vendor"
                  onChange={(id) => set("party_id", id)}
                />
              </div>
            </>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="ce-ref">Voucher / reference</Label>
            <Input
              id="ce-ref"
              maxLength={60}
              placeholder="Voucher no., UTR or cheque no."
              value={form.ref}
              onChange={(e) => set("ref", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ce-narration">Narration</Label>
            <Textarea
              id="ce-narration"
              rows={2}
              maxLength={500}
              value={form.narration}
              onChange={(e) => set("narration", e.target.value)}
            />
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
