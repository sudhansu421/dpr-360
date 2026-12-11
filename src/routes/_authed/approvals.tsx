import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Check } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app/PageHeader";
import { RequirePerm } from "@/components/app/RequirePerm";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { formatDate } from "@/lib/domain/dates";
import { friendlyError } from "@/lib/domain/errors";
import { siteKeys, usePendingDprs } from "@/lib/site-data";

export const Route = createFileRoute("/_authed/approvals")({
  head: () => ({ meta: [{ title: "Approvals · DPR 360" }] }),
  component: () => (
    <RequirePerm module="dpr" action="a">
      <Approvals />
    </RequirePerm>
  ),
});

function Approvals() {
  const pending = usePendingDprs(true);
  const queryClient = useQueryClient();

  const approve = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("decide_dpr", { p_dpr_id: id, p_decision: "approved" });
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("DPR approved.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["dpr-pending"] }),
        queryClient.invalidateQueries({ queryKey: siteKeys.dprsAll }),
        queryClient.invalidateQueries({ queryKey: ["boq"] }),
      ]);
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  const list = pending.data ?? [];

  return (
    <>
      <PageHeader
        title="Approvals"
        description="DPRs waiting for you, across all your projects. Open one to read it in full or send it back."
      />
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Project</TableHead>
              <TableHead className="hidden sm:table-cell">Prepared by</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Work items</TableHead>
              <TableHead className="w-48" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {pending.isPending ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            ) : list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  Nothing waiting. All caught up.
                </TableCell>
              </TableRow>
            ) : (
              list.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="whitespace-nowrap font-medium">
                    {formatDate(d.report_date)}
                  </TableCell>
                  <TableCell>{d.projects?.name}</TableCell>
                  <TableCell className="hidden sm:table-cell">{d.prepared_by || "—"}</TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">
                    {d.dpr_items[0]?.count ?? 0}
                  </TableCell>
                  <TableCell className="space-x-2 whitespace-nowrap text-right">
                    <Button asChild size="sm" variant="outline">
                      <Link to="/dpr/$dprId" params={{ dprId: d.id }}>
                        Open
                      </Link>
                    </Button>
                    <Button
                      size="sm"
                      disabled={approve.isPending}
                      onClick={() => approve.mutate(d.id)}
                    >
                      <Check className="mr-1 size-4" /> Approve
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
