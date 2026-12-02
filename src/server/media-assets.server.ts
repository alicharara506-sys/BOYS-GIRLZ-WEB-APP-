import { Prisma } from "@prisma/client";
import type { ColorImage } from "../domain/productColors";
import { db } from "./commerce/db.server";
import type { Tx } from "./commerce/ledger.server";
import { CommerceError } from "./commerce/rules";
import { destroyCloudImage, mediaTransport } from "./cloudinary.server";

export const mediaFilename = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:png|jpg|webp|gif)$/;

export function savedPhotos(product: { imageUrl: string; colorDetails: { images: Prisma.JsonValue }[] } | null) {
  const photos = new Map<string, ColorImage>();
  if (product?.imageUrl) photos.set(product.imageUrl, { url: product.imageUrl });
  for (const color of product?.colorDetails || []) {
    if (!Array.isArray(color.images)) continue;
    for (const image of color.images) {
      if (image && typeof image === "object" && !Array.isArray(image) && typeof image.url === "string")
        photos.set(image.url, typeof image.file === "string" ? { url: image.url, file: image.file } : { url: image.url });
    }
  }
  return photos;
}

// The item editor can retain/reorder an imported photo. Every newly introduced URL must
// have a matching server-verified upload. Disregard client-supplied file IDs throughout.
export async function resolveProductPhotos(tx: Tx, urls: string[], prior: Map<string, ColorImage>) {
  const unique = [...new Set(urls.filter(Boolean))];
  const photos = new Map<string, ColorImage>();
  if (!unique.length) return photos;
  const rows = await tx.$queryRaw<{ id: string; secure_url: string; state: string }[]>`
    SELECT id, secure_url, state FROM public.media_assets
    WHERE secure_url IN (${Prisma.join(unique)}) ORDER BY id FOR UPDATE`;
  for (const row of rows) {
    if (row.state !== "ready") throw new CommerceError("This upload is no longer available. Upload the photo again.");
    photos.set(row.secure_url, { url: row.secure_url, file: `${row.id}.webp` });
  }
  for (const url of unique) {
    if (photos.has(url)) continue;
    const previous = prior.get(url);
    if (!previous) throw new CommerceError("Choose a photo uploaded through the product editor.");
    photos.set(url, previous);
  }
  return photos;
}

// Queue destruction in the same transaction as the change. A failed product edit leaves
// its photos intact, and a failed external deletion can be retried by media:cleanup.
export async function queueReleasedPhotos(tx: Tx, priorUrls: string[]) {
  if (!priorUrls.length) return;
  await tx.$executeRaw`
    UPDATE public.media_assets a SET state = 'deleting'
    WHERE a.state = 'ready' AND a.secure_url IN (${Prisma.join(priorUrls)})
      AND NOT EXISTS (SELECT FROM public.media_references r WHERE r.url = a.secure_url)`;
}

// Hold the asset lock until the deleting state commits. All new associations acquire this
// same lock. Perform provider I/O after releasing the transaction and its pool connection.
export async function removeFailedUpload(file: string, database = db, allowIncomplete = false, transport?: typeof fetch) {
  if (!mediaFilename.test(file)) throw new CommerceError("Unknown photo.");
  const http = await mediaTransport(database, transport);
  const id = file.split(".")[0];
  const candidate = await database.$transaction(async (tx) => {
    const [asset] = await tx.$queryRaw<{ public_id: string; secure_url: string | null; state: string }[]>`
      SELECT public_id, secure_url, state FROM public.media_assets WHERE id = ${id}::uuid FOR UPDATE`;
    if (!asset) return { removed: true };
    if (file !== `${id}.webp` || (asset.state === "uploading" && !allowIncomplete)) return { removed: false };
    if (asset.secure_url) {
      const [reference] = await tx.$queryRaw`SELECT 1 FROM public.media_references WHERE url = ${asset.secure_url} LIMIT 1` as unknown[];
      if (reference) return { removed: false };
    }
    await tx.mediaAsset.update({ where: { id }, data: { state: "deleting" } });
    return { removed: true, publicId: asset.public_id };
  }, { isolationLevel: "ReadCommitted" });
  if (candidate.publicId) {
    await destroyCloudImage(candidate.publicId, http);
    await database.mediaAsset.deleteMany({ where: { id, state: "deleting" } });
  }
  return candidate.removed;
}
