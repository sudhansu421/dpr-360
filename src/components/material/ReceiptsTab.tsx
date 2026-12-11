import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PackagePlus, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { SearchPicker } from "@/components/app/SearchPicker";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import type { Project } from "@/lib/current-project";
import { parseAmount } from "@/lib/domain/boq";
import { formatDate } from "@/lib/domain/dates";
import { formatQty } from "@/lib/domain/dpr";
import { friendlyError } from "@/lib/domain/errors";
import { formatInr } from "@/lib/domain/project";
import { pendingQty, round2 } from "@/lib/domain/purchase";
import { invalidateMaterial, useGrns, useMaterials, useParties, usePos } from "@/lib/material-data";
import { useSession } from "@/lib/session";
import { useToday } from "@/lib/site-data";

export function ReceiptsTab({ project, poId }: { project: Project; poId?: string | undefined }) {
  const { can } = useSession();
  const queryClient = useQueryClient();
  const grns = useGrns(project.id);
  const [receiving, setReceiving] = useState(Boolean(poId));
  const [deleting, setDeleting] = useState<{ id: string; no: string } | null>(null);
  const list = grns.data ?? [];

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error, count } = await supabase.from("grns").delete({ count: "exact" }).eq("id", id);
      if (error) throw error;
      if (count === 0) throw new Error("not_allowed");
    },
    onSuccess: async () => {
      toast.success("Receipt deleted. Stock is reduced.");
      setDeleting(null);
      await invalidateMaterial(queryClient);
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center">
        <p className="text-sm text-muted-foreground">
          Every delivery gets a goods receipt (GRN). Stock goes up at the PO rate.
        </p>
        <div className="flex-1" />
        {can("material", "c") ? (
          <Button onClick={() => setReceiving(true)}>
            <PackagePlus className="mr-1 size-4" /> Receive material
          </Button>
        ) : null}
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>GRN</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Against</TableHead>
              <TableHead className="hidden md:table-cell">Supplier</TableHead>
              <TableHead>Materials</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Value</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  {grns.isPending ? "Loading…" : "Nothing received yet."}
                </TableCell>
              </TableRow>
            ) : (
              list.map((g) => {
                const value = g.material_txns.reduce(
                  (s, t) => s + round2(Number(t.qty) * Number(t.rate ?? 0)),
                  0,
                );
                return (
                  <TableRow key={g.id}>
                    <TableCell className="font-mono text-xs font-medium">{g.no}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(g.grn_date)}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {g.purchase_orders?.no ?? "Direct"}
                      {g.challan_no ? (
                        <div className="text-xs text-muted-foreground">Challan {g.challan_no}</div>
                      ) : null}
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{g.parties?.name ?? "—"}</TableCell>
                    <TableCell className="max-w-[16rem] truncate text-sm">
                      {g.material_txns
                        .map(
                          (t) =>
                            `${t.materials?.name ?? "?"} ${formatQty(Number(t.qty))} ${t.materials?.unit ?? ""}`,
                        )
                        .join(", ")}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">
                      {formatInr(value)}
                    </TableCell>
                    <TableCell>
                      {can("material", "d") ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete ${g.no}`}
                          onClick={() => setDeleting({ id: g.id, no: g.no })}
                        >
                          <Trash2 className="size-4 text-destructive" />
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>
      {receiving ? (
        <ReceiveDialog project={project} poId={poId} onClose={() => setReceiving(false)} />
      ) : null}
      <AlertDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.no}?</AlertDialogTitle>
            <AlertDialogDescription>
              The quantities it added are taken out of stock, and the PO shows them as pending
              again. Use this only for a receipt entered by mistake.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                if (deleting) remove.mutate(deleting.id);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

interface DirectLine {
  material_id: string;
  qty: string;
  rate: string;
}
const emptyDirect: DirectLine = { material_id: "", qty: "", rate: "" };

function ReceiveDialog({
  project,
  poId,
  onClose,
}: {
  project: Project;
  poId?: string | undefined;
  onClose: () => void;
}) {
  const today = useToday();
  const queryClient = useQueryClient();
  const pos = usePos(project.id);
  const materials = useMaterials();
  const parties = useParties();
  const openPos = (pos.data ?? []).filter((p) => p.state === "open" || p.state === "part");

  const [mode, setMode] = useState<"po" | "direct">("po");
  const [selectedPo, setSelectedPo] = useState(poId ?? "");
  const [qtys, setQtys] = useState<Record<string, string>>({});
  const [direct, setDirect] = useState<DirectLine[]>([{ ...emptyDirect }]);
  const [partyId, setPartyId] = useState("");
  const [date, setDate] = useState(today);
  const [challan, setChallan] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [remarks, setRemarks] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmExcess, setConfirmExcess] = useState(false);

  const po = openPos.find((p) => p.id === selectedPo);
  // With no open PO there is nothing to receive against; start on "Without a PO".
  const [modeTouched, setModeTouched] = useState(false);
  const effectiveMode =
    !modeTouched && !pos.isPending && openPos.length === 0 && !poId ? "direct" : mode;

  const buildPayload = (allowExcess: boolean) => {
    const base = {
      project_id: project.id,
      grn_date: date,
      challan_no: challan,
      vehicle_no: vehicle,
      remarks,
      ...(allowExcess ? { allow_excess: true } : {}),
    };
    if (effectiveMode === "po") {
      if (!po) throw new Error("Pick the PO this delivery is against.");
      const items = po.po_items
        .map((l) => ({ po_item_id: l.id, qty: parseAmount(qtys[l.id] ?? "") }))
        .filter((l) => l.qty !== null && l.qty > 0);
      if (items.length === 0) throw new Error("Enter the quantity received on at least one line.");
      return { ...base, po_id: po.id, items };
    }
    const lines = direct.filter((l) => l.material_id || l.qty || l.rate);
    if (lines.length === 0) throw new Error("Add at least one material.");
    for (const l of lines) {
      const q = parseAmount(l.qty);
      const r = l.rate.trim() === "" ? 0 : parseAmount(l.rate);
      if (!l.material_id) throw new Error("Pick a material on every line.");
      if (q === null || q <= 0) throw new Error("Quantities must be more than 0.");
      if (r === null || r < 0) throw new Error("Rates must be 0 or more.");
    }
    return {
      ...base,
      party_id: partyId,
      items: lines.map((l) => ({
        material_id: l.material_id,
        qty: parseAmount(l.qty),
        rate: l.rate.trim() === "" ? 0 : parseAmount(l.rate),
      })),
    };
  };

  const save = useMutation({
    mutationFn: async (allowExcess: boolean) => {
      const { data, error: e } = await supabase.rpc("receive_grn", {
        p_grn: buildPayload(allowExcess),
      });
      if (e) throw e;
      return data as { no: string };
    },
    onSuccess: async (res) => {
      toast.success(`${res.no} saved. Stock updated.`);
      await invalidateMaterial(queryClient);
      onClose();
    },
    onError: (err) => {
      if (err && typeof err === "object" && "message" in err && err.message === "over_receipt") {
        setConfirmExcess(true);
        return;
      }
      setError(friendlyError(err));
    },
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Receive material</DialogTitle>
          <DialogDescription>
            {project.name}. Enter what actually arrived on site.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            setConfirmExcess(false);
            save.mutate(false);
          }}
        >
          <Tabs
            value={effectiveMode}
            activationMode="manual"
            onValueChange={(v) => {
              setModeTouched(true);
              setMode(v as "po" | "direct");
            }}
          >
            <TabsList>
              <TabsTrigger value="po">Against a PO</TabsTrigger>
              <TabsTrigger value="direct">Without a PO</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="grn-date">Received on</Label>
              <Input
                id="grn-date"
                type="date"
                max={today}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="grn-challan">Challan / invoice no.</Label>
              <Input
                id="grn-challan"
                maxLength={60}
                value={challan}
                onChange={(e) => setChallan(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="grn-vehicle">Vehicle no.</Label>
              <Input
                id="grn-vehicle"
                maxLength={20}
                placeholder="OD02AB1234"
                value={vehicle}
                onChange={(e) => setVehicle(e.target.value.toUpperCase())}
              />
            </div>
          </div>

          {effectiveMode === "po" ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Purchase order</Label>
                {!pos.isPending && openPos.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No approved, open PO for this project. Receive it without a PO, or raise a PO
                    first.
                  </p>
                ) : null}
                <SearchPicker
                  options={openPos.map((p) => ({
                    id: p.id,
                    label: `${p.no} · ${p.parties?.name ?? ""}`,
                    hint: formatDate(p.po_date),
                  }))}
                  value={selectedPo}
                  placeholder="Pick an approved PO"
                  empty="No open PO."
                  onChange={(id) => {
                    setSelectedPo(id);
                    setQtys({});
                  }}
                />
              </div>
              {po ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Material</TableHead>
                      <TableHead className="text-right">Ordered</TableHead>
                      <TableHead className="text-right">Pending</TableHead>
                      <TableHead className="w-32 text-right">Received now</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {po.po_items.map((l) => {
                      const pending = pendingQty(l);
                      return (
                        <TableRow key={l.id}>
                          <TableCell>{l.materials?.name}</TableCell>
                          <TableCell className="whitespace-nowrap text-right tabular-nums">
                            {formatQty(l.qty)} {l.materials?.unit}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatQty(pending)}
                          </TableCell>
                          <TableCell>
                            <div className="flex gap-1">
                              <Input
                                inputMode="decimal"
                                className="text-right"
                                aria-label={`Received now, ${l.materials?.name ?? "line"}`}
                                value={qtys[l.id] ?? ""}
                                onChange={(e) => setQtys((q) => ({ ...q, [l.id]: e.target.value }))}
                              />
                              {pending > 0 ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="px-2 text-xs"
                                  title="Fill the pending quantity"
                                  onClick={() =>
                                    setQtys((q) => ({ ...q, [l.id]: String(pending) }))
                                  }
                                >
                                  All
                                </Button>
                              ) : null}
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label>Supplier (optional)</Label>
                <SearchPicker
                  options={(parties.data ?? [])
                    .filter((p) => p.kind !== "contractor")
                    .map((p) => ({ id: p.id, label: p.name }))}
                  value={partyId}
                  placeholder="Cash purchase or transfer"
                  onChange={setPartyId}
                />
              </div>
              <Label>Materials</Label>
              {direct.map((line, n) => (
                <div key={n} className="grid grid-cols-12 gap-2">
                  <div className="col-span-12 sm:col-span-6">
                    <SearchPicker
                      options={(materials.data ?? []).map((m) => ({
                        id: m.id,
                        label: m.name,
                        keywords: m.category,
                        hint: m.unit,
                      }))}
                      value={line.material_id}
                      placeholder="Pick a material"
                      onChange={(id) =>
                        setDirect((d) => d.map((l, i) => (i === n ? { ...l, material_id: id } : l)))
                      }
                    />
                  </div>
                  <Input
                    className="col-span-5 sm:col-span-2"
                    inputMode="decimal"
                    placeholder="Qty"
                    aria-label={`Quantity, line ${n + 1}`}
                    value={line.qty}
                    onChange={(e) =>
                      setDirect((d) =>
                        d.map((l, i) => (i === n ? { ...l, qty: e.target.value } : l)),
                      )
                    }
                  />
                  <Input
                    className="col-span-6 sm:col-span-3"
                    inputMode="decimal"
                    placeholder="Rate ₹ (optional)"
                    aria-label={`Rate, line ${n + 1}`}
                    value={line.rate}
                    onChange={(e) =>
                      setDirect((d) =>
                        d.map((l, i) => (i === n ? { ...l, rate: e.target.value } : l)),
                      )
                    }
                  />
                  <div className="col-span-1 flex items-center">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove line ${n + 1}`}
                      disabled={direct.length === 1}
                      onClick={() => setDirect((d) => d.filter((_, i) => i !== n))}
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
                onClick={() => setDirect((d) => [...d, { ...emptyDirect }])}
              >
                <Plus className="mr-1 size-4" /> Add line
              </Button>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="grn-remarks">Remarks</Label>
            <Input
              id="grn-remarks"
              maxLength={500}
              placeholder="Shortage, damage, quality notes"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
            />
          </div>
          {confirmExcess ? (
            <div className="flex flex-wrap items-center gap-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              <span className="flex-1">
                That is more than the quantity still pending on the PO. Receive the extra anyway?
              </span>
              <Button
                type="button"
                size="sm"
                disabled={save.isPending}
                onClick={() => save.mutate(true)}
              >
                Yes, receive extra
              </Button>
            </div>
          ) : null}
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save receipt"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
