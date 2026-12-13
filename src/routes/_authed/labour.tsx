import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  LogIn,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app/PageHeader";
import { ProjectRequired } from "@/components/app/ProjectRequired";
import { RequirePerm } from "@/components/app/RequirePerm";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
import { SearchPicker } from "@/components/app/SearchPicker";
import { useParties } from "@/lib/material-data";
import { masterOptions } from "@/lib/master-data";
import { supabase } from "@/integrations/supabase/client";
import type { Project } from "@/lib/current-project";
import { downloadCsv, getPosition, mapsLink } from "@/lib/device";
import {
  buildRegister,
  dayCredit,
  registerTotals,
  TRADES,
  type DayCredit,
} from "@/lib/domain/attendance";
import {
  datesBetween,
  formatDate,
  formatTime,
  monthBounds,
  monthLabel,
  monthOf,
  shiftMonth,
  zonedToIso,
} from "@/lib/domain/dates";
import { friendlyError } from "@/lib/domain/errors";
import { formatInr } from "@/lib/domain/project";
import { useMe, useSession } from "@/lib/session";
import {
  siteKeys,
  useAttendance,
  useToday,
  useWorkers,
  type Attendance,
  type Worker,
} from "@/lib/site-data";

export const Route = createFileRoute("/_authed/labour")({
  head: () => ({ meta: [{ title: "Labour · DPR 360" }] }),
  component: () => (
    <RequirePerm module="labour">
      <ProjectRequired>{(project) => <LabourPage project={project} />}</ProjectRequired>
    </RequirePerm>
  ),
});

function LabourPage({ project }: { project: Project }) {
  return (
    <>
      <PageHeader
        title="Labour & attendance"
        description={`${project.name} · punches use the server clock and the phone's location when allowed.`}
      />
      <Tabs defaultValue="today">
        <TabsList>
          <TabsTrigger value="today">Today</TabsTrigger>
          <TabsTrigger value="register">Register & wages</TabsTrigger>
          <TabsTrigger value="workers">Workers</TabsTrigger>
        </TabsList>
        <TabsContent value="today" className="mt-4">
          <TodayTab project={project} />
        </TabsContent>
        <TabsContent value="register" className="mt-4">
          <RegisterTab project={project} />
        </TabsContent>
        <TabsContent value="workers" className="mt-4">
          <WorkersTab project={project} />
        </TabsContent>
      </Tabs>
    </>
  );
}

function useInvalidateAttendance() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: siteKeys.attendanceAll });
}

// ---------------------------------------------------------------------------
// Today
// ---------------------------------------------------------------------------

