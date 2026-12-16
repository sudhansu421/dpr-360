import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Pencil, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { TaxFields, useTaxIdChecks } from "@/components/masters/TaxFields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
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
import { Switch } from "@/components/ui/switch";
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
import { friendlyError } from "@/lib/domain/errors";
import { gstinOwners, taxIdFlag } from "@/lib/domain/gst";
import {
  emptyParty,
  PARTY_KIND_LABEL,
  PARTY_KINDS,
  partyRow,
  partySchema,
  type PartyForm,
} from "@/lib/domain/purchase";
import { useStateCodeOf } from "@/lib/master-data";
import { matKeys, useParties, type Party } from "@/lib/material-data";
import { useSession } from "@/lib/session";

/** Vendor master: suppliers and labour contractors. */
export function SuppliersTab({ noun = "vendor" }: { noun?: "vendor" | "supplier" | "party" }) {
  const plural = noun === "party" ? "parties" : `${noun}s`;
  const { can } = useSession();
  const parties = useParties({ includeInactive: true });
  const takenBy = useMemo(() => gstinOwners(parties.data), [parties.data]);
  const { codeOf, stateOf } = useStateCodeOf();
  const [editing, setEditing] = useState<Party | "new" | null>(null);
  const [search, setSearch] = useState("");
  const canAdd = can("masters", "c");
  const canEdit = can("masters", "e");
  const q = search.trim().toLowerCase();
  const list = (parties.data ?? []).filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      (p.gstin ?? "").toLowerCase().includes(q) ||
      (stateOf(p.state_id)?.name ?? "").toLowerCase().includes(q) ||
      (p.phone ?? "").includes(q),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          className="max-w-xs"
          placeholder="Search name, GSTIN, state or phone"
          aria-label={`Search ${plural}`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="flex-1" />
        {canAdd ? (
          <Button onClick={() => setEditing("new")}>
            <Plus className="mr-1 size-4" /> Add {noun}
          </Button>
        ) : null}
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="hidden sm:table-cell">Type</TableHead>
              <TableHead className="hidden md:table-cell">GSTIN / State</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                  {parties.isPending ? "Loading…" : q ? `No ${noun} matches.` : `No ${plural} yet.`}
                </TableCell>
              </TableRow>
            ) : (
              list.map((p) => (
                <TableRow key={p.id} className={p.is_active ? "" : "opacity-60"}>
                  <TableCell>
                    <div className="font-medium">{p.name}</div>
                    {p.address ? (
                      <div className="max-w-[18rem] truncate text-xs text-muted-foreground">
                        {p.address}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {PARTY_KIND_LABEL[p.kind] ?? p.kind}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <TaxCell
                      gstin={p.gstin}
                      state={stateOf(p.state_id)}
                      flag={taxIdFlag(p, codeOf, (g) => takenBy(g, p.id))}
                    />
                  </TableCell>
                  <TableCell>
                    <div>{p.contact ?? ""}</div>
                    <div className="text-xs text-muted-foreground">{p.phone ?? ""}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={p.is_active ? "default" : "secondary"}>
                      {p.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {canEdit ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${p.name}`}
                        onClick={() => setEditing(p)}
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
        <PartyDialog
          party={editing === "new" ? null : editing}
          noun={noun}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}

export function PartyDialog({
  party,
  noun = "vendor",
  defaultKind,
  onClose,
  onCreated,
}: {
  party: Party | null;
  /** Type pre-picked for a new vendor, e.g. contractor when picking a labour contractor. */
  defaultKind?: PartyForm["kind"];
  noun?: "vendor" | "supplier" | "party";
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<PartyForm>(
    party
      ? {
          name: party.name,
          kind: party.kind as PartyForm["kind"],
          contact: party.contact ?? "",
          phone: party.phone ?? "",
          email: party.email ?? "",
          gstin: party.gstin ?? "",
          pan: party.pan ?? "",
          state_id: party.state_id ?? "",
          address: party.address ?? "",
        }
      : { ...emptyParty, kind: defaultKind ?? emptyParty.kind },
  );
  const [active, setActive] = useState(party?.is_active ?? true);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof PartyForm>(k: K, v: PartyForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));
  const all = useParties({ includeInactive: true });
  const takenBy = useMemo(() => gstinOwners(all.data, party?.id), [all.data, party]);
  const tax = useTaxIdChecks(form, party, takenBy);

  const save = useMutation({
    mutationFn: async () => {
      if (tax.firstError) throw new Error(tax.firstError);
      const parsed = partySchema.safeParse(form);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the form.");
      const values = partyRow(parsed.data);
      if (party) {
        const { error: e } = await supabase
          .from("parties")
          .update({ ...values, is_active: active })
          .eq("id", party.id);
        if (e) throw e;
        return party.id;
      }
      const { data, error: e } = await supabase
        .from("parties")
        .insert(values)
        .select("id")
        .single();
      if (e) throw e;
      return data.id;
    },
    onSuccess: async (id) => {
      toast.success(
        party ? `${party.name} updated.` : `${noun[0]!.toUpperCase()}${noun.slice(1)} added.`,
      );
      await queryClient.invalidateQueries({ queryKey: matKeys.parties });
      if (!party) onCreated?.(id);
      onClose();
    },
    onError: (err) => setError(friendlyError(err)),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{party ? `Edit ${party.name}` : `Add ${noun}`}</DialogTitle>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            tax.markTried();
            save.mutate();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="pt-name">Name *</Label>
              <Input
                id="pt-name"
                value={form.name}
                autoFocus={!party}
                maxLength={160}
                onChange={(e) => set("name", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pt-kind">Type</Label>
              <Select value={form.kind} onValueChange={(v) => set("kind", v as PartyForm["kind"])}>
                <SelectTrigger id="pt-kind">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PARTY_KINDS.map((k) => (
                    <SelectItem key={k.value} value={k.value}>
                      {k.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pt-contact">Contact person</Label>
              <Input
                id="pt-contact"
                maxLength={120}
                value={form.contact}
                onChange={(e) => set("contact", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pt-phone">Phone</Label>
              <Input
                id="pt-phone"
                inputMode="tel"
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pt-email">Email</Label>
              <Input
                id="pt-email"
                type="email"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
              />
            </div>
            <TaxFields
              idPrefix="pt"
              value={form}
              onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
              problems={tax.shown}
              states={tax.states}
            />
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="pt-address">Address</Label>
              <Textarea
                id="pt-address"
                rows={2}
                maxLength={400}
                value={form.address}
                onChange={(e) => set("address", e.target.value)}
              />
            </div>
            {party ? (
              <div className="flex items-center gap-2">
                <Switch id="pt-active" checked={active} onCheckedChange={setActive} />
                <Label htmlFor="pt-active">Active</Label>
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

/** GSTIN and State in a master list, with a warning when they don't add up. */
export function TaxCell({
  gstin,
  state,
  flag,
}: {
  gstin: string | null;
  state: { name: string; gst_code: string } | undefined;
  flag: string | null;
}) {
  return (
    <div className="space-y-0.5">
      <div className="font-mono text-xs">{gstin ?? "—"}</div>
      <div className="text-xs text-muted-foreground">
        {state ? `${state.name} (${state.gst_code})` : "No state"}
      </div>
      {flag ? (
        <div
          className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-500"
          title={flag}
        >
          <AlertTriangle className="size-3" /> Check GST details
        </div>
      ) : null}
    </div>
  );
}
