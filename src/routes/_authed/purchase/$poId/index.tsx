import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft,
  Check,
  Lock,
  LockOpen,
  PackagePlus,
  Pencil,
  Printer,
  Trash2,
  Undo2,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { RequirePerm } from "@/components/app/RequirePerm";
import { PoStateBadge } from "@/components/app/StatusBadge";
import { SendBackDialog, useApprove } from "@/components/material/decide";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentProject } from "@/lib/current-project";
import { formatDate } from "@/lib/domain/dates";
import { formatQty } from "@/lib/domain/dpr";
import { friendlyError } from "@/lib/domain/errors";
import { formatInr } from "@/lib/domain/project";
import { gstKind, HISTORY_LABEL, round2, rupeesInWords } from "@/lib/domain/purchase";
import { invalidateMaterial, usePo } from "@/lib/material-data";
import { useMe, useSession } from "@/lib/session";

export const Route = createFileRoute("/_authed/purchase/$poId/")({
  head: () => ({ meta: [{ title: "Purchase order · DPR 360" }] }),
  component: () => (
    <RequirePerm module="purchase">
      <PoView />
    </RequirePerm>
  ),
});

function PoView() {
  const { poId } = Route.useParams();
  const po = usePo(poId);
  const me = useMe();
  const { can } = useSession();
  const { projects } = useCurrentProject();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const approve = useApprove("po");
  const [returning, setReturning] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const setClosed = useMutation({
    mutationFn: async (closed: boolean) => {
      const { error } = await supabase.rpc("set_po_closed", { p_po_id: poId, p_closed: closed });
      if (error) throw error;
      return closed;
    },
    onSuccess: async (closed) => {
      toast.success(closed ? "PO closed. No more receipts against it." : "PO reopened.");
      await invalidateMaterial(queryClient);
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  const remove = useMutation({
    mutationFn: async () => {
      const { error, count } = await supabase
        .from("purchase_orders")
        .delete({ count: "exact" })
        .eq("id", poId);
      if (error) throw error;
      if (count === 0) throw new Error("not_allowed");
    },
    onSuccess: async () => {
      toast.success("PO deleted.");
      await invalidateMaterial(queryClient);
      await navigate({ to: "/purchase" });
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  if (po.isPending) return <div className="h-60 animate-pulse rounded-lg bg-muted" />;
  if (!po.data) {
    return (
      <p className="text-sm text-muted-foreground">
        This PO doesn't exist or you can't see it.{" "}
        <Link to="/purchase" className="text-primary hover:underline">
          Back to purchase orders
        </Link>
      </p>
    );
  }
  const p = po.data;
  const project = projects.find((x) => x.id === p.project_id);
  const s = me.settings;
  const party = p.parties;
  const anyReceived = p.po_items.some((l) => l.received > 0);
  const isApprover = can("purchase", "a");
  const canEdit =
    !anyReceived &&
    (isApprover ||
      (p.status !== "approved" &&
        (can("purchase", "e") || (p.created_by === me.profile.id && can("purchase", "c")))));
  const kind = gstKind(s.gstin, party?.gstin);
  const half = round2(p.totals.gst / 2);
  const returnedNote = [...p.history].reverse().find((h) => h.action === "returned")?.note;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <Button asChild variant="ghost" size="sm">
          <Link to="/purchase">
            <ArrowLeft className="mr-1 size-4" /> All POs
          </Link>
        </Button>
        <div className="flex-1" />
        {isApprover && p.status === "pending" ? (
          <Button onClick={() => approve.mutate(p.id)} disabled={approve.isPending}>
            <Check className="mr-1 size-4" /> Approve
          </Button>
        ) : null}
        {isApprover && p.status !== "returned" && !anyReceived ? (
          <Button variant="outline" onClick={() => setReturning(true)}>
            <Undo2 className="mr-1 size-4" /> Send back
          </Button>
        ) : null}
        {(p.state === "open" || p.state === "part") && can("material", "c") ? (
          <Button asChild>
            <Link to="/material" search={{ tab: "receipts", po: p.id }}>
              <PackagePlus className="mr-1 size-4" /> Receive
            </Link>
          </Button>
        ) : null}
        {canEdit ? (
          <Button asChild variant="outline">
            <Link to="/purchase/$poId/edit" params={{ poId }}>
              <Pencil className="mr-1 size-4" /> Edit
            </Link>
          </Button>
        ) : null}
        {p.status === "approved" && (can("purchase", "e") || isApprover) ? (
          <Button
            variant="outline"
            disabled={setClosed.isPending}
            onClick={() => setClosed.mutate(!p.closed)}
          >
            {p.closed ? (
              <>
                <LockOpen className="mr-1 size-4" /> Reopen
              </>
            ) : (
              <>
                <Lock className="mr-1 size-4" /> Close PO
              </>
            )}
          </Button>
        ) : null}
        <Button variant="outline" onClick={() => window.print()}>
          <Printer className="mr-1 size-4" /> Print / PDF
        </Button>
        {can("purchase", "d") && !anyReceived ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Delete PO"
            onClick={() => setDeleting(true)}
          >
            <Trash2 className="size-4 text-destructive" />
          </Button>
        ) : null}
      </div>

      {p.status === "returned" && returnedNote ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 print:hidden">
          <b>Sent back:</b> {returnedNote}
          {canEdit ? " Edit the PO and save to send it again." : ""}
        </div>
      ) : null}
      {p.status === "pending" ? (
        <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 print:block">
          Draft: waiting for approval. Don't send this PO to the supplier yet.
        </div>
      ) : null}

      <article className="space-y-6 rounded-lg border bg-background p-5 text-sm shadow-sm md:p-8 print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-4">
          <div>
            <div className="text-lg font-bold">{me.org.name}</div>
            <div className="max-w-md text-xs text-muted-foreground">
              {[s.address, s.phone, s.email].filter(Boolean).join(" · ")}
              {s.gstin ? ` · GSTIN ${s.gstin}` : ""}
            </div>
          </div>
          <div className="text-right">
            <div className="text-base font-semibold uppercase tracking-wide">Purchase Order</div>
            <div className="font-mono text-base">{p.no}</div>
            <div className="mt-1 print:hidden">
              <PoStateBadge state={p.state} />
            </div>
          </div>
        </header>

        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <div className="text-xs uppercase text-muted-foreground">To</div>
            <div className="font-semibold">{party?.name}</div>
            {party?.address ? <div className="whitespace-pre-wrap">{party.address}</div> : null}
            <div className="text-xs text-muted-foreground">
              {[party?.contact, party?.phone, party?.email].filter(Boolean).join(" · ")}
            </div>
            {party?.gstin ? <div className="text-xs">GSTIN {party.gstin}</div> : null}
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
            <Info label="PO date" value={formatDate(p.po_date)} />
            <Info label="Deliver by" value={p.delivery_by ? formatDate(p.delivery_by) : "—"} />
            <Info label="Deliver to" value={project?.name ?? "—"} />
            {project?.location ? <Info label="Site" value={project.location} /> : null}
            {p.material_requests?.no ? (
              <Info label="Request" value={p.material_requests.no} />
            ) : null}
            {p.cost_codes ? (
              <Info label="BOQ item" value={`${p.cost_codes.code} ${p.cost_codes.name}`} />
            ) : null}
          </dl>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs md:text-sm">
            <thead>
              <tr className="border-y bg-muted/40 text-left">
                <th className="px-2 py-1.5">#</th>
                <th className="px-2 py-1.5">Material</th>
                <th className="px-2 py-1.5">HSN</th>
                <th className="px-2 py-1.5 text-right">Qty</th>
                <th className="px-2 py-1.5">Unit</th>
                <th className="px-2 py-1.5 text-right">Rate</th>
                <th className="px-2 py-1.5 text-right">Amount</th>
                <th className="px-2 py-1.5 text-right print:hidden">Received</th>
              </tr>
            </thead>
            <tbody>
              {p.po_items.map((l, n) => (
                <tr key={l.id} className="border-b align-top">
                  <td className="px-2 py-1.5 text-muted-foreground">{n + 1}</td>
                  <td className="px-2 py-1.5">{l.materials?.name}</td>
                  <td className="px-2 py-1.5">{l.materials?.hsn ?? ""}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{formatQty(l.qty)}</td>
                  <td className="px-2 py-1.5">{l.materials?.unit}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{formatInr(l.rate)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {formatInr(round2(l.qty * l.rate))}
                  </td>
                  <td
                    className={`px-2 py-1.5 text-right tabular-nums print:hidden ${
                      l.received >= l.qty
                        ? "text-green-700"
                        : l.received > 0
                          ? "text-amber-700"
                          : ""
                    }`}
                  >
                    {formatQty(l.received)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="ml-auto w-full max-w-xs space-y-1">
          <Row label="Subtotal" value={formatInr(p.totals.subtotal)} />
          {kind === "cgst_sgst" ? (
            <>
              <Row label={`CGST ${p.gst_pct / 2}%`} value={formatInr(half)} />
              <Row
                label={`SGST ${p.gst_pct / 2}%`}
                value={formatInr(round2(p.totals.gst - half))}
              />
            </>
          ) : (
            <Row
              label={`${kind === "igst" ? "IGST" : "GST"} ${p.gst_pct}%`}
              value={formatInr(p.totals.gst)}
            />
          )}
          <div className="flex justify-between border-t pt-1 font-semibold">
            <span>Total</span>
            <span className="tabular-nums">{formatInr(p.totals.total)}</span>
          </div>
          <div className="text-xs italic text-muted-foreground">
            {rupeesInWords(p.totals.total)}
          </div>
        </div>

        {p.terms ? (
          <section>
            <h2 className="mb-1 font-semibold">Terms and conditions</h2>
            <p className="whitespace-pre-wrap text-muted-foreground">{p.terms}</p>
          </section>
        ) : null}

        {p.grns.length > 0 ? (
          <section className="print:hidden">
            <h2 className="mb-1 font-semibold">Receipts</h2>
            <ul className="text-xs">
              {[...p.grns]
                .sort((a, b) => a.grn_date.localeCompare(b.grn_date))
                .map((g) => (
                  <li key={g.id}>
                    {g.no} · {formatDate(g.grn_date)}
                    {g.challan_no ? ` · challan ${g.challan_no}` : ""}
                  </li>
                ))}
            </ul>
          </section>
        ) : null}

        <section className="print:break-inside-avoid">
          <ul className="space-y-1 text-xs print:hidden">
            {p.history.map((h) => (
              <li key={h.id}>
                <span className="text-muted-foreground">
                  {new Date(h.at).toLocaleString("en-IN", {
                    timeZone: s.time_zone,
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </span>{" "}
                · {HISTORY_LABEL[h.action] ?? h.action} by {h.by_name ?? "—"}
                {h.note ? <span className="italic"> “{h.note}”</span> : null}
              </li>
            ))}
          </ul>
          <div className="mt-12 hidden grid-cols-2 gap-10 text-center text-xs print:grid">
            <div className="border-t pt-1">Prepared by</div>
            <div className="border-t pt-1">Authorised signatory, {me.org.name}</div>
          </div>
        </section>
      </article>

      {returning ? (
        <SendBackDialog kind="po" id={p.id} label={p.no} onClose={() => setReturning(false)} />
      ) : null}
      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {p.no}?</AlertDialogTitle>
            <AlertDialogDescription>
              {p.material_requests?.no
                ? `Request ${p.material_requests.no} becomes open again so another PO can be raised. `
                : ""}
              The PO number isn't reused. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                remove.mutate();
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
