import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { PageHeader } from "@/components/app/PageHeader";
import { CustomersTab } from "@/components/masters/CustomersTab";
import { EmployeesTab } from "@/components/masters/EmployeesTab";
import { HeadsTab } from "@/components/masters/HeadsTab";
import { ProjectsTab } from "@/components/masters/ProjectsTab";
import { StatesTab } from "@/components/masters/StatesTab";
import { MaterialsTab } from "@/components/material/MaterialsTab";
import { SuppliersTab } from "@/components/purchase/SuppliersTab";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSession } from "@/lib/session";

const TABS = [
  "projects",
  "vendors",
  "customers",
  "materials",
  "employees",
  "heads",
  "states",
] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/_authed/masters")({
  head: () => ({ meta: [{ title: "Masters · Nirvanta" }] }),
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } => {
    const tab = search["tab"];
    return typeof tab === "string" && (TABS as readonly string[]).includes(tab)
      ? { tab: tab as Tab }
      : {};
  },
  component: MastersPage,
});

function MastersPage() {
  const { can } = useSession();
  const canProjects = can("projects", "v");
  const canMasters = can("masters", "v");
  const { tab = canProjects ? "projects" : "vendors" } = Route.useSearch();
  const navigate = useNavigate({ from: "/masters" });

  if (!canProjects && !canMasters) {
    return (
      <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
        Your role doesn't include access to this page. Ask your Admin if you need it.
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Masters"
        description="Keep projects, vendors, customers, materials, employees, expense heads and states here once. Every entry screen picks from these lists."
      />
      <Tabs
        value={!canMasters ? "projects" : !canProjects && tab === "projects" ? "vendors" : tab}
        onValueChange={(v) => void navigate({ search: { tab: v as Tab }, replace: true })}
      >
        <TabsList className="flex-wrap">
          {canProjects ? <TabsTrigger value="projects">Projects / Sites</TabsTrigger> : null}
          {canMasters ? (
            <>
              <TabsTrigger value="vendors">Vendors</TabsTrigger>
              <TabsTrigger value="customers">Customers</TabsTrigger>
              <TabsTrigger value="materials">Materials</TabsTrigger>
              <TabsTrigger value="employees">Employees</TabsTrigger>
              <TabsTrigger value="heads">Expense heads</TabsTrigger>
              <TabsTrigger value="states">States</TabsTrigger>
            </>
          ) : null}
        </TabsList>
        {canProjects ? (
          <TabsContent value="projects" className="mt-4">
            <ProjectsTab />
          </TabsContent>
        ) : null}
        {canMasters ? (
          <>
            <TabsContent value="vendors" className="mt-4">
              <SuppliersTab noun="vendor" />
            </TabsContent>
            <TabsContent value="customers" className="mt-4">
              <CustomersTab />
            </TabsContent>
            <TabsContent value="materials" className="mt-4">
              <MaterialsTab />
            </TabsContent>
            <TabsContent value="employees" className="mt-4">
              <EmployeesTab />
            </TabsContent>
            <TabsContent value="heads" className="mt-4">
              <HeadsTab />
            </TabsContent>
            <TabsContent value="states" className="mt-4">
              <StatesTab />
            </TabsContent>
          </>
        ) : null}
      </Tabs>
    </>
  );
}
