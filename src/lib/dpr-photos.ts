/**
 * DPR site photos: upload to Cloudinary (signed by the server) and record
 * them in dpr_photos. Used by the DPR form and the DPR page.
 */
import { supabase } from "@/integrations/supabase/client";
import { deleteUnusedImages, signDprPhotoUpload } from "@/lib/api/images.functions";
import { compressImage } from "@/lib/device";
import { isCloudinaryRef, uploadSigned } from "@/lib/domain/cloudinary";

/** Older photos live in this Supabase Storage bucket; new ones go to Cloudinary. */
export const PHOTO_BUCKET = "dpr-photos";
export const MAX_PHOTOS = 12;

/** Removes photo files after their rows are gone: Cloudinary ones via the server, older ones from Supabase Storage. */
export async function removePhotoFiles(paths: string[]) {
  const cloud = paths.filter(isCloudinaryRef);
  const legacy = paths.filter((p) => !isCloudinaryRef(p));
  try {
    if (legacy.length) await supabase.storage.from(PHOTO_BUCKET).remove(legacy);
    if (cloud.length) await deleteUnusedImages({ data: { refs: cloud } });
  } catch (err) {
    console.error(err); // the rows are already gone; a leftover file is harmless
  }
}

/** Compresses one photo, uploads it to Cloudinary and adds it to the DPR. */
export async function addDprPhoto(dpr: { id: string; project_id: string }, file: File) {
  const blob = await compressImage(file);
  const signed = await signDprPhotoUpload({ data: { dprId: dpr.id } });
  const path = await uploadSigned(signed, blob);
  const { error } = await supabase.from("dpr_photos").insert({
    project_id: dpr.project_id,
    dpr_id: dpr.id,
    storage_path: path,
    taken_at: new Date(file.lastModified).toISOString(),
  });
  if (error) {
    await removePhotoFiles([path]);
    throw error;
  }
}

/** Uploads photos one by one; returns how many failed and the last error. */
export async function addDprPhotos(
  dpr: { id: string; project_id: string },
  files: File[],
  onEach?: () => void,
): Promise<{ failed: number; lastError: unknown }> {
  let failed = 0;
  let lastError: unknown = null;
  for (const file of files) {
    try {
      await addDprPhoto(dpr, file);
    } catch (err) {
      failed++;
      lastError = err;
      console.error(err);
    } finally {
      onEach?.();
    }
  }
  return { failed, lastError };
}
