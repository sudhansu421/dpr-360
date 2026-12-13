import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  Activity,
  Building2,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  ClipboardList,
  HardHat,
  IndianRupee,
  ListOrdered,
  PiggyBank,
  Receipt,
  Settings,
  Users,
} from "lucide-react";
import { useMemo } from "react";

import { DprStatusBadge } from "@/components/app/StatusBadge";
import { Progress } from "@/components/ui/progress";
import type { Project } from "@/lib/current-project";
import { formatDate, monthBounds, monthOf } from "@/lib/domain/dates";
import { budgetTotals, usedPct } from "@/lib/domain/finance";
import { formatInr } from "@/lib/domain/project";
import { rolloutStage } from "@/lib/domain/reports";
import { useBudget, useCashSummary, useDues, usePendingPayments } from "@/lib/finance-data";
import {
  useAttendance,
  useBoq,
  useDprs,
  usePendingDprs,
  useToday,
  useWorkers,
} from "@/lib/site-data";

import { PageHeader } from "@/components/app/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentProject } from "@/lib/current-project";
import { useMe, useSession } from "@/lib/session";

export const Route = createFileRoute("/_authed/")({
  head: () => ({ meta: [{ title: "Dashboard · Nirvanta" }] }),
  component: Dashboard,
});

const STATUS_LABEL: Record<string, string> = {
  ongoing: "Ongoing",
  on_hold: "On hold",
  completed: "Completed",
};

