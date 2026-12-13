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
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/domain/errors";
import {
  emptyHead,
  HEAD_KIND_LABEL,
  HEAD_KINDS,
  headSchema,
  type HeadForm,
} from "@/lib/domain/masters";
import { masterKeys, useExpenseHeads, type ExpenseHead } from "@/lib/master-data";
import { useSession } from "@/lib/session";

/** Expense heads (cash out, direct payments) and income heads (cash in). */
export function HeadsTab() {
  const { can } = useSession();
  const heads = useExpenseHeads({ includeInactive: true });
  const [editing, setEditing] = useState<ExpenseHead | "new" | null>(null);
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const list = (heads.data ?? []).filter((h) => !q || h.name.toLowerCase().includes(q));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          className="max-w-xs"
          placeholder="Search heads"
          aria-label="Search heads"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <p className="text-sm text-muted-foreground">
          Every cash book line and every payment not made to a vendor uses one of these.
        </p>
        <div className="flex-1" />
        {can("masters", "c") ? (
          <Button onClick={() => setEditing("new")}>
            <Plus className="mr-1 size-4" /> Add head
          </Button>
        ) : null}
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Head</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                  {heads.isPending ? "Loading…" : q ? "No head matches." : "No heads yet."}
                </TableCell>
              </TableRow>
            ) : (
              list.map((h) => (
                <TableRow key={h.id} className={h.is_active ? "" : "opacity-60"}>
                  <TableCell className="font-medium">{h.name}</TableCell>
                  <TableCell>
                    <Badge variant={h.kind === "income" ? "outline" : "secondary"}>
                      {HEAD_KIND_LABEL[h.kind] ?? h.kind}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={h.is_active ? "default" : "secondary"}>
                      {h.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {can("masters", "e") ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${h.name}`}
                        onClick={() => setEditing(h)}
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
        <HeadDialog head={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      ) : null}
    </div>
  );
}

export function HeadDialog({
  head,
  onClose,
  onCreated,
  fixedKind,
}: {
  head: ExpenseHead | null;
  onClose: () => void;
  onCreated?: (id: string) => void;
  /** When a screen needs one type (cash in, payments), a new head is made as that type. */
  fixedKind?: HeadForm["kind"];
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<HeadForm>(
    head
      ? { name: head.name, kind: head.kind as HeadForm["kind"] }
      : { ...emptyHead, kind: fixedKind ?? emptyHead.kind },
  );
  const [active, setActive] = useState(head?.is_active ?? true);
  const [error, setError] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: async () => {
      const parsed = headSchema.safeParse(form);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the form.");
      if (head) {
        const { error: e } = await supabase
          .from("expense_heads")
          .update({ ...parsed.data, is_active: active })
          .eq("id", head.id);
        if (e) throw e;
        return head.id;
      }
      const { data, error: e } = await supabase
        .from("expense_heads")
        .insert(parsed.data)
        .select("id")
        .single();
      if (e) throw e;
      return data.id;
    },
    onSuccess: async (id) => {
      toast.success(head ? `${head.name} updated.` : "Head added.");
      await queryClient.invalidateQueries({ queryKey: masterKeys.heads });
      await queryClient.invalidateQueries({ queryKey: ["cash"] });
      if (!head) onCreated?.(id);
      onClose();
    },
    onError: (err) => setError(friendlyError(err)),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{head ? `Edit ${head.name}` : "Add head"}</DialogTitle>
          <DialogDescription>
            Renaming a head renames it on every cash book line that uses it.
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
            <Label htmlFor="hd-name">Name *</Label>
            <Input
              id="hd-name"
              value={form.name}
              autoFocus={!head}
              maxLength={60}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5" hidden={Boolean(fixedKind) && !head}>
            <Label htmlFor="hd-kind">Type</Label>
            <Select
              value={form.kind}
              onValueChange={(v) => setForm((f) => ({ ...f, kind: v as HeadForm["kind"] }))}
            >
              <SelectTrigger id="hd-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HEAD_KINDS.map((k) => (
                  <SelectItem key={k.value} value={k.value}>
                    {k.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {head ? (
            <div className="flex items-center gap-2">
              <Switch id="hd-active" checked={active} onCheckedChange={setActive} />
              <Label htmlFor="hd-active">Active</Label>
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
