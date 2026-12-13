import { createFileRoute, Link } from "@tanstack/react-router";

import { PageHeader } from "@/components/app/PageHeader";
import { RequirePerm } from "@/components/app/RequirePerm";
import { PoForm } from "@/components/purchase/PoForm";
import { useCurrentProject } from "@/lib/current-project";
import { usePo } from "@/lib/material-data";
import { useMe, useSession } from "@/lib/session";

export const Route = createFileRoute("/_authed/purchase/$poId/edit")({
  head: () => ({ meta: [{ title: "Edit PO · Nirvanta" }] }),
  component: () => (
    <RequirePerm module="purchase">
      <EditPo />
    </RequirePerm>
  ),
});

function EditPo() {
  const { poId } = Route.useParams();
  const po = usePo(poId);
  const { projects } = useCurrentProject();
  const me = useMe();
  const { can } = useSession();

  if (po.isPending) return <div className="h-40 animate-pulse rounded-lg bg-muted" />;
  const project = projects.find((p) => p.id === po.data?.project_id);
  if (!po.data || !project) {
    return (
      <p className="text-sm text-muted-foreground">This PO doesn't exist or you can't see it.</p>
    );
  }
  const received = po.data.po_items.some((l) => l.received > 0);
  const allowed =
    can("purchase", "a") ||
    (po.data.status !== "approved" &&
      (can("purchase", "e") || (po.data.created_by === me.profile.id && can("purchase", "c"))));
  if (received || !allowed) {
    return (
      <p className="text-sm text-muted-foreground">
        {received
          ? "Material has been received against this PO, so it can't be changed. Close it and raise a new one."
          : "This PO is approved and locked."}{" "}
        <Link to="/purchase/$poId" params={{ poId }} className="text-primary hover:underline">
          Back to the PO
        </Link>
      </p>
    );
  }
  return (
    <>
      <PageHeader
        title={`Edit ${po.data.no}`}
        description={
          me.settings.approve_po && !can("purchase", "a")
            ? `${project.name} · saving sends it for approval again.`
            : project.name
        }
      />
      <PoForm project={project} po={po.data} />
    </>
  );
}
