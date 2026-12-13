import { createFileRoute, Link } from "@tanstack/react-router";

import { DprForm } from "@/components/dpr/DprForm";
import { PageHeader } from "@/components/app/PageHeader";
import { RequirePerm } from "@/components/app/RequirePerm";
import { useCurrentProject } from "@/lib/current-project";
import { formatDate } from "@/lib/domain/dates";
import { WEATHER, type DprForm as DprFormValues } from "@/lib/domain/dpr";
import { useMe, useSession } from "@/lib/session";
import { useDpr, type DprDetail } from "@/lib/site-data";

export const Route = createFileRoute("/_authed/dpr/$dprId/edit")({
  head: () => ({ meta: [{ title: "Edit DPR · Nirvanta" }] }),
  component: () => (
    <RequirePerm module="dpr">
      <EditDpr />
    </RequirePerm>
  ),
});

function toForm(d: DprDetail): DprFormValues {
  return {
    report_date: d.report_date,
    weather: (WEATHER as readonly string[]).includes(d.weather)
      ? (d.weather as DprFormValues["weather"])
      : "Sunny",
    prepared_by_id: d.prepared_by_id ?? "",
    hindrance: d.hindrance ?? "",
    plan_tomorrow: d.plan_tomorrow ?? "",
    safety: d.safety ?? "",
    visitors: d.visitors ?? "",
    items: d.dpr_items.map((i) => ({
      cost_code_id: i.cost_code_id,
      location: i.location ?? "",
      qty: String(i.qty),
      labour_nos: i.labour_nos === null ? "" : String(i.labour_nos),
      remarks: i.remarks ?? "",
    })),
  };
}

function EditDpr() {
  const { dprId } = Route.useParams();
  const dpr = useDpr(dprId);
  const { projects } = useCurrentProject();
  const me = useMe();
  const { can } = useSession();

  if (dpr.isPending) return <div className="h-40 animate-pulse rounded-lg bg-muted" />;
  const project = projects.find((p) => p.id === dpr.data?.project_id);
  if (!dpr.data || !project) {
    return (
      <p className="text-sm text-muted-foreground">This DPR doesn't exist or you can't see it.</p>
    );
  }
  if (!dpr.data.canEdit) {
    return (
      <p className="text-sm text-muted-foreground">
        This DPR is approved and locked.{" "}
        <Link to="/dpr/$dprId" params={{ dprId }} className="text-primary hover:underline">
          Back to the DPR
        </Link>
      </p>
    );
  }
  return (
    <>
      <PageHeader
        title={`Edit DPR · ${formatDate(dpr.data.report_date)}`}
        description={
          me.settings.approve_dpr && !can("dpr", "a")
            ? `${project.name} · saving sends it for approval again.`
            : project.name
        }
      />
      <DprForm project={project} dprId={dprId} initial={toForm(dpr.data)} />
    </>
  );
}
