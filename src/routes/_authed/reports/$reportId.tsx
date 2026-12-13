import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Download, Printer } from "lucide-react";
import { useMemo } from "react";

import { Letterhead } from "@/components/app/Letterhead";
import { ProjectRequired } from "@/components/app/ProjectRequired";
import { RequirePerm } from "@/components/app/RequirePerm";
import { ReportSummary, ReportTableView } from "@/components/reports/ReportTableView";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Project } from "@/lib/current-project";
import { downloadCsv } from "@/lib/device";
import { formatDate } from "@/lib/domain/dates";
import { friendlyError } from "@/lib/domain/errors";
import {
  isReportId,
  normalizePeriod,
  periodPresets,
  reportDef,
  reportFileName,
  reportsFor,
  tableToCsv,
  type ReportDef,
} from "@/lib/domain/reports";
import { useReport } from "@/lib/report-data";
import { useMe, useSession } from "@/lib/session";

interface Search {
  from?: string;
  to?: string;
}

export const Route = createFileRoute("/_authed/reports/$reportId")({
  head: ({ params }) => ({
    meta: [
      {
        title: `${isReportId(params.reportId) ? reportDef(params.reportId).title : "Report"} · Nirvanta`,
      },
    ],
  }),
  validateSearch: (search: Record<string, unknown>): Search => {
    const from = search["from"];
    const to = search["to"];
    return {
      ...(typeof from === "string" && from ? { from } : {}),
      ...(typeof to === "string" && to ? { to } : {}),
    };
  },
  component: ReportRoute,
});

function ReportRoute() {
  const { reportId } = Route.useParams();
  const { can } = useSession();
  const def = isReportId(reportId) ? reportsFor(can).find((r) => r.id === reportId) : undefined;
  return (
    <RequirePerm module="reports">
      {!def ? (
        <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
          This report doesn't exist or your role can't open it.{" "}
          <Link to="/reports" className="text-primary hover:underline">
            Back to reports
          </Link>
        </div>
      ) : def.scope === "org" ? (
        <ReportPage def={def} project={null} />
      ) : (
        <ProjectRequired>{(project) => <ReportPage def={def} project={project} />}</ProjectRequired>
      )}
    </RequirePerm>
  );
}

function ReportPage({ def, project }: { def: ReportDef; project: Project | null }) {
  const me = useMe();
  const { can } = useSession();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/reports/$reportId" });
  const today = me.today ?? new Date().toISOString().slice(0, 10);
  const { from, to } =
    def.period === "asof"
      ? { from: today, to: today }
      : normalizePeriod(search.from, search.to, today);

  const rules = useMemo(
    () => ({
      full_day_hours: Number(me.settings.full_day_hours),
      half_day_hours: Number(me.settings.half_day_hours),
      ot_rate: Number(me.settings.ot_rate),
    }),
    [me.settings.full_day_hours, me.settings.half_day_hours, me.settings.ot_rate],
  );
  const report = useReport(def.id, {
    projectId: project?.id ?? null,
    from,
    to,
    today,
    rules,
    canCash: can("cash"),
  });

  const setPeriod = (f: string, t: string) =>
    void navigate({ search: { from: f, to: t }, replace: true });

  const scopeLabel = project ? project.name : me.org.name;
  const periodLabel =
    def.period === "asof"
      ? `As of ${formatDate(today)}`
      : from === to
        ? formatDate(from)
        : `${formatDate(from)} to ${formatDate(to)}`;

  const exportCsv = () => {
    if (!report.data) return;
    downloadCsv(
      reportFileName(
        def.title,
        scopeLabel,
        def.period === "range" ? from : undefined,
        def.period === "range" ? to : undefined,
      ),
      tableToCsv(report.data, [
        me.org.name,
        def.title,
        project ? `Project: ${project.name}` : "All sites",
        periodLabel,
      ]),
    );
  };

  return (
    <>
      {def.landscape ? (
        <style>{"@page { size: A4 landscape; margin: 10mm; }"}</style>
      ) : (
        <style>{"@page { size: A4; margin: 12mm; }"}</style>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <Button variant="ghost" size="sm" asChild>
          <Link to="/reports">
            <ArrowLeft className="mr-1 size-4" /> Reports
          </Link>
        </Button>
        <div className="flex-1" />
        <Button variant="outline" onClick={() => window.print()} disabled={!report.data}>
          <Printer className="mr-1 size-4" /> Print / PDF
        </Button>
        <Button variant="outline" onClick={exportCsv} disabled={!report.data}>
          <Download className="mr-1 size-4" /> CSV
        </Button>
      </div>

      <div className="mb-4 space-y-1 print:hidden">
        <h1 className="text-2xl font-semibold tracking-tight">{def.title}</h1>
        <p className="text-sm text-muted-foreground">
          {project ? project.name : "All your sites"} · {def.description}
        </p>
      </div>

      {def.period === "range" ? (
        <div className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border bg-card p-3 print:hidden">
          <div className="space-y-1">
            <Label htmlFor="rep-from">From</Label>
            <Input
              id="rep-from"
              type="date"
              className="h-9 w-40"
              value={from}
              max={to}
              onChange={(e) => e.target.value && setPeriod(e.target.value, to)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rep-to">To</Label>
            <Input
              id="rep-to"
              type="date"
              className="h-9 w-40"
              value={to}
              min={from}
              max={today}
              onChange={(e) => e.target.value && setPeriod(from, e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {periodPresets(today).map((p) => (
              <Button
                key={p.label}
                size="sm"
                variant={p.from === from && p.to === to ? "default" : "outline"}
                onClick={() => setPeriod(p.from, p.to)}
              >
                {p.label}
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      <article className="space-y-4 print:space-y-3">
        <div className="hidden print:block">
          <Letterhead
            right={
              <>
                <div className="text-base font-semibold uppercase tracking-wide">{def.title}</div>
                <div className="text-xs">{periodLabel}</div>
              </>
            }
          />
          <div className="mt-2 flex justify-between text-xs">
            <span>
              {project
                ? `Project: ${project.name}${project.location ? `, ${project.location}` : ""}`
                : "All sites"}
            </span>
            <span>
              Printed {formatDate(today)} by {me.profile.full_name}
            </span>
          </div>
        </div>

        {report.isPending ? (
          <div className="h-48 animate-pulse rounded-lg bg-muted" />
        ) : report.isError ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {friendlyError(report.error)}
          </div>
        ) : (
          <>
            <ReportSummary table={report.data} />
            <ReportTableView table={report.data} />
            {report.data.notes?.length ? (
              <ul className="space-y-0.5 text-xs text-muted-foreground">
                {report.data.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            ) : null}
            <p className="text-xs text-muted-foreground print:hidden">
              Some columns are hidden on small screens; they are in the printout and the CSV.
            </p>
          </>
        )}
      </article>
    </>
  );
}
