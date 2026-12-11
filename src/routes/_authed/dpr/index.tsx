import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useMemo, useState } from "react";

import { PageHeader } from "@/components/app/PageHeader";
import { ProjectRequired } from "@/components/app/ProjectRequired";
import { RequirePerm } from "@/components/app/RequirePerm";
import { DprStatusBadge } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Project } from "@/lib/current-project";
import {
  datesBetween,
  formatDate,
  monthBounds,
  monthLabel,
  monthOf,
  shiftMonth,
} from "@/lib/domain/dates";
import { useSession } from "@/lib/session";
import { useDprs, useToday } from "@/lib/site-data";

export const Route = createFileRoute("/_authed/dpr/")({
  head: () => ({ meta: [{ title: "Daily progress · DPR 360" }] }),
  component: () => (
    <RequirePerm module="dpr">
      <ProjectRequired>{(project) => <DprList project={project} />}</ProjectRequired>
    </RequirePerm>
  ),
});

const WEEKDAY = new Intl.DateTimeFormat("en-IN", { weekday: "short", timeZone: "UTC" });

function DprList({ project }: { project: Project }) {
  const { can } = useSession();
  const today = useToday();
  const [month, setMonth] = useState(monthOf(today));
  const [showMissing, setShowMissing] = useState(true);
  const { from, to } = monthBounds(month);
  const dprs = useDprs(project.id, from, to);

  const byDate = useMemo(
    () => new Map((dprs.data ?? []).map((d) => [d.report_date, d])),
    [dprs.data],
  );
  const lastDay = to < today ? to : today;
  const projectStart = project.start_date ?? "0000-00-00";
  const dates = from <= lastDay ? datesBetween(from, lastDay).reverse() : [];
  const rows = dates.filter((d) => byDate.has(d) || (showMissing && d >= projectStart));
  const counts = {
    approved: (dprs.data ?? []).filter((d) => d.status === "approved").length,
    pending: (dprs.data ?? []).filter((d) => d.status === "pending").length,
    returned: (dprs.data ?? []).filter((d) => d.status === "returned").length,
    missing: dates.filter((d) => !byDate.has(d) && d >= projectStart).length,
  };

  return (
    <>
      <PageHeader
        title="Daily progress reports"
        description={project.name}
        actions={
          can("dpr", "c") && !byDate.has(today) ? (
            <Button asChild>
              <Link to="/dpr/new">
                <Plus className="mr-1 size-4" /> Today's DPR
              </Link>
            </Button>
          ) : null
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          onClick={() => setMonth(shiftMonth(month, -1))}
          aria-label="Previous month"
        >
          <ChevronLeft className="size-4" />
        </Button>
        <div className="w-40 text-center font-medium">{monthLabel(month)}</div>
        <Button
          variant="outline"
          size="icon"
          onClick={() => setMonth(shiftMonth(month, 1))}
          disabled={month >= monthOf(today)}
          aria-label="Next month"
        >
          <ChevronRight className="size-4" />
        </Button>
        <div className="ml-4 flex flex-wrap gap-3 text-sm text-muted-foreground">
          <span>{counts.approved} approved</span>
          <span>{counts.pending} waiting</span>
          {counts.returned ? (
            <span className="text-red-600">{counts.returned} sent back</span>
          ) : null}
          <span className={counts.missing ? "text-amber-600" : ""}>
            {counts.missing} days without a DPR
          </span>
        </div>
        <div className="flex-1" />
        <div className="flex items-center gap-2">
          <Switch id="show-missing" checked={showMissing} onCheckedChange={setShowMissing} />
          <Label htmlFor="show-missing" className="text-sm font-normal">
            Show missing days
          </Label>
        </div>
      </div>

      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Work items</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Photos</TableHead>
              <TableHead className="hidden md:table-cell">Weather</TableHead>
              <TableHead className="hidden md:table-cell">Prepared by</TableHead>
              <TableHead className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {dprs.isPending ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  No DPRs this month.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((date) => {
                const d = byDate.get(date);
                return (
                  <TableRow key={date} className={d ? "" : "bg-muted/20"}>
                    <TableCell className="whitespace-nowrap">
                      <span className="font-medium">{formatDate(date)}</span>{" "}
                      <span className="text-xs text-muted-foreground">
                        {WEEKDAY.format(new Date(`${date}T00:00:00Z`))}
                      </span>
                    </TableCell>
                    <TableCell>
                      {d ? (
                        <DprStatusBadge status={d.status} />
                      ) : (
                        <span className="text-xs text-amber-700">No DPR</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">
                      {d ? (d.dpr_items[0]?.count ?? 0) : ""}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">
                      {d ? (d.dpr_photos[0]?.count ?? 0) : ""}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{d?.weather ?? ""}</TableCell>
                    <TableCell className="hidden md:table-cell">{d?.prepared_by ?? ""}</TableCell>
                    <TableCell className="text-right">
                      {d ? (
                        <Button asChild size="sm" variant="ghost">
                          <Link to="/dpr/$dprId" params={{ dprId: d.id }}>
                            Open
                          </Link>
                        </Button>
                      ) : can("dpr", "c") ? (
                        <Button asChild size="sm" variant="outline">
                          <Link to="/dpr/new" search={{ date }}>
                            Write
                          </Link>
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
