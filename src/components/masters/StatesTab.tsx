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
import { friendlyError } from "@/lib/domain/errors";
import { emptyState, stateSchema, type StateForm } from "@/lib/domain/masters";
import { masterKeys, useStates, type State } from "@/lib/master-data";
import { useSession } from "@/lib/session";

/**
 * States and union territories with their GST state codes. Vendors and
 * customers pick their State from here, and a GSTIN must start with that
 * state's code. Every Indian state and UT is added for a new organisation.
 */
export function StatesTab() {
  const { can } = useSession();
  const states = useStates({ includeInactive: true });
  const [editing, setEditing] = useState<State | "new" | null>(null);
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const list = [...(states.data ?? [])]
    .sort((a, b) => a.gst_code.localeCompare(b.gst_code))
    .filter(
      (s) =>
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.gst_code.includes(q) ||
        s.short_code.toLowerCase().includes(q),
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          className="max-w-xs"
          placeholder="Search name or code"
          aria-label="Search states"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <p className="text-sm text-muted-foreground">
          Every vendor and customer picks its State here; its GSTIN must start with the GST code.
        </p>
        <div className="flex-1" />
        {can("masters", "c") ? (
          <Button onClick={() => setEditing("new")}>
            <Plus className="mr-1 size-4" /> Add state
          </Button>
        ) : null}
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-20">GST code</TableHead>
              <TableHead>State / UT</TableHead>
              <TableHead className="w-24">Short code</TableHead>
              <TableHead className="hidden sm:table-cell">Type</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                  {states.isPending ? "Loading…" : q ? "No state matches." : "No states yet."}
                </TableCell>
              </TableRow>
            ) : (
              list.map((s) => (
                <TableRow key={s.id} className={s.is_active ? "" : "opacity-60"}>
                  <TableCell className="font-mono">{s.gst_code}</TableCell>
                  <TableCell className="font-medium">{s.name}</TableCell>
                  <TableCell className="font-mono">{s.short_code}</TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <Badge variant={s.is_union_territory ? "outline" : "secondary"}>
                      {s.is_union_territory ? "Union territory" : "State"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={s.is_active ? "default" : "secondary"}>
                      {s.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {can("masters", "e") ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${s.name}`}
                        onClick={() => setEditing(s)}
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
        <StateDialog state={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      ) : null}
    </div>
  );
}

export function StateDialog({
  state,
  onClose,
  onCreated,
}: {
  state: State | null;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<StateForm>(
    state
      ? {
          name: state.name,
          gst_code: state.gst_code,
          short_code: state.short_code,
          is_union_territory: state.is_union_territory,
        }
      : emptyState,
  );
  const [active, setActive] = useState(state?.is_active ?? true);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof StateForm>(k: K, v: StateForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const save = useMutation({
    mutationFn: async () => {
      const parsed = stateSchema.safeParse(form);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the form.");
      if (state) {
        const { error: e } = await supabase
          .from("states")
          .update({ ...parsed.data, is_active: active })
          .eq("id", state.id);
        if (e) throw e;
        return state.id;
      }
      const { data, error: e } = await supabase
        .from("states")
        .insert(parsed.data)
        .select("id")
        .single();
      if (e) throw e;
      return data.id;
    },
    onSuccess: async (id) => {
      toast.success(state ? `${state.name} updated.` : "State added.");
      await queryClient.invalidateQueries({ queryKey: masterKeys.states });
      if (!state) onCreated?.(id);
      onClose();
    },
    onError: (err) => setError(friendlyError(err)),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{state ? `Edit ${state.name}` : "Add state"}</DialogTitle>
          <DialogDescription>
            The GST code is the first two digits of every GSTIN registered in this state. It can't
            change once a vendor or customer uses it.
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
          <div className="space-y-1.5">
            <Label htmlFor="st-name">Name *</Label>
            <Input
              id="st-name"
              value={form.name}
              autoFocus={!state}
              maxLength={60}
              onChange={(e) => set("name", e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="st-gst">GST code *</Label>
              <Input
                id="st-gst"
                inputMode="numeric"
                maxLength={2}
                placeholder="21"
                className="font-mono"
                value={form.gst_code}
                onChange={(e) => set("gst_code", e.target.value.replace(/\D/g, ""))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-short">Short code *</Label>
              <Input
                id="st-short"
                maxLength={5}
                placeholder="OD"
                className="font-mono uppercase"
                value={form.short_code}
                onChange={(e) => set("short_code", e.target.value.toUpperCase())}
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Switch
              id="st-ut"
              checked={form.is_union_territory}
              onCheckedChange={(v) => set("is_union_territory", v)}
            />
            <Label htmlFor="st-ut">Union territory</Label>
          </div>
          {state ? (
            <div className="flex items-center gap-2">
              <Switch id="st-active" checked={active} onCheckedChange={setActive} />
              <Label htmlFor="st-active">Active</Label>
            </div>
          ) : null}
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
