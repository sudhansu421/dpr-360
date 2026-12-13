import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { useMemo, useState } from "react";

import { PageHeader } from "@/components/app/PageHeader";
import { ProjectRequired } from "@/components/app/ProjectRequired";
import { RequirePerm } from "@/components/app/RequirePerm";
import { DprStatusBadge } from "@/components/app/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Project } from "@/lib/current-project";
import { formatDate, monthBounds, monthLabel, monthOf, shiftMonth } from "@/lib/domain/dates";
import { useSession } from "@/lib/session";
import { useDprs, useToday } from "@/lib/site-data";

export const Route = createFileRoute("/_authed/dpr/")({
  head: () => ({ meta: [{ title: "Daily progress · Nirvanta" }] }),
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
  const { from, to } = monthBounds(month);
  const dprs = useDprs(project.id, from, to);

  // Only DPRs that have actually been written, newest first.
  const rows = useMemo(
    () => [...(dprs.data ?? [])].sort((a, b) => b.report_date.localeCompare(a.report_date)),
    [dprs.data],
  );
  const hasToday = rows.some((d) => d.report_date === today);
  const counts = {
    approved: (dprs.data ?? []).filter((d) => d.status === "approved").length,
    pending: (dprs.data ?? []).filter((d) => d.status === "pending").length,
    returned: (dprs.data ?? []).filter((d) => d.status === "returned").length,
  };

  return (
    <>
      <PageHeader
        title="Daily progress reports"
        description={project.name}
        actions={
          can("dpr", "c") ? (
            <Button asChild>
              <Link to="/dpr/new">
                <Plus className="mr-1 size-4" /> {hasToday ? "New DPR" : "Today's DPR"}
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
              rows.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="whitespace-nowrap">
                    <span className="font-medium">{formatDate(d.report_date)}</span>{" "}
                    <span className="text-xs text-muted-foreground">
                      {WEEKDAY.format(new Date(`${d.report_date}T00:00:00Z`))}
                    </span>
                  </TableCell>
                  <TableCell>
                    <DprStatusBadge status={d.status} />
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">
                    {d.dpr_items[0]?.count ?? 0}
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">
                    {d.dpr_photos[0]?.count ?? 0}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{d.weather ?? ""}</TableCell>
                  <TableCell className="hidden md:table-cell">{d.prepared_by ?? ""}</TableCell>
                  <TableCell className="text-right">
                    <Button asChild size="sm" variant="ghost">
                      <Link to="/dpr/$dprId" params={{ dprId: d.id }}>
                        Open
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