function Dashboard() {
  const me = useMe();
  const { can } = useSession();
  const { projects, current } = useCurrentProject();

  const usersQuery = useQuery({
    queryKey: ["users-count", me.org.id],
    enabled: can("users"),
    queryFn: async () => {
      const { count, error } = await supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true);
      if (error) throw error;
      return count ?? 0;
    },
  });

  const setupBoq = useBoq(current && can("budget", "c") ? current.id : undefined);
  const setupWorkers = useWorkers(current && can("labour", "c") ? current.id : undefined);
  const settingsDone = Boolean(me.settings.address || me.settings.phone || me.settings.gstin);
  const steps = [
    {
      done: projects.length > 0,
      label: "Add your first project / site",
      to: "/projects" as const,
      show: can("projects", "c"),
    },
    {
      done: (usersQuery.data ?? 0) > 1,
      label: "Add your team and give them roles",
      to: "/users" as const,
      show: can("users", "c"),
    },
    {
      done: settingsDone,
      label: "Fill in company details for the DPR letterhead",
      to: "/settings" as const,
      show: can("settings", "e"),
    },
    {
      done: Boolean(me.settings.logo_path),
      label: "Upload the company logo for printouts",
      to: "/settings" as const,
      show: can("settings", "e"),
    },
    {
      done: (setupBoq.data?.length ?? 0) > 0,
      label: current ? `Load the BOQ for ${current.name}` : "Load the BOQ for your site",
      to: "/boq" as const,
      show: Boolean(current) && can("budget", "c"),
    },
    {
      done: (setupWorkers.data?.length ?? 0) > 0,
      label: current ? `Add workers at ${current.name}` : "Add workers at your site",
      to: "/labour" as const,
      show: Boolean(current) && can("labour", "c"),
    },
  ].filter((s) => s.show);

  const firstName = me.profile.full_name.split(" ")[0] ?? me.profile.full_name;

  return (
    <>
      <PageHeader title={`Hello, ${firstName}`} description={`${me.org.name} · ${me.role.name}`} />

      {current && (can("dpr") || can("labour") || can("budget")) ? (
        <SiteToday project={current} />
      ) : null}

      {current && (can("cash") || can("payments") || can("budget")) ? (
        <SiteMoney project={current} />
      ) : null}

      {can("reports") && can("projects") && projects.length > 0 ? <RolloutCard /> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Kpi icon={Building2} label="Projects you can see" value={projects.length} />
        {can("users") ? (
          <Kpi icon={Users} label="Active users" value={usersQuery.data ?? "–"} />
        ) : null}
        <Kpi icon={Settings} label="Your role" value={me.role.name} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Current project</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            {current ? (
              <dl className="grid grid-cols-[8rem_1fr] gap-y-2">
                <dt className="text-muted-foreground">Name</dt>
                <dd className="font-medium">{current.name}</dd>
                <dt className="text-muted-foreground">Location</dt>
                <dd>{current.location || "—"}</dd>
                <dt className="text-muted-foreground">Client</dt>
                <dd>{current.client || "—"}</dd>
                <dt className="text-muted-foreground">Status</dt>
                <dd>{STATUS_LABEL[current.status] ?? current.status}</dd>
              </dl>
            ) : (
              <p className="text-muted-foreground">
                No project yet.{" "}
                {can("projects", "c") ? (
                  <Link to="/projects" className="text-primary hover:underline">
                    Add one
                  </Link>
                ) : (
                  "Ask your Admin to give you access to a project."
                )}
              </p>
            )}
          </CardContent>
        </Card>

        {steps.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Getting started</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3 text-sm">
                {steps.map((s) => (
                  <li key={s.label} className="flex items-center gap-2">
                    {s.done ? (
                      <CheckCircle2 className="size-4 text-green-600" />
                    ) : (
                      <Circle className="size-4 text-muted-foreground" />
                    )}
                    <Link
                      to={s.to}
                      className={s.done ? "text-muted-foreground line-through" : "hover:underline"}
                    >
                      {s.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
  );
}

function SiteToday({ project }: { project: Project }) {
  const { can } = useSession();
  const today = useToday();
  const dprs = useDprs(can("dpr") ? project.id : undefined, today, today);
  const workers = useWorkers(can("labour") ? project.id : undefined);
  const attendance = useAttendance(can("labour") ? project.id : undefined, today, today);
  const boq = useBoq(can("budget") || can("dpr") ? project.id : undefined);
  const pending = usePendingDprs(can("dpr", "a"));

  const progress = useMemo(() => {
    const all = boq.data ?? [];
    const budget = all.reduce((s, r) => s + r.budget, 0);
    const earned = all.reduce(
      (s, r) => s + (r.qty > 0 ? Math.min(r.done_qty / r.qty, 1) * r.budget : 0),
      0,
    );
    return budget > 0 ? (earned / budget) * 100 : null;
  }, [boq.data]);

  const todayDpr = dprs.data?.[0];

  return (
    <div className="mb-6">
      <h2 className="mb-3 text-sm font-medium text-muted-foreground">
        {project.name} · today, {formatDate(today)}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {can("dpr") ? (
          todayDpr ? (
            <Link to="/dpr/$dprId" params={{ dprId: todayDpr.id }}>
              <TodayDprCard status={todayDpr.status} canWrite={false} />
            </Link>
          ) : (
            <Link to={can("dpr", "c") ? "/dpr/new" : "/dpr"}>
              <TodayDprCard status={null} canWrite={can("dpr", "c")} />
            </Link>
          )
        ) : null}
        {can("labour") ? (
          <Link to="/labour">
            <Kpi
              icon={HardHat}
              label="Workers present"
              value={`${attendance.data?.length ?? 0} / ${workers.data?.length ?? 0}`}
            />
          </Link>
        ) : null}
        {can("dpr", "a") ? (
          <Link to="/approvals">
            <Kpi
              icon={ClipboardCheck}
              label="DPRs waiting for approval"
              value={pending.data?.length ?? 0}
            />
          </Link>
        ) : null}
        {progress !== null ? (
          <Link to={can("budget") ? "/boq" : "/dpr"}>
            <Card className="h-full transition-colors hover:border-primary/50">
              <CardContent className="flex items-center gap-4 p-5">
                <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <ListOrdered className="size-5" />
                </div>
                <div className="flex-1">
                  <div className="text-xs text-muted-foreground">Work done (by BOQ value)</div>
                  <div className="flex items-center gap-2">
                    <span className="text-xl font-semibold tabular-nums">
                      {progress.toFixed(1)}%
                    </span>
                    <Progress value={Math.min(progress, 100)} className="h-1.5" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function SiteMoney({ project }: { project: Project }) {
  const { can } = useSession();
  const today = useToday();
  const { from } = monthBounds(monthOf(today));
  const cash = useCashSummary(can("cash") ? project.id : undefined, from, today);
  const dues = useDues(can("payments") ? project.id : undefined);
  const budget = useBudget(can("budget") ? project.id : undefined);
  const pendingPays = usePendingPayments(can("payments", "a"));

  const cashInHand = cash.data?.find((m) => m.mode === "cash")?.closing;
  const outstanding = (dues.data ?? []).reduce((s, d) => s + Math.max(d.outstanding, 0), 0);
  const overdue = (dues.data ?? []).reduce((s, d) => s + d.overdue, 0);
  const totals = budget.data ? budgetTotals(budget.data) : null;
  const pct = totals ? usedPct(totals) : null;

  return (
    <div className="mb-6">
      <h2 className="mb-3 text-sm font-medium text-muted-foreground">{project.name} · money</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {can("cash") ? (
          <Link to="/cash">
            <Kpi
              icon={IndianRupee}
              label="Cash in hand"
              value={cashInHand === undefined ? "–" : formatInr(cashInHand)}
            />
          </Link>
        ) : null}
        {can("payments") ? (
          <Link to="/payments">
            <Kpi
              icon={Receipt}
              label={
                overdue > 0 ? `Owed to parties · ${formatInr(overdue)} overdue` : "Owed to parties"
              }
              value={dues.data ? formatInr(outstanding) : "–"}
            />
          </Link>
        ) : null}
        {can("payments", "a") ? (
          <Link to="/approvals">
            <Kpi
              icon={ClipboardCheck}
              label="Payments waiting for approval"
              value={pendingPays.data?.length ?? 0}
            />
          </Link>
        ) : null}
        {can("budget") && totals && totals.budget > 0 ? (
          <Link to="/budget">
            <Kpi
              icon={PiggyBank}
              label={`Budget used · ${formatInr(totals.actual)} spent`}
              value={pct === null ? "–" : `${pct}%`}
            />
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function TodayDprCard({ status, canWrite }: { status: string | null; canWrite: boolean }) {
  return (
    <Card className="h-full transition-colors hover:border-primary/50">
      <CardContent className="flex items-center gap-4 p-5">
        <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <ClipboardList className="size-5" />
        </div>
        <div>
          <div className="text-xs text-muted-foreground">Today's DPR</div>
          {status ? (
            <DprStatusBadge status={status} className="mt-1" />
          ) : (
            <div className="text-sm font-semibold text-amber-700">
              {canWrite ? "Not written yet: write it" : "Not written yet"}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Building2;
  label: string;
  value: string | number;
}) {
  return (
    <Card className="h-full">
      <CardContent className="flex items-center gap-4 p-5">
        <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-5" />
        </div>
        <div>
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="text-xl font-semibold">{value}</div>
        </div>
      </CardContent>
    </Card>
  );
}

function RolloutCard() {
  const today = useToday();
  const sites = useQuery({
    queryKey: ["rollout-status"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("site_rollout_status");
      if (error) throw error;
      return data ?? [];
    },
  });
  if (!sites.data) return null;
  const ongoing = sites.data
    .map((r) => ({
      ...r,
      boq_items: Number(r.boq_items),
      active_workers: Number(r.active_workers),
      members: Number(r.members),
      dprs_7d: Number(r.dprs_7d),
      approved_7d: Number(r.approved_7d),
      pending_dprs: Number(r.pending_dprs),
      punch_days_7d: Number(r.punch_days_7d),
    }))
    .filter((r) => r.status === "ongoing");
  if (ongoing.length === 0) return null;
  const live = ongoing.filter((r) => rolloutStage(r, today) === "live").length;
  return (
    <Link to="/reports/$reportId" params={{ reportId: "rollout" }} className="mb-6 block">
      <Card className="transition-colors hover:border-primary/50">
        <CardContent className="flex flex-wrap items-center gap-4 p-5">
          <div className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Activity className="size-5" />
          </div>
          <div className="min-w-48 flex-1">
            <div className="text-sm text-muted-foreground">Site rollout</div>
            <div className="text-lg font-semibold">
              {live} of {ongoing.length} ongoing {ongoing.length === 1 ? "site" : "sites"} live
            </div>
          </div>
          <Progress value={(live / ongoing.length) * 100} className="h-2 w-full sm:w-48" />
        </CardContent>
      </Card>
    </Link>
  );
}
