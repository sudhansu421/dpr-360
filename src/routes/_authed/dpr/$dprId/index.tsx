import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Camera, Check, Pencil, Printer, Trash2, Undo2, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Letterhead } from "@/components/app/Letterhead";
import { RequirePerm } from "@/components/app/RequirePerm";
import { DprStatusBadge } from "@/components/app/StatusBadge";
import { Manpower } from "@/components/dpr/Manpower";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import {
  deleteUnusedImages,
  getDprPhotoUrls,
  signDprPhotoUpload,
} from "@/lib/api/images.functions";
import { useCurrentProject } from "@/lib/current-project";
import { compressImage } from "@/lib/device";
import { isCloudinaryRef, uploadSigned } from "@/lib/domain/cloudinary";
import { formatDate } from "@/lib/domain/dates";
import { formatQty } from "@/lib/domain/dpr";
import { friendlyError } from "@/lib/domain/errors";
import { useMe, useSession } from "@/lib/session";
import { siteKeys, useDpr, type DprDetail } from "@/lib/site-data";

export const Route = createFileRoute("/_authed/dpr/$dprId/")({
  head: () => ({ meta: [{ title: "DPR · Nirvanta" }] }),
  component: () => (
    <RequirePerm module="dpr">
      <DprView />
    </RequirePerm>
  ),
});

const PHOTO_BUCKET = "dpr-photos";
const MAX_PHOTOS = 12;

const HISTORY_LABEL: Record<string, string> = {
  submitted: "Submitted for approval",
  resubmitted: "Edited and sent again",
  saved: "Saved",
  approved: "Approved",
  returned: "Sent back",
};

function useInvalidateDpr(id: string) {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: siteKeys.dpr(id) }),
      queryClient.invalidateQueries({ queryKey: siteKeys.dprsAll }),
      queryClient.invalidateQueries({ queryKey: ["dpr-pending"] }),
      queryClient.invalidateQueries({ queryKey: ["boq"] }),
    ]);
}

