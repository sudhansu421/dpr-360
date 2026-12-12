import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, IndianRupee, Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { SearchPicker } from "@/components/app/SearchPicker";
import { ToneBadge } from "@/components/app/StatusBadge";
import { PaymentDialog } from "@/components/finance/PaymentsTab";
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
import { parseAmount } from "@/lib/domain/boq";
import { formatDate } from "@/lib/domain/dates";
import { friendlyError } from "@/lib/domain/errors";
import {
  BILL_KIND_LABEL,
  BILL_KINDS,
  BILL_STATE,
  billRow,
  billSchema,
  emptyBill,
  type BillForm,
} from "@/lib/domain/finance";
import { formatInr } from "@/lib/domain/project";
import { round2 } from "@/lib/domain/purchase";
import { invalidateFinance, useBills, type BillRow } from "@/lib/finance-data";
import { useParties, usePos } from "@/lib/material-data";
import { useSession } from "@/lib/session";
import { useBoq, useToday } from "@/lib/site-data";

type Filter = "all" | "open" | "overdue" | "paid";

export function BillsTab({ project }: { project: Project }) {
  const { can } = useSession();
  const today = useToday();
  const bills = useBills(project.id, today);
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<BillRow | "new" | null>(null);
  const [paying, setPaying] = useState<BillRow | null>(null);
  const [deleting, setDeleting] = useState<BillRow | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (bills.data ?? []).filter((b) => {
      const s = b.status;
      const okFilter =
        filter === "all" ||
        (filter === "open" && s.balance > 0) ||
        (filter === "overdue" && s.overdue) ||
        (filter === "paid" && s.state === "paid");
      return (
        okFilter &&
        (!q ||
          `${b.bill_no} ${b.parties?.name ?? ""} ${b.description ?? ""}`.toLowerCase().includes(q))
      );
    });
  }, [bills.data, filter, search]);

  const totals = useMemo(
    () =>
      list.reduce(
        (t, b) => ({
          payable: round2(t.payable + b.status.payable),
          paid: round2(t.paid + b.status.paid),
          balance: round2(t.balance + b.status.balance),
        }),
        { payable: 0, paid: 0, balance: 0 },
      ),
    [list],
  );

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error, count } = await supabase.from("bills").delete({ count: "exact" }).eq("id", id);
      if (error) {
        if (error.code === "23503") throw new Error("bill_has_payments");
        throw error;
      }
      if (count === 0) throw new Error("not_allowed");
    },
    onSuccess: async () => {
      toast.success("Bill deleted.");
      setDeleting(null);
      await invalidateFinance(queryClient);
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  const exportCsv = () =>
    downloadCsv(`${project.name} bills.csv`, [
      [
        "Bill no",
        "Type",
        "Date",
        "Due",
        "Party",
        "Gross",
        "GST",
        "Deductions",
        "Payable",
        "Paid",
        "Balance",
        "PO",
        "BOQ item",
        "Description",
      ],
      ...list.map((b) => [
        b.bill_no,
        BILL_KIND_LABEL[b.kind] ?? b.kind,
        b.bill_date,
        b.due_date,
        b.parties?.name,
        b.gross_amount,
        b.gst_amount,
        b.deductions,
        b.status.payable,
        b.status.paid,
        b.status.balance,
        b.purchase_orders?.no,
        b.cost_codes ? `${b.cost_codes.code} ${b.cost_codes.name}` : "",
        b.description,
      ]),
    ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-xs"
          placeholder="Search bill no., party or description"
          aria-label="Search bills"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select value={filter} onValueChange={(v) => setFilter(v as Filter)}>
          <SelectTrigger className="h-9 w-40" aria-label="Show">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All bills</SelectItem>
            <SelectItem value="open">Not fully paid</SelectItem>
            <SelectItem value="overdue">Overdue</SelectItem>
            <SelectItem value="paid">Paid</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex-1" />
        <Button variant="outline" onClick={exportCsv} disabled={list.length === 0}>
          <Download className="mr-1 size-4" /> CSV
        </Button>
        {can("payments", "c") ? (
          <Button onClick={() => setEditing("new")}>
            <Plus className="mr-1 size-4" /> Add bill
          </Button>
        ) : null}
      </div>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Bill</TableHead>
              <TableHead>Party</TableHead>
              <TableHead className="text-right">Payable</TableHead>
              <TableHead className="hidden text-right md:table-cell">Paid</TableHead>
              <TableHead className="text-right">Balance</TableHead>
              <TableHead className="hidden sm:table-cell">Status</TableHead>
              <TableHead className="w-32" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  {bills.isPending ? "Loading…" : "No bills here."}
                </TableCell>
              </TableRow>
            ) : (
              list.map((b) => {
                const s = b.status;
                const badge = s.overdue ? BILL_STATE.overdue : BILL_STATE[s.state];
                return (
                  <TableRow key={b.id}>
                    <TableCell>
                      <div className="font-medium">{b.bill_no}</div>
                      <div className="text-xs text-muted-foreground">
                        {BILL_KIND_LABEL[b.kind]} · {formatDate(b.bill_date)}
                        {b.due_date ? ` · due ${formatDate(b.due_date)}` : ""}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div>{b.parties?.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {[
                          b.purchase_orders?.no,
                          b.cost_codes ? `${b.cost_codes.code} ${b.cost_codes.name}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatInr(s.payable)}
                      {b.deductions > 0 ? (
                        <div className="text-xs text-muted-foreground">
                          of {formatInr(b.gross_amount)}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">
                      {formatInr(s.paid)}
                      {s.pending > 0 ? (
                        <div className="text-xs text-amber-700">
                          +{formatInr(s.pending)} waiting
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatInr(s.balance)}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <ToneBadge label={badge.label} tone={badge.tone} />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      {can("payments", "c") && s.payableNow > 0 ? (
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Pay this bill"
                          title="Pay this bill"
                          onClick={() => setPaying(b)}
                        >
                          <IndianRupee className="size-4 text-primary" />
                        </Button>
                      ) : null}
                      {can("payments", "e") ? (
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Edit bill"
                          onClick={() => setEditing(b)}
                        >
                          <Pencil className="size-4" />
                        </Button>
                      ) : null}
                      {can("payments", "d") && b.payments.length === 0 ? (
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label="Delete bill"
                          onClick={() => setDeleting(b)}
                        >
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
          {list.length > 0 ? (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={2} className="font-medium">
                  Total ({list.length})
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatInr(totals.payable)}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums md:table-cell">
                  {formatInr(totals.paid)}
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums">
                  {formatInr(totals.balance)}
                </TableCell>
                <TableCell colSpan={2} className="hidden sm:table-cell" />
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </Card>

      {editing ? (
        <BillDialog
          project={project}
          bill={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {paying ? (
        <PaymentDialog
          project={project}
          payment={null}
          bill={{ id: paying.id, party_id: paying.party_id, payableNow: paying.status.payableNow }}
          onClose={() => setPaying(null)}
        />
      ) : null}
      <AlertDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete bill {deleting?.bill_no}?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting
                ? `${formatInr(deleting.gross_amount)} from ${deleting.parties?.name ?? "the party"}. Its value comes off the budget's actual spend.`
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
    </div>
  );
}

const NONE = "__none";
const amountText = (n: number) => (n ? String(n) : "");

function BillDialog({
  project,
  bill,
  onClose,
}: {
  project: Project;
  bill: BillRow | null;
  onClose: () => void;
}) {
  const today = useToday();
  const queryClient = useQueryClient();
  const parties = useParties({ includeInactive: Boolean(bill) });
  const pos = usePos(project.id);
  const boq = useBoq(project.id);
  const [form, setForm] = useState<BillForm>(() =>
    bill
      ? {
          party_id: bill.party_id,
          kind: bill.kind as BillForm["kind"],
          bill_no: bill.bill_no,
          bill_date: bill.bill_date,
          due_date: bill.due_date ?? "",
          gross_amount: String(bill.gross_amount),
          gst_amount: amountText(bill.gst_amount),
          deductions: amountText(bill.deductions),
          po_id: bill.po_id ?? "",
          cost_code_id: bill.cost_code_id ?? "",
          description: bill.description ?? "",
        }
      : emptyBill(today),
  );
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof BillForm>(k: K, v: BillForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const partyPos = (pos.data ?? []).filter(
    (p) => p.party_id === form.party_id && p.status === "approved",
  );
  const payable = round2(
    (parseAmount(form.gross_amount) ?? 0) - (parseAmount(form.deductions) ?? 0),
  );

  const save = useMutation({
    mutationFn: async () => {
      const parsed = billSchema(today).safeParse(form);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the form.");
      const values = billRow(form);
      if (bill) {
        const { error: e, count } = await supabase
          .from("bills")
          .update(values, { count: "exact" })
          .eq("id", bill.id);
        if (e) throw e;
        if (count === 0) throw new Error("not_allowed");
      } else {
        const { error: e } = await supabase
          .from("bills")
          .insert({ ...values, project_id: project.id });
        if (e) throw e;
      }
    },
    onSuccess: async () => {
      toast.success(bill ? "Bill updated." : "Bill added.");
      await invalidateFinance(queryClient);
      onClose();
    },
    onError: (err) =>
      setError(
        (err as { code?: string }).code === "23505"
          ? "This party already has a bill with that number on this project."
          : friendlyError(err),
      ),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{bill ? `Edit bill ${bill.bill_no}` : "Add bill"}</DialogTitle>
          <DialogDescription>
            A supplier invoice or a contractor's running-account (RA) bill. Deductions such as TDS
            or retention reduce what is payable.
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
            <Label>Party *</Label>
            <SearchPicker
              options={(parties.data ?? []).map((p) => ({ id: p.id, label: p.name }))}
              value={form.party_id}
              placeholder="Pick a supplier or contractor"
              onChange={(id) => setForm((f) => ({ ...f, party_id: id, po_id: "" }))}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={form.kind} onValueChange={(v) => set("kind", v as BillForm["kind"])}>
                <SelectTrigger aria-label="Bill type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BILL_KINDS.map((k) => (
                    <SelectItem key={k.value} value={k.value}>
                      {k.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bl-no">Bill no. *</Label>
              <Input
                id="bl-no"
                maxLength={60}
                value={form.bill_no}
                onChange={(e) => set("bill_no", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bl-date">Bill date</Label>
              <Input
                id="bl-date"
                type="date"
                max={today}
                value={form.bill_date}
                onChange={(e) => set("bill_date", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bl-gross">Amount incl. GST *</Label>
              <Input
                id="bl-gross"
                inputMode="decimal"
                value={form.gross_amount}
                onChange={(e) => set("gross_amount", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bl-gst">of which GST</Label>
              <Input
                id="bl-gst"
                inputMode="decimal"
                placeholder="0"
                value={form.gst_amount}
                onChange={(e) => set("gst_amount", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bl-ded">Deductions</Label>
              <Input
                id="bl-ded"
                inputMode="decimal"
                placeholder="TDS, retention"
                value={form.deductions}
                onChange={(e) => set("deductions", e.target.value)}
              />
            </div>
          </div>
          <div className="rounded-md bg-muted/50 px-3 py-2 text-sm">
            Payable: <span className="font-semibold tabular-nums">{formatInr(payable)}</span>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="bl-due">Due date</Label>
              <Input
                id="bl-due"
                type="date"
                min={form.bill_date}
                value={form.due_date}
                onChange={(e) => set("due_date", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Purchase order</Label>
              <Select
                value={form.po_id || NONE}
                onValueChange={(v) => {
                  const po = partyPos.find((p) => p.id === v);
                  setForm((f) => ({
                    ...f,
                    po_id: v === NONE ? "" : v,
                    // a PO's BOQ item is the natural tag for its bill
                    cost_code_id: f.cost_code_id || po?.cost_code_id || "",
                  }));
                }}
                disabled={!form.party_id}
              >
                <SelectTrigger aria-label="Purchase order">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>No PO</SelectItem>
                  {partyPos.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.no} · {formatDate(p.po_date)} · {formatInr(p.totals.total)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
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
              placeholder="Optional: counts the bill against this item's budget"
              onChange={(id) => set("cost_code_id", id)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bl-desc">Description</Label>
            <Textarea
              id="bl-desc"
              rows={2}
              maxLength={1000}
              placeholder="RA bill 3: columns and slab, 2nd floor"
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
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