function TodayTab({ project }: { project: Project }) {
  const { can } = useSession();
  const me = useMe();
  const today = useToday();
  const workers = useWorkers(project.id);
  const attendance = useAttendance(project.id, today, today);
  const invalidate = useInvalidateAttendance();
  const [busy, setBusy] = useState<string | null>(null);
  const tz = me.settings.time_zone;

  const byWorker = useMemo(
    () => new Map((attendance.data ?? []).map((a) => [a.worker_id, a])),
    [attendance.data],
  );
  const present = attendance.data?.length ?? 0;
  const out = (attendance.data ?? []).filter((a) => a.out_at).length;

  const punch = async (workerId: string, kind: "in" | "out") => {
    setBusy(workerId + kind);
    try {
      const pos = await getPosition();
      const { error } = await supabase.rpc("punch_worker", {
        p_worker_id: workerId,
        p_kind: kind,
        ...(pos ? { p_lat: pos.lat, p_lng: pos.lng } : {}),
      });
      if (error) throw error;
      await invalidate();
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setBusy(null);
    }
  };

  const punchAll = async (kind: "in" | "out") => {
    setBusy("all" + kind);
    try {
      const pos = await getPosition();
      const { data, error } = await supabase.rpc("punch_all", {
        p_project_id: project.id,
        p_kind: kind,
        ...(pos ? { p_lat: pos.lat, p_lng: pos.lng } : {}),
      });
      if (error) throw error;
      toast.success(`${data} worker${data === 1 ? "" : "s"} punched ${kind}.`);
      await invalidate();
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setBusy(null);
    }
  };

  const canPunch = can("labour", "c");
  const list = workers.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="text-sm">
          <span className="font-medium">{formatDate(today)}</span>
          <span className="text-muted-foreground">
            {" "}
            · {present} of {list.length} present · {out} punched out
          </span>
        </div>
        <div className="flex-1" />
        {canPunch && list.length > 0 ? (
          <>
            <Button variant="outline" disabled={busy !== null} onClick={() => void punchAll("in")}>
              <LogIn className="mr-1 size-4" /> {busy === "allin" ? "Marking…" : "Mark all in"}
            </Button>
            <Button variant="outline" disabled={busy !== null} onClick={() => void punchAll("out")}>
              <LogOut className="mr-1 size-4" /> {busy === "allout" ? "Marking…" : "Mark all out"}
            </Button>
          </>
        ) : null}
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Worker</TableHead>
              <TableHead className="hidden sm:table-cell">Trade</TableHead>
              <TableHead>In</TableHead>
              <TableHead>Out</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {workers.isPending ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            ) : list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  No workers yet. Add them on the Workers tab.
                </TableCell>
              </TableRow>
            ) : (
              list.map((w) => {
                const a = byWorker.get(w.id);
                return (
                  <TableRow key={w.id}>
                    <TableCell>
                      <div className="font-medium">{w.name}</div>
                      <div className="text-xs text-muted-foreground sm:hidden">{w.trade}</div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">{w.trade}</TableCell>
                    <TableCell className="tabular-nums">
                      <PunchTime at={a?.in_at} lat={a?.in_lat} lng={a?.in_lng} tz={tz} />
                      {a?.self_marked ? (
                        <Badge variant="secondary" className="ml-1 text-[10px]">
                          self
                        </Badge>
                      ) : null}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      <PunchTime at={a?.out_at} lat={a?.out_lat} lng={a?.out_lng} tz={tz} />
                    </TableCell>
                    <TableCell className="text-right">
                      {!canPunch ? null : !a ? (
                        <Button
                          size="sm"
                          disabled={busy !== null}
                          onClick={() => void punch(w.id, "in")}
                        >
                          {busy === w.id + "in" ? "…" : "Punch in"}
                        </Button>
                      ) : !a.out_at ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy !== null}
                          onClick={() => void punch(w.id, "out")}
                        >
                          {busy === w.id + "out" ? "…" : "Punch out"}
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">Done</span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}

function PunchTime({
  at,
  lat,
  lng,
  tz,
}: {
  at: string | null | undefined;
  lat: number | null | undefined;
  lng: number | null | undefined;
  tz: string;
}) {
  if (!at) return <span className="text-muted-foreground">—</span>;
  const link = mapsLink(lat ?? null, lng ?? null);
  return (
    <span className="inline-flex items-center gap-1">
      {formatTime(at, tz)}
      {link ? (
        <a href={link} target="_blank" rel="noreferrer" title="Where this punch was made">
          <MapPin className="size-3.5 text-muted-foreground hover:text-primary" />
        </a>
      ) : null}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Register and wages
// ---------------------------------------------------------------------------

function creditMark(c: DayCredit | undefined): { text: string; className: string; title: string } {
  if (!c) return { text: "", className: "", title: "Absent" };
  if (c.open)
    return {
      text: "P?",
      className: "bg-amber-100 text-amber-800",
      title: "No punch-out: counted as one day",
    };
  if (c.days === 1)
    return {
      text: c.otHours > 0 ? `P+${c.otHours}` : "P",
      className: "bg-green-100 text-green-800",
      title: `${c.hours} h${c.otHours ? `, ${c.otHours} h overtime` : ""}`,
    };
  if (c.days === 0.5)
    return { text: "½", className: "bg-sky-100 text-sky-800", title: `${c.hours} h: half day` };
  return {
    text: "S",
    className: "bg-red-100 text-red-700",
    title: `${c.hours} h: short of a half day`,
  };
}

function RegisterTab({ project }: { project: Project }) {
  const me = useMe();
  const { can } = useSession();
  const today = useToday();
  const [month, setMonth] = useState(monthOf(today));
  const { from, to } = monthBounds(month);
  const workers = useWorkers(project.id, { includeInactive: true });
  const attendance = useAttendance(project.id, from, to);
  const [editing, setEditing] = useState<{
    worker: Worker;
    date: string;
    record?: Attendance | undefined;
  } | null>(null);

  const rules = {
    full_day_hours: Number(me.settings.full_day_hours),
    half_day_hours: Number(me.settings.half_day_hours),
    ot_rate: Number(me.settings.ot_rate),
  };
  const dates = datesBetween(from, to);
  const records = useMemo(() => {
    const m = new Map<string, Attendance>();
    for (const a of attendance.data ?? []) m.set(`${a.worker_id}|${a.work_date}`, a);
    return m;
  }, [attendance.data]);

  const { full_day_hours, half_day_hours, ot_rate } = rules;
  const rows = useMemo(
    () =>
      buildRegister(workers.data ?? [], attendance.data ?? [], {
        full_day_hours,
        half_day_hours,
        ot_rate,
      })
        // inactive workers only appear in months they worked
        .filter((r) => r.worker.is_active || Object.keys(r.byDate).length > 0),
    [workers.data, attendance.data, full_day_hours, half_day_hours, ot_rate],
  );
  const totals = registerTotals(rows);

  const exportCsv = () =>
    downloadCsv(`${project.name} wages ${month}.csv`, [
      [
        "Worker",
        "Trade",
        "Contractor",
        ...dates.map((d) => d.slice(8)),
        "Days",
        "OT hours",
        "Daily wage",
        "Wage",
      ],
      ...rows.map((r) => [
        r.worker.name,
        r.worker.trade,
        r.worker.contractor_name ?? "",
        ...dates.map((d) => creditMark(r.byDate[d]).text),
        r.days,
        r.otHours,
        r.worker.daily_wage,
        r.wage,
      ]),
      ["Total", "", "", ...dates.map(() => ""), totals.days, totals.otHours, "", totals.wage],
    ]);

  const canEdit = can("labour", "e");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          onClick={() => setMonth(shiftMonth(month, -1))}
          aria-label="Previous month"
        >
          <ChevronLeft className="size-4" />
        </Button>
        <div className="w-40 text-center font-medium">{monthLabel(month)}</div>
        <Button
          variant="outline"
          size="icon"
          onClick={() => setMonth(shiftMonth(month, 1))}
          disabled={month >= monthOf(today)}
          aria-label="Next month"
        >
          <ChevronRight className="size-4" />
        </Button>
        <div className="flex-1" />
        <Button variant="outline" onClick={exportCsv} disabled={rows.length === 0}>
          <Download className="mr-1 size-4" /> Export wages
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Man-days" value={totals.days.toLocaleString("en-IN")} />
        <Stat label="Overtime hours" value={totals.otHours.toLocaleString("en-IN")} />
        <Stat label="Wages for the month" value={formatInr(totals.wage)} />
        <Stat
          label="Days without punch-out"
          value={String(totals.openDays)}
          warn={totals.openDays > 0}
        />
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b bg-muted/40">
              <th className="sticky left-0 z-10 min-w-36 bg-muted/40 px-3 py-2 text-left font-medium">
                Worker
              </th>
              {dates.map((d) => (
                <th
                  key={d}
                  className="w-7 px-0.5 py-2 text-center font-normal text-muted-foreground"
                >
                  {Number(d.slice(8))}
                </th>
              ))}
              <th className="px-2 py-2 text-right font-medium">Days</th>
              <th className="px-2 py-2 text-right font-medium">OT h</th>
              <th className="px-3 py-2 text-right font-medium">Wage</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={dates.length + 4} className="py-10 text-center text-muted-foreground">
                  {workers.isPending || attendance.isPending ? "Loading…" : "No workers yet."}
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.worker.id} className="border-b last:border-0">
                  <td className="sticky left-0 z-10 bg-background px-3 py-1.5">
                    <div className="font-medium">{r.worker.name}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {r.worker.trade} · {formatInr(r.worker.daily_wage)}/day
                    </div>
                  </td>
                  {dates.map((d) => {
                    const mark = creditMark(r.byDate[d]);
                    const future = d > today;
                    const worker = r.worker;
                    return (
                      <td key={d} className="px-0.5 py-1 text-center">
                        <button
                          type="button"
                          title={`${formatDate(d)}: ${mark.title}`}
                          disabled={!canEdit || future}
                          onClick={() =>
                            setEditing({
                              worker,
                              date: d,
                              record: records.get(`${worker.id}|${d}`),
                            })
                          }
                          className={`h-6 w-7 rounded text-[10px] font-semibold ${mark.className} ${
                            canEdit && !future ? "hover:ring-1 hover:ring-primary" : ""
                          } ${future ? "opacity-30" : ""}`}
                        >
                          {mark.text || (future ? "" : "·")}
                        </button>
                      </td>
                    );
                  })}
                  <td className="px-2 text-right tabular-nums">{r.days}</td>
                  <td className="px-2 text-right tabular-nums">{r.otHours || ""}</td>
                  <td className="px-3 text-right font-medium tabular-nums">{formatInr(r.wage)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Card>
      <p className="text-xs text-muted-foreground">
        P = full day ({rules.full_day_hours} h or more), ½ = half day ({rules.half_day_hours} h or
        more), S = short day (no pay), P? = no punch-out (paid as a full day until corrected), P+n =
        n hours overtime at {rules.ot_rate}× the hourly rate.{" "}
        {canEdit ? "Click a day to correct it." : ""} Change these rules in Settings.
      </p>

      {editing ? (
        <AttendanceDialog
          project={project}
          worker={editing.worker}
          date={editing.date}
          record={editing.record}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <Card className="p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-xl font-semibold tabular-nums ${warn ? "text-amber-600" : ""}`}>
        {value}
      </div>
    </Card>
  );
}

function AttendanceDialog({
  project,
  worker,
  date,
  record,
  onClose,
}: {
  project: Project;
  worker: Worker;
  date: string;
  record?: Attendance | undefined;
  onClose: () => void;
}) {
  const me = useMe();
  const { can } = useSession();
  const tz = me.settings.time_zone;
  const invalidate = useInvalidateAttendance();
  const [inTime, setInTime] = useState(record ? formatTime(record.in_at, tz) : "09:00");
  const [outTime, setOutTime] = useState(record?.out_at ? formatTime(record.out_at, tz) : "");
  const [note, setNote] = useState(record?.note ?? "");
  const rules = {
    full_day_hours: Number(me.settings.full_day_hours),
    half_day_hours: Number(me.settings.half_day_hours),
    ot_rate: Number(me.settings.ot_rate),
  };

  const inAt = /^\d{2}:\d{2}$/.test(inTime) ? zonedToIso(date, inTime, tz) : null;
  // an out time earlier than the in time means the shift ran past midnight
  let outAt: string | null = null;
  if (/^\d{2}:\d{2}$/.test(outTime) && inAt) {
    outAt = zonedToIso(date, outTime, tz);
    if (outAt <= inAt) outAt = new Date(new Date(outAt).getTime() + 86_400_000).toISOString();
  }
  const preview = inAt ? dayCredit({ in_at: inAt, out_at: outAt }, rules) : null;

  const save = useMutation({
    mutationFn: async () => {
      if (!inAt) throw new Error("Enter the in time.");
      const values = { in_at: inAt, out_at: outAt, note: note.trim() || null };
      if (record) {
        const { error } = await supabase.from("attendance").update(values).eq("id", record.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("attendance")
          .insert({ ...values, project_id: project.id, worker_id: worker.id, work_date: date });
        if (error) throw error;
      }
    },
    onSuccess: async () => {
      toast.success("Attendance saved.");
      await invalidate();
      onClose();
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  const remove = useMutation({
    mutationFn: async () => {
      if (!record) return;
      const { error, count } = await supabase
        .from("attendance")
        .delete({ count: "exact" })
        .eq("id", record.id);
      if (error) throw error;
      if (count === 0) throw new Error("not_allowed");
    },
    onSuccess: async () => {
      toast.success("Marked absent.");
      await invalidate();
      onClose();
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {worker.name} · {formatDate(date)}
          </DialogTitle>
          <DialogDescription>
            {record ? "Correct the punch times." : "Add attendance for a day that wasn't punched."}{" "}
            The change is kept in the audit log.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="att-in">In</Label>
            <Input
              id="att-in"
              type="time"
              value={inTime}
              onChange={(e) => setInTime(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="att-out">Out</Label>
            <Input
              id="att-out"
              type="time"
              value={outTime}
              onChange={(e) => setOutTime(e.target.value)}
            />
          </div>
          <div className="col-span-2 space-y-1.5">
            <Label htmlFor="att-note">Reason / note</Label>
            <Input
              id="att-note"
              value={note}
              maxLength={200}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
        {preview ? (
          <p className="text-sm text-muted-foreground">
            {preview.open
              ? "No out time: counts as one day."
              : `${preview.hours} h → ${preview.days === 1 ? "full day" : preview.days === 0.5 ? "half day" : "short day (no pay)"}${preview.otHours ? `, ${preview.otHours} h overtime` : ""}.`}
          </p>
        ) : null}
        <DialogFooter className="gap-2 sm:justify-between">
          {record && can("labour", "d") ? (
            <Button
              variant="ghost"
              className="text-destructive"
              onClick={() => remove.mutate()}
              disabled={remove.isPending}
            >
              <Trash2 className="mr-1 size-4" /> Mark absent
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending || !inAt}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Workers
// ---------------------------------------------------------------------------

function WorkersTab({ project }: { project: Project }) {
  const { can } = useSession();
  const workers = useWorkers(project.id, { includeInactive: true });
  const [editing, setEditing] = useState<Worker | "new" | null>(null);
  const list = workers.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-center">
        <p className="text-sm text-muted-foreground">
          {list.filter((w) => w.is_active).length} active workers. Mark a worker inactive when they
          leave; their attendance stays in the register.
        </p>
        <div className="flex-1" />
        {can("labour", "c") ? (
          <Button onClick={() => setEditing("new")}>
            <Plus className="mr-1 size-4" /> Add worker
          </Button>
        ) : null}
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Trade</TableHead>
              <TableHead className="hidden md:table-cell">Contractor</TableHead>
              <TableHead className="hidden md:table-cell">Phone</TableHead>
              <TableHead className="text-right">Daily wage</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  {workers.isPending ? "Loading…" : "No workers yet."}
                </TableCell>
              </TableRow>
            ) : (
              list.map((w) => (
                <TableRow key={w.id} className={w.is_active ? "" : "opacity-60"}>
                  <TableCell>
                    <div className="font-medium">{w.name}</div>
                    {w.id_ref ? (
                      <div className="text-xs text-muted-foreground">ID: {w.id_ref}</div>
                    ) : null}
                  </TableCell>
                  <TableCell>{w.trade}</TableCell>
                  <TableCell className="hidden md:table-cell">
                    {w.contractor_name || "Direct"}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{w.phone || "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatInr(w.daily_wage)}
                  </TableCell>
                  <TableCell>
                    <Badge variant={w.is_active ? "default" : "secondary"}>
                      {w.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {can("labour", "e") ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${w.name}`}
                        onClick={() => setEditing(w)}
                      >
                        <Pencil className="size-4" />
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
          {list.length > 0 ? (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={7} className="text-xs font-normal text-muted-foreground">
                  Daily wage bill for active workers:{" "}
                  {formatInr(list.filter((w) => w.is_active).reduce((s, w) => s + w.daily_wage, 0))}
                </TableCell>
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
      </Card>
      {editing ? (
        <WorkerDialog
          projectId={project.id}
          worker={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}

interface WorkerForm {
  name: string;
  trade: string;
  phone: string;
  daily_wage: string;
  contractor_id: string;
  id_ref: string;
  is_active: boolean;
}

function WorkerDialog({
  projectId,
  worker,
  onClose,
}: {
  projectId: string;
  worker: Worker | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<WorkerForm>(
    worker
      ? {
          name: worker.name,
          trade: worker.trade,
          phone: worker.phone ?? "",
          daily_wage: String(worker.daily_wage),
          contractor_id: worker.contractor_id ?? "",
          id_ref: worker.id_ref ?? "",
          is_active: worker.is_active,
        }
      : {
          name: "",
          trade: "Helper",
          phone: "",
          daily_wage: "",
          contractor_id: "",
          id_ref: "",
          is_active: true,
        },
  );
  const parties = useParties({ includeInactive: true });
  const contractorOptions = [
    { id: "", label: "Direct (no contractor)" },
    ...masterOptions(
      (parties.data ?? []).filter((p) => p.kind !== "supplier"),
      form.contractor_id,
    ),
  ];
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof WorkerForm>(k: K, v: WorkerForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const save = useMutation({
    mutationFn: async () => {
      const wage = form.daily_wage.trim() === "" ? 0 : Number(form.daily_wage.replace(/,/g, ""));
      if (form.name.trim().length < 2) throw new Error("Enter the worker's name.");
      if (form.trade.trim().length < 2) throw new Error("Enter a trade.");
      if (!Number.isFinite(wage) || wage < 0 || wage > 100000)
        throw new Error("Enter a daily wage between 0 and 1,00,000.");
      if (form.phone && !/^[+\d][\d\s-]{5,19}$/.test(form.phone.trim()))
        throw new Error("Enter a valid phone number.");
      const values = {
        name: form.name.trim(),
        trade: form.trade.trim(),
        phone: form.phone.trim() || null,
        daily_wage: wage,
        contractor_id: form.contractor_id || null,
        id_ref: form.id_ref.trim() || null,
        is_active: form.is_active,
      };
      if (worker) {
        const { error: e } = await supabase.from("workers").update(values).eq("id", worker.id);
        if (e) throw e;
      } else {
        const { error: e } = await supabase
          .from("workers")
          .insert({ ...values, project_id: projectId });
        if (e) throw e;
      }
    },
    onSuccess: async () => {
      toast.success(worker ? "Worker updated." : "Worker added.");
      await queryClient.invalidateQueries({ queryKey: siteKeys.workers(projectId) });
      onClose();
    },
    onError: (err) => setError(friendlyError(err)),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{worker ? `Edit ${worker.name}` : "Add worker"}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            save.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="wk-name">Name *</Label>
              <Input
                id="wk-name"
                value={form.name}
                autoFocus={!worker}
                onChange={(e) => set("name", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wk-trade">Trade *</Label>
              <Input
                id="wk-trade"
                list="wk-trades"
                value={form.trade}
                onChange={(e) => set("trade", e.target.value)}
              />
              <datalist id="wk-trades">
                {TRADES.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wk-wage">Daily wage (₹)</Label>
              <Input
                id="wk-wage"
                inputMode="decimal"
                value={form.daily_wage}
                onChange={(e) => set("daily_wage", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wk-contractor">Contractor</Label>
              <SearchPicker
                id="wk-contractor"
                options={contractorOptions}
                value={form.contractor_id}
                placeholder="Direct (no contractor)"
                empty="Not in Masters. Add the contractor under Masters, Vendors."
                onChange={(id) => set("contractor_id", id)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wk-phone">Phone</Label>
              <Input
                id="wk-phone"
                inputMode="tel"
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wk-id">ID reference</Label>
              <Input
                id="wk-id"
                placeholder="Last 4 of Aadhaar, badge no."
                maxLength={40}
                value={form.id_ref}
                onChange={(e) => set("id_ref", e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2 self-end pb-2">
              <Switch
                id="wk-active"
                checked={form.is_active}
                onCheckedChange={(v) => set("is_active", v)}
              />
              <Label htmlFor="wk-active">Active</Label>
            </div>
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
