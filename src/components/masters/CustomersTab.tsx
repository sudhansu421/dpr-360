import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { TaxFields, useTaxIdChecks } from "@/components/masters/TaxFields";
import { TaxCell } from "@/components/purchase/SuppliersTab";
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
  customerRow,
  customerSchema,
  emptyCustomer,
  type CustomerForm,
} from "@/lib/domain/masters";
import { masterKeys, useCustomers, useStateCodeOf, type Customer } from "@/lib/master-data";
import { PROJECTS_QUERY_KEY } from "@/lib/current-project";
import { useSession } from "@/lib/session";

/** Clients the organisation builds for. Each project picks its client from here. */
export function CustomersTab() {
  const { can } = useSession();
  const customers = useCustomers({ includeInactive: true });
  const takenBy = useMemo(() => gstinOwners(customers.data), [customers.data]);
  const { codeOf, stateOf } = useStateCodeOf();
  const [editing, setEditing] = useState<Customer | "new" | null>(null);
  const [search, setSearch] = useState("");
  const q = search.trim().toLowerCase();
  const list = (customers.data ?? []).filter(
    (c) =>
      !q ||
      c.name.toLowerCase().includes(q) ||
      (c.gstin ?? "").toLowerCase().includes(q) ||
      (stateOf(c.state_id)?.name ?? "").toLowerCase().includes(q) ||
      (c.phone ?? "").includes(q),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          className="max-w-xs"
          placeholder="Search name, GSTIN, state or phone"
          aria-label="Search customers"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="flex-1" />
        {can("masters", "c") ? (
          <Button onClick={() => setEditing("new")}>
            <Plus className="mr-1 size-4" /> Add customer
          </Button>
        ) : null}
      </div>
      <Card className="overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="hidden md:table-cell">GSTIN / State</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  {customers.isPending
                    ? "Loading…"
                    : q
                      ? "No customer matches."
                      : "No customers yet. Add the clients you build for."}
                </TableCell>
              </TableRow>
            ) : (
              list.map((c) => (
                <TableRow key={c.id} className={c.is_active ? "" : "opacity-60"}>
                  <TableCell>
                    <div className="font-medium">{c.name}</div>
                    {c.address ? (
                      <div className="max-w-[18rem] truncate text-xs text-muted-foreground">
                        {c.address}
                      </div>
                    ) : null}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    <TaxCell
                      gstin={c.gstin}
                      state={stateOf(c.state_id)}
                      flag={taxIdFlag(c, codeOf, (g) => takenBy(g, c.id))}
                    />
                  </TableCell>
                  <TableCell>
                    <div>{c.contact ?? ""}</div>
                    <div className="text-xs text-muted-foreground">{c.phone ?? ""}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={c.is_active ? "default" : "secondary"}>
                      {c.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {can("masters", "e") ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Edit ${c.name}`}
                        onClick={() => setEditing(c)}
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
        <CustomerDialog
          customer={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}

export function CustomerDialog({
  customer,
  onClose,
  onCreated,
}: {
  customer: Customer | null;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<CustomerForm>(
    customer
      ? {
          name: customer.name,
          contact: customer.contact ?? "",
          phone: customer.phone ?? "",
          email: customer.email ?? "",
          gstin: customer.gstin ?? "",
          pan: customer.pan ?? "",
          state_id: customer.state_id ?? "",
          address: customer.address ?? "",
        }
      : emptyCustomer,
  );
  const [active, setActive] = useState(customer?.is_active ?? true);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof CustomerForm>(k: K, v: CustomerForm[K]) =>
    setForm((f) => ({ ...f, [k]: v }));
  const all = useCustomers({ includeInactive: true });
  const takenBy = useMemo(() => gstinOwners(all.data, customer?.id), [all.data, customer]);
  const tax = useTaxIdChecks(form, customer, takenBy);

  const save = useMutation({
    mutationFn: async () => {
      if (tax.firstError) throw new Error(tax.firstError);
      const parsed = customerSchema.safeParse(form);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Check the form.");
      const values = customerRow(parsed.data);
      if (customer) {
        const { error: e } = await supabase
          .from("customers")
          .update({ ...values, is_active: active })
          .eq("id", customer.id);
        if (e) throw e;
        return customer.id;
      }
      const { data, error: e } = await supabase
        .from("customers")
        .insert(values)
        .select("id")
        .single();
      if (e) throw e;
      return data.id;
    },
    onSuccess: async (id) => {
      toast.success(customer ? `${customer.name} updated.` : "Customer added.");
      await queryClient.invalidateQueries({ queryKey: masterKeys.customers });
      await queryClient.invalidateQueries({ queryKey: PROJECTS_QUERY_KEY });
      if (!customer) onCreated?.(id);
      onClose();
    },
    onError: (err) => setError(friendlyError(err)),
  });

  const text = (
    key: keyof CustomerForm,
    label: string,
    props: React.ComponentProps<typeof Input> = {},
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={`cu-${key}`}>{label}</Label>
      <Input
        id={`cu-${key}`}
        value={form[key]}
        onChange={(e) => set(key, e.target.value)}
        {...props}
      />
    </div>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{customer ? `Edit ${customer.name}` : "Add customer"}</DialogTitle>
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
            <div className="sm:col-span-2">
              {text("name", "Name *", { autoFocus: !customer, maxLength: 160 })}
            </div>
            {text("contact", "Contact person", { maxLength: 120 })}
            {text("phone", "Phone", { inputMode: "tel" })}
            {text("email", "Email", { type: "email" })}
            <TaxFields
              idPrefix="cu"
              value={form}
              onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
              problems={tax.shown}
              states={tax.states}
            />
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cu-address">Address</Label>
              <Textarea
                id="cu-address"
                rows={2}
                maxLength={400}
                value={form.address}
                onChange={(e) => set("address", e.target.value)}
              />
            </div>
            {customer ? (
              <div className="flex items-center gap-2">
                <Switch id="cu-active" checked={active} onCheckedChange={setActive} />
                <Label htmlFor="cu-active">Active</Label>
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
