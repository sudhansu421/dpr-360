import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Building2, CheckCircle2, Circle, Settings, Users } from "lucide-react";

import { PageHeader } from "@/components/app/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentProject } from "@/lib/current-project";
import { useMe, useSession } from "@/lib/session";

export const Route = createFileRoute("/_authed/")({
  head: () => ({ meta: [{ title: "Dashboard · DPR 360" }] }),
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
  ].filter((s) => s.show);

  const firstName = me.profile.full_name.split(" ")[0] ?? me.profile.full_name;

  return (
    <>
      <PageHeader title={`Hello, ${firstName}`} description={`${me.org.name} · ${me.role.name}`} />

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
              <p className="mt-4 text-xs text-muted-foreground">
                Daily Progress Reports and labour attendance arrive in Phase 2.
              </p>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </>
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
    <Card>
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
