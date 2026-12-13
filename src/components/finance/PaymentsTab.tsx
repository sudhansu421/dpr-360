import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, Download, Pencil, Plus, Trash2, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { SearchPicker } from "@/components/app/SearchPicker";
import { ToneBadge } from "@/components/app/StatusBadge";
import { SendBackPaymentDialog, useApprovePayment } from "@/components/finance/decide";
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
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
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
  emptyPayment,
  PAY_MODE_LABEL,
  PAY_MODES,
  PAYMENT_STATUS,
  paymentPayload,
  paymentProblem,
  paymentSchema,
  type PaymentForm,
  type PaymentStatus,
} from "@/lib/domain/finance";
import { formatInr } from "@/lib/domain/project";
import { HISTORY_LABEL } from "@/lib/domain/purchase";
import {
  invalidateFinance,
  useBills,
  usePaymentHistory,
  usePayments,
  type PaymentRow,
} from "@/lib/finance-data";
import { useParties } from "@/lib/material-data";
import { masterOptions, useExpenseHeads } from "@/lib/master-data";
import { useMe, useSession } from "@/lib/session";
import { useBoq, useToday } from "@/lib/site-data";

export function PaymentStatusBadge({ status }: { status: string }) {
  const s = PAYMENT_STATUS[status as PaymentStatus] ?? PAYMENT_STATUS.pending;
  return <ToneBadge label={s.label} tone={s.tone} />;
}

/** Same rule as save_payment(): approvers always; others until it is approved. */
export function useCanEditPayment() {
  const { can } = useSession();
  const me = useMe();
  return (p: Pick<PaymentRow, "status" | "created_by">) =>
    can("payments", "a") ||
    (p.status !== "approved" &&
      (can("payments", "e") || (p.created_by === me.profile.id && can("payments", "c"))));
}

