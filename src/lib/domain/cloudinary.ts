/**
 * Cloudinary helpers shared by the browser and the server functions.
 *
 * Images uploaded to Cloudinary are stored in the database as
 * `cloudinary:<public_id>` in the same column that holds a Supabase Storage
 * path for older images, so both kinds keep working side by side.
 *
 * Every image is uploaded as type "authenticated": it can only be opened
 * through a signed link that a server function hands out to users who may
 * see the row (RLS). Signing uses Web Crypto so it runs in the Worker too.
 */

export const CLOUDINARY_PREFIX = "cloudinary:";
/** Top folder in the Cloudinary account; each organisation gets its own folder below it. */
export const CLOUDINARY_ROOT = "nirvanta";
export const CLOUDINARY_TYPE = "authenticated";

/** Largest side kept on upload, so an uncompressed 50 MP photo can't fill the account. */
export const DPR_PHOTO_INCOMING = "c_limit,w_2000,h_2000";
/** Delivery size for DPR photos on screen and in print. */
export const DPR_PHOTO_DELIVERY = "c_limit,w_1600/f_auto,q_auto";
export const LOGO_DELIVERY = "c_limit,w_800/f_auto,q_auto";

export const ALLOWED_FORMATS = "jpg,jpeg,png,webp";

export function isCloudinaryRef(path: string | null | undefined): path is string {
  return Boolean(path?.startsWith(CLOUDINARY_PREFIX));
}

export function toCloudinaryRef(publicId: string): string {
  return `${CLOUDINARY_PREFIX}${publicId}`;
}

export function publicIdFromRef(ref: string): string {
  return ref.slice(CLOUDINARY_PREFIX.length);
}

export function orgFolder(orgId: string): string {
  return `${CLOUDINARY_ROOT}/${orgId}`;
}

export function dprPhotoFolder(orgId: string, projectId: string, dprId: string): string {
  return `${orgFolder(orgId)}/dpr/${projectId}/${dprId}`;
}

export function logoFolder(orgId: string): string {
  return `${orgFolder(orgId)}/logo`;
}

async function sha1(input: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(input));
  return new Uint8Array(digest);
}

function toHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

/**
 * The string Cloudinary signs for API calls (signature version 2): params
 * sorted by name, empty ones dropped, `&` inside values escaped.
 */
export function apiStringToSign(
  params: Record<string, string | number | null | undefined>,
): string {
  return Object.entries(params)
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`.replace(/&/g, "%26"))
    .join("&");
}

/** Signature for an upload or admin call (hex SHA-1 of the sorted params plus the secret). */
export async function signApiParams(
  params: Record<string, string | number | null | undefined>,
  apiSecret: string,
): Promise<string> {
  return toHex(await sha1(apiStringToSign(params) + apiSecret));
}

/** Signed delivery link for an authenticated image, as the Cloudinary SDK builds it. */
export async function signedImageUrl(opts: {
  cloudName: string;
  apiSecret: string;
  publicId: string;
  transformation?: string;
}): Promise<string> {
  const { cloudName, apiSecret, publicId, transformation } = opts;
  const toSign = [transformation, publicId].filter(Boolean).join("/");
  const sig = toBase64(await sha1(toSign + apiSecret))
    .slice(0, 8)
    .replace(/\//g, "_")
    .replace(/\+/g, "-");
  // v1 is what the SDK adds for public ids inside folders; it is not signed.
  const parts = [`s--${sig}--`, transformation, "v1", publicId].filter(Boolean).join("/");
  return `https://res.cloudinary.com/${cloudName}/image/${CLOUDINARY_TYPE}/${parts}`;
}

/** What the browser needs to upload one file straight to Cloudinary. */
export interface SignedUpload {
  uploadUrl: string;
  fields: Record<string, string>;
}

/** Uploads a file with a server-made signature and returns its `cloudinary:` reference. */
export async function uploadSigned(signed: SignedUpload, file: Blob): Promise<string> {
  const form = new FormData();
  for (const [k, v] of Object.entries(signed.fields)) form.append(k, v);
  form.append("file", file);
  const res = await fetch(signed.uploadUrl, { method: "POST", body: form });
  const body = (await res.json().catch(() => null)) as {
    public_id?: string;
    error?: { message?: string };
  } | null;
  if (!res.ok || !body?.public_id) {
    throw new Error(body?.error?.message || `Image upload failed (${res.status}).`);
  }
  return toCloudinaryRef(body.public_id);
}
