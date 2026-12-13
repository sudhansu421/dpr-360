import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { PageHeader } from "@/components/app/PageHeader";
import { ProjectRequired } from "@/components/app/ProjectRequired";
import { RequirePerm } from "@/components/app/RequirePerm";
import { BillsTab } from "@/components/finance/BillsTab";
import { DuesTab } from "@/components/finance/DuesTab";
import { PaymentsTab } from "@/components/finance/PaymentsTab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Project } from "@/lib/current-project";

const TABS = ["dues", "bills", "payments"] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/_authed/payments")({
  head: () => ({ meta: [{ title: "Bills & payments · Nirvanta" }] }),
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } => {
    const tab = search["tab"];
    return typeof tab === "string" && (TABS as readonly string[]).includes(tab)
      ? { tab: tab as Tab }
      : {};
  },
  component: () => (
    <RequirePerm module="payments">
      <ProjectRequired>{(project) => <PaymentsPage project={project} />}</ProjectRequired>
    </RequirePerm>
  ),
});

function PaymentsPage({ project }: { project: Project }) {
  const { tab = "dues" } = Route.useSearch();
  const navigate = useNavigate({ from: "/payments" });
  return (
    <>
      <PageHeader
        title="Bills & payments"
        description={`${project.name} · what you owe vendors, and what you've paid to vendors and expense heads.`}
      />
      <Tabs
        value={tab}
        onValueChange={(v) => void navigate({ search: { tab: v as Tab }, replace: true })}
      >
        <TabsList className="flex-wrap">
          <TabsTrigger value="dues">Dues</TabsTrigger>
          <TabsTrigger value="bills">Bills</TabsTrigger>
          <TabsTrigger value="payments">Payments</TabsTrigger>
        </TabsList>
        <TabsContent value="dues" className="mt-4">
          <DuesTab project={project} />
        </TabsContent>
        <TabsContent value="bills" className="mt-4">
          <BillsTab project={project} />
        </TabsContent>
        <TabsContent value="payments" className="mt-4">
          <PaymentsTab project={project} />
        </TabsContent>
      </Tabs>
    </>
  );
}
