import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  ClipboardList,
  HandCoins,
  HardHat,
  IndianRupee,
  ListOrdered,
  MapPin,
  Package,
  PackageCheck,
  PiggyBank,
  Plus,
  Receipt,
  Rocket,
  ShoppingCart,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useMemo, type ReactNode } from "react";

import type { NavPage } from "@/components/app/nav";
import { PageLink } from "@/components/app/PageLink";
import { supabase } from "@/integrations/supabase/client";
import type { Project } from "@/lib/current-project";
import { useCurrentProject } from "@/lib/current-project";
import { DPR_STATUS, type DprStatus } from "@/lib/domain/dpr";
import { formatDate, monthBounds, monthOf } from "@/lib/domain/dates";
import { budgetTotals, usedPct } from "@/lib/domain/finance";
import { formatInr } from "@/lib/domain/project";
import { rolloutStage } from "@/lib/domain/reports";
import { usePendingApprovals } from "@/lib/approvals";
import { useBudget, useCashSummary, useDues } from "@/lib/finance-data";
import { useAttendance, useBoq, useDprs, useToday, useWorkers } from "@/lib/site-data";
import { useMe, useSession } from "@/lib/session";

export const Route = createFileRoute("/_authed/")({
  head: () => ({ meta: [{ title: "Home · Nirvanta" }] }),
  component: RoleCentre,
});

const STATUS_LABEL: Record<string, string> = {
  ongoing: "Ongoing",
  on_hold: "On hold",
  completed: "Completed",
};

/** Short rupee figure for a tile: ₹4.25 Cr, ₹12.5 L, ₹8.4 K. The full value shows on hover. */
function compactInr(v: number) {
  const a = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  if (a >= 1e7) return `${sign}₹${(a / 1e7).toFixed(2)} Cr`;
  if (a >= 1e5) return `${sign}₹${(a / 1e5).toFixed(1)} L`;
  if (a >= 1e3) return `${sign}₹${(a / 1e3).toFixed(1)} K`;
  return `${sign}₹${Math.round(a)}`;
}

const page = (
  key: string,
  label: string,
  to: NavPage["to"],
  tab?: string,
  icon: LucideIcon = Plus,
): NavPage => ({
  key,
  label,
  icon,
  to,
  ...(tab ? { tab } : {}),
});

type Tone = "brand" | "alert" | "good" | "neutral";

const ACCENT: Record<Tone, { bar: string; chip: string; value: string }> = {
  brand: { bar: "before:bg-primary", chip: "bg-primary/10 text-primary", value: "" },
  alert: { bar: "before:bg-red-500", chip: "bg-red-50 text-red-600", value: "text-red-600" },
  good: {
    bar: "before:bg-emerald-500",
    chip: "bg-emerald-50 text-emerald-700",
    value: "text-emerald-700",
  },
  neutral: { bar: "before:bg-slate-300", chip: "bg-slate-100 text-slate-600", value: "" },
};

/** A stat card: icon, label, one figure and a hint; the whole card opens the screen behind it. */
function Stat({
  icon: Icon,
  label,
  value,
  hint,
  title,
  to,
  tone = "brand",
}: {
  icon: LucideIcon;
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  title?: string | undefined;
  to: NavPage;
  tone?: Tone;
}) {
  const a = ACCENT[tone];
  return (
    <PageLink
      page={to}
      className={`group relative flex min-h-28 flex-col overflow-hidden rounded-xl border bg-card p-4 pl-5 shadow-sm transition-all before:absolute before:inset-y-0 before:left-0 before:w-1 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md ${a.bar}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-[13px] leading-tight text-muted-foreground">{label}</span>
        <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${a.chip}`}>
          <Icon className="size-4" />
        </span>
      </div>
      <span
        className={`mt-auto truncate pt-2 text-2xl font-semibold tabular-nums tracking-tight ${a.value}`}
        title={title}
      >
        {value}
      </span>
      {hint ? (
        <span className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
          {hint}
          <ArrowUpRight className="size-3 opacity-0 transition-opacity group-hover:opacity-100" />
        </span>
      ) : null}
    </PageLink>
  );
}

