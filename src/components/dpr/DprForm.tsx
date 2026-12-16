import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Camera, Check, ChevronsUpDown, Copy, Plus, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { MasterPicker } from "@/components/masters/MasterPicker";
import { Manpower } from "@/components/dpr/Manpower";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Project } from "@/lib/current-project";
import {
  dprFormSchema,
  emptyDprItem,
  formatQty,
  toSavePayload,
  WEATHER,
  type DprForm as DprFormValues,
  type DprItemForm,
} from "@/lib/domain/dpr";
import { friendlyError } from "@/lib/domain/errors";
import { designationMatches, EMPLOYEE_ROLES, employeeRoleError } from "@/lib/domain/masters";
import { addDprPhotos, MAX_PHOTOS } from "@/lib/dpr-photos";
import { useEmployees } from "@/lib/master-data";
import { siteKeys, useBoq, useToday, type BoqProgressRow } from "@/lib/site-data";
import { cn } from "@/lib/utils";

type Errors = Record<string, string>;

export function DprForm({
  project,
  initial,
  dprId,
  defaultPreparerName,
}: {
  project: Project;
  initial: DprFormValues;
  dprId?: string;
  /** On a new DPR, pre-pick the employee with this name (the signed-in user), if any. */
  defaultPreparerName?: string;
}) {
  const today = useToday();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const boq = useBoq(project.id);
  const [form, setForm] = useState<DprFormValues>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoStatus, setPhotoStatus] = useState<string | null>(null);
  const employees = useEmployees({ includeInactive: true });
  useEffect(() => {
    if (!defaultPreparerName || !employees.data) return;
    const name = defaultPreparerName.trim().toLowerCase();
    const match = employees.data.find(
      (e) =>
        e.is_active &&
        e.name.trim().toLowerCase() === name &&
        designationMatches(e.designation, EMPLOYEE_ROLES.dprPreparer),
    );
    if (match) setForm((f) => (f.prepared_by_id ? f : { ...f, prepared_by_id: match.id }));
  }, [defaultPreparerName, employees.data]);
  const boqById = useMemo(
    () => new Map((boq.data ?? []).map((b) => [b.cost_code_id, b])),
    [boq.data],
  );

  const set = <K extends keyof DprFormValues>(k: K, v: DprFormValues[K]) =>
    setForm((f) => ({ ...f, [k]: v }));
  const setItem = (index: number, patch: Partial<DprItemForm>) =>
    setForm((f) => ({
      ...f,
      items: f.items.map((it, i) => (i === index ? { ...it, ...patch } : it)),
    }));

  const copyLast = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase
        .from("dprs")
        .select("report_date, dpr_items(cost_code_id, location, sort)")
        .eq("project_id", project.id)
        .lt("report_date", form.report_date)
        .order("report_date", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      if (!data || data.dpr_items.length === 0) {
        toast.message("No earlier DPR to copy from.");
        return;
      }
      const items = [...data.dpr_items]
        .sort((a, b) => a.sort - b.sort)
        .map((i) => ({
          ...emptyDprItem,
          cost_code_id: i.cost_code_id,
          location: i.location ?? "",
        }));
      set("items", items);
      toast.success("Work items copied. Enter today's quantities.");
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  const save = useMutation({
    mutationFn: async () => {
      const parsed = dprFormSchema(today).safeParse(form);
      if (!parsed.success) {
        const next: Errors = {};
        for (const issue of parsed.error.issues) next[issue.path.join(".")] ??= issue.message;
        setErrors(next);
        throw new Error("invalid");
      }
      const preparerError = employeeRoleError(
        employees.data,
        form.prepared_by_id,
        initial.prepared_by_id,
        EMPLOYEE_ROLES.dprPreparer,
      );
      if (preparerError) {
        setErrors({ prepared_by_id: preparerError });
        throw new Error("invalid");
      }
      setErrors({});
      const { data, error } = await supabase.rpc("save_dpr", {
        p_dpr: toSavePayload(parsed.data, project.id, dprId),
      });
      if (error) throw error;
      const result = data as { id: string; status: string };
      if (photos.length > 0) {
        let left = photos.length;
        setPhotoStatus(`Uploading photos (${left} left)…`);
        const { failed, lastError } = await addDprPhotos(
          { id: result.id, project_id: project.id },
          photos,
          () => setPhotoStatus(`Uploading photos (${--left} left)…`),
        );
        setPhotoStatus(null);
        if (failed)
          toast.error(
            `DPR saved, but ${failed} photo${failed === 1 ? "" : "s"} could not be uploaded. Add ${failed === 1 ? "it" : "them"} again on the DPR page.`,
            { description: friendlyError(lastError) },
          );
      }
      return result;
    },
    onSuccess: async (result) => {
      toast.success(
        result.status === "approved" ? "DPR saved." : "DPR saved and sent for approval.",
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: siteKeys.dprsAll }),
        queryClient.invalidateQueries({ queryKey: siteKeys.dpr(result.id) }),
        queryClient.invalidateQueries({ queryKey: siteKeys.boq(project.id) }),
        queryClient.invalidateQueries({ queryKey: ["dpr-pending"] }),
      ]);
      await navigate({ to: "/dpr/$dprId", params: { dprId: result.id } });
    },
    onError: (err) => {
      if (err instanceof Error && err.message === "invalid") {
        toast.error("Check the highlighted fields.");
        return;
      }
      toast.error(friendlyError(err));
    },
  });

  const err = (key: string) =>
    errors[key] ? <p className="text-xs text-destructive">{errors[key]}</p> : null;

  const longField = (
    key: "hindrance" | "plan_tomorrow" | "safety" | "visitors",
    label: string,
    hint: string,
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={`dpr-${key}`}>{label}</Label>
      <Textarea
        id={`dpr-${key}`}
        rows={3}
        placeholder={hint}
        value={form[key]}
        onChange={(e) => set(key, e.target.value)}
      />
      {err(key)}
    </div>
  );

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <Card>
        <CardContent className="grid gap-4 p-5 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="dpr-date">Report date *</Label>
            <Input
              id="dpr-date"
              type="date"
              max={today}
              value={form.report_date}
              onChange={(e) => set("report_date", e.target.value)}
              aria-invalid={Boolean(errors["report_date"])}
            />
            {err("report_date")}
          </div>
          <div className="space-y-1.5">
            <Label>Weather</Label>
            <Select
              value={form.weather}
              onValueChange={(v) => set("weather", v as DprFormValues["weather"])}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WEATHER.map((w) => (
                  <SelectItem key={w} value={w}>
                    {w}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dpr-by">Prepared by</Label>
            <MasterPicker
              id="dpr-by"
              kind="employee"
              value={form.prepared_by_id}
              placeholder="Pick the site engineer or supervisor"
              roles={EMPLOYEE_ROLES.dprPreparer}
              invalid={Boolean(errors["prepared_by_id"])}
              onChange={(id) => set("prepared_by_id", id)}
            />
            {err("prepared_by_id")}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
          <CardTitle className="text-base">Work done</CardTitle>
          {!dprId ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={copyLast.isPending}
              onClick={() => copyLast.mutate()}
            >
              <Copy className="mr-1 size-4" /> Copy items from last DPR
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3">
          {!boq.isPending && (boq.data ?? []).length === 0 ? (
            <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-800">
              This project has no BOQ items yet. Work is reported against BOQ items, so add or
              import them on the BOQ page first.
            </p>
          ) : null}
          {form.items.map((item, index) => {
            const b = boqById.get(item.cost_code_id);
            const p = (key: string) => errors[`items.${index}.${key}`];
            return (
              <div key={index} className="rounded-lg border p-3">
                <div className="grid gap-3 md:grid-cols-12">
                  <div className="space-y-1 md:col-span-5">
                    <Label className="text-xs">BOQ item *</Label>
                    <BoqPicker
                      items={boq.data ?? []}
                      value={item.cost_code_id}
                      invalid={Boolean(p("cost_code_id"))}
                      onChange={(id) => setItem(index, { cost_code_id: id })}
                    />
                    {b ? (
                      <p className="text-[11px] text-muted-foreground">
                        BOQ {formatQty(b.qty)} {b.unit} · done {formatQty(b.done_qty)} (
                        {b.pct_done ?? 0}%)
                      </p>
                    ) : null}
                    {p("cost_code_id") ? (
                      <p className="text-xs text-destructive">{p("cost_code_id")}</p>
                    ) : null}
                  </div>
                  <div className="space-y-1 md:col-span-2">
                    <Label className="text-xs">Location</Label>
                    <Input
                      placeholder="Block A, 2nd floor"
                      value={item.location}
                      onChange={(e) => setItem(index, { location: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1 md:col-span-2">
                    <Label className="text-xs">Qty today *{b ? ` (${b.unit})` : ""}</Label>
                    <Input
                      inputMode="decimal"
                      value={item.qty}
                      aria-invalid={Boolean(p("qty"))}
                      onChange={(e) => setItem(index, { qty: e.target.value })}
                    />
                    {p("qty") ? <p className="text-xs text-destructive">{p("qty")}</p> : null}
                  </div>
                  <div className="space-y-1 md:col-span-1">
                    <Label className="text-xs">Labour</Label>
                    <Input
                      inputMode="numeric"
                      value={item.labour_nos}
                      aria-invalid={Boolean(p("labour_nos"))}
                      onChange={(e) => setItem(index, { labour_nos: e.target.value })}
                    />
                  </div>
                  <div className="flex items-end gap-1 md:col-span-2">
                    <div className="flex-1 space-y-1">
                      <Label className="text-xs">Remarks</Label>
                      <Input
                        value={item.remarks}
                        onChange={(e) => setItem(index, { remarks: e.target.value })}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remove work item"
                      disabled={form.items.length === 1}
                      onClick={() =>
                        set(
                          "items",
                          form.items.filter((_, i) => i !== index),
                        )
                      }
                    >
                      <Trash2 className="size-4 text-muted-foreground" />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
          {err("items")}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={form.items.length >= 200}
            onClick={() => set("items", [...form.items, { ...emptyDprItem }])}
          >
            <Plus className="mr-1 size-4" /> Add work item
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Manpower on site</CardTitle>
        </CardHeader>
        <CardContent>
          <Manpower projectId={project.id} date={form.report_date} />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid gap-4 p-5 md:grid-cols-2">
          {longField(
            "hindrance",
            "Hindrances / delays",
            "Material shortage, rain, drawings awaited…",
          )}
          {longField("plan_tomorrow", "Plan for tomorrow", "Work planned for the next day")}
          {longField("safety", "Safety", "Toolbox talk, incidents, PPE checks")}
          {longField(
            "visitors",
            "Visitors / instructions",
            "Client, consultant visits and instructions given",
          )}
        </CardContent>
      </Card>

      {!dprId ? (
        <PhotoPicker files={photos} onChange={setPhotos} disabled={save.isPending} />
      ) : null}

      <div className="flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            void (dprId
              ? navigate({ to: "/dpr/$dprId", params: { dprId } })
              : navigate({ to: "/dpr" }))
          }
        >
          Cancel
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? (photoStatus ?? "Saving…") : "Save DPR"}
        </Button>
      </div>
    </form>
  );
}

/** Photos picked on a new DPR; they are uploaded to Cloudinary right after the DPR is saved. */
function PhotoPicker({
  files,
  onChange,
  disabled,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const add = (list: FileList | null) => {
    if (!list?.length) return;
    const images = [...list].filter((f) => f.type.startsWith("image/"));
    const room = MAX_PHOTOS - files.length;
    if (images.length > room) toast.message(`A DPR can have up to ${MAX_PHOTOS} photos.`);
    onChange([...files, ...images.slice(0, room)]);
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle className="text-base">Site photos</CardTitle>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            add(e.target.files);
            e.target.value = "";
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || files.length >= MAX_PHOTOS}
          onClick={() => input.current?.click()}
        >
          <Camera className="mr-1 size-4" /> Add photos
        </Button>
      </CardHeader>
      <CardContent>
        {files.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Up to {MAX_PHOTOS} photos. They upload when you save the DPR.
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-3 md:grid-cols-6">
            {files.map((f, i) => (
              <figure
                key={`${f.name}-${f.lastModified}-${i}`}
                className="relative overflow-hidden rounded-md border bg-muted"
              >
                <img src={previews[i]} alt={f.name} className="aspect-[4/3] w-full object-cover" />
                <button
                  type="button"
                  aria-label="Remove photo"
                  disabled={disabled}
                  onClick={() => onChange(files.filter((_, j) => j !== i))}
                  className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white"
                >
                  <X className="size-3.5" />
                </button>
              </figure>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function BoqPicker({
  items,
  value,
  invalid,
  onChange,
}: {
  items: BoqProgressRow[];
  value: string;
  invalid: boolean;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = items.find((i) => i.cost_code_id === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-invalid={invalid}
          className={cn("w-full justify-between font-normal", invalid && "border-destructive")}
        >
          <span className="truncate">
            {selected ? `${selected.code} · ${selected.name}` : "Pick a BOQ item"}
          </span>
          <ChevronsUpDown className="ml-2 size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(32rem,90vw)] p-0" align="start">
        <Command
          filter={(itemValue, search) =>
            itemValue.toLowerCase().includes(search.toLowerCase()) ? 1 : 0
          }
        >
          <CommandInput placeholder="Search code or description" />
          <CommandList>
            <CommandEmpty>No BOQ item found.</CommandEmpty>
            <CommandGroup>
              {items.map((i) => (
                <CommandItem
                  key={i.cost_code_id}
                  value={`${i.code} ${i.name} ${i.cost_code_id}`}
                  onSelect={() => {
                    onChange(i.cost_code_id);
                    setOpen(false);
                  }}
                >
                  <Check
                    className={cn(
                      "mr-2 size-4",
                      value === i.cost_code_id ? "opacity-100" : "opacity-0",
                    )}
                  />
                  <span className="mr-2 font-mono text-xs text-muted-foreground">{i.code}</span>
                  <span className="flex-1 truncate">{i.name}</span>
                  <span className="ml-2 text-xs text-muted-foreground">{i.unit}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
