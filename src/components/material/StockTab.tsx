import { Download } from "lucide-react";
import { useState } from "react";

import { ToneBadge } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Project } from "@/lib/current-project";
import { downloadCsv } from "@/lib/device";
import { formatDate } from "@/lib/domain/dates";
import { formatQty } from "@/lib/domain/dpr";
import { formatInr } from "@/lib/domain/project";
import { stockFlag } from "@/lib/domain/purchase";
import { useStock } from "@/lib/material-data";
import { useToday } from "@/lib/site-data";

export function StockTab({ project }: { project: Project }) {
  const today = useToday();
  const [upto, setUpto] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);
  const stock = useStock(project.id, upto);
  const rows = (stock.data ?? []).map((r) => ({ ...r, flag: stockFlag(r.balance, r.min_stock) }));
  const list = onlyLow ? rows.filter((r) => r.flag !== "ok") : rows;
  const totalValue = list.reduce((s, r) => s + r.value, 0);
  const lowCount = rows.filter((r) => r.flag !== "ok").length;

  const exportCsv = () =>
    downloadCsv(`${project.name} stock ${upto || today}.csv`, [
      [
        "Material",
        "Category",
        "Unit",
        "Received",
        "Issued",
        "Balance",
        "Avg rate",
        "Value",
        "Reorder level",
      ],
      ...list.map((r) => [
        r.name,
        r.category,
        r.unit,
        r.in_qty,
        r.out_qty,
        r.balance,
        r.avg_rate,
        r.value,
        r.min_stock,
      ]),
    ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="stock-upto">Stock as of</Label>
          <Input
            id="stock-upto"
            type="date"
            className="w-44"
            max={today}
            value={upto || today}
            onChange={(e) => setUpto(e.target.value === today ? "" : e.target.value)}
          />
        </div>
        <Button
          variant={onlyLow ? "default" : "outline"}
          onClick={() => setOnlyLow((v) => !v)}
          aria-pressed={onlyLow}
        >
          Low or out of stock{lowCount ? ` (${lowCount})` : ""}
        </Button>
        <div className="flex-1" />
        <Button variant="outline" onClick={exportCsv} disabled={list.length === 0}>
          <Download className="mr-1 size-4" /> CSV
        </Button>
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Material</TableHead>
              <TableHead className="hidden text-right md:table-cell">Received</TableHead>
              <TableHead className="hidden text-right md:table-cell">Issued</TableHead>
              <TableHead className="text-right">Balance</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Avg rate</TableHead>
              <TableHead className="text-right">Value</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  {stock.isPending
                    ? "Loading…"
                    : onlyLow
                      ? "Nothing is below its reorder level."
                      : "No stock yet. Receive material against a PO or directly to start."}
                </TableCell>
              </TableRow>
            ) : (
              list.map((r) => (
                <TableRow key={r.material_id}>
                  <TableCell>
                    <div className="font-medium">{r.name}</div>
                    <div className="text-xs text-muted-foreground">{r.category}</div>
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">
                    {formatQty(r.in_qty)}
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">
                    {formatQty(r.out_qty)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">
                    {formatQty(r.balance)}{" "}
                    <span className="text-xs text-muted-foreground">{r.unit}</span>
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">
                    {r.avg_rate ? formatInr(r.avg_rate) : "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatInr(r.value)}</TableCell>
                  <TableCell className="text-right">
                    {r.flag === "out" ? (
                      <ToneBadge label="Out of stock" tone="danger" />
                    ) : r.flag === "low" ? (
                      <ToneBadge label={`Below ${formatQty(r.min_stock)}`} tone="warning" />
                    ) : null}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
          {list.length > 0 ? (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={7} className="text-xs font-normal text-muted-foreground">
                  Stock value {upto ? `on ${formatDate(upto)}` : "today"}:{" "}
                  <b>{formatInr(totalValue)}</b> at weighted average receipt rates.
                </TableCell>
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </Card>
    </div>
  );
}
