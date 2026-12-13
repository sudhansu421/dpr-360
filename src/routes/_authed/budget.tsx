import { createFileRoute, Link } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { useMemo, useState } from "react";

import { PageHeader } from "@/components/app/PageHeader";
import { ProjectRequired } from "@/components/app/ProjectRequired";
import { RequirePerm } from "@/components/app/RequirePerm";
import { ToneBadge } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import type { Project } from "@/lib/current-project";
import { downloadCsv } from "@/lib/device";
import { budgetFlag, budgetTotals, usedPct, type BudgetFlag } from "@/lib/domain/finance";
import { formatInr } from "@/lib/domain/project";
import type { Tone } from "@/lib/domain/purchase";
import { useBudget } from "@/lib/finance-data";

export const Route = createFileRoute("/_authed/budget")({
  head: () => ({ meta: [{ title: "Budget · Nirvanta" }] }),
  component: () => (
    <RequirePerm module="budget">
      <ProjectRequired>{(project) => <BudgetPage project={project} />}</ProjectRequired>
    </RequirePerm>
  ),
});

const FLAG: Record<BudgetFlag, { label: string; tone: Tone } | null> = {
  ok: null,
  warn: { label: "Near budget", tone: "warning" },
  over: { label: "Over budget", tone: "danger" },
};

function BudgetPage({ project }: { project: Project }) {
  const budget = useBudget(project.id);
  const [search, setSearch] = useState("");
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const all = useMemo(() => budget.data ?? [], [budget.data]);
  const totals = useMemo(() => budgetTotals(all), [all]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return all.filter(
      (r) =>
        (!q || `${r.code ?? ""} ${r.name}`.toLowerCase().includes(q)) &&
        (!onlyFlagged || budgetFlag(r) !== "ok"),
    );
  }, [all, search, onlyFlagged]);

  const exportCsv = () =>
    downloadCsv(`${project.name} budget.csv`, [
      [
        "Code",
        "BOQ item",
        "Budget",
        "Committed (open POs)",
        "Billed",
        "Cash spent",
        "Actual",
        "Balance",
        "% used",
      ],
      ...all.map((r) => [
        r.code ?? "",
        r.name,
        r.budget,
        r.committed,
        r.billed,
        r.cash,
        r.actual,
        r.balance,
        usedPct(r) ?? "",
      ]),
      [
        "",
        "Total",
        totals.budget,
        totals.committed,
        totals.billed,
        totals.cash,
        totals.actual,
        totals.balance,
        usedPct(totals) ?? "",
      ],
    ]);

  const pct = usedPct(totals);

  return (
    <>
      <PageHeader
        title="Budget"
        description={`${project.name} · BOQ budget against open orders and money spent.`}
        actions={
          <Button variant="outline" onClick={exportCsv} disabled={all.length === 0}>
            <Download className="mr-1 size-4" /> CSV
          </Button>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Budget (BOQ value)" value={formatInr(totals.budget)} />
        <Tile
          label="Committed"
          value={formatInr(totals.committed)}
          hint="Approved, open POs not billed yet"
        />
        <Tile
          label="Actual spent"
          value={formatInr(totals.actual)}
          hint={`Bills ${formatInr(totals.billed)} · cash ${formatInr(totals.cash)}`}
        />
        <Card>
          <CardContent className="space-y-2 p-5">
            <div className="text-xs text-muted-foreground">Balance</div>
            <div
              className={`text-xl font-semibold tabular-nums ${totals.balance < 0 ? "text-destructive" : ""}`}
            >
              {formatInr(totals.balance)}
            </div>
            {pct !== null ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Progress value={Math.min(pct, 100)} className="h-1.5" />
                <span className="tabular-nums">{pct}% used</span>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Input
          className="max-w-xs"
          placeholder="Search code or item"
          aria-label="Search BOQ items"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4"
            checked={onlyFlagged}
            onChange={(e) => setOnlyFlagged(e.target.checked)}
          />
          Only items near or over budget
        </label>
      </div>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>BOQ item</TableHead>
              <TableHead className="text-right">Budget</TableHead>
              <TableHead className="hidden text-right md:table-cell">Committed</TableHead>
              <TableHead className="hidden text-right lg:table-cell">Billed</TableHead>
              <TableHead className="hidden text-right lg:table-cell">Cash</TableHead>
              <TableHead className="text-right">Actual</TableHead>
              <TableHead className="text-right">Balance</TableHead>
              <TableHead className="hidden w-40 sm:table-cell">Used</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                  {budget.isPending ? (
                    "Loading…"
                  ) : all.length === 0 ? (
                    <>
                      No BOQ items yet.{" "}
                      <Link to="/boq" className="text-primary hover:underline">
                        Add or import the BOQ
                      </Link>{" "}
                      to set the budget.
                    </>
                  ) : (
                    "No item matches."
                  )}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r) => {
                const flag = FLAG[budgetFlag(r)];
                const p = usedPct(r);
                return (
                  <TableRow key={r.cost_code_id ?? "untagged"}>
                    <TableCell>
                      {r.code ? <span className="mr-1 font-mono text-xs">{r.code}</span> : null}
                      <span className={r.cost_code_id ? "" : "italic text-muted-foreground"}>
                        {r.name}
                      </span>
                      {flag ? (
                        <ToneBadge label={flag.label} tone={flag.tone} className="ml-2" />
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatInr(r.budget)}</TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">
                      {formatInr(r.committed)}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums lg:table-cell">
                      {formatInr(r.billed)}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums lg:table-cell">
                      {formatInr(r.cash)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatInr(r.actual)}</TableCell>
                    <TableCell
                      className={`text-right tabular-nums ${r.balance < 0 ? "text-destructive" : ""}`}
                    >
                      {formatInr(r.balance)}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {p !== null ? (
                        <div className="flex items-center gap-2">
                          <Progress value={Math.min(p, 100)} className="h-1.5" />
                          <span className="w-12 text-right text-xs tabular-nums">{p}%</span>
                        </div>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
          {all.length > 0 ? (
            <TableFooter>
              <TableRow>
                <TableCell className="font-medium">Total</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatInr(totals.budget)}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums md:table-cell">
                  {formatInr(totals.committed)}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums lg:table-cell">
                  {formatInr(totals.billed)}
                </TableCell>
                <TableCell className="hidden text-right tabular-nums lg:table-cell">
                  {formatInr(totals.cash)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatInr(totals.actual)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatInr(totals.balance)}
                </TableCell>
                <TableCell className="hidden sm:table-cell" />
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </Card>
      <p className="mt-3 text-xs text-muted-foreground">
        Committed is the value of approved, open purchase orders that hasn't been billed yet. Actual
        is bills plus cash spent. Payments to parties settle bills, so they aren't counted again.
        Tag POs, bills and cash entries with a BOQ item to see them here.
      </p>
    </>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card>
      <CardContent className="space-y-1 p-5">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="text-xl font-semibold tabular-nums">{value}</div>
        {hint ? <div className="text-xs text-muted-foreground">{hint}</div> : null}
      </CardContent>
    </Card>
  );
}
