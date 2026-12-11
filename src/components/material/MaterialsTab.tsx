import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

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
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { formatQty } from "@/lib/domain/dpr";
import { friendlyError } from "@/lib/domain/errors";
import {
  emptyMaterial,
  MATERIAL_CATEGORIES,
  MATERIAL_UNITS,
  materialRow,
  materialSchema,
  type MaterialForm,
} from "@/lib/domain/purchase";
import { matKeys, useMaterials, type Material } from "@/lib/material-data";
import { useSession } from "@/lib/session";

/** The organisation's material list, shared by every project. */
export function MaterialsTab() {
  const { can } = useSession();
  const materials = useMaterials({ includeInactive: true });
  const [editing, setEditing] = useState<Material | "new" | null>(null);
  const [search, setSearch] = useState("");
  const canAdd = can("material", "c") || can("purchase", "c");
  const canEdit = can("material", "e") || can("purchase", "e");
  const q = search.trim().toLowerCase();
  const list = (materials.data ?? []).filter(
    (m) => !q || m.name.toLowerCase().includes(q) || m.category.toLowerCase().includes(q),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          className="max-w-xs"
          placeholder="Search materials"
          aria-label="Search materials"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <p className="text-sm text-muted-foreground">
          One list for the whole organisation. The reorder level flags low stock on every site.
        </p>
        <div className="flex-1" />
        {canAdd ? (
          <Button onClick={() => setEditing("new")}>
            <Plus className="mr-1 size-4" /> Add material
          </Button>
        ) : null}
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Material</TableHead>
              <TableHead>Category</TableHead>
              <TableHead>Unit</TableHead>
              <TableHead className="text-right">Reorder level</TableHead>
              <TableHead className="hidden md:table-cell">HSN</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  {materials.isPending
                    ? "Loading…"
                    : q
                      ? "No material matches."
                      : "No materials yet. Add cement, steel, sand and the rest you buy."}
                </TableCell>
              </TableRow>
            ) : (
              list.map((m) => (
                <TableRow key={m.id} className={m.is_active ? "" : "opacity-60"}>
                  <TableCell className="font-medium">{m.name}</TableCell>
                  <TableCell>{m.category}</TableCell>
                  <TableCell>{m.unit}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {m.min_stock > 0 ? formatQty(m.min_stock) : "—"}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{m.hsn ?? "—"}</TableCell>
                  <TableCell>
                    <Badge variant={m.is_active ? "default" : "secondary"}>
                      {m.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {canEdit ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${m.name}`}
                        onClick={() => setEditing(m)}
                      >
                        <Pencil className="size-4" />
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>
      {editing ? (
        <MaterialDialog
          material={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}

export function MaterialDialog({
  material,
  onClose,
  onCreated,
}: {
  material: Material | null;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<MaterialForm>(
    material
      ? {
          name: material.name,
          category: material.category,
          unit: material.unit,
          min_stock: material.min_stock ? String(material.min_stock) : "",
          hsn: material.hsn ?? "",
        }
      : emptyMaterial,
  );
  const [active, setActive] = useState(material?.is_active ?? true);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof MaterialForm>(k: K, v: MaterialForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const save = useMutation({
    mutationFn: async () => {
      const parsed = materialSchema.safeParse(form);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the form.");
      const values = materialRow(parsed.data);
      if (material) {
        const { error: e } = await supabase
          .from("materials")
          .update({ ...values, is_active: active })
          .eq("id", material.id);
        if (e) throw e;
        return material.id;
      }
      const { data, error: e } = await supabase
        .from("materials")
        .insert(values)
        .select("id")
        .single();
      if (e) throw e;
      return data.id;
    },
    onSuccess: async (id) => {
      toast.success(material ? "Material updated." : "Material added.");
      await queryClient.invalidateQueries({ queryKey: matKeys.materials });
      await queryClient.invalidateQueries({ queryKey: ["stock"] });
      if (!material) onCreated?.(id);
      onClose();
    },
    onError: (err) => setError(friendlyError(err)),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{material ? `Edit ${material.name}` : "Add material"}</DialogTitle>
          <DialogDescription>
            Use one name per material, with grade or size, e.g. "TMT bar Fe500D 12 mm".
          </DialogDescription>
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
              <Label htmlFor="mt-name">Name *</Label>
              <Input
                id="mt-name"
                value={form.name}
                autoFocus={!material}
                maxLength={160}
                onChange={(e) => set("name", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mt-cat">Category *</Label>
              <Input
                id="mt-cat"
                list="mt-cats"
                value={form.category}
                onChange={(e) => set("category", e.target.value)}
              />
              <datalist id="mt-cats">
                {MATERIAL_CATEGORIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mt-unit">Unit *</Label>
              <Input
                id="mt-unit"
                list="mt-units"
                value={form.unit}
                placeholder="bag, MT, cum"
                onChange={(e) => set("unit", e.target.value)}
              />
              <datalist id="mt-units">
                {MATERIAL_UNITS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mt-min">Reorder level</Label>
              <Input
                id="mt-min"
                inputMode="decimal"
                value={form.min_stock}
                placeholder="0"
                onChange={(e) => set("min_stock", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mt-hsn">HSN code</Label>
              <Input
                id="mt-hsn"
                inputMode="numeric"
                maxLength={8}
                value={form.hsn}
                onChange={(e) => set("hsn", e.target.value)}
              />
            </div>
            {material ? (
              <div className="flex items-center gap-2">
                <Switch id="mt-active" checked={active} onCheckedChange={setActive} />
                <Label htmlFor="mt-active">Active</Label>
              </div>
            ) : null}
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
