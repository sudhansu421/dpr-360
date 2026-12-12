import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app/PageHeader";
import { RequirePerm } from "@/components/app/RequirePerm";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentProject } from "@/lib/current-project";
import { downloadCsv } from "@/lib/device";
import { addDays } from "@/lib/domain/dates";
import { AUDIT_ENTITY_LABEL, auditChanges, type AuditChange } from "@/lib/domain/audit";
import { friendlyError } from "@/lib/domain/errors";
import { useMe } from "@/lib/session";

export const Route = createFileRoute("/_authed/audit")({
  head: () => ({ meta: [{ title: "Audit Log · DPR 360" }] }),
  component: () => (
    <RequirePerm module="audit">
      <AuditPage />
    </RequirePerm>
  ),
});

const PAGE = 50;
const ALL = "__all";
const ORG = "__org";
const EXPORT_LIMIT = 5000;

interface AuditRow {
  id: number;
  at: string;
  user_name: string | null;
  action: string;
  entity: string;
  summary: string | null;
  project_id: string | null;
}

const ACTION_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  created: "default",
  edited: "secondary",
  deleted: "destructive",
};

const when = (at: string, tz: string) =>
  new Date(at).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: tz,
  });

function AuditPage() {
  const me = useMe();
  const tz = me.settings.time_zone || "Asia/Kolkata";
  const today = me.today ?? new Date().toISOString().slice(0, 10);
  const { projects } = useCurrentProject();
  const [search, setSearch] = useState("");
  const [site, setSite] = useState(ALL);
  const [entity, setEntity] = useState(ALL);
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const [open, setOpen] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const q = useDeferredValue(search.trim());
  const filters = { q, site, entity, from, to };

  // Dates are the org's calendar days; turn them into instants with the org's offset.
  const startIso = new Date(`${from}T00:00:00${offsetOf(tz, from)}`).toISOString();
  const endIso = new Date(`${addDays(to, 1)}T00:00:00${offsetOf(tz, to)}`).toISOString();

  const buildQuery = (columns: string) => {
    let query = supabase
      .from("audit_log")
      .select(columns)
      .gte("at", startIso)
      .lt("at", endIso)
      .order("at", { ascending: false });
    if (site === ORG) query = query.is("project_id", null);
    else if (site !== ALL) query = query.eq("project_id", site);
    if (entity !== ALL) query = query.eq("entity", entity);
    if (q) {
      const like = `%${q.replace(/[%_,()]/g, " ")}%`;
      query = query.or(`summary.ilike.${like},user_name.ilike.${like},action.ilike.${like}`);
    }
    return query;
  };

  const audit = useInfiniteQuery({
    queryKey: ["audit", filters],
    initialPageParam: 0,
    getNextPageParam: (last: AuditRow[], pages) =>
      last.length === PAGE ? pages.length * PAGE : undefined,
    queryFn: async ({ pageParam }): Promise<AuditRow[]> => {
      const { data, error } = await buildQuery(
        "id, at, user_name, action, entity, summary, project_id",
      ).range(pageParam, pageParam + PAGE - 1);
      if (error) throw error;
      return data as unknown as AuditRow[];
    },
  });

  const rows = audit.data?.pages.flat() ?? [];
  const siteName = (id: string | null) =>
    id ? (projects.find((p) => p.id === id)?.name ?? "Deleted site") : "";

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { data, error } = await buildQuery(
        "at, user_name, action, entity, summary, project_id",
      ).limit(EXPORT_LIMIT);
      if (error) throw error;
      const list = data as unknown as Omit<AuditRow, "id">[];
      downloadCsv(`${me.org.name} audit log ${from} to ${to}.csv`, [
        ["When", "User", "Action", "Item type", "Item", "Site"],
        ...list.map((r) => [
          when(r.at, tz),
          r.user_name ?? "System",
          r.action.replace(/_/g, " "),
          AUDIT_ENTITY_LABEL[r.entity] ?? r.entity,
          r.summary,
          siteName(r.project_id),
        ]),
      ]);
      if (list.length === EXPORT_LIMIT) {
        toast.message(`Only the latest ${EXPORT_LIMIT} entries were exported. Narrow the dates.`);
      }
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Audit Log"
        description="Every change and sign-in, with who did it and when. Entries can't be edited or deleted."
        actions={
          <Button variant="outline" onClick={() => void exportCsv()} disabled={exporting}>
            <Download className="mr-1 size-4" /> {exporting ? "Exporting…" : "CSV"}
          </Button>
        }
      />
      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="space-y-1 lg:col-span-2">
          <Label htmlFor="audit-q">Search</Label>
          <Input
            id="audit-q"
            placeholder="User, action or item"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label>Site</Label>
          <Select value={site} onValueChange={setSite}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All sites and company</SelectItem>
              <SelectItem value={ORG}>Company-wide only</SelectItem>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label>Item type</Label>
          <Select value={entity} onValueChange={setEntity}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All types</SelectItem>
              {Object.entries(AUDIT_ENTITY_LABEL)
                .sort((a, b) => a[1].localeCompare(b[1]))
                .map(([k, v]) => (
                  <SelectItem key={k} value={k}>
                    {v}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex gap-2">
          <div className="flex-1 space-y-1">
            <Label htmlFor="audit-from">From</Label>
            <Input
              id="audit-from"
              type="date"
              value={from}
              max={to}
              onChange={(e) => e.target.value && setFrom(e.target.value)}
            />
          </div>
          <div className="flex-1 space-y-1">
            <Label htmlFor="audit-to">To</Label>
            <Input
              id="audit-to"
              type="date"
              value={to}
              min={from}
              max={today}
              onChange={(e) => e.target.value && setTo(e.target.value)}
            />
          </div>
        </div>
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-44">When</TableHead>
              <TableHead>User</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Item</TableHead>
              <TableHead className="hidden md:table-cell">Detail</TableHead>
              <TableHead className="hidden lg:table-cell">Site</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {audit.isPending ? (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            ) : audit.isError ? (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-destructive">
                  {friendlyError(audit.error)}
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                  Nothing found.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r) => (
                <TableRow key={r.id} className="cursor-pointer" onClick={() => setOpen(r.id)}>
                  <TableCell className="whitespace-nowrap text-xs tabular-nums">
                    {when(r.at, tz)}
                  </TableCell>
                  <TableCell>{r.user_name ?? "System"}</TableCell>
                  <TableCell>
                    <Badge variant={ACTION_VARIANT[r.action] ?? "outline"} className="capitalize">
                      {r.action.replace(/_/g, " ")}
                    </Badge>
                  </TableCell>
                  <TableCell>{AUDIT_ENTITY_LABEL[r.entity] ?? r.entity}</TableCell>
                  <TableCell className="hidden md:table-cell text-sm text-muted-foreground">
                    {r.summary}
                  </TableCell>
                  <TableCell className="hidden lg:table-cell text-sm text-muted-foreground">
                    {siteName(r.project_id)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>
      {audit.hasNextPage ? (
        <div className="mt-4 flex justify-center">
          <Button
            variant="outline"
            onClick={() => void audit.fetchNextPage()}
            disabled={audit.isFetchingNextPage}
          >
            {audit.isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
        </div>
      ) : null}
      {open !== null ? (
        <AuditDetail id={open} tz={tz} siteName={siteName} onClose={() => setOpen(null)} />
      ) : null}
    </>
  );
}

function AuditDetail({
  id,
  tz,
  siteName,
  onClose,
}: {
  id: number;
  tz: string;
  siteName: (id: string | null) => string;
  onClose: () => void;
}) {
  const detail = useQuery({
    queryKey: ["audit-entry", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("audit_log")
        .select("id, at, user_name, action, entity, summary, project_id, old_data, new_data")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Entry not found.");
      return { row: data, changes: auditChanges(data.old_data, data.new_data) };
    },
  });
  const state = detail.data;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Change details</DialogTitle>
          {state ? (
            <DialogDescription>
              {state.row.user_name ?? "System"} · {state.row.action.replace(/_/g, " ")} ·{" "}
              {AUDIT_ENTITY_LABEL[state.row.entity] ?? state.row.entity} · {when(state.row.at, tz)}
              {state.row.project_id ? ` · ${siteName(state.row.project_id)}` : ""}
            </DialogDescription>
          ) : null}
        </DialogHeader>
        {detail.isPending ? (
          <div className="h-24 animate-pulse rounded bg-muted" />
        ) : !state ? (
          <p className="text-sm text-destructive">{friendlyError(detail.error)}</p>
        ) : state.changes.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {state.row.summary || "No field details."}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-1.5 pr-2">Field</th>
                <th className="py-1.5 pr-2">Before</th>
                <th className="py-1.5">After</th>
              </tr>
            </thead>
            <tbody>
              {state.changes.map((c) => (
                <tr key={c.field} className="border-b align-top">
                  <td className="py-1.5 pr-2 font-medium">{c.label}</td>
                  <td className="break-all py-1.5 pr-2 text-muted-foreground">{c.before}</td>
                  <td className="break-all py-1.5">{c.after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** "+05:30" for the zone on that date. */
function offsetOf(timeZone: string, date: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "longOffset",
    }).formatToParts(new Date(`${date}T12:00:00Z`));
    const name = parts.find((p) => p.type === "timeZoneName")?.value ?? "GMT";
    const m = /GMT([+-]\d{2}:\d{2})/.exec(name);
    return m?.[1] ?? "+00:00";
  } catch {
    return "+00:00";
  }
}
