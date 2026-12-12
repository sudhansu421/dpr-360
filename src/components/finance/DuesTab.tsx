import { Download, Printer } from "lucide-react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Project } from "@/lib/current-project";
import { downloadCsv } from "@/lib/device";
import { formatDate } from "@/lib/domain/dates";
import { partyLedger } from "@/lib/domain/finance";
import { formatInr } from "@/lib/domain/project";
import { PARTY_KIND_LABEL, round2 } from "@/lib/domain/purchase";
import { useBills, useDues, usePayments, type DuesRow } from "@/lib/finance-data";
import { useToday } from "@/lib/site-data";

export function DuesTab({ project }: { project: Project }) {
  const dues = useDues(project.id);
  const [ledgerFor, setLedgerFor] = useState<DuesRow | null>(null);
  const list = useMemo(() => dues.data ?? [], [dues.data]);
  const totals = useMemo(
    () =>
      list.reduce(
        (t, d) => ({
          payable: round2(t.payable + d.payable),
          paid: round2(t.paid + d.paid),
          outstanding: round2(t.outstanding + d.outstanding),
          overdue: round2(t.overdue + d.overdue),
          pending: round2(t.pending + d.pending),
        }),
        { payable: 0, paid: 0, outstanding: 0, overdue: 0, pending: 0 },
      ),
    [list],
  );

  const exportCsv = () =>
    downloadCsv(`${project.name} party dues.csv`, [
      [
        "Party",
        "Type",
        "Bills",
        "Billed",
        "Deductions",
        "Payable",
        "Paid",
        "Waiting approval",
        "Outstanding",
        "Overdue",
      ],
      ...list.map((d) => [
        d.name,
        PARTY_KIND_LABEL[d.kind] ?? d.kind,
        d.bills_count,
        d.billed,
        d.deductions,
        d.payable,
        d.paid,
        d.pending,
        d.outstanding,
        d.overdue,
      ]),
    ]);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <Tile label="Outstanding to parties" value={formatInr(totals.outstanding)} />
        <Tile
          label="Overdue"
          value={formatInr(totals.overdue)}
          tone={totals.overdue > 0 ? "text-destructive" : ""}
        />
        <Tile label="Payments waiting for approval" value={formatInr(totals.pending)} />
      </div>
      <div className="flex justify-end">
        <Button variant="outline" onClick={exportCsv} disabled={list.length === 0}>
          <Download className="mr-1 size-4" /> CSV
        </Button>
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Party</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Payable</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Paid</TableHead>
              <TableHead className="text-right">Outstanding</TableHead>
              <TableHead className="hidden text-right md:table-cell">Overdue</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                  {dues.isPending ? "Loading…" : "No bills or payments on this project yet."}
                </TableCell>
              </TableRow>
            ) : (
              list.map((d) => (
                <TableRow key={d.party_id}>
                  <TableCell>
                    <div className="font-medium">{d.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {PARTY_KIND_LABEL[d.kind] ?? d.kind} · {d.bills_count}{" "}
                      {d.bills_count === 1 ? "bill" : "bills"}
                      {d.pending > 0 ? ` · ${formatInr(d.pending)} waiting approval` : ""}
                    </div>
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">
                    {formatInr(d.payable)}
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">
                    {formatInr(d.paid)}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {d.outstanding < 0 ? (
                      <span className="text-sky-700" title="Paid more than billed">
                        Advance {formatInr(-d.outstanding)}
                      </span>
                    ) : (
                      formatInr(d.outstanding)
                    )}
                  </TableCell>
                  <TableCell
                    className={`hidden text-right tabular-nums md:table-cell ${d.overdue > 0 ? "text-destructive" : "text-muted-foreground"}`}
                  >
                    {d.overdue > 0 ? formatInr(d.overdue) : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" onClick={() => setLedgerFor(d)}>
                      Ledger
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>
      <p className="text-xs text-muted-foreground">
        Outstanding is payable (bills less deductions) minus approved payments. Overdue is the
        unpaid part of bills past their due date; advances not tied to a bill aren't set against it.
      </p>
      {ledgerFor ? (
        <LedgerDialog project={project} party={ledgerFor} onClose={() => setLedgerFor(null)} />
      ) : null}
    </div>
  );
}

function Tile({ label, value, tone = "" }: { label: string; value: string; tone?: string }) {
  return (
    <Card>
      <CardContent className="space-y-1 p-5">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className={`text-xl font-semibold tabular-nums ${tone}`}>{value}</div>
      </CardContent>
    </Card>
  );
}

function LedgerDialog({
  project,
  party,
  onClose,
}: {
  project: Project;
  party: DuesRow;
  onClose: () => void;
}) {
  const today = useToday();
  const bills = useBills(project.id, today);
  const payments = usePayments(project.id);
  const lines = useMemo(
    () =>
      partyLedger(
        (bills.data ?? []).filter((b) => b.party_id === party.party_id),
        (payments.data ?? []).filter((p) => p.party_id === party.party_id),
      ),
    [bills.data, payments.data, party.party_id],
  );

  const exportCsv = () =>
    downloadCsv(`${party.name} ledger ${project.name}.csv`, [
      ["Date", "Type", "Ref", "Detail", "Bill (payable)", "Paid", "Balance"],
      ...lines.map((l) => [
        l.date,
        l.kind === "bill" ? "Bill" : "Payment",
        l.ref,
        l.detail,
        l.credit || "",
        l.debit || "",
        l.balance,
      ]),
    ]);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl print:max-h-none print:shadow-none">
        <DialogHeader>
          <DialogTitle>{party.name}: ledger</DialogTitle>
          <DialogDescription>
            {project.name} · bills (after deductions) and approved payments.
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end gap-2 print:hidden">
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="mr-1 size-4" /> Print
          </Button>
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={lines.length === 0}>
            <Download className="mr-1 size-4" /> CSV
          </Button>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Particulars</TableHead>
              <TableHead className="text-right">Bill</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="text-right">Balance</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-6 text-center text-muted-foreground">
                  {bills.isPending || payments.isPending ? "Loading…" : "Nothing yet."}
                </TableCell>
              </TableRow>
            ) : (
              lines.map((l, i) => (
                <TableRow key={`${l.kind}-${l.ref}-${i}`}>
                  <TableCell className="whitespace-nowrap">{formatDate(l.date)}</TableCell>
                  <TableCell>
                    <span className="font-medium">
                      {l.kind === "bill" ? `Bill ${l.ref}` : l.ref}
                    </span>
                    {l.detail ? (
                      <div className="text-xs text-muted-foreground">{l.detail}</div>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {l.credit ? formatInr(l.credit) : ""}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {l.debit ? formatInr(l.debit) : ""}
                  </TableCell>
                  <TableCell className="text-right font-medium tabular-nums">
                    {formatInr(l.balance)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </DialogContent>
    </Dialog>
  );
}