function Section({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-7">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">
        <Icon className="size-4 text-primary" /> {title}
      </h2>
      {children}
    </section>
  );
}

const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function RoleCentre() {
  const me = useMe();
  const { can } = useSession();
  const { projects, current } = useCurrentProject();
  const today = useToday();
  const pid = current?.id;

  // Site, today
  const dprs = useDprs(pid && can("dpr") ? pid : undefined, today, today);
  const workers = useWorkers(pid && can("labour") ? pid : undefined);
  const attendance = useAttendance(pid && can("labour") ? pid : undefined, today, today);
  const boq = useBoq(pid && (can("budget") || can("dpr")) ? pid : undefined);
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

  // Approvals
  const pending = usePendingApprovals();

  // Money
  const { from } = monthBounds(monthOf(today));
  const cash = useCashSummary(pid && can("cash") ? pid : undefined, from, today);
  const dues = useDues(pid && can("payments") ? pid : undefined);
  const budget = useBudget(pid && can("budget") ? pid : undefined);
  const cashInHand = cash.data?.find((m) => m.mode === "cash")?.closing;
  const outstanding = (dues.data ?? []).reduce((s, d) => s + Math.max(d.outstanding, 0), 0);
  const overdue = (dues.data ?? []).reduce((s, d) => s + d.overdue, 0);
  const totals = budget.data ? budgetTotals(budget.data) : null;
  const pct = totals ? usedPct(totals) : null;

  // Organisation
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
  const rollout = useQuery({
    queryKey: ["rollout-status"],
    enabled: can("reports") && can("projects") && projects.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("site_rollout_status");
      if (error) throw error;
      return data ?? [];
    },
  });
  const rolloutCounts = useMemo(() => {
    const ongoing = (rollout.data ?? [])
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
    return {
      ongoing: ongoing.length,
      live: ongoing.filter((r) => rolloutStage(r, today) === "live").length,
    };
  }, [rollout.data, today]);

  // Getting started
  const settingsDone = Boolean(me.settings.address || me.settings.phone || me.settings.gstin);
  const steps = [
    {
      done: projects.length > 0,
      label: "Add your first project / site",
      to: page("s-proj", "", "/masters", "projects"),
      show: can("projects", "c"),
    },
    {
      done: (usersQuery.data ?? 0) > 1,
      label: "Add your team and give them roles",
      to: page("s-users", "", "/users"),
      show: can("users", "c"),
    },
    {
      done: settingsDone,
      label: "Fill in company details for the DPR letterhead",
      to: page("s-set", "", "/settings"),
      show: can("settings", "e"),
    },
    {
      done: Boolean(me.settings.logo_path),
      label: "Upload the company logo for printouts",
      to: page("s-logo", "", "/settings"),
      show: can("settings", "e"),
    },
    {
      done: (boq.data?.length ?? 0) > 0,
      label: current ? `Load the BOQ for ${current.name}` : "Load the BOQ for your site",
      to: page("s-boq", "", "/boq"),
      show: Boolean(current) && can("budget", "c"),
    },
    {
      done: (workers.data?.length ?? 0) > 0,
      label: current ? `Add workers at ${current.name}` : "Add workers at your site",
      to: page("s-wk", "", "/labour"),
      show: Boolean(current) && can("labour", "c"),
    },
  ].filter((s) => s.show);

  // Actions, like an ERP role centre: "+" creates, ">" opens a list
  const creates: NavPage[] = [
    can("dpr", "c") && page("a-dpr", "New DPR", "/dpr/new", undefined, ClipboardList),
    can("material", "c") && page("a-mr", "Material request", "/material", "requests", Package),
    can("material", "c") && page("a-grn", "Goods receipt", "/material", "receipts", PackageCheck),
    can("purchase", "c") &&
      page("a-po", "Purchase order", "/purchase/new", undefined, ShoppingCart),
    can("payments", "c") && page("a-bill", "Vendor bill", "/payments", "bills", Receipt),
    can("cash", "c") && page("a-cash", "Cash entry", "/cash", undefined, Wallet),
  ].filter((p): p is NavPage => Boolean(p));
  const opens: NavPage[] = [
    can("labour") && page("o-lab", "Attendance", "/labour"),
    (can("dpr", "a") || can("material", "a") || can("purchase", "a") || can("payments", "a")) &&
      page("o-appr", "Approvals", "/approvals"),
    can("reports") && page("o-rep", "Reports", "/reports"),
    (can("masters") || can("projects")) && page("o-mast", "Masters", "/masters"),
  ].filter((p): p is NavPage => Boolean(p));

  const firstName = me.profile.full_name.split(" ")[0] ?? me.profile.full_name;
  const headline = headlineFor({
    current,
    todayStatus: todayDpr?.status ?? null,
    canDpr: can("dpr"),
    canWriteDpr: can("dpr", "c"),
    progress,
    pendingTotal: pending.total,
  });

  const showSite = Boolean(current) && (can("dpr") || can("labour") || can("budget"));
  const showApprovals =
    can("dpr", "a") || can("material", "a") || can("purchase", "a") || can("payments", "a");
  const showMoney = Boolean(current) && (can("cash") || can("payments") || can("budget"));

  return (
    <>
      {/* Site banner */}
      <div className="relative overflow-hidden rounded-2xl bg-sidebar p-5 text-sidebar-foreground shadow-sm md:p-7">
        <div className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-primary/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 size-56 rounded-full bg-amber-400/10 blur-3xl" />
        <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-sm text-sidebar-foreground/70">
              <span>
                {greeting()}, {firstName}
              </span>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs">{me.role.name}</span>
              <span className="text-xs">{formatDate(today)}</span>
            </div>
            <p className="mt-3 text-2xl font-semibold leading-snug tracking-tight md:text-3xl">
              {headline}
            </p>
            {current && progress !== null ? (
              <div className="mt-5 max-w-md">
                <div className="mb-1.5 flex justify-between text-xs text-sidebar-foreground/70">
                  <span>Work done at {current.name}</span>
                  <span className="font-medium text-sidebar-foreground">
                    {progress.toFixed(1)}%
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-primary to-amber-400"
                    style={{ width: `${Math.min(progress, 100)}%` }}
                  />
                </div>
              </div>
            ) : null}
          </div>
          {creates.length + opens.length > 0 ? (
            <div className="min-w-0">
              <div className="mb-2 text-xs font-medium uppercase tracking-wide text-sidebar-foreground/60">
                Quick actions
              </div>
              <div className="grid grid-cols-2 gap-2">
                {creates.map((p) => (
                  <PageLink
                    key={p.key}
                    page={p}
                    className="flex min-w-0 items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm transition-colors hover:bg-primary hover:text-primary-foreground"
                  >
                    <p.icon className="size-4 shrink-0" />
                    <span className="truncate">{p.label}</span>
                  </PageLink>
                ))}
              </div>
              {opens.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {opens.map((p) => (
                    <PageLink
                      key={p.key}
                      page={p}
                      className="inline-flex items-center gap-1 text-sidebar-foreground/75 hover:text-sidebar-foreground"
                    >
                      {p.label} <ArrowRight className="size-3.5" />
                    </PageLink>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {showSite && current ? (
        <Section icon={HardHat} title={`Today at ${current.name}`}>
          <div className={GRID}>
            {can("dpr") ? (
              todayDpr ? (
                <Stat
                  icon={ClipboardList}
                  label="Today's DPR"
                  value={dprStatusLabel(todayDpr.status)}
                  hint="Open DPRs"
                  to={page("t-dpr", "", "/dpr")}
                  tone={todayDpr.status === "approved" ? "good" : "brand"}
                />
              ) : (
                <Stat
                  icon={ClipboardList}
                  label="Today's DPR"
                  value="Not written"
                  hint={can("dpr", "c") ? "Write it now" : "Waiting for site"}
                  to={page("t-dprn", "", can("dpr", "c") ? "/dpr/new" : "/dpr")}
                  tone="alert"
                />
              )
            ) : null}
            {can("labour") ? (
              <Stat
                icon={Users}
                label="Workers present"
                value={`${attendance.data?.length ?? 0} / ${workers.data?.length ?? 0}`}
                hint="Attendance today"
                to={page("t-lab", "", "/labour")}
              />
            ) : null}
            {progress !== null ? (
              <Stat
                icon={ListOrdered}
                label="Work done (BOQ value)"
                value={`${progress.toFixed(1)}%`}
                hint="Approved DPRs only"
                to={page("t-boq", "", can("budget") ? "/boq" : "/dpr")}
                tone="neutral"
              />
            ) : null}
          </div>
        </Section>
      ) : null}

      {showApprovals ? (
        <Section icon={ClipboardCheck} title="Waiting for your approval">
          <div className={GRID}>
            {can("dpr", "a") ? (
              <Stat
                icon={ClipboardList}
                label="DPRs"
                value={pending.dprs}
                hint={pending.dprs > 0 ? "Review now" : "All clear"}
                to={page("p-dpr", "", "/approvals")}
                tone={pending.dprs > 0 ? "alert" : "good"}
              />
            ) : null}
            {can("material", "a") ? (
              <Stat
                icon={Package}
                label="Material requests"
                value={pending.mrs}
                hint={pending.mrs > 0 ? "Review now" : "All clear"}
                to={page("p-mr", "", "/approvals")}
                tone={pending.mrs > 0 ? "alert" : "good"}
              />
            ) : null}
            {can("purchase", "a") ? (
              <Stat
                icon={ShoppingCart}
                label="Purchase orders"
                value={pending.pos}
                hint={pending.pos > 0 ? "Review now" : "All clear"}
                to={page("p-po", "", "/approvals")}
                tone={pending.pos > 0 ? "alert" : "good"}
              />
            ) : null}
            {can("payments", "a") ? (
              <Stat
                icon={Wallet}
                label="Payments"
                value={pending.payments}
                hint={pending.payments > 0 ? "Review now" : "All clear"}
                to={page("p-pay", "", "/approvals")}
                tone={pending.payments > 0 ? "alert" : "good"}
              />
            ) : null}
          </div>
        </Section>
      ) : null}

      {showMoney && current ? (
        <Section icon={IndianRupee} title="Money · this month">
          <div className={GRID}>
            {can("cash") ? (
              <Stat
                icon={Wallet}
                label="Cash in hand"
                value={cashInHand === undefined ? "–" : compactInr(cashInHand)}
                title={cashInHand === undefined ? undefined : formatInr(cashInHand)}
                hint="Cash book"
                to={page("m-cash", "", "/cash")}
              />
            ) : null}
            {can("payments") ? (
              <Stat
                icon={HandCoins}
                label="Owed to parties"
                value={dues.data ? compactInr(outstanding) : "–"}
                title={formatInr(outstanding)}
                hint="Vendor dues"
                to={page("m-dues", "", "/payments", "dues")}
              />
            ) : null}
            {can("payments") ? (
              <Stat
                icon={AlertTriangle}
                label="Overdue"
                value={dues.data ? compactInr(overdue) : "–"}
                title={formatInr(overdue)}
                hint={overdue > 0 ? "Past due date" : "Nothing overdue"}
                to={page("m-over", "", "/payments", "dues")}
                tone={overdue > 0 ? "alert" : "good"}
              />
            ) : null}
            {can("budget") && totals && totals.budget > 0 ? (
              <Stat
                icon={PiggyBank}
                label="Budget used"
                value={pct === null ? "–" : `${pct}%`}
                hint={`${compactInr(totals.actual)} spent`}
                to={page("m-bud", "", "/budget")}
                tone="neutral"
              />
            ) : null}
          </div>
        </Section>
      ) : null}

      <Section icon={Building2} title="Organisation">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div className="grid grid-cols-2 content-start gap-3">
            <Stat
              icon={Building2}
              label="Projects you can see"
              value={projects.length}
              hint="Projects / sites"
              to={page("o-pr", "", "/masters", "projects")}
            />
            {can("users") ? (
              <Stat
                icon={Users}
                label="Active users"
                value={usersQuery.data ?? "–"}
                hint="Users & access"
                to={page("o-us", "", "/users")}
              />
            ) : null}
            {rolloutCounts.ongoing > 0 ? (
              <Stat
                icon={Activity}
                label="Ongoing sites live"
                value={`${rolloutCounts.live} / ${rolloutCounts.ongoing}`}
                hint="Rollout report"
                to={{
                  key: "o-roll",
                  label: "",
                  icon: Plus,
                  to: "/reports/$reportId",
                  reportId: "rollout",
                }}
                tone="neutral"
              />
            ) : null}
          </div>

          <div className="min-w-0 rounded-xl border bg-card p-4 shadow-sm">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <MapPin className="size-4 text-primary" /> Current project
            </h3>
            <CurrentProject project={current} canAdd={can("projects", "c")} />
          </div>

          {steps.length > 0 ? (
            <div className="min-w-0 rounded-xl border bg-card p-4 shadow-sm">
              <h3 className="mb-3 flex items-center justify-between gap-2 text-sm font-semibold">
                <span className="flex items-center gap-2">
                  <Rocket className="size-4 text-primary" /> Getting started
                </span>
                <span className="text-xs font-normal text-muted-foreground">
                  {steps.filter((s) => s.done).length} of {steps.length} done
                </span>
              </h3>
              <ul className="space-y-2.5 text-sm">
                {steps.map((s) => (
                  <li key={s.label} className="flex items-center gap-2">
                    {s.done ? (
                      <CheckCircle2 className="size-4 shrink-0 text-green-600" />
                    ) : (
                      <Circle className="size-4 shrink-0 text-muted-foreground" />
                    )}
                    <PageLink
                      page={s.to}
                      className={
                        s.done
                          ? "text-muted-foreground line-through"
                          : "text-primary hover:underline"
                      }
                    >
                      {s.label}
                    </PageLink>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </Section>
    </>
  );
}

function dprStatusLabel(status: string) {
  return (DPR_STATUS[status as DprStatus] ?? DPR_STATUS.pending).label;
}

function headlineFor(o: {
  current: Project | null | undefined;
  todayStatus: string | null;
  canDpr: boolean;
  canWriteDpr: boolean;
  progress: number | null;
  pendingTotal: number;
}): ReactNode {
  const site = o.current?.name;
  if (!site) return "Pick or add a project to see your site at a glance.";
  if (o.canWriteDpr && o.todayStatus === null)
    return (
      <>
        Today's DPR for <span className="text-primary">{site}</span> is not written yet.
      </>
    );
  if (o.pendingTotal > 0)
    return (
      <>
        <span className="text-primary">{o.pendingTotal}</span>{" "}
        {o.pendingTotal === 1 ? "item is" : "items are"} waiting for your approval.
      </>
    );
  if (o.progress !== null)
    return (
      <>
        Work done at {site} has reached{" "}
        <span className="text-primary">{o.progress.toFixed(1)}%</span> of the BOQ value.
      </>
    );
  return (
    <>
      Everything is up to date at <span className="text-primary">{site}</span>.
    </>
  );
}

function CurrentProject({
  project,
  canAdd,
}: {
  project: Project | null | undefined;
  canAdd: boolean;
}) {
  if (!project)
    return (
      <div className="text-sm text-muted-foreground">
        No project yet.{" "}
        {canAdd ? (
          <PageLink page={page("cp-add", "", "/masters", "projects")} className="text-primary">
            Add one
          </PageLink>
        ) : (
          "Ask your Admin to give you access to a project."
        )}
      </div>
    );
  return (
    <dl className="grid grid-cols-[6rem_1fr] gap-y-2 text-sm">
      <dt className="text-muted-foreground">Name</dt>
      <dd className="font-medium">{project.name}</dd>
      <dt className="text-muted-foreground">Location</dt>
      <dd>{project.location || "—"}</dd>
      <dt className="text-muted-foreground">Client</dt>
      <dd>{project.client || "—"}</dd>
      <dt className="text-muted-foreground">Status</dt>
      <dd>{STATUS_LABEL[project.status] ?? project.status}</dd>
    </dl>
  );
}
