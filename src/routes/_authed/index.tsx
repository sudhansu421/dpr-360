import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, ChevronRight, Circle, Plus } from "lucide-react";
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

const page = (key: string, label: string, to: NavPage["to"], tab?: string): NavPage => ({
  key,
  label,
  icon: Plus,
  to,
  ...(tab ? { tab } : {}),
});

type Tone = "brand" | "alert" | "good" | "neutral";

const TONE: Record<Tone, string> = {
  brand: "bg-sidebar text-sidebar-foreground hover:bg-sidebar-accent",
  alert: "bg-red-600 text-white hover:bg-red-700",
  good: "bg-emerald-700 text-white hover:bg-emerald-800",
  neutral: "bg-muted text-muted-foreground hover:bg-muted/70",
};

const BAR: Record<Tone, string> = {
  brand: "bg-primary",
  alert: "bg-white",
  good: "bg-white/80",
  neutral: "bg-muted-foreground/30",
};

/** A cue tile: a label, one big number, and a link to the list behind it. */
function Tile({
  label,
  value,
  title,
  to,
  tone = "brand",
}: {
  label: string;
  value: ReactNode;
  title?: string | undefined;
  to: NavPage;
  tone?: Tone;
}) {
  return (
    <PageLink
      page={to}
      className={`group flex h-32 w-[calc(50%-0.25rem)] flex-col p-2.5 transition-colors sm:w-36 ${TONE[tone]}`}
    >
      <span className="line-clamp-2 text-[13px] leading-tight">{label}</span>
      <span
        className="mt-auto truncate text-[2rem] font-light leading-none tabular-nums"
        title={title}
      >
        {value}
      </span>
      <span className={`mt-2 h-0.5 w-full ${BAR[tone]}`} />
      <ChevronRight className="mt-1 size-3.5 opacity-80 transition-transform group-hover:translate-x-0.5" />
    </PageLink>
  );
}

function TileGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <h3 className="mb-2 text-sm font-medium">{title}</h3>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-4 border-b-2 border-foreground/80 pb-1.5 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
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
    can("dpr", "c") && page("a-dpr", "Daily Progress Report", "/dpr/new"),
    can("material", "c") && page("a-mr", "Material Request", "/material", "requests"),
    can("material", "c") && page("a-grn", "Goods Receipt (GRN)", "/material", "receipts"),
    can("purchase", "c") && page("a-po", "Purchase Order", "/purchase/new"),
    can("payments", "c") && page("a-bill", "Bill", "/payments", "bills"),
    can("cash", "c") && page("a-cash", "Cash Entry", "/cash"),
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
      {/* Headline + actions */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0">
          <div className="text-sm text-muted-foreground">
            Hello, {firstName} · {me.role.name} · {formatDate(today)}
          </div>
          <p className="mt-2 text-2xl font-light leading-tight tracking-tight sm:text-3xl md:text-[2.6rem]">
            {headline}
          </p>
        </div>
        {creates.length + opens.length > 0 ? (
          <div className="min-w-0 lg:max-w-lg">
            <div className="mb-2 text-sm text-muted-foreground">Actions</div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm sm:gap-x-6">
              {creates.map((p) => (
                <PageLink
                  key={p.key}
                  page={p}
                  className="flex min-w-0 items-center gap-1.5 text-primary hover:underline"
                >
                  <Plus className="size-4 shrink-0" /> <span className="truncate">{p.label}</span>
                </PageLink>
              ))}
              {opens.map((p) => (
                <PageLink
                  key={p.key}
                  page={p}
                  className="flex min-w-0 items-center gap-1.5 text-primary hover:underline"
                >
                  <ChevronRight className="size-4 shrink-0" />{" "}
                  <span className="truncate">{p.label}</span>
                </PageLink>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {showSite || showApprovals || showMoney ? (
        <Section title="Activities">
          <div className="flex flex-wrap gap-x-10 gap-y-6">
            {showSite && current ? (
              <TileGroup title={`${current.name} · today`}>
                {can("dpr") ? (
                  todayDpr ? (
                    <Tile
                      label="Today's DPR"
                      value={<span className="text-2xl">{dprStatusLabel(todayDpr.status)}</span>}
                      to={page("t-dpr", "", "/dpr")}
                      tone={todayDpr.status === "approved" ? "good" : "brand"}
                    />
                  ) : (
                    <Tile
                      label="Today's DPR"
                      value={<span className="text-2xl">Not written</span>}
                      to={page("t-dprn", "", can("dpr", "c") ? "/dpr/new" : "/dpr")}
                      tone="alert"
                    />
                  )
                ) : null}
                {can("labour") ? (
                  <Tile
                    label="Workers present"
                    value={`${attendance.data?.length ?? 0}/${workers.data?.length ?? 0}`}
                    to={page("t-lab", "", "/labour")}
                  />
                ) : null}
                {progress !== null ? (
                  <Tile
                    label="Work done (BOQ value)"
                    value={`${progress.toFixed(1)}%`}
                    to={page("t-boq", "", can("budget") ? "/boq" : "/dpr")}
                    tone="neutral"
                  />
                ) : null}
              </TileGroup>
            ) : null}

            {showApprovals ? (
              <TileGroup title="Waiting for approval">
                {can("dpr", "a") ? (
                  <Tile
                    label="DPRs"
                    value={pending.dprs}
                    to={page("p-dpr", "", "/approvals")}
                    tone={pending.dprs > 0 ? "alert" : "brand"}
                  />
                ) : null}
                {can("material", "a") ? (
                  <Tile
                    label="Material requests"
                    value={pending.mrs}
                    to={page("p-mr", "", "/approvals")}
                    tone={pending.mrs > 0 ? "alert" : "brand"}
                  />
                ) : null}
                {can("purchase", "a") ? (
                  <Tile
                    label="Purchase orders"
                    value={pending.pos}
                    to={page("p-po", "", "/approvals")}
                    tone={pending.pos > 0 ? "alert" : "brand"}
                  />
                ) : null}
                {can("payments", "a") ? (
                  <Tile
                    label="Payments"
                    value={pending.payments}
                    to={page("p-pay", "", "/approvals")}
                    tone={pending.payments > 0 ? "alert" : "brand"}
                  />
                ) : null}
              </TileGroup>
            ) : null}

            {showMoney && current ? (
              <TileGroup title={`${current.name} · money`}>
                {can("cash") ? (
                  <Tile
                    label="Cash in hand"
                    value={cashInHand === undefined ? "–" : compactInr(cashInHand)}
                    title={cashInHand === undefined ? undefined : formatInr(cashInHand)}
                    to={page("m-cash", "", "/cash")}
                  />
                ) : null}
                {can("payments") ? (
                  <Tile
                    label="Owed to parties"
                    value={dues.data ? compactInr(outstanding) : "–"}
                    title={formatInr(outstanding)}
                    to={page("m-dues", "", "/payments", "dues")}
                  />
                ) : null}
                {can("payments") ? (
                  <Tile
                    label="Overdue"
                    value={dues.data ? compactInr(overdue) : "–"}
                    title={formatInr(overdue)}
                    to={page("m-over", "", "/payments", "dues")}
                    tone={overdue > 0 ? "alert" : "brand"}
                  />
                ) : null}
                {can("budget") && totals && totals.budget > 0 ? (
                  <Tile
                    label={`Budget used · ${compactInr(totals.actual)} spent`}
                    value={pct === null ? "–" : `${pct}%`}
                    to={page("m-bud", "", "/budget")}
                    tone="neutral"
                  />
                ) : null}
              </TileGroup>
            ) : null}
          </div>
        </Section>
      ) : null}

      <Section title="Organisation">
        <div className="flex flex-wrap gap-x-10 gap-y-6">
          <TileGroup title={me.org.name}>
            <Tile
              label="Projects you can see"
              value={projects.length}
              to={page("o-pr", "", "/masters", "projects")}
            />
            {can("users") ? (
              <Tile
                label="Active users"
                value={usersQuery.data ?? "–"}
                to={page("o-us", "", "/users")}
              />
            ) : null}
            {rolloutCounts.ongoing > 0 ? (
              <Tile
                label="Ongoing sites live"
                value={`${rolloutCounts.live}/${rolloutCounts.ongoing}`}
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
          </TileGroup>

          <div className="min-w-0 flex-1 basis-72">
            <h3 className="mb-2 text-sm font-medium">Current project</h3>
            <CurrentProject project={current} canAdd={can("projects", "c")} />
          </div>

          {steps.length > 0 ? (
            <div className="min-w-0 flex-1 basis-72">
              <h3 className="mb-2 text-sm font-medium">Getting started</h3>
              <ul className="space-y-2.5 rounded-md border bg-background p-4 text-sm">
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
      <div className="rounded-md border bg-background p-4 text-sm text-muted-foreground">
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
    <dl className="grid grid-cols-[6rem_1fr] gap-y-2 rounded-md border bg-background p-4 text-sm">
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
