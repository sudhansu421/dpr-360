import { createFileRoute } from "@tanstack/react-router";

import { DprForm } from "@/components/dpr/DprForm";
import { PageHeader } from "@/components/app/PageHeader";
import { ProjectRequired } from "@/components/app/ProjectRequired";
import { RequirePerm } from "@/components/app/RequirePerm";
import type { Project } from "@/lib/current-project";
import { isIsoDate } from "@/lib/domain/dates";
import { emptyDprForm } from "@/lib/domain/dpr";
import { useMe } from "@/lib/session";
import { useToday } from "@/lib/site-data";

export const Route = createFileRoute("/_authed/dpr/new")({
  head: () => ({ meta: [{ title: "New DPR · Nirvanta" }] }),
  validateSearch: (search: Record<string, unknown>): { date?: string } => {
    const date = search["date"];
    return typeof date === "string" && isIsoDate(date) ? { date } : {};
  },
  component: () => (
    <RequirePerm module="dpr" action="c">
      <ProjectRequired>{(project) => <NewDpr project={project} />}</ProjectRequired>
    </RequirePerm>
  ),
});

function NewDpr({ project }: { project: Project }) {
  const me = useMe();
  const today = useToday();
  const { date } = Route.useSearch();
  const day = date && date <= today ? date : today;
  return (
    <>
      <PageHeader title="New daily progress report" description={project.name} />
      <DprForm
        key={day}
        project={project}
        initial={emptyDprForm(day)}
        defaultPreparerName={me.profile.full_name}
      />
    </>
  );
}
