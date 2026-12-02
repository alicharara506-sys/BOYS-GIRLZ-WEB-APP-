import "dotenv/config";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { db, closeDatabase, useDirectDatabase } from "../src/server/commerce/db.server";
import { atomic } from "../src/server/commerce/sales.server";
import { CommerceError } from "../src/server/commerce/rules";
import { cloudinaryConfig, mediaTransport } from "../src/server/cloudinary.server";
import { readRequestBytes } from "../src/server/request-body.server";
import { saveAdminImage, uploadLimit } from "../src/server/admin-media.server";

const storagePath = "/storage/v1/";
const bucketSegment = "/product-images/";
const bucketPath = `${storagePath}object/public${bucketSegment}`;
export function sourceOrigin(input = "") {
  const origin = new URL(input);
  if (origin.protocol !== "https:" || origin.origin !== input)
    throw new Error("Set LEGACY_STORAGE_ORIGIN to the exact HTTPS origin of the public image bucket.");
  return origin.origin;
}

export function isBucketPhoto(source: string, origin: string) {
  try {
    const url = new URL(source);
    return url.origin === origin && !url.username && !url.password && !url.search && !url.hash &&
      url.pathname.startsWith(bucketPath) && url.pathname.length > bucketPath.length;
  } catch { return false; }
}

export async function legacyImageSources(origin: string) {
  const { hostname } = new URL(origin);
  const candidates = await db.$queryRaw<{ url: string; slots: number }[]>`
    SELECT url, count(*)::int AS slots FROM public.media_references
    WHERE strpos(lower(url), ${hostname}) > 0
      OR (strpos(url, ${storagePath}) > 0 AND strpos(url, ${bucketSegment}) > 0)
    GROUP BY url ORDER BY url`;
  return candidates.filter(({ url }) => {
    const parsed = URL.parse(url);
    if (parsed?.origin === origin) return true;
    const path = parsed?.pathname ?? url.trim();
    return (path.startsWith(storagePath) && path.includes(bucketSegment)) ||
      (!parsed && path.toLowerCase().startsWith(`${origin}/`));
  });
}

