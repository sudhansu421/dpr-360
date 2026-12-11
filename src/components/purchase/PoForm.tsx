import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { SearchPicker } from "@/components/app/SearchPicker";
import { PartyDialog } from "@/components/purchase/SuppliersTab";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Project } from "@/lib/current-project";
import { formatQty } from "@/lib/domain/dpr";
import { friendlyError } from "@/lib/domain/errors";
import { formatInr } from "@/lib/domain/project";
import {
  emptyPoLine,
  formLineNumbers,
  GST_RATES,
  poFormSchema,
  poPayload,
  poTotals,
  round2,
  type PoForm as PoFormValues,
  type PoLine,
} from "@/lib/domain/purchase";
import {
  invalidateMaterial,
  useMaterials,
  useMrs,
  useParties,
  type MrWithItems,
  type PoDetail,
} from "@/lib/material-data";
import { useBoq, useToday } from "@/lib/site-data";

const DEFAULT_TERMS = [
  "Delivery at site, unloading by supplier.",
  "Rates are inclusive of freight unless stated.",
  "Payment within 30 days of receipt of material and bill.",
  "Material not meeting specification will be returned at supplier's cost.",
].join("\n");

function linesFromMr(mr: MrWithItems): PoLine[] {
  return mr.mr_items.map((i) => ({ material_id: i.material_id, qty: String(i.qty), rate: "" }));
}

