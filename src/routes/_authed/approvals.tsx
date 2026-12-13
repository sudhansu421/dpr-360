import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Check, Undo2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/app/PageHeader";
import { SendBackPaymentDialog, useApprovePayment } from "@/components/finance/decide";
import { useApprove } from "@/components/material/decide";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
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
import { formatDate } from "@/lib/domain/dates";
import { friendlyError } from "@/lib/domain/errors";
import { formatInr } from "@/lib/domain/project";
import { PAY_MODE_LABEL } from "@/lib/domain/finance";
import { usePendingPayments } from "@/lib/finance-data";
import { usePendingMrs, usePendingPos } from "@/lib/material-data";
import { useSession } from "@/lib/session";
import { siteKeys, usePendingDprs } from "@/lib/site-data";

export const Route = createFileRoute("/_authed/approvals")({
  head: () => ({ meta: [{ title: "Approvals · Nirvanta" }] }),
  component: Approvals,
});

function Approvals() {
  const { can } = useSession();
  const canDpr = can("dpr", "a");
  const canMr = can("material", "a");
  const canPo = can("purchase", "a");
  const canPay = can("payments", "a");

  if (!canDpr && !canMr && !canPo && !canPay) {
    return (
      <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
        Your role doesn't include approving anything. Ask your Admin if you need it.
      </div>
    );
  }
  return (
    <>
      <PageHeader
        title="Approvals"
        description="Everything waiting for you, across all your projects. Open one to read it in full or send it back."
      />
      <div className="space-y-6">
        {canDpr ? <DprSection /> : null}
        {canMr ? <MrSection /> : null}
        {canPo ? <PoSection /> : null}
        {canPay ? <PaymentSection /> : null}
      </div>
    </>
  );
}

function Section({
  title,
  count,
  loading,
  head,
  children,
}: {
  title: string;
  count: number;
  loading: boolean;
  head: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="overflow-hidden">
      <CardHeader className="py-3">
        <CardTitle className="text-base">
          {title} {count ? <span className="text-muted-foreground">({count})</span> : null}
        </CardTitle>
      </CardHeader>
      <Table>
        <TableHeader>
          <TableRow>{head}</TableRow>
        </TableHeader>
        <TableBody>
          {loading || count === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="py-6 text-center text-muted-foreground">
                {loading ? "Loading…" : "Nothing waiting. All caught up."}
              </TableCell>
            </TableRow>
          ) : (
            children
          )}
        </TableBody>
      </Table>
    </Card>
  );
}

function DprSection() {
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
    <Section
      title="Daily progress reports"
      count={list.length}
      loading={pending.isPending}
      head={
        <>
          <TableHead>Date</TableHead>
          <TableHead>Project</TableHead>
          <TableHead className="hidden sm:table-cell">Prepared by</TableHead>
          <TableHead className="hidden text-right sm:table-cell">Work items</TableHead>
          <TableHead className="w-48" />
        </>
      }
    >
      {list.map((d) => (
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
            <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate(d.id)}>
              <Check className="mr-1 size-4" /> Approve
            </Button>
          </TableCell>
        </TableRow>
      ))}
    </Section>
  );
}

/** Opening a request switches to its project, so the Material page shows it. */
function useOpenInProject() {
  const { current, setCurrent } = useCurrentProject();
  return (projectId: string) => {
    if (current?.id !== projectId) setCurrent(projectId);
  };
}

function MrSection() {
  const pending = usePendingMrs(true);
  const approve = useApprove("mr");
  const open = useOpenInProject();
  const list = pending.data ?? [];
  return (
    <Section
      title="Material requests"
      count={list.length}
      loading={pending.isPending}
      head={
        <>
          <TableHead>Request</TableHead>
          <TableHead>Project</TableHead>
          <TableHead className="hidden sm:table-cell">Needed by</TableHead>
          <TableHead className="hidden text-right sm:table-cell">Lines</TableHead>
          <TableHead className="w-48" />
        </>
      }
    >
      {list.map((m) => (
        <TableRow key={m.id}>
          <TableCell className="whitespace-nowrap">
            <span className="font-mono text-xs font-medium">{m.no}</span>{" "}
            <span className="text-muted-foreground">{formatDate(m.request_date)}</span>
          </TableCell>
          <TableCell>{m.projects?.name}</TableCell>
          <TableCell className="hidden sm:table-cell">
            {m.required_by ? formatDate(m.required_by) : "—"}
          </TableCell>
          <TableCell className="hidden text-right tabular-nums sm:table-cell">
            {m.mr_items[0]?.count ?? 0}
          </TableCell>
          <TableCell className="space-x-2 whitespace-nowrap text-right">
            <Button asChild size="sm" variant="outline">
              <Link to="/material" search={{ tab: "requests" }} onClick={() => open(m.project_id)}>
                Open
              </Link>
            </Button>
            <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate(m.id)}>
              <Check className="mr-1 size-4" /> Approve
            </Button>
          </TableCell>
        </TableRow>
      ))}
    </Section>
  );
}

