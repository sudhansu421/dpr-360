import { createFileRoute } from "@tanstack/react-router";

import { PageHeader } from "@/components/app/PageHeader";
import { ProjectRequired } from "@/components/app/ProjectRequired";
import { RequirePerm } from "@/components/app/RequirePerm";
import { PoForm } from "@/components/purchase/PoForm";
import type { Project } from "@/lib/current-project";
import { useMe, useSession } from "@/lib/session";

export const Route = createFileRoute("/_authed/purchase/new")({
  head: () => ({ meta: [{ title: "New PO · Nirvanta" }] }),
  validateSearch: (search: Record<string, unknown>): { mr?: string } => {
    const mr = search["mr"];
    return typeof mr === "string" && mr ? { mr } : {};
  },
  component: () => (
    <RequirePerm module="purchase" action="c">
      <ProjectRequired>{(project) => <NewPo project={project} />}</ProjectRequired>
    </RequirePerm>
  ),
});

function NewPo({ project }: { project: Project }) {
  const { mr } = Route.useSearch();
  const me = useMe();
  const { can } = useSession();
  return (
    <>
      <PageHeader
        title="New purchase order"
        description={
          me.settings.approve_po && !can("purchase", "a")
            ? `${project.name} · it goes for approval when you save.`
            : project.name
        }
      />
      <PoForm key={mr ?? "blank"} project={project} po={null} mrId={mr} />
    </>
  );
}