async function readLegacyFile(source: string, http: typeof fetch) {
  const response = await http(source, { redirect: "error", signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error("Source download failed.");
  const bytes = await readRequestBytes(response, uploadLimit());
  const mime = response.headers.get("content-type")?.split(";")[0] || "";
  return new File([bytes], "legacy-photo", { type: mime === "application/octet-stream" ? "" : mime });
}

export async function replaceLegacyReferences(source: string, assetId: string) {
  return atomic(async (tx) => {
    const [asset] = await tx.$queryRaw<{ secure_url: string }[]>`
      SELECT secure_url FROM public.media_assets WHERE id = ${assetId}::uuid AND state = 'ready'
        AND source_url = ${source} FOR UPDATE`;
    if (!asset) throw new Error("Verified media record missing.");
    const url = asset.secure_url, file = `${assetId}.webp`;
    // Compare every slot before and after, including shared covers and repeated gallery photos.
    const slots = (value: string) => tx.$queryRaw<{ slot: string }[]>`
      SELECT jsonb_build_array(product_id, color_id, campaign_id, position)::text AS slot
      FROM public.media_references WHERE url = ${value} ORDER BY slot`;
    const before = await slots(source);
    const existing = await slots(url);
    await tx.product.updateMany({ where: { imageUrl: source }, data: { imageUrl: url } });
    await tx.campaign.updateMany({ where: { imageUrl: source }, data: { imageUrl: url } });
    await tx.$executeRaw`
      UPDATE public.product_colors c SET images = (
        SELECT jsonb_agg(CASE WHEN photo->>'url' = ${source}
          THEN photo || jsonb_build_object('url', ${url}::text, 'file', ${file}::text) ELSE photo END ORDER BY ord)
        FROM jsonb_array_elements(c.images) WITH ORDINALITY AS v(photo, ord)
      ) WHERE c.images @> jsonb_build_array(jsonb_build_object('url', ${source}::text))`;
    const after = await slots(url);
    const signature = (rows: { slot: string }[]) => JSON.stringify(rows.map((r) => r.slot).sort());
    if ((await slots(source)).length || signature([...before, ...existing]) !== signature(after))
      throw new Error("Image reference verification failed.");
    return before.length;
  });
}

export async function migrateImage(source: string, origin: string, localFake?: typeof fetch) {
  if (!isBucketPhoto(source, origin)) throw new Error("Unrecognized legacy image origin.");
  const http = await mediaTransport(db, localFake);
  if (!localFake) {
    const [fixture] = await db.$queryRaw`SELECT 1 FROM public.media_references r JOIN public.products p
      ON p.id = r.product_id WHERE r.url = ${source} AND p.demo LIMIT 1` as unknown[];
    if (fixture) throw new CommerceError("Demo product images must remain local.");
  }
  let asset = await db.mediaAsset.findUnique({ where: { sourceUrl: source } });
  if (!asset) {
    await saveAdminImage(await readLegacyFile(source, http), { sourceUrl: source, transport: http });
    asset = await db.mediaAsset.findUnique({ where: { sourceUrl: source } });
  }
  if (!asset?.secureUrl || asset.state !== "ready") throw new Error("An incomplete upload requires cleanup before retry.");
  const { cloud } = cloudinaryConfig();
  const trustedPrefix = `https://res.cloudinary.com/${cloud}/image/upload/`;
  const delivered = asset.secureUrl.slice(trustedPrefix.length);
  if (!asset.secureUrl.startsWith(trustedPrefix) || !/^v\d+\//.test(delivered) ||
      delivered.slice(delivered.indexOf("/") + 1) !== `${asset.publicId}.webp`)
    throw new Error("Unexpected delivery URL.");
  const head = await http(asset.secureUrl, { method: "HEAD", redirect: "error", signal: AbortSignal.timeout(15_000) });
  if (!head.ok || head.headers.get("content-type")?.split(";")[0] !== "image/webp" || head.headers.get("content-length") === "0")
    throw new Error("Destination delivery verification failed.");
  return { publicId: asset.publicId, slotsVerified: await replaceLegacyReferences(source, asset.id) };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.some((arg) => !["--apply", "--dry-run"].includes(arg)) || args.length > 1)
    throw new Error("Use media:migrate with --dry-run (default) or --apply.");
  const apply = args.includes("--apply");
  const origin = sourceOrigin(process.env.LEGACY_STORAGE_ORIGIN);
  useDirectDatabase();
  if (apply) await mediaTransport();
  const sources = await legacyImageSources(origin);
  let failed = 0, verified = 0;
  for (const { url, slots } of sources) {
    // Do not print legacy URLs, which can be malformed or contain sensitive query parameters.
    const sourceId = createHash("sha256").update(url).digest("hex");
    if (!isBucketPhoto(url, origin)) {
      failed++;
      console.error(JSON.stringify({ sourceId, slots, error: "Unsupported legacy image reference. Expected an unsigned URL in the configured public product-images bucket." }));
      continue;
    }
    if (!apply) { console.log(JSON.stringify({ sourceId, slots })); continue; }
    try {
      const result = await migrateImage(url, origin);
      verified += result.slotsVerified;
      console.log(JSON.stringify({ sourceId, ...result }));
    } catch (error) {
      failed++;
      console.error(JSON.stringify({ sourceId, slots, error: error instanceof CommerceError ? error.message :
        "Transfer or verification failed. Check source access, Cloudinary configuration and pending cleanup." }));
    }
  }
  console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", distinctSources: sources.length, slotsVerified: verified, failed }));
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(); }
  catch (error) {
    console.error(error instanceof CommerceError ? error.message : "Cannot inspect legacy images. Check the direct database, media migration and LEGACY_STORAGE_ORIGIN.");
    process.exitCode = 1;
  }
  finally { await closeDatabase(); }
}