export function PoForm({
  project,
  po,
  mrId,
}: {
  project: Project;
  po: PoDetail | null;
  mrId?: string | undefined;
}) {
  const today = useToday();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const materials = useMaterials();
  const parties = useParties();
  const mrs = useMrs(project.id);
  const boq = useBoq(project.id);
  const [addingParty, setAddingParty] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState<PoFormValues>(
    po
      ? {
          po_date: po.po_date,
          party_id: po.party_id,
          mr_id: po.mr_id ?? "",
          cost_code_id: po.cost_code_id ?? "",
          delivery_by: po.delivery_by ?? "",
          gst_pct: String(po.gst_pct),
          terms: po.terms ?? "",
          items: po.po_items.map((l) => ({
            material_id: l.material_id,
            qty: String(l.qty),
            rate: String(l.rate),
          })),
        }
      : {
          po_date: today,
          party_id: "",
          mr_id: mrId ?? "",
          cost_code_id: "",
          delivery_by: "",
          gst_pct: "18",
          terms: DEFAULT_TERMS,
          items: [{ ...emptyPoLine }],
        },
  );

  // Fill the lines from the request once it has loaded (new PO raised from an MR).
  const [prefilled, setPrefilled] = useState(Boolean(po) || !mrId);
  useEffect(() => {
    if (prefilled || !mrs.data) return;
    const mr = mrs.data.find((m) => m.id === mrId);
    if (mr) setForm((f) => ({ ...f, items: linesFromMr(mr) }));
    setPrefilled(true);
  }, [mrs.data, mrId, prefilled]);

  const set = <K extends keyof PoFormValues>(k: K, v: PoFormValues[K]) =>
    setForm((f) => ({ ...f, [k]: v }));
  const setLine = (n: number, patch: Partial<PoLine>) =>
    setForm((f) => ({ ...f, items: f.items.map((l, i) => (i === n ? { ...l, ...patch } : l)) }));

  const parsed = poFormSchema(today).safeParse(form);
  const issues = parsed.success ? [] : parsed.error.issues;
  const fieldError = (name: string) =>
    showErrors ? issues.find((i) => i.path[0] === name && i.path.length === 1)?.message : undefined;
  const lineBad = (n: number) =>
    showErrors && issues.some((i) => i.path[0] === "items" && i.path[1] === n);

  const nums = formLineNumbers(form.items);
  const totals = poTotals(nums, Number(form.gst_pct) || 0);
  const unitOf = (id: string) => materials.data?.find((m) => m.id === id)?.unit ?? "";

  const openMrs = (mrs.data ?? []).filter((m) => m.status === "approved" || m.id === po?.mr_id);

  const save = useMutation({
    mutationFn: async () => {
      const { data, error: e } = await supabase.rpc("save_po", {
        p_po: poPayload(form, project.id, po?.id),
      });
      if (e) throw e;
      return data as { id: string; no: string; status: string };
    },
    onSuccess: async (res) => {
      toast.success(
        res.status === "pending" ? `${res.no} sent for approval.` : `${res.no} saved and approved.`,
      );
      await invalidateMaterial(queryClient);
      await navigate({ to: "/purchase/$poId", params: { poId: res.id } });
    },
    onError: (err) => setError(friendlyError(err)),
  });

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        setShowErrors(true);
        if (!parsed.success) {
          setError(issues[0]?.message ?? "Check the form.");
          return;
        }
        save.mutate();
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Order details</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Supplier *</Label>
            <div className="flex gap-2">
              <SearchPicker
                options={(parties.data ?? [])
                  .filter((p) => p.kind !== "contractor" || p.id === form.party_id)
                  .map((p) => ({ id: p.id, label: p.name, keywords: p.gstin ?? "" }))}
                value={form.party_id}
                placeholder="Pick a supplier"
                empty="No supplier found."
                invalid={Boolean(fieldError("party_id"))}
                onChange={(id) => set("party_id", id)}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Add supplier"
                onClick={() => setAddingParty(true)}
              >
                <Plus className="size-4" />
              </Button>
            </div>
            {fieldError("party_id") ? (
              <p className="text-xs text-destructive">{fieldError("party_id")}</p>
            ) : null}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="po-date">PO date</Label>
            <Input
              id="po-date"
              type="date"
              max={today}
              value={form.po_date}
              onChange={(e) => set("po_date", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Against request</Label>
            <SearchPicker
              options={[
                { id: "", label: "None" },
                ...openMrs.map((m) => ({
                  id: m.id,
                  label: m.no,
                  hint: `${m.mr_items.length} line${m.mr_items.length === 1 ? "" : "s"}`,
                })),
              ]}
              value={form.mr_id}
              placeholder="None"
              onChange={(id) => {
                const mr = openMrs.find((m) => m.id === id);
                setForm((f) => ({
                  ...f,
                  mr_id: id,
                  items:
                    mr && f.items.every((l) => !l.material_id && !l.qty)
                      ? linesFromMr(mr)
                      : f.items,
                }));
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label>BOQ item (for cost)</Label>
            <SearchPicker
              options={[
                { id: "", label: "None" },
                ...(boq.data ?? []).map((b) => ({
                  id: b.cost_code_id,
                  label: `${b.code} · ${b.name}`,
                })),
              ]}
              value={form.cost_code_id}
              placeholder="None"
              onChange={(id) => set("cost_code_id", id)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="po-delivery">Deliver by</Label>
            <Input
              id="po-delivery"
              type="date"
              min={form.po_date}
              value={form.delivery_by}
              aria-invalid={Boolean(fieldError("delivery_by"))}
              onChange={(e) => set("delivery_by", e.target.value)}
            />
            {fieldError("delivery_by") ? (
              <p className="text-xs text-destructive">{fieldError("delivery_by")}</p>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Materials</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="hidden grid-cols-12 gap-2 text-xs text-muted-foreground sm:grid">
            <div className="col-span-5">Material</div>
            <div className="col-span-2">Qty</div>
            <div className="col-span-2">Rate (₹, before GST)</div>
            <div className="col-span-2 text-right">Amount</div>
          </div>
          {form.items.map((line, n) => (
            <div key={n} className="grid grid-cols-12 items-center gap-2">
              <div className="col-span-12 sm:col-span-5">
                <SearchPicker
                  options={(materials.data ?? []).map((m) => ({
                    id: m.id,
                    label: m.name,
                    keywords: m.category,
                    hint: m.unit,
                  }))}
                  value={line.material_id}
                  placeholder="Pick a material"
                  invalid={lineBad(n) && !line.material_id}
                  onChange={(id) => setLine(n, { material_id: id })}
                />
              </div>
              <div className="col-span-4 flex items-center gap-1 sm:col-span-2">
                <Input
                  inputMode="decimal"
                  placeholder="Qty"
                  aria-label={`Quantity, line ${n + 1}`}
                  aria-invalid={lineBad(n)}
                  value={line.qty}
                  onChange={(e) => setLine(n, { qty: e.target.value })}
                />
                <span className="w-10 truncate text-xs text-muted-foreground">
                  {unitOf(line.material_id)}
                </span>
              </div>
              <Input
                className="col-span-4 sm:col-span-2"
                inputMode="decimal"
                placeholder="Rate"
                aria-label={`Rate, line ${n + 1}`}
                aria-invalid={lineBad(n)}
                value={line.rate}
                onChange={(e) => setLine(n, { rate: e.target.value })}
              />
              <div className="col-span-3 text-right text-sm tabular-nums sm:col-span-2">
                {formatInr(round2((nums[n]?.qty ?? 0) * (nums[n]?.rate ?? 0)))}
              </div>
              <div className="col-span-1 flex justify-end">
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
            onClick={() => setForm((f) => ({ ...f, items: [...f.items, { ...emptyPoLine }] }))}
          >
            <Plus className="mr-1 size-4" /> Add line
          </Button>

          <div className="ml-auto mt-4 w-full max-w-xs space-y-1 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Subtotal</span>
              <span className="tabular-nums">{formatInr(totals.subtotal)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="po-gst" className="font-normal text-muted-foreground">
                GST %
              </Label>
              <Input
                id="po-gst"
                list="po-gst-rates"
                inputMode="decimal"
                className="h-8 w-20 text-right"
                aria-invalid={Boolean(fieldError("gst_pct"))}
                value={form.gst_pct}
                onChange={(e) => set("gst_pct", e.target.value)}
              />
              <datalist id="po-gst-rates">
                {GST_RATES.map((g) => (
                  <option key={g} value={g} />
                ))}
              </datalist>
              <span className="flex-1 text-right tabular-nums">{formatInr(totals.gst)}</span>
            </div>
            <div className="flex justify-between border-t pt-1 font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{formatInr(totals.total)}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              {form.items.length} line{form.items.length === 1 ? "" : "s"} ·{" "}
              {formatQty(nums.reduce((s, l) => s + l.qty, 0))} units in all
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Terms and conditions</CardTitle>
        </CardHeader>
        <CardContent>
          <Textarea
            rows={5}
            maxLength={2000}
            aria-label="Terms and conditions"
            value={form.terms}
            onChange={(e) => set("terms", e.target.value)}
          />
        </CardContent>
      </Card>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            po
              ? void navigate({ to: "/purchase/$poId", params: { poId: po.id } })
              : void navigate({ to: "/purchase" })
          }
        >
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving…" : "Save PO"}
        </Button>
      </div>
      {addingParty ? (
        <PartyDialog
          party={null}
          onClose={() => setAddingParty(false)}
          onCreated={(id) => set("party_id", id)}
        />
      ) : null}
    </form>
  );
}
