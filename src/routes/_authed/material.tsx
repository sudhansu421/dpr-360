import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { PageHeader } from "@/components/app/PageHeader";
import { ProjectRequired } from "@/components/app/ProjectRequired";
import { RequirePerm } from "@/components/app/RequirePerm";
import { IssuesTab } from "@/components/material/IssuesTab";
import { MaterialsTab } from "@/components/material/MaterialsTab";
import { ReceiptsTab } from "@/components/material/ReceiptsTab";
import { RequestsTab } from "@/components/material/RequestsTab";
import { StockTab } from "@/components/material/StockTab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Project } from "@/lib/current-project";

const TABS = ["stock", "requests", "receipts", "issues", "materials"] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/_authed/material")({
  head: () => ({ meta: [{ title: "Material · DPR 360" }] }),
  validateSearch: (search: Record<string, unknown>): { tab?: Tab; po?: string } => {
    const tab = search["tab"];
    const po = search["po"];
    return {
      ...(typeof tab === "string" && (TABS as readonly string[]).includes(tab)
        ? { tab: tab as Tab }
        : {}),
      ...(typeof po === "string" && po ? { po } : {}),
    };
  },
  component: () => (
    <RequirePerm module="material">
      <ProjectRequired>{(project) => <MaterialPage project={project} />}</ProjectRequired>
    </RequirePerm>
  ),
});

function MaterialPage({ project }: { project: Project }) {
  const { tab = "stock", po } = Route.useSearch();
  const navigate = useNavigate({ from: "/material" });
  return (
    <>
      <PageHeader
        title="Material & stores"
        description={`${project.name} · requests, receipts, issues and stock on site.`}
      />
      <Tabs
        value={tab}
        onValueChange={(v) => void navigate({ search: { tab: v as Tab }, replace: true })}
      >
        <TabsList className="flex-wrap">
          <TabsTrigger value="stock">Stock</TabsTrigger>
          <TabsTrigger value="requests">Requests</TabsTrigger>
          <TabsTrigger value="receipts">Receipts (GRN)</TabsTrigger>
          <TabsTrigger value="issues">Issues</TabsTrigger>
          <TabsTrigger value="materials">Materials</TabsTrigger>
        </TabsList>
        <TabsContent value="stock" className="mt-4">
          <StockTab project={project} />
        </TabsContent>
        <TabsContent value="requests" className="mt-4">
          <RequestsTab project={project} />
        </TabsContent>
        <TabsContent value="receipts" className="mt-4">
          <ReceiptsTab project={project} poId={po} />
        </TabsContent>
        <TabsContent value="issues" className="mt-4">
          <IssuesTab project={project} />
        </TabsContent>
        <TabsContent value="materials" className="mt-4">
          <MaterialsTab />
        </TabsContent>
      </Tabs>
    </>
  );
}
