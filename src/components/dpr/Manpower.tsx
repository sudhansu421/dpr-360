import { manpowerByTrade } from "@/lib/domain/attendance";
import { useAttendance, useWorkers } from "@/lib/site-data";
import { useSession } from "@/lib/session";

/** Head-count by trade for a day, taken from attendance so it can't be typed twice. */
export function Manpower({ projectId, date }: { projectId: string; date: string }) {
  const { can } = useSession();
  const workers = useWorkers(projectId, { includeInactive: true });
  const attendance = useAttendance(projectId, date, date);
  if (!can("labour") && !can("dpr")) return null;
  if (workers.isPending || attendance.isPending) {
    return <div className="h-10 animate-pulse rounded bg-muted" />;
  }
  const rows = manpowerByTrade(workers.data ?? [], attendance.data ?? []);
  const total = rows.reduce((s, r) => s + r.count, 0);
  if (total === 0) {
    return <p className="text-sm text-muted-foreground">No attendance marked for this date.</p>;
  }
  return (
    <div className="flex flex-wrap gap-2 text-sm">
      {rows.map((r) => (
        <span key={r.trade} className="rounded-md border px-2.5 py-1">
          {r.trade}: <b className="tabular-nums">{r.count}</b>
        </span>
      ))}
      <span className="rounded-md bg-muted px-2.5 py-1 font-medium">
        Total: <span className="tabular-nums">{total}</span>
      </span>
    </div>
  );
}
