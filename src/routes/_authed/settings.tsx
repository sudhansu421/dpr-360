import { useMutation } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { InstallCard } from "@/components/app/InstallApp";
import { LogoCard } from "@/components/app/LogoCard";
import { PageHeader } from "@/components/app/PageHeader";
import { RequirePerm } from "@/components/app/RequirePerm";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/domain/errors";
import { orgSettingsSchema, TIME_ZONES, type OrgSettingsInput } from "@/lib/domain/settings";
import { useMe, useSession } from "@/lib/session";

export const Route = createFileRoute("/_authed/settings")({
  head: () => ({ meta: [{ title: "Settings · Nirvanta" }] }),
  component: () => (
    <RequirePerm module="settings">
      <SettingsPage />
    </RequirePerm>
  ),
});

function SettingsPage() {
  const me = useMe();
  const { can, refreshMe } = useSession();
  const canEdit = can("settings", "e");
  const s = me.settings;
  const [orgName, setOrgName] = useState(me.org.name);
  const [form, setForm] = useState<OrgSettingsInput>({
    address: s.address ?? "",
    phone: s.phone ?? "",
    email: s.email ?? "",
    gstin: s.gstin ?? "",
    full_day_hours: String(s.full_day_hours),
    half_day_hours: String(s.half_day_hours),
    ot_rate: String(s.ot_rate),
    idle_minutes: String(s.idle_minutes),
    time_zone: s.time_zone ?? "Asia/Kolkata",
    approve_dpr: s.approve_dpr,
    approve_mr: s.approve_mr,
    approve_po: s.approve_po,
    approve_payment: s.approve_payment,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof OrgSettingsInput>(k: K, v: OrgSettingsInput[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const save = useMutation({
    mutationFn: async () => {
      const parsed = orgSettingsSchema.safeParse(form);
      if (!parsed.success) {
        const next: Record<string, string> = {};
        for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
        setErrors(next);
        throw new Error("Please fix the highlighted fields.");
      }
      setErrors({});
      const { error } = await supabase
        .from("org_settings")
        .update(parsed.data)
        .eq("org_id", me.org.id);
      if (error) throw error;
      if (me.role.is_locked && orgName.trim() !== me.org.name) {
        if (orgName.trim().length < 2) throw new Error("Enter the company name.");
        const { error: orgError } = await supabase
          .from("organizations")
          .update({ name: orgName.trim() })
          .eq("id", me.org.id);
        if (orgError) throw orgError;
      }
    },
    onSuccess: async () => {
      toast.success("Settings saved.");
      await refreshMe();
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  const text = (k: "phone" | "email" | "gstin", label: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`st-${k}`}>{label}</Label>
      <Input
        id={`st-${k}`}
        value={form[k]}
        onChange={(e) => set(k, e.target.value)}
        disabled={!canEdit}
        aria-invalid={Boolean(errors[k])}
      />
      {errors[k] ? <p className="text-xs text-destructive">{errors[k]}</p> : null}
    </div>
  );
  const num = (
    k: "full_day_hours" | "half_day_hours" | "ot_rate" | "idle_minutes",
    label: string,
    hint: string,
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={`st-${k}`}>{label}</Label>
      <Input
        id={`st-${k}`}
        type="number"
        step="any"
        min={0}
        value={String(form[k])}
        onChange={(e) => set(k, e.target.value)}
        disabled={!canEdit}
        aria-invalid={Boolean(errors[k])}
      />
      <p className={`text-xs ${errors[k] ? "text-destructive" : "text-muted-foreground"}`}>
        {errors[k] ?? hint}
      </p>
    </div>
  );
  const toggle = (
    k: "approve_dpr" | "approve_mr" | "approve_po" | "approve_payment",
    label: string,
  ) => (
    <label className="flex items-center justify-between gap-4 py-2 text-sm">
      {label}
      <Switch checked={form[k]} onCheckedChange={(v) => set(k, v)} disabled={!canEdit} />
    </label>
  );

  return (
    <>
      <PageHeader
        title="Settings"
        description={`Organisation code: ${me.org.org_code} (permanent)`}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Company details (printed on reports)</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="st-name">Company name</Label>
              <Input
                id="st-name"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                disabled={!canEdit || !me.role.is_locked}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="st-address">Address</Label>
              <Textarea
                id="st-address"
                rows={2}
                value={form.address}
                onChange={(e) => set("address", e.target.value)}
                disabled={!canEdit}
              />
            </div>
            {text("phone", "Phone")}
            {text("email", "Email")}
            {text("gstin", "GSTIN")}
          </CardContent>
        </Card>
        <LogoCard />
        <InstallCard />
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Attendance and wages</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            {num("full_day_hours", "Full day (hours)", "Worked hours that count as one day.")}
            {num("half_day_hours", "Half day (hours)", "Worked hours that count as half a day.")}
            {num("ot_rate", "Overtime rate (×)", "Overtime pay = hourly wage × this.")}
            {num("idle_minutes", "Sign out after idle (minutes)", "0 keeps users signed in.")}
            <div className="space-y-1.5">
              <Label>Time zone</Label>
              <Select
                value={form.time_zone}
                onValueChange={(v) => set("time_zone", v)}
                disabled={!canEdit}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIME_ZONES.some((z) => z.value === form.time_zone) ? null : (
                    <SelectItem value={form.time_zone}>{form.time_zone}</SelectItem>
                  )}
                  {TIME_ZONES.map((z) => (
                    <SelectItem key={z.value} value={z.value}>
                      {z.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Decides what "today" is for DPRs and attendance.
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Approvals</CardTitle>
          </CardHeader>
          <CardContent className="divide-y">
            {toggle("approve_dpr", "DPRs need approval")}
            {toggle("approve_mr", "Material requests need approval")}
            {toggle("approve_po", "Purchase orders need approval")}
            {toggle("approve_payment", "Payments need approval")}
            <p className="pt-3 text-xs text-muted-foreground">
              When on, entries from users without Approve rights wait for someone who has them.
            </p>
          </CardContent>
        </Card>
      </div>
      {canEdit ? (
        <div className="mt-6 flex justify-end">
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save settings"}
          </Button>
        </div>
      ) : null}
    </>
  );
}
