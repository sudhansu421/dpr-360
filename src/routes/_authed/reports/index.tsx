import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Activity,
  BarChart3,
  Boxes,
  ClipboardList,
  FileSpreadsheet,
  HardHat,
  PiggyBank,
  Receipt,
  ShoppingCart,
  Truck,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import { PageHeader } from "@/components/app/PageHeader";
import { RequirePerm } from "@/components/app/RequirePerm";
import { Card, CardContent } from "@/components/ui/card";
import { reportsFor, type ReportId } from "@/lib/domain/reports";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/_authed/reports/")({
  head: () => ({ meta: [{ title: "Reports · Nirvanta" }] }),
  component: () => (
    <RequirePerm module="reports">
      <ReportsHome />
    </RequirePerm>
  ),
});

const ICON: Record<ReportId, LucideIcon> = {
  dpr: ClipboardList,
  progress: BarChart3,
  wages: HardHat,
  stock: Boxes,
  movement: Truck,
  po: ShoppingCart,
  budget: PiggyBank,
  cash: Wallet,
  dues: Receipt,
  rollout: Activity,
};

function ReportsHome() {
  const { can } = useSession();
  const list = reportsFor(can);
  return (
    <>
      <PageHeader
        title="Reports"
        description="Pick a report, choose the period, then print it or download a CSV for Excel."
      />
      {list.length === 0 ? (
        <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
          Your role can open Reports but none of the modules they draw on. Ask your Admin.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((r) => {
            const Icon = ICON[r.id] ?? FileSpreadsheet;
            return (
              <Link key={r.id} to="/reports/$reportId" params={{ reportId: r.id }}>
                <Card className="h-full transition-colors hover:border-primary/50">
                  <CardContent className="flex gap-3 p-4">
                    <Icon className="mt-0.5 size-5 shrink-0 text-primary" />
                    <div>
                      <div className="font-medium">{r.title}</div>
                      <p className="mt-1 text-sm text-muted-foreground">{r.description}</p>
                      <p className="mt-2 text-xs text-muted-foreground">
                        {r.scope === "org"
                          ? "All your sites"
                          : r.period === "asof"
                            ? "Current site · as of today"
                            : "Current site · any period"}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
