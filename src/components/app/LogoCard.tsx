import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ImageUp, Trash2 } from "lucide-react";
import { useRef } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { deleteUnusedImages, signLogoUpload } from "@/lib/api/images.functions";
import { isCloudinaryRef, uploadSigned } from "@/lib/domain/cloudinary";
import { friendlyError } from "@/lib/domain/errors";
import { ORG_ASSETS_BUCKET, useOrgLogoUrl } from "@/lib/org-logo";
import { useMe, useSession } from "@/lib/session";

const TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_BYTES = 1024 * 1024;

/** Company logo printed on DPRs, POs and reports. Stored in the org's private Cloudinary folder. */
export function LogoCard() {
  const me = useMe();
  const { can, refreshMe } = useSession();
  const canEdit = can("settings", "e");
  const logo = useOrgLogoUrl();
  const input = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const oldPath = me.settings.logo_path;

  const setPath = async (path: string | null) => {
    const { error } = await supabase
      .from("org_settings")
      .update({ logo_path: path })
      .eq("org_id", me.org.id);
    if (error) throw error;
    if (oldPath) {
      try {
        if (isCloudinaryRef(oldPath)) await deleteUnusedImages({ data: { refs: [oldPath] } });
        else await supabase.storage.from(ORG_ASSETS_BUCKET).remove([oldPath]);
      } catch (err) {
        console.error(err); // the new logo is saved; a leftover old file is harmless
      }
    }
    await queryClient.invalidateQueries({ queryKey: ["org-logo"] });
    await refreshMe();
  };

  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (!TYPES.has(file.type)) throw new Error("Use a PNG, JPG or WebP image.");
      if (file.size > MAX_BYTES) throw new Error("The logo must be under 1 MB.");
      const signed = await signLogoUpload();
      const path = await uploadSigned(signed, file);
      try {
        await setPath(path);
      } catch (err) {
        await deleteUnusedImages({ data: { refs: [path] } }).catch(() => undefined);
        throw err;
      }
    },
    onSuccess: () => toast.success("Logo saved. It now prints on DPRs, POs and reports."),
    onError: (err) => toast.error(friendlyError(err)),
  });

  const remove = useMutation({
    mutationFn: () => setPath(null),
    onSuccess: () => toast.success("Logo removed."),
    onError: (err) => toast.error(friendlyError(err)),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Company logo</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-4">
        <div className="flex h-20 w-40 items-center justify-center rounded-md border bg-muted/30">
          {logo.data ? (
            <img src={logo.data} alt="Company logo" className="max-h-16 max-w-36 object-contain" />
          ) : (
            <span className="text-xs text-muted-foreground">No logo</span>
          )}
        </div>
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            PNG, JPG or WebP, under 1 MB. A wide logo on a white or clear background prints best.
          </p>
          {canEdit ? (
            <div className="flex gap-2">
              <input
                ref={input}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) upload.mutate(f);
                }}
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => input.current?.click()}
                disabled={upload.isPending}
              >
                <ImageUp className="mr-1 size-4" />
                {upload.isPending ? "Uploading…" : oldPath ? "Change" : "Upload"}
              </Button>
              {oldPath ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => remove.mutate()}
                  disabled={remove.isPending}
                >
                  <Trash2 className="mr-1 size-4" /> Remove
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