export function PaymentsTab({ project }: { project: Project }) {
  const { can } = useSession();
  const payments = usePayments(project.id);
  const canEdit = useCanEditPayment();
  const approve = useApprovePayment();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<PaymentRow | "new" | null>(null);
  const [sendingBack, setSendingBack] = useState<PaymentRow | null>(null);
  const [deleting, setDeleting] = useState<PaymentRow | null>(null);
  const [status, setStatus] = useState<"all" | PaymentStatus>("all");
  const [search, setSearch] = useState("");

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (payments.data ?? []).filter(
      (p) =>
        (status === "all" || p.status === status) &&
        (!q ||
          `${p.no} ${payeeName(p)} ${p.ref ?? ""} ${p.bills?.bill_no ?? ""}`
            .toLowerCase()
            .includes(q)),
    );
  }, [payments.data, status, search]);

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error, count } = await supabase
        .from("payments")
        .delete({ count: "exact" })
        .eq("id", id);
      if (error) throw error;
      if (count === 0) throw new Error("not_allowed");
    },
    onSuccess: async () => {
      toast.success("Payment deleted.");
      setDeleting(null);
      await invalidateFinance(queryClient);
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  const exportCsv = () =>
    downloadCsv(`${project.name} payments.csv`, [
      ["No", "Date", "Party", "Bill", "Amount", "Mode", "Reference", "Status", "Remarks"],
      ...list.map((p) => [
        p.no,
        p.pay_date,
        payeeName(p),
        p.bills?.bill_no,
        p.amount,
        PAY_MODE_LABEL[p.mode] ?? p.mode,
        p.ref,
        PAYMENT_STATUS[p.status as PaymentStatus]?.label ?? p.status,
        p.remarks,
      ]),
    ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="max-w-xs"
          placeholder="Search payee, number or reference"
          aria-label="Search payments"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select value={status} onValueChange={(v) => setStatus(v as typeof status)}>
          <SelectTrigger className="h-9 w-48" aria-label="Status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All payments</SelectItem>
            <SelectItem value="pending">Waiting for approval</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
            <SelectItem value="returned">Sent back</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex-1" />
        <Button variant="outline" onClick={exportCsv} disabled={list.length === 0}>
          <Download className="mr-1 size-4" /> CSV
        </Button>
        {can("payments", "c") ? (
          <Button onClick={() => setEditing("new")}>
            <Plus className="mr-1 size-4" /> Record payment
          </Button>
        ) : null}
      </div>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Payment</TableHead>
              <TableHead>Party</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="hidden md:table-cell">Mode</TableHead>
              <TableHead className="hidden sm:table-cell">Status</TableHead>
              <TableHead className="w-40" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                  {payments.isPending ? "Loading…" : "No payments yet."}
                </TableCell>
              </TableRow>
            ) : (
              list.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="whitespace-nowrap">
                    <span className="font-mono text-xs font-medium">{p.no}</span>{" "}
                    <span className="text-muted-foreground">{formatDate(p.pay_date)}</span>
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">{payeeName(p)}</div>
                    {p.expense_heads ? (
                      <div className="text-xs text-muted-foreground">Expense head</div>
                    ) : null}
                    <div className="text-xs text-muted-foreground">
                      {p.bills ? `Bill ${p.bills.bill_no}` : "On account / advance"}
                    </div>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatInr(p.amount)}</TableCell>
                  <TableCell className="hidden md:table-cell">
                    {PAY_MODE_LABEL[p.mode] ?? p.mode}
                    {p.ref ? <div className="text-xs text-muted-foreground">{p.ref}</div> : null}
                    {p.post_to_cash ? (
                      <div className="text-xs text-muted-foreground">In cash book</div>
                    ) : null}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <PaymentStatusBadge status={p.status} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    {can("payments", "a") && p.status === "pending" ? (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Approve payment"
                        disabled={approve.isPending}
                        onClick={() => approve.mutate(p.id)}
                      >
                        <Check className="size-4 text-green-700" />
                      </Button>
                    ) : null}
                    {can("payments", "a") && p.status !== "returned" ? (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Send payment back"
                        onClick={() => setSendingBack(p)}
                      >
                        <Undo2 className="size-4" />
                      </Button>
                    ) : null}
                    {canEdit(p) ? (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Edit payment"
                        onClick={() => setEditing(p)}
                      >
                        <Pencil className="size-4" />
                      </Button>
                    ) : null}
                    {can("payments", "d") && (p.status !== "approved" || can("payments", "a")) ? (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Delete payment"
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
        <PaymentDialog
          project={project}
          payment={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {sendingBack ? (
        <SendBackPaymentDialog
          id={sendingBack.id}
          label={sendingBack.no}
          onClose={() => setSendingBack(null)}
        />
      ) : null}
      <AlertDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.no}?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting
                ? `${formatInr(deleting.amount)} to ${payeeName(deleting) || "the payee"}. Its cash book entry, if any, is removed too. The number is not reused.`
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

const ON_ACCOUNT = "__none";

/** Record or edit a payment. Pass `bill` to pay a bill straight from the Bills tab. */
export function PaymentDialog({
  project,
  payment,
  bill,
  onClose,
}: {
  project: Project;
  payment: PaymentRow | null;
  bill?: { id: string; party_id: string; payableNow: number } | undefined;
  onClose: () => void;
}) {
  const { can } = useSession();
  const me = useMe();
  const today = useToday();
  const queryClient = useQueryClient();
  const parties = useParties({ includeInactive: true });
  const heads = useExpenseHeads({ includeInactive: true });
  const boq = useBoq(project.id);
  const bills = useBills(project.id, today);
  const history = usePaymentHistory(payment?.id ?? null);
  const [form, setForm] = useState<PaymentForm>(() =>
    payment
      ? {
          payee_type: payment.head_id ? "head" : "vendor",
          party_id: payment.party_id ?? "",
          head_id: payment.head_id ?? "",
          cost_code_id: payment.cost_code_id ?? "",
          bill_id: payment.bill_id ?? "",
          pay_date: payment.pay_date,
          amount: String(payment.amount),
          mode: payment.mode as PaymentForm["mode"],
          ref: payment.ref ?? "",
          remarks: payment.remarks ?? "",
          post_to_cash: payment.post_to_cash,
        }
      : bill
        ? {
            ...emptyPayment(today),
            party_id: bill.party_id,
            bill_id: bill.id,
            amount: bill.payableNow > 0 ? String(bill.payableNow) : "",
          }
        : emptyPayment(today),
  );
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof PaymentForm>(k: K, v: PaymentForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  // bills of this party with something left to pay (plus this payment's own bill)
  const openBills = (bills.data ?? []).filter(
    (b) =>
      b.party_id === form.party_id &&
      (b.status.payableNow > 0 || b.id === payment?.bill_id || b.id === bill?.id),
  );
  const chosen = openBills.find((b) => b.id === form.bill_id);
  // what's free on the chosen bill, counting this payment's old amount back in
  const own =
    payment && payment.bill_id === form.bill_id && payment.status !== "returned"
      ? payment.amount
      : 0;
  const payableNow = chosen ? chosen.status.payableNow + own : null;
  const needsApproval = me.settings.approve_payment && !can("payments", "a");

  const save = useMutation({
    mutationFn: async () => {
      const parsed = paymentSchema(today).safeParse(form);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the form.");
      const problem = paymentProblem(parseAmount(form.amount), payableNow);
      if (problem) throw new Error(problem);
      const { data, error: e } = await supabase.rpc("save_payment", {
        p_pay: paymentPayload(form, project.id, payment?.id),
      });
      if (e) throw e;
      return data as { no: string; status: string };
    },
    onSuccess: async (res) => {
      toast.success(
        res.status === "pending"
          ? `${res.no} saved and sent for approval.`
          : `${res.no} saved${form.post_to_cash ? " and posted to the cash book" : ""}.`,
      );
      await invalidateFinance(queryClient);
      onClose();
    },
    onError: (err) => setError(friendlyError(err)),
  });

  const lastReturn = [...(history.data ?? [])].reverse().find((h) => h.action === "returned");

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{payment ? `Edit ${payment.no}` : "Record payment"}</DialogTitle>
          <DialogDescription>
            {needsApproval
              ? "Payments you record wait for approval before they count as paid."
              : "Money paid to a vendor (against a bill or as an advance) or to an expense head."}
          </DialogDescription>
        </DialogHeader>
        {payment?.status === "returned" && lastReturn?.note ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            Sent back by {lastReturn.by_name ?? "an approver"}: {lastReturn.note}
          </div>
        ) : null}
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            save.mutate();
          }}
        >
          <div className="space-y-1.5">
            <Label>Pay to *</Label>
            <Select
              value={form.payee_type}
              onValueChange={(v) =>
                setForm((f) => ({ ...f, payee_type: v as PaymentForm["payee_type"], bill_id: "" }))
              }
            >
              <SelectTrigger aria-label="Pay to">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="vendor">A vendor (supplier or contractor)</SelectItem>
                <SelectItem value="head">An expense head</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {form.payee_type === "vendor" ? (
            <div className="space-y-1.5">
              <Label>Vendor *</Label>
              <SearchPicker
                options={masterOptions(parties.data, form.party_id)}
                value={form.party_id}
                placeholder="Pick a vendor from Masters"
                empty="Not in Masters. Add the vendor there first."
                onChange={(id) => setForm((f) => ({ ...f, party_id: id, bill_id: "" }))}
              />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Expense head *</Label>
                <SearchPicker
                  options={masterOptions(
                    (heads.data ?? []).filter((h) => h.kind === "expense"),
                    form.head_id,
                  )}
                  value={form.head_id}
                  placeholder="Pick an expense head"
                  empty="Not in Masters. Add the head there first."
                  onChange={(id) => set("head_id", id)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>BOQ item (for budget)</Label>
                <SearchPicker
                  options={[
                    { id: "", label: "None" },
                    ...(boq.data ?? []).map((b) => ({
                      id: b.cost_code_id,
                      label: `${b.code} · ${b.name}`,
                    })),
                  ]}
                  value={form.cost_code_id}
                  placeholder="Optional"
                  onChange={(id) => set("cost_code_id", id)}
                />
              </div>
            </div>
          )}
          {form.payee_type === "vendor" ? (
            <div className="space-y-1.5">
              <Label>Against bill</Label>
              <Select
                value={form.bill_id || ON_ACCOUNT}
                onValueChange={(v) => set("bill_id", v === ON_ACCOUNT ? "" : v)}
                disabled={!form.party_id}
              >
                <SelectTrigger aria-label="Bill">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ON_ACCOUNT}>On account / advance (no bill)</SelectItem>
                  {openBills.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.bill_no} · {formatDate(b.bill_date)} · due {formatInr(b.status.payableNow)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="py-amount">
                Amount (₹) *{payableNow !== null ? ` · ${formatInr(payableNow)} due` : ""}
              </Label>
              <Input
                id="py-amount"
                inputMode="decimal"
                value={form.amount}
                onChange={(e) => set("amount", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="py-date">Date</Label>
              <Input
                id="py-date"
                type="date"
                max={today}
                value={form.pay_date}
                onChange={(e) => set("pay_date", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Mode</Label>
              <Select
                value={form.mode}
                onValueChange={(v) => set("mode", v as PaymentForm["mode"])}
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
            <div className="space-y-1.5">
              <Label htmlFor="py-ref">Reference</Label>
              <Input
                id="py-ref"
                maxLength={60}
                placeholder="UTR, cheque or voucher no."
                value={form.ref}
                onChange={(e) => set("ref", e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="py-remarks">Remarks</Label>
            <Textarea
              id="py-remarks"
              rows={2}
              maxLength={500}
              value={form.remarks}
              onChange={(e) => set("remarks", e.target.value)}
            />
          </div>
          <label className="flex items-start gap-3 rounded-md border p-3 text-sm">
            <Switch
              checked={form.post_to_cash}
              onCheckedChange={(v) => set("post_to_cash", v)}
              aria-label="Post to cash book"
            />
            <span>
              <span className="font-medium">Post to the site cash book</span>
              <span className="block text-xs text-muted-foreground">
                Use this when the money went out of the site's cash or bank account. It is added
                once the payment is approved.
              </span>
            </span>
          </label>
          {history.data && history.data.length > 0 ? (
            <ul className="space-y-1 border-t pt-3 text-xs text-muted-foreground">
              {history.data.map((h) => (
                <li key={h.id}>
                  {HISTORY_LABEL[h.action] ?? h.action} by {h.by_name ?? "someone"},{" "}
                  {new Date(h.at).toLocaleString("en-IN", {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                  {h.note ? `: ${h.note}` : ""}
                </li>
              ))}
            </ul>
          ) : null}
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : needsApproval ? "Send for approval" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Who a payment went to: the vendor or the expense head. */
function payeeName(p: {
  parties?: { name: string } | null;
  expense_heads?: { name: string } | null;
}) {
  return p.parties?.name ?? p.expense_heads?.name ?? "";
}
