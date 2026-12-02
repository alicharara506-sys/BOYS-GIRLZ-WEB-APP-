import { randomUUID } from "node:crypto";
import { db } from "./commerce/db.server";
import { CommerceError } from "./commerce/rules";
import { cloudinaryConfig, mediaTransport, uploadCloudImage } from "./cloudinary.server";
import { removeFailedUpload } from "./media-assets.server";
import { MAX_IMAGE_BYTES } from "../domain/productColors";
import { compressImage } from "./image.server";
import { readFormBody } from "./request-body.server";
import { routePathname } from "../domain/routePathname.mjs";
import { AttemptLimiter } from "../../scripts/request-security.mjs";

const MAX_STORED = 5 * 1024 * 1024;
const multipartAttempts = new AttemptLimiter({ windowMs: 60_000 });
export { mediaFilename, removeFailedUpload } from "./media-assets.server";
export function uploadLimit() {
  const limit = Number(process.env.IMAGE_MAX_UPLOAD_BYTES ?? MAX_IMAGE_BYTES);
  if (!Number.isSafeInteger(limit) || limit <= 0 || limit > MAX_IMAGE_BYTES)
    throw new CommerceError("The image upload limit is incorrectly configured.", 503);
  return limit;
}

export async function readAdminForm(request: Request): Promise<FormData> {
  const path = routePathname(new URL(request.url).pathname)
    .replace(/\/+$/, "")
    .toLowerCase();
  const multipart = request.headers.get("content-type")?.toLowerCase().startsWith("multipart/form-data");
  if (multipart) {
    // The Express proxy boundary overwrites this address. Account for both the
    // modal's /admin/media upload and the full /admin editor before buffering bytes.
    const key = request.headers.get("x-bng-client-address") || "local";
    const count = multipartAttempts.reserve([{ key, limit: 120 }]);
    if (!count)
      throw Response.json({ error: "Too many photo requests. Wait a minute and retry." },
        { status: 429, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
    count(true);
  }
  const limit =
    path === "/admin/login"
      ? 16 * 1024
      : multipart
        ? uploadLimit() + 1024 * 1024
        : 1024 * 1024;
  return readFormBody(request, limit);
}

export async function saveAdminImage(
  file: FormDataEntryValue | null,
  { sourceUrl, database = db, transport }: { sourceUrl?: string; database?: typeof db; transport?: typeof fetch } = {},
): Promise<{ url: string; file: string } | null> {
  if (!file || typeof file === "string" || file.size === 0) return null;
  const limit = uploadLimit();
  if (file.size > limit)
    throw new CommerceError(`Images must be ${Number((limit / 1048576).toFixed(2))} MB or smaller.`);
  const original = Buffer.from(await file.arrayBuffer());
  let extension = "";
  if (
    original
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    extension = "png";
  else if (original[0] === 255 && original[1] === 216 && original[2] === 255)
    extension = "jpg";
  else if (
    original.toString("ascii", 0, 4) === "RIFF" &&
    original.toString("ascii", 8, 12) === "WEBP"
  )
    extension = "webp";
  else if (["GIF87a", "GIF89a"].includes(original.toString("ascii", 0, 6)))
    extension = "gif";
  if (!extension || (file.type && file.type !== (extension === "jpg" ? "image/jpeg" : `image/${extension}`)))
    throw new CommerceError("Choose a valid JPG, PNG, WebP or GIF image.");
  // Every photo is resized and saved as a light WebP before it's stored (see image.server.ts).
  let compressed;
  try {
    compressed = await compressImage(original, {
      animated: extension === "gif",
    });
  } catch (error) {
    if (error instanceof Error && /pixel limit/i.test(error.message))
      throw new CommerceError(
        "This photo is too big to process (over 120 megapixels). Take it in a lower resolution or resize it first.",
      );
    throw new CommerceError(
      "This image couldn't be read. Try another photo, or save it again as JPG.",
    );
  }
  // Only decoded/re-encoded bytes may be stored, including an already-optimized WebP.
  const bytes = compressed.bytes;
  if (bytes.length > MAX_STORED)
    throw new CommerceError(
      "This image is still too large after compressing. Try a smaller photo.",
    );
  const id = randomUUID();
  const publicId = `boys-girlz/products/${id}`;
  const http = await mediaTransport(database, transport);
  cloudinaryConfig();
  // Reserve the ID before making an external request. Even a timeout or a process crash
  // leaves enough evidence for the maintenance command to clean up an eventual upload.
  await database.mediaAsset.create({ data: { id, publicId, sourceUrl } });
  const metadata = await uploadCloudImage(publicId, bytes, http);
  try {
    await database.mediaAsset.update({ where: { id }, data: { ...metadata, state: "ready" } });
  } catch {
    try { await removeFailedUpload(`${id}.webp`, database, true, http); }
    catch { console.error(JSON.stringify({ event: "image_cleanup_pending", assetId: id })); }
    throw new CommerceError("The uploaded photo could not be saved.", 503);
  }
  return { url: metadata.secureUrl, file: `${id}.webp` };
}
