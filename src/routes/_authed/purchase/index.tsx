import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { useState } from "react";

import { PageHeader } from "@/components/app/PageHeader";
import { ProjectRequired } from "@/components/app/ProjectRequired";
import { RequirePerm } from "@/components/app/RequirePerm";
import { PoStateBadge } from "@/components/app/StatusBadge";
import { SuppliersTab } from "@/components/purchase/SuppliersTab";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Project } from "@/lib/current-project";
import { formatDate } from "@/lib/domain/dates";
import { formatInr } from "@/lib/domain/project";
import type { PoState } from "@/lib/domain/purchase";
import { usePos } from "@/lib/material-data";
import { useSession } from "@/lib/session";

type Tab = "orders" | "suppliers";

export const Route = createFileRoute("/_authed/purchase/")({
  head: () => ({ meta: [{ title: "Purchase · DPR 360" }] }),
  validateSearch: (search: Record<string, unknown>): { tab?: Tab } =>
    search["tab"] === "suppliers" ? { tab: "suppliers" } : {},
  component: () => (
    <RequirePerm module="purchase">
      <ProjectRequired>{(project) => <PurchasePage project={project} />}</ProjectRequired>
    </RequirePerm>
  ),
});

function PurchasePage({ project }: { project: Project }) {
  const { tab = "orders" } = Route.useSearch();
  const navigate = useNavigate({ from: "/purchase/" });
  const { can } = useSession();
  return (
    <>
      <PageHeader
        title="Purchase orders"
        description={`${project.name} · orders to suppliers, with GST, approval and delivery status.`}
        actions={
          can("purchase", "c") ? (
            <Button asChild>
              <Link to="/purchase/new">
                <Plus className="mr-1 size-4" /> New PO
              </Link>
            </Button>
          ) : null
        }
      />
      <Tabs
        value={tab}
        onValueChange={(v) =>
          void navigate({ search: v === "suppliers" ? { tab: "suppliers" } : {}, replace: true })
        }
      >
        <TabsList>
          <TabsTrigger value="orders">Orders</TabsTrigger>
          <TabsTrigger value="suppliers">Suppliers</TabsTrigger>
        </TabsList>
        <TabsContent value="orders" className="mt-4">
          <OrdersTab project={project} />
        </TabsContent>
        <TabsContent value="suppliers" className="mt-4">
          <SuppliersTab />
        </TabsContent>
      </Tabs>
    </>
  );
}

const FILTERS: { value: "all" | "active" | PoState; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "pending", label: "Waiting" },
  { value: "part", label: "Partly received" },
  { value: "received", label: "Received" },
  { value: "all", label: "All" },
];

function OrdersTab({ project }: { project: Project }) {
  const pos = usePos(project.id);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["value"]>("active");
  const all = pos.data ?? [];
  const list = all.filter((p) =>
    filter === "all"
      ? true
      : filter === "active"
        ? p.state !== "received" && p.state !== "closed"
        : p.state === filter,
  );
  const total = list.reduce((s, p) => s + p.totals.total, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Button
            key={f.value}
            size="sm"
            variant={filter === f.value ? "default" : "outline"}
            onClick={() => setFilter(f.value)}
          >
            {f.label}
          </Button>
        ))}
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>PO</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Supplier</TableHead>
              <TableHead className="hidden md:table-cell">Request</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                  {pos.isPending ? "Loading…" : "No purchase orders here."}
                </TableCell>
              </TableRow>
            ) : (
              list.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-mono text-xs font-medium">
                    <Link
                      to="/purchase/$poId"
                      params={{ poId: p.id }}
                      className="text-primary hover:underline"
                    >
                      {p.no}
                    </Link>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(p.po_date)}</TableCell>
                  <TableCell>{p.parties?.name}</TableCell>
                  <TableCell className="hidden md:table-cell">
                    {p.material_requests?.no ?? "—"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatInr(p.totals.total)}
                  </TableCell>
                  <TableCell>
                    <PoStateBadge state={p.state} />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
          {list.length > 0 ? (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={6} className="text-xs font-normal text-muted-foreground">
                  {list.length} order{list.length === 1 ? "" : "s"} worth <b>{formatInr(total)}</b>{" "}
                  including GST.
                </TableCell>
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </Card>
    </div>
  );
}
