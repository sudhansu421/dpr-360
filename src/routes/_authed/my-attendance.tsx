import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { LogIn, LogOut, MapPin } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app/PageHeader";
import { RequirePerm } from "@/components/app/RequirePerm";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { getPosition } from "@/lib/device";
import { dayCredit } from "@/lib/domain/attendance";
import { formatDate, formatTime, monthBounds, monthOf } from "@/lib/domain/dates";
import { friendlyError } from "@/lib/domain/errors";
import { useMe } from "@/lib/session";
import { useToday } from "@/lib/site-data";

export const Route = createFileRoute("/_authed/my-attendance")({
  head: () => ({ meta: [{ title: "My attendance · Nirvanta" }] }),
  component: () => (
    <RequirePerm module="myatt">
      <MyAttendance />
    </RequirePerm>
  ),
});

function MyAttendance() {
  const me = useMe();
  const today = useToday();
  const queryClient = useQueryClient();
  const workerId = me.profile.worker_id;
  const tz = me.settings.time_zone;
  const { from, to } = monthBounds(monthOf(today));
  const [busy, setBusy] = useState(false);

  const worker = useQuery({
    queryKey: ["my-worker", workerId],
    enabled: Boolean(workerId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("workers")
        .select("id, name, trade, project_id, projects(name)")
        .eq("id", workerId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const records = useQuery({
    queryKey: ["my-attendance", workerId, from, to],
    enabled: Boolean(workerId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("attendance")
        .select("*")
        .eq("worker_id", workerId!)
        .gte("work_date", from)
        .lte("work_date", to)
        .order("work_date", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  if (!workerId) {
    return (
      <>
        <PageHeader title="My attendance" />
        <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
          Your login isn't linked to a worker yet. Ask your site in-charge or Admin to link it in
          Users & Access.
        </div>
      </>
    );
  }

  const todayRec = records.data?.find((r) => r.work_date === today);
  const rules = {
    full_day_hours: Number(me.settings.full_day_hours),
    half_day_hours: Number(me.settings.half_day_hours),
    ot_rate: Number(me.settings.ot_rate),
  };
  const monthDays = (records.data ?? []).reduce((s, r) => s + dayCredit(r, rules).days, 0);

  const punch = async (kind: "in" | "out") => {
    setBusy(true);
    try {
      const pos = await getPosition();
      if (!pos) toast.message("Location not available. The punch is saved without it.");
      const { error } = await supabase.rpc("punch_worker", {
        p_worker_id: workerId,
        p_kind: kind,
        ...(pos ? { p_lat: pos.lat, p_lng: pos.lng } : {}),
      });
      if (error) throw error;
      toast.success(kind === "in" ? "Punched in." : "Punched out.");
      await queryClient.invalidateQueries({ queryKey: ["my-attendance"] });
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="My attendance"
        description={
          worker.data
            ? `${worker.data.name} · ${worker.data.trade} · ${worker.data.projects?.name ?? ""}`
            : undefined
        }
      />
      <Card className="mx-auto max-w-md">
        <CardContent className="space-y-5 p-6 text-center">
          <div className="text-sm text-muted-foreground">{formatDate(today)}</div>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-lg bg-muted/50 p-3">
              <div className="text-xs text-muted-foreground">In</div>
              <div className="text-2xl font-semibold tabular-nums">
                {todayRec ? formatTime(todayRec.in_at, tz) : "—"}
              </div>
            </div>
            <div className="rounded-lg bg-muted/50 p-3">
              <div className="text-xs text-muted-foreground">Out</div>
              <div className="text-2xl font-semibold tabular-nums">
                {todayRec?.out_at ? formatTime(todayRec.out_at, tz) : "—"}
              </div>
            </div>
          </div>
          {records.isPending ? null : !todayRec ? (
            <Button
              size="lg"
              className="h-16 w-full text-lg"
              disabled={busy}
              onClick={() => void punch("in")}
            >
              <LogIn className="mr-2 size-5" /> {busy ? "Getting location…" : "Punch in"}
            </Button>
          ) : !todayRec.out_at ? (
            <Button
              size="lg"
              variant="outline"
              className="h-16 w-full text-lg"
              disabled={busy}
              onClick={() => void punch("out")}
            >
              <LogOut className="mr-2 size-5" /> {busy ? "Getting location…" : "Punch out"}
            </Button>
          ) : (
            <p className="text-sm font-medium text-green-700">Done for today.</p>
          )}
          <p className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            <MapPin className="size-3" /> Your location is saved with each punch when your phone
            allows it.
          </p>
        </CardContent>
      </Card>

      <h2 className="mb-2 mt-8 text-sm font-medium">
        This month: {monthDays} day{monthDays === 1 ? "" : "s"}
      </h2>
      <Card className="divide-y">
        {(records.data ?? []).length === 0 ? (
          <div className="p-6 text-center text-sm text-muted-foreground">
            No attendance this month yet.
          </div>
        ) : (
          (records.data ?? []).map((r) => {
            const c = dayCredit(r, rules);
            return (
              <div key={r.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <span>{formatDate(r.work_date)}</span>
                <span className="tabular-nums text-muted-foreground">
                  {formatTime(r.in_at, tz)} – {r.out_at ? formatTime(r.out_at, tz) : "…"}
                </span>
                <span className="w-24 text-right">
                  {c.open
                    ? "Open"
                    : c.days === 1
                      ? "Full day"
                      : c.days === 0.5
                        ? "Half day"
                        : "Short"}
                  {c.otHours ? ` +${c.otHours}h` : ""}
                </span>
              </div>
            );
          })
        )}
      </Card>
    </>
  );
}