function PoSection() {
  const pending = usePendingPos(true);
  const approve = useApprove("po");
  const list = pending.data ?? [];
  return (
    <Section
      title="Purchase orders"
      count={list.length}
      loading={pending.isPending}
      head={
        <>
          <TableHead>PO</TableHead>
          <TableHead>Project</TableHead>
          <TableHead className="hidden sm:table-cell">Supplier</TableHead>
          <TableHead className="text-right">Total</TableHead>
          <TableHead className="w-48" />
        </>
      }
    >
      {list.map((p) => (
        <TableRow key={p.id}>
          <TableCell className="whitespace-nowrap">
            <span className="font-mono text-xs font-medium">{p.no}</span>{" "}
            <span className="text-muted-foreground">{formatDate(p.po_date)}</span>
          </TableCell>
          <TableCell>{p.projects?.name}</TableCell>
          <TableCell className="hidden sm:table-cell">{p.parties?.name}</TableCell>
          <TableCell className="text-right tabular-nums">{formatInr(p.totals.total)}</TableCell>
          <TableCell className="space-x-2 whitespace-nowrap text-right">
            <Button asChild size="sm" variant="outline">
              <Link to="/purchase/$poId" params={{ poId: p.id }}>
                Open
              </Link>
            </Button>
            <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate(p.id)}>
              <Check className="mr-1 size-4" /> Approve
            </Button>
          </TableCell>
        </TableRow>
      ))}
    </Section>
  );
}

function PaymentSection() {
  const pending = usePendingPayments(true);
  const approve = useApprovePayment();
  const open = useOpenInProject();
  const [sendingBack, setSendingBack] = useState<{ id: string; no: string } | null>(null);
  const list = pending.data ?? [];
  return (
    <>
      <Section
        title="Payments"
        count={list.length}
        loading={pending.isPending}
        head={
          <>
            <TableHead>Payment</TableHead>
            <TableHead>Project</TableHead>
            <TableHead className="hidden sm:table-cell">Paid to</TableHead>
            <TableHead className="text-right">Amount</TableHead>
            <TableHead className="w-48" />
          </>
        }
      >
        {list.map((p) => (
          <TableRow key={p.id}>
            <TableCell className="whitespace-nowrap">
              <span className="font-mono text-xs font-medium">{p.no}</span>{" "}
              <span className="text-muted-foreground">{formatDate(p.pay_date)}</span>
            </TableCell>
            <TableCell>{p.projects?.name}</TableCell>
            <TableCell className="hidden sm:table-cell">
              {p.parties?.name ?? p.expense_heads?.name}
              <div className="text-xs text-muted-foreground">
                {[p.bills ? `Bill ${p.bills.bill_no}` : "Advance", PAY_MODE_LABEL[p.mode], p.ref]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            </TableCell>
            <TableCell className="text-right tabular-nums">{formatInr(p.amount)}</TableCell>
            <TableCell className="space-x-2 whitespace-nowrap text-right">
              <Button asChild size="sm" variant="outline">
                <Link
                  to="/payments"
                  search={{ tab: "payments" }}
                  onClick={() => open(p.project_id)}
                >
                  Open
                </Link>
              </Button>
              <Button
                size="icon"
                variant="ghost"
                aria-label="Send payment back"
                className="size-8"
                onClick={() => setSendingBack({ id: p.id, no: p.no })}
              >
                <Undo2 className="size-4" />
              </Button>
              <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate(p.id)}>
                <Check className="mr-1 size-4" /> Approve
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </Section>
      {sendingBack ? (
        <SendBackPaymentDialog
          id={sendingBack.id}
          label={sendingBack.no}
          onClose={() => setSendingBack(null)}
        />
      ) : null}
    </>
  );
}
