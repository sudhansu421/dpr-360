import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, Pencil, Plus, ShoppingCart, Trash2, Undo2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { SearchPicker, type PickerOption } from "@/components/app/SearchPicker";
import { MrStatusBadge } from "@/components/app/StatusBadge";
import { SendBackDialog, useApprove } from "@/components/material/decide";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Project } from "@/lib/current-project";
import { formatDate } from "@/lib/domain/dates";
import { formatQty } from "@/lib/domain/dpr";
import { friendlyError } from "@/lib/domain/errors";
import {
  emptyMrLine,
  HISTORY_LABEL,
  mrFormSchema,
  mrPayload,
  type MrForm,
  type MrLine,
} from "@/lib/domain/purchase";
import {
  invalidateMaterial,
  useMaterials,
  useMrs,
  useStock,
  type MrWithItems,
} from "@/lib/material-data";
import { useMe, useSession } from "@/lib/session";
import { useToday } from "@/lib/site-data";

/** Whether this user may change a request that is still open. */
function canEditMr(mr: MrWithItems, userId: string, can: (m: "material", a: "c" | "e") => boolean) {
  if (mr.status !== "pending" && mr.status !== "returned") return false;
  return can("material", "e") || (mr.created_by === userId && can("material", "c"));
}

export function RequestsTab({ project }: { project: Project }) {
  const { can } = useSession();
  const mrs = useMrs(project.id);
  const [editing, setEditing] = useState<MrWithItems | "new" | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [filter, setFilter] = useState<"open" | "all">("open");
  const all = mrs.data ?? [];
  const list = filter === "open" ? all.filter((m) => m.status !== "ordered") : all;
  const current = all.find((m) => m.id === viewing) ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant={filter === "open" ? "default" : "outline"}
          size="sm"
          onClick={() => setFilter("open")}
        >
          Open
        </Button>
        <Button
          variant={filter === "all" ? "default" : "outline"}
          size="sm"
          onClick={() => setFilter("all")}
        >
          All
        </Button>
        <div className="flex-1" />
        {can("material", "c") ? (
          <Button onClick={() => setEditing("new")}>
            <Plus className="mr-1 size-4" /> New request
          </Button>
        ) : null}
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>No.</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Materials</TableHead>
              <TableHead className="hidden md:table-cell">Needed by</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  {mrs.isPending
                    ? "Loading…"
                    : "No open requests. The site raises a request; purchase turns it into a PO."}
                </TableCell>
              </TableRow>
            ) : (
              list.map((mr) => (
                <TableRow key={mr.id} className="cursor-pointer" onClick={() => setViewing(mr.id)}>
                  <TableCell className="font-mono text-xs font-medium">
                    <button
                      type="button"
                      className="hover:underline"
                      onClick={(e) => {
                        e.stopPropagation();
                        setViewing(mr.id);
                      }}
                    >
                      {mr.no}
                    </button>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(mr.request_date)}</TableCell>
                  <TableCell className="max-w-[18rem] truncate text-sm">
                    {mr.mr_items
                      .map(
                        (i) =>
                          `${i.materials?.name ?? "?"} ${formatQty(i.qty)} ${i.materials?.unit ?? ""}`,
                      )
                      .join(", ")}
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap md:table-cell">
                    {mr.required_by ? formatDate(mr.required_by) : "—"}
                  </TableCell>
                  <TableCell>
                    <MrStatusBadge status={mr.status} />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>
      {current ? (
        <MrViewDialog
          mr={current}
          onClose={() => setViewing(null)}
          onEdit={() => {
            setViewing(null);
            setEditing(current);
          }}
        />
      ) : null}
      {editing ? (
        <MrDialog
          project={project}
          mr={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}

function MrViewDialog({
  mr,
  onClose,
  onEdit,
}: {
  mr: MrWithItems;
  onClose: () => void;
  onEdit: () => void;
}) {
  const me = useMe();
  const { can } = useSession();
  const queryClient = useQueryClient();
  const approve = useApprove("mr");
  const [returning, setReturning] = useState(false);
  const history = useQuery({
    queryKey: ["mr-history", mr.id, mr.updated_at],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("approval_history")
        .select("*")
        .eq("entity", "mr")
        .eq("entity_id", mr.id)
        .order("at");
      if (error) throw error;
      return data;
    },
  });
  const remove = useMutation({
    mutationFn: async () => {
      const { error, count } = await supabase
        .from("material_requests")
        .delete({ count: "exact" })
        .eq("id", mr.id);
      if (error) throw error;
      if (count === 0) throw new Error("not_allowed");
    },
    onSuccess: async () => {
      toast.success(`${mr.no} deleted.`);
      await invalidateMaterial(queryClient);
      onClose();
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  const isApprover = can("material", "a");
  const returnedNote = [...(history.data ?? [])]
    .reverse()
    .find((h) => h.action === "returned")?.note;

  if (returning) {
    return (
      <SendBackDialog
        kind="mr"
        id={mr.id}
        label={mr.no}
        onClose={() => {
          setReturning(false);
          onClose();
        }}
      />
    );
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3">
            Material request {mr.no} <MrStatusBadge status={mr.status} />
          </DialogTitle>
          <DialogDescription>
            Raised {formatDate(mr.request_date)}
            {mr.required_by ? ` · needed by ${formatDate(mr.required_by)}` : ""}
          </DialogDescription>
        </DialogHeader>
        {mr.status === "returned" && returnedNote ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            <b>Sent back:</b> {returnedNote}
          </div>
        ) : null}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Material</TableHead>
              <TableHead className="text-right">Qty</TableHead>
              <TableHead>Note</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {mr.mr_items.map((i) => (
              <TableRow key={i.id}>
                <TableCell>{i.materials?.name}</TableCell>
                <TableCell className="whitespace-nowrap text-right tabular-nums">
                  {formatQty(i.qty)} {i.materials?.unit}
                </TableCell>
                <TableCell className="text-muted-foreground">{i.note}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {mr.remarks ? <p className="whitespace-pre-wrap text-sm">{mr.remarks}</p> : null}
        <ul className="space-y-0.5 text-xs text-muted-foreground">
          {(history.data ?? []).map((h) => (
            <li key={h.id}>
              {new Date(h.at).toLocaleString("en-IN", {
                timeZone: me.settings.time_zone,
                dateStyle: "medium",
                timeStyle: "short",
              })}{" "}
              · {HISTORY_LABEL[h.action] ?? h.action} by {h.by_name ?? "—"}
              {h.note ? <span className="italic"> “{h.note}”</span> : null}
            </li>
          ))}
        </ul>
        <DialogFooter className="flex-wrap gap-2 sm:justify-start">
          {isApprover && mr.status === "pending" ? (
            <Button
              onClick={() => approve.mutate(mr.id, { onSuccess: onClose })}
              disabled={approve.isPending}
            >
              <Check className="mr-1 size-4" /> Approve
            </Button>
          ) : null}
          {isApprover && (mr.status === "pending" || mr.status === "approved") ? (
            <Button variant="outline" onClick={() => setReturning(true)}>
              <Undo2 className="mr-1 size-4" /> Send back
            </Button>
          ) : null}
          {mr.status === "approved" && can("purchase", "c") ? (
            <Button asChild>
              <Link to="/purchase/new" search={{ mr: mr.id }}>
                <ShoppingCart className="mr-1 size-4" /> Raise PO
              </Link>
            </Button>
          ) : null}
          {canEditMr(mr, me.profile.id, can) ? (
            <Button variant="outline" onClick={onEdit}>
              <Pencil className="mr-1 size-4" /> Edit
            </Button>
          ) : null}
          <div className="flex-1" />
          {can("material", "d") && mr.status !== "ordered" ? (
            <Button
              variant="ghost"
              className="text-destructive"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              <Trash2 className="mr-1 size-4" /> Delete
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function MrDialog({
  project,
  mr,
  onClose,
}: {
  project: Project;
  mr: MrWithItems | null;
  onClose: () => void;
}) {
  const today = useToday();
  const queryClient = useQueryClient();
  const materials = useMaterials();
  const stock = useStock(project.id);
  const [form, setForm] = useState<MrForm>(
    mr
      ? {
          request_date: mr.request_date,
          required_by: mr.required_by ?? "",
          remarks: mr.remarks ?? "",
          items: mr.mr_items.map((i) => ({
            material_id: i.material_id,
            qty: String(i.qty),
            note: i.note ?? "",
          })),
        }
      : { request_date: today, required_by: "", remarks: "", items: [{ ...emptyMrLine }] },
  );
  const [error, setError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const parsed = mrFormSchema(today).safeParse(form);
  const lineErrors = new Set(
    parsed.success
      ? []
      : parsed.error.issues.filter((i) => i.path[0] === "items").map((i) => i.path[1]),
  );

  const balances = useMemo(
    () => new Map((stock.data ?? []).map((s) => [s.material_id, s])),
    [stock.data],
  );
  const options: PickerOption[] = (materials.data ?? []).map((m) => ({
    id: m.id,
    label: m.name,
    keywords: m.category,
    hint: `${formatQty(balances.get(m.id)?.balance ?? 0)} ${m.unit} in stock`,
  }));

  const setLine = (n: number, patch: Partial<MrLine>) =>
    setForm((f) => ({ ...f, items: f.items.map((l, i) => (i === n ? { ...l, ...patch } : l)) }));

  const save = useMutation({
    mutationFn: async () => {
      const { data, error: e } = await supabase.rpc("save_mr", {
        p_mr: mrPayload(form, project.id, mr?.id),
      });
      if (e) throw e;
      return data as { no: string; status: string };
    },
    onSuccess: async (res) => {
      toast.success(
        res.status === "pending" ? `${res.no} sent for approval.` : `${res.no} saved and approved.`,
      );
      await invalidateMaterial(queryClient);
      onClose();
    },
    onError: (err) => setError(friendlyError(err)),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{mr ? `Edit ${mr.no}` : "New material request"}</DialogTitle>
          <DialogDescription>
            {project.name}. List what the site needs; purchase raises the PO once it is approved.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            setShowErrors(true);
            if (!parsed.success) {
              setError(parsed.error.issues[0]?.message ?? "Check the form.");
              return;
            }
            save.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="mr-date">Request date</Label>
              <Input
                id="mr-date"
                type="date"
                max={today}
                value={form.request_date}
                onChange={(e) => setForm((f) => ({ ...f, request_date: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mr-need">Needed by</Label>
              <Input
                id="mr-need"
                type="date"
                min={form.request_date}
                value={form.required_by}
                onChange={(e) => setForm((f) => ({ ...f, required_by: e.target.value }))}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Materials</Label>
            {form.items.map((line, n) => (
              <div key={n} className="grid grid-cols-12 gap-2">
                <div className="col-span-12 sm:col-span-6">
                  <SearchPicker
                    options={options}
                    value={line.material_id}
                    placeholder={
                      materials.data?.length === 0 ? "Add materials first" : "Pick a material"
                    }
                    empty="Not in Masters. Add the material under Masters first."
                    invalid={showErrors && lineErrors.has(n) && !line.material_id}
                    onChange={(id) => setLine(n, { material_id: id })}
                  />
                </div>
                <div className="col-span-4 sm:col-span-2">
                  <Input
                    inputMode="decimal"
                    placeholder="Qty"
                    aria-label={`Quantity, line ${n + 1}`}
                    aria-invalid={showErrors && lineErrors.has(n)}
                    value={line.qty}
                    onChange={(e) => setLine(n, { qty: e.target.value })}
                  />
                </div>
                <div className="col-span-7 sm:col-span-3">
                  <Input
                    placeholder="Note (optional)"
                    aria-label={`Note, line ${n + 1}`}
                    maxLength={200}
                    value={line.note}
                    onChange={(e) => setLine(n, { note: e.target.value })}
                  />
                </div>
                <div className="col-span-1 flex items-center">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove line ${n + 1}`}
                    disabled={form.items.length === 1}
                    onClick={() =>
                      setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== n) }))
                    }
                  >
                    <X className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={form.items.length >= 100}
              onClick={() => setForm((f) => ({ ...f, items: [...f.items, { ...emptyMrLine }] }))}
            >
              <Plus className="mr-1 size-4" /> Add line
            </Button>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mr-remarks">Remarks</Label>
            <Textarea
              id="mr-remarks"
              rows={2}
              maxLength={1000}
              value={form.remarks}
              onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))}
            />
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save request"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