function DprView() {
  const { dprId } = Route.useParams();
  const dpr = useDpr(dprId);
  const me = useMe();
  const { can } = useSession();
  const { projects } = useCurrentProject();
  const navigate = useNavigate();
  const invalidate = useInvalidateDpr(dprId);
  const [returning, setReturning] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const approve = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("decide_dpr", {
        p_dpr_id: dprId,
        p_decision: "approved",
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("DPR approved.");
      await invalidate();
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  const remove = useMutation({
    mutationFn: async (d: DprDetail) => {
      const paths = d.dpr_photos.map((p) => p.storage_path);
      const { error, count } = await supabase
        .from("dprs")
        .delete({ count: "exact" })
        .eq("id", d.id);
      if (error) throw error;
      if (count === 0) throw new Error("not_allowed");
      await removePhotoFiles(paths);
    },
    onSuccess: async () => {
      toast.success("DPR deleted.");
      await invalidate();
      await navigate({ to: "/dpr" });
    },
    onError: (err) => toast.error(friendlyError(err)),
  });

  if (dpr.isPending) return <div className="h-60 animate-pulse rounded-lg bg-muted" />;
  if (!dpr.data) {
    return (
      <p className="text-sm text-muted-foreground">
        This DPR doesn't exist or you can't see it.{" "}
        <Link to="/dpr" className="text-primary hover:underline">
          Back to DPRs
        </Link>
      </p>
    );
  }
  const d = dpr.data;
  const project = projects.find((p) => p.id === d.project_id);
  const isApprover = can("dpr", "a");
  const s = me.settings;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <Button asChild variant="ghost" size="sm">
          <Link to="/dpr">
            <ArrowLeft className="mr-1 size-4" /> All DPRs
          </Link>
        </Button>
        <div className="flex-1" />
        {isApprover && d.status === "pending" ? (
          <Button onClick={() => approve.mutate()} disabled={approve.isPending}>
            <Check className="mr-1 size-4" /> Approve
          </Button>
        ) : null}
        {isApprover && d.status !== "returned" ? (
          <Button variant="outline" onClick={() => setReturning(true)}>
            <Undo2 className="mr-1 size-4" /> Send back
          </Button>
        ) : null}
        {d.canEdit ? (
          <Button asChild variant="outline">
            <Link to="/dpr/$dprId/edit" params={{ dprId }}>
              <Pencil className="mr-1 size-4" /> Edit
            </Link>
          </Button>
        ) : null}
        <Button variant="outline" onClick={() => window.print()}>
          <Printer className="mr-1 size-4" /> Print / PDF
        </Button>
        {can("dpr", "d") ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Delete DPR"
            onClick={() => setDeleting(true)}
          >
            <Trash2 className="size-4 text-destructive" />
          </Button>
        ) : null}
      </div>

      {d.status === "returned" ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 print:hidden">
          <b>Sent back:</b>{" "}
          {[...d.history].reverse().find((h) => h.action === "returned")?.note ?? ""}
          {d.canEdit ? " Edit the DPR and save to send it again." : ""}
        </div>
      ) : null}

      <article className="space-y-6 rounded-lg border bg-background p-5 text-sm shadow-sm md:p-8 print:border-0 print:p-0 print:shadow-none">
        <Letterhead
          right={
            <>
              <div className="text-base font-semibold uppercase tracking-wide">
                Daily Progress Report
              </div>
              <div className="mt-1">
                <DprStatusBadge status={d.status} />
              </div>
            </>
          }
        />

        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 md:grid-cols-4">
          <Info label="Project" value={project?.name ?? "—"} />
          <Info label="Date" value={formatDate(d.report_date)} />
          <Info label="Weather" value={d.weather} />
          <Info label="Prepared by" value={d.prepared_by || "—"} />
          {project?.location ? <Info label="Location" value={project.location} /> : null}
          {project?.client ? <Info label="Client" value={project.client} /> : null}
        </dl>

        <section>
          <h2 className="mb-2 font-semibold">1. Work done</h2>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs md:text-sm">
              <thead>
                <tr className="border-y bg-muted/40 text-left">
                  <th className="px-2 py-1.5">#</th>
                  <th className="px-2 py-1.5">Code</th>
                  <th className="px-2 py-1.5">Description</th>
                  <th className="px-2 py-1.5">Location</th>
                  <th className="px-2 py-1.5 text-right">Qty</th>
                  <th className="px-2 py-1.5">Unit</th>
                  <th className="px-2 py-1.5 text-right">Labour</th>
                  <th className="px-2 py-1.5">Remarks</th>
                </tr>
              </thead>
              <tbody>
                {d.dpr_items.map((i, n) => (
                  <tr key={i.id} className="border-b align-top">
                    <td className="px-2 py-1.5 text-muted-foreground">{n + 1}</td>
                    <td className="px-2 py-1.5 font-mono">{i.cost_codes?.code}</td>
                    <td className="px-2 py-1.5">{i.cost_codes?.name}</td>
                    <td className="px-2 py-1.5">{i.location}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{formatQty(i.qty)}</td>
                    <td className="px-2 py-1.5">{i.cost_codes?.unit}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{i.labour_nos ?? ""}</td>
                    <td className="px-2 py-1.5">{i.remarks}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h2 className="mb-2 font-semibold">2. Manpower on site</h2>
          <Manpower projectId={d.project_id} date={d.report_date} />
        </section>

        <div className="grid gap-6 md:grid-cols-2">
          <TextSection n={3} title="Hindrances / delays" text={d.hindrance} />
          <TextSection n={4} title="Plan for tomorrow" text={d.plan_tomorrow} />
          <TextSection n={5} title="Safety" text={d.safety} />
          <TextSection n={6} title="Visitors / instructions" text={d.visitors} />
        </div>

        <Photos dpr={d} />

        <section className="print:break-inside-avoid">
          <h2 className="mb-2 font-semibold">8. Approval</h2>
          <ul className="space-y-1 text-xs">
            {d.history.map((h) => (
              <li key={h.id}>
                <span className="text-muted-foreground">
                  {new Date(h.at).toLocaleString("en-IN", {
                    timeZone: s.time_zone,
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </span>{" "}
                · {HISTORY_LABEL[h.action] ?? h.action} by {h.by_name ?? "—"}
                {h.note ? <span className="italic"> “{h.note}”</span> : null}
              </li>
            ))}
          </ul>
          <div className="mt-10 hidden grid-cols-2 gap-10 text-center text-xs print:grid">
            <div className="border-t pt-1">Site Engineer</div>
            <div className="border-t pt-1">Project Manager</div>
          </div>
        </section>
      </article>

      {returning ? <ReturnDialog dprId={dprId} onClose={() => setReturning(false)} /> : null}

      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete the DPR for {formatDate(d.report_date)}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its work items and photos are deleted too, and BOQ progress goes down. This can't be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                remove.mutate(d);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function TextSection({ n, title, text }: { n: number; title: string; text: string | null }) {
  return (
    <section>
      <h2 className="mb-1 font-semibold">
        {n}. {title}
      </h2>
      <p className="whitespace-pre-wrap text-muted-foreground">{text || "Nil"}</p>
    </section>
  );
}

/** Removes photo files after their rows are gone: Cloudinary ones via the server, older ones from Supabase Storage. */
async function removePhotoFiles(paths: string[]) {
  const cloud = paths.filter(isCloudinaryRef);
  const legacy = paths.filter((p) => !isCloudinaryRef(p));
  try {
    if (legacy.length) await supabase.storage.from(PHOTO_BUCKET).remove(legacy);
    if (cloud.length) await deleteUnusedImages({ data: { refs: cloud } });
  } catch (err) {
    console.error(err); // the rows are already gone; a leftover file is harmless
  }
}

function Photos({ dpr }: { dpr: DprDetail }) {
  const invalidate = useInvalidateDpr(dpr.id);
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const paths = dpr.dpr_photos.map((p) => p.storage_path);

  const urls = useQuery({
    queryKey: ["dpr-photo-urls", dpr.id, paths.join("|")],
    enabled: paths.length > 0,
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const urls = new Map<string, string>();
      const legacy = paths.filter((p) => !isCloudinaryRef(p));
      const [stored, cloud] = await Promise.all([
        legacy.length
          ? supabase.storage.from(PHOTO_BUCKET).createSignedUrls(legacy, 3600)
          : Promise.resolve({ data: [], error: null }),
        paths.some(isCloudinaryRef)
          ? getDprPhotoUrls({ data: { dprId: dpr.id } })
          : Promise.resolve({} as Record<string, string>),
      ]);
      if (stored.error) throw stored.error;
      for (const u of stored.data ?? []) if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl);
      for (const [path, url] of Object.entries(cloud)) urls.set(path, url);
      return urls;
    },
  });

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = MAX_PHOTOS - dpr.dpr_photos.length;
    const list = [...files].filter((f) => f.type.startsWith("image/")).slice(0, room);
    if (files.length > room) toast.message(`A DPR can have up to ${MAX_PHOTOS} photos.`);
    setUploading(list.length);
    let failed = 0;
    let lastError: unknown = null;
    for (const file of list) {
      try {
        const blob = await compressImage(file);
        const signed = await signDprPhotoUpload({ data: { dprId: dpr.id } });
        const path = await uploadSigned(signed, blob);
        const { error: rowErr } = await supabase.from("dpr_photos").insert({
          project_id: dpr.project_id,
          dpr_id: dpr.id,
          storage_path: path,
          taken_at: new Date(file.lastModified).toISOString(),
        });
        if (rowErr) {
          await removePhotoFiles([path]);
          throw rowErr;
        }
      } catch (err) {
        failed++;
        lastError = err;
        console.error(err);
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (failed)
      toast.error(`${failed} photo${failed === 1 ? "" : "s"} could not be uploaded.`, {
        description: friendlyError(lastError),
      });
    await invalidate();
  };

  const remove = useMutation({
    mutationFn: async (photo: DprDetail["dpr_photos"][number]) => {
      const { error, count } = await supabase
        .from("dpr_photos")
        .delete({ count: "exact" })
        .eq("id", photo.id);
      if (error) throw error;
      if (count === 0) throw new Error("not_allowed");
      await removePhotoFiles([photo.storage_path]);
    },
    onSuccess: () => invalidate(),
    onError: (err) => toast.error(friendlyError(err)),
  });

  if (!dpr.canEdit && dpr.dpr_photos.length === 0) return null;

  return (
    <section className="print:break-inside-avoid">
      <div className="mb-2 flex items-center gap-2">
        <h2 className="font-semibold">7. Site photos</h2>
        <div className="flex-1" />
        {dpr.canEdit && dpr.dpr_photos.length < MAX_PHOTOS ? (
          <>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                void upload(e.target.files);
                e.target.value = "";
              }}
            />
            <Button
              size="sm"
              variant="outline"
              className="print:hidden"
              disabled={uploading > 0}
              onClick={() => fileRef.current?.click()}
            >
              <Camera className="mr-1 size-4" />
              {uploading > 0 ? `Uploading ${uploading}…` : "Add photos"}
            </Button>
          </>
        ) : null}
      </div>
      {dpr.dpr_photos.length === 0 ? (
        <p className="text-muted-foreground print:hidden">No photos yet.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {dpr.dpr_photos.map((p) => {
            const url = urls.data?.get(p.storage_path);
            return (
              <figure
                key={p.id}
                className="group relative overflow-hidden rounded-md border bg-muted"
              >
                {url ? (
                  <a href={url} target="_blank" rel="noreferrer">
                    <img
                      src={url}
                      alt={p.caption ?? "Site photo"}
                      className="aspect-[4/3] w-full object-cover"
                      loading="lazy"
                    />
                  </a>
                ) : (
                  <div className="aspect-[4/3] w-full animate-pulse" />
                )}
                {dpr.canEdit ? (
                  <button
                    type="button"
                    aria-label="Remove photo"
                    onClick={() => remove.mutate(p)}
                    className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white opacity-0 transition group-hover:opacity-100 print:hidden"
                  >
                    <X className="size-3.5" />
                  </button>
                ) : null}
              </figure>
            );
          })}
        </div>
      )}
    </section>
  );
}

function ReturnDialog({ dprId, onClose }: { dprId: string; onClose: () => void }) {
  const [note, setNote] = useState("");
  const invalidate = useInvalidateDpr(dprId);
  const send = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("decide_dpr", {
        p_dpr_id: dprId,
        p_decision: "returned",
        p_note: note.trim(),
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("DPR sent back.");
      await invalidate();
      onClose();
    },
    onError: (err) => toast.error(friendlyError(err)),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send the DPR back</DialogTitle>
          <DialogDescription>
            Say what needs to change. The author sees this note.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          rows={4}
          value={note}
          maxLength={1000}
          autoFocus
          onChange={(e) => setNote(e.target.value)}
        />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => send.mutate()} disabled={send.isPending || note.trim() === ""}>
            Send back
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
