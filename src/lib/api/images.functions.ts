/**
 * Server functions for images stored in Cloudinary (DPR photos, company logo).
 *
 * The API secret never leaves the server. The browser asks here for a
 * signature, uploads the file straight to Cloudinary, then saves the
 * returned `cloudinary:<public_id>` in the database as before. Images are
 * "authenticated" in Cloudinary, so they open only through links signed
 * here, and those are given only for rows the caller can read (RLS).
 *
 * Env vars (server only): CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY,
 * CLOUDINARY_API_SECRET.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import {
  ALLOWED_FORMATS,
  CLOUDINARY_TYPE,
  DPR_PHOTO_DELIVERY,
  DPR_PHOTO_INCOMING,
  LOGO_DELIVERY,
  dprPhotoFolder,
  isCloudinaryRef,
  logoFolder,
  orgFolder,
  publicIdFromRef,
  signApiParams,
  signedImageUrl,
  type SignedUpload,
} from "@/lib/domain/cloudinary";

type UserClient = SupabaseClient<Database>;

class UserFacingError extends Error {}

interface CloudinaryEnv {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

function cloudinaryEnv(): CloudinaryEnv {
  const cloudName = process.env["CLOUDINARY_CLOUD_NAME"];
  const apiKey = process.env["CLOUDINARY_API_KEY"];
  const apiSecret = process.env["CLOUDINARY_API_SECRET"];
  if (!cloudName || !apiKey || !apiSecret) {
    console.error(
      "[Cloudinary] Missing CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY or CLOUDINARY_API_SECRET.",
    );
    throw new UserFacingError("Image uploads are not set up yet. Ask your administrator.");
  }
  return { cloudName, apiKey, apiSecret };
}

async function callerOrgId(supabase: UserClient): Promise<string> {
  const { data, error } = await supabase.rpc("get_my_context");
  const ctx = data as { org?: { id: string }; blocked?: string | null } | null;
  if (error || !ctx?.org || ctx.blocked) {
    throw new UserFacingError("Could not check your access. Please sign in again.");
  }
  return ctx.org.id;
}

async function signUpload(
  env: CloudinaryEnv,
  publicId: string,
  extra: Record<string, string> = {},
): Promise<SignedUpload> {
  const params: Record<string, string> = {
    allowed_formats: ALLOWED_FORMATS,
    public_id: publicId,
    timestamp: String(Math.floor(Date.now() / 1000)),
    type: CLOUDINARY_TYPE,
    ...extra,
  };
  const signature = await signApiParams(params, env.apiSecret);
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${encodeURIComponent(env.cloudName)}/image/upload`,
    fields: { ...params, api_key: env.apiKey, signature },
  };
}

/** Signature for one DPR photo, only if the caller may still edit that DPR. */
export const signDprPhotoUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ dprId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as UserClient;
    const { data: dpr, error } = await supabase
      .from("dprs")
      .select("id, org_id, project_id")
      .eq("id", data.dprId)
      .maybeSingle();
    if (error || !dpr) throw new UserFacingError("DPR not found.");
    const { data: canEdit } = await supabase.rpc("can_edit_dpr", { p_dpr_id: dpr.id });
    if (canEdit !== true) throw new UserFacingError("This DPR can't be changed any more.");
    const env = cloudinaryEnv();
    const publicId = `${dprPhotoFolder(dpr.org_id, dpr.project_id, dpr.id)}/${crypto.randomUUID()}`;
    return signUpload(env, publicId, { transformation: DPR_PHOTO_INCOMING });
  });

/** Signature for a new company logo; needs the Settings edit right. */
export const signLogoUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabase = context.supabase as UserClient;
    const { data: allowed } = await supabase.rpc("has_perm", {
      p_module: "settings",
      p_action: "e",
    });
    if (allowed !== true) throw new UserFacingError("You don't have permission to do that.");
    const orgId = await callerOrgId(supabase);
    const env = cloudinaryEnv();
    return signUpload(env, `${logoFolder(orgId)}/logo-${Date.now()}`);
  });

/** Signed links for the Cloudinary photos of one DPR, keyed by stored path. */
export const getDprPhotoUrls = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ dprId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as UserClient;
    // RLS returns only photos the caller can see.
    const { data: rows, error } = await supabase
      .from("dpr_photos")
      .select("storage_path")
      .eq("dpr_id", data.dprId);
    if (error) throw new UserFacingError("Could not load the photos.");
    const refs = (rows ?? []).map((r) => r.storage_path).filter(isCloudinaryRef);
    if (refs.length === 0) return {} as Record<string, string>;
    const env = cloudinaryEnv();
    const entries = await Promise.all(
      refs.map(async (ref) => [
        ref,
        await signedImageUrl({
          cloudName: env.cloudName,
          apiSecret: env.apiSecret,
          publicId: publicIdFromRef(ref),
          transformation: DPR_PHOTO_DELIVERY,
        }),
      ]),
    );
    return Object.fromEntries(entries) as Record<string, string>;
  });

/** Signed link for the caller's company logo when it is in Cloudinary. */
export const getOrgLogoUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabase = context.supabase as UserClient;
    const orgId = await callerOrgId(supabase);
    const { data: row } = await supabase
      .from("org_settings")
      .select("logo_path")
      .eq("org_id", orgId)
      .maybeSingle();
    if (!isCloudinaryRef(row?.logo_path)) return null;
    const env = cloudinaryEnv();
    return signedImageUrl({
      cloudName: env.cloudName,
      apiSecret: env.apiSecret,
      publicId: publicIdFromRef(row.logo_path),
      transformation: LOGO_DELIVERY,
    });
  });

/**
 * Deletes Cloudinary images that no row points to any more (after a photo,
 * a DPR or a logo is removed). Only images in the caller's own org folder,
 * and only once no dpr_photos or org_settings row still uses them.
 */
export const deleteUnusedImages = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ refs: z.array(z.string().max(300)).max(50) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const supabase = context.supabase as UserClient;
    const orgId = await callerOrgId(supabase);
    const prefix = `${orgFolder(orgId)}/`;
    const refs = [...new Set(data.refs)].filter(
      (r) => isCloudinaryRef(r) && publicIdFromRef(r).startsWith(prefix) && !r.includes(".."),
    );
    if (refs.length === 0) return { deleted: 0 };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [photos, logos] = await Promise.all([
      supabaseAdmin.from("dpr_photos").select("storage_path").in("storage_path", refs),
      supabaseAdmin.from("org_settings").select("logo_path").in("logo_path", refs),
    ]);
    if (photos.error || logos.error) throw new UserFacingError("Could not clean up the images.");
    const inUse = new Set([
      ...(photos.data ?? []).map((r) => r.storage_path),
      ...(logos.data ?? []).map((r) => r.logo_path),
    ]);
    const unused = refs.filter((r) => !inUse.has(r));

    const env = cloudinaryEnv();
    let deleted = 0;
    for (const ref of unused) {
      const params = {
        invalidate: "true",
        public_id: publicIdFromRef(ref),
        timestamp: String(Math.floor(Date.now() / 1000)),
        type: CLOUDINARY_TYPE,
      };
      const body = new URLSearchParams({
        ...params,
        api_key: env.apiKey,
        signature: await signApiParams(params, env.apiSecret),
      });
      const res = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(env.cloudName)}/image/destroy`,
        { method: "POST", body },
      );
      if (res.ok) deleted++;
      else console.error("[Cloudinary] destroy failed", ref, res.status);
    }
    return { deleted };
  });
