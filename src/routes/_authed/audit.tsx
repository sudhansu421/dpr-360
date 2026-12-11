import { useInfiniteQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useDeferredValue, useState } from "react";

import { PageHeader } from "@/components/app/PageHeader";
import { RequirePerm } from "@/components/app/RequirePerm";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authed/audit")({
  head: () => ({ meta: [{ title: "Audit Log · DPR 360" }] }),
  component: () => (
    <RequirePerm module="audit">
      <AuditPage />
    </RequirePerm>
  ),
});

const PAGE = 50;

interface AuditRow {
  id: number;
  at: string;
  user_name: string | null;
  action: string;
  entity: string;
  summary: string | null;
}

const ENTITY_LABEL: Record<string, string> = {
  organizations: "Organisation",
  org_settings: "Settings",
  roles: "Role",
  profiles: "User",
  projects: "Project",
  project_members: "Project access",
};

const ACTION_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  created: "default",
  edited: "secondary",
  deleted: "destructive",
};

function AuditPage() {
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim());

  const audit = useInfiniteQuery({
    queryKey: ["audit", q],
    initialPageParam: 0,
    getNextPageParam: (last: AuditRow[], pages) =>
      last.length === PAGE ? pages.length * PAGE : undefined,
    queryFn: async ({ pageParam }): Promise<AuditRow[]> => {
      let query = supabase
        .from("audit_log")
        .select("id, at, user_name, action, entity, summary")
        .order("at", { ascending: false })
        .range(pageParam, pageParam + PAGE - 1);
      if (q) {
        const like = `%${q.replace(/[%_,()]/g, " ")}%`;
        query = query.or(`summary.ilike.${like},user_name.ilike.${like},action.ilike.${like}`);
      }
      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
  });

  const rows = audit.data?.pages.flat() ?? [];

  return (
    <>
      <PageHeader
        title="Audit Log"
        description="Every change and sign-in, with who did it and when. Entries can't be edited or deleted."
      />
      <Input
        className="mb-3 max-w-sm"
        placeholder="Search by user, action or item"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-44">When</TableHead>
              <TableHead>User</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Item</TableHead>
              <TableHead className="hidden md:table-cell">Detail</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {audit.isPending ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  Nothing found.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="whitespace-nowrap text-xs tabular-nums">
                    {new Date(r.at).toLocaleString("en-IN", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </TableCell>
                  <TableCell>{r.user_name ?? "System"}</TableCell>
                  <TableCell>
                    <Badge variant={ACTION_VARIANT[r.action] ?? "outline"} className="capitalize">
                      {r.action.replace(/_/g, " ")}
                    </Badge>
                  </TableCell>
                  <TableCell>{ENTITY_LABEL[r.entity] ?? r.entity}</TableCell>
                  <TableCell className="hidden md:table-cell text-sm text-muted-foreground">
                    {r.summary}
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
    </>
  );
}
