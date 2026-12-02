import "dotenv/config";
import { db, closeDatabase, useDirectDatabase } from "../src/server/commerce/db.server";
import { removeFailedUpload } from "../src/server/media-assets.server";
import { mediaTransport } from "../src/server/cloudinary.server";
import { CommerceError } from "../src/server/commerce/rules";

const args = process.argv.slice(2);
if (args.some((arg) => !["--apply", "--dry-run"].includes(arg)) || args.length > 1)
  throw new Error("Use media:cleanup with --dry-run (default) or --apply.");
const apply = args.includes("--apply");
useDirectDatabase();
try {
  if (apply) await mediaTransport();
  const assets = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM public.media_assets a WHERE
    (state = 'deleting' OR created_at < now() - interval '24 hours')
    AND NOT EXISTS (SELECT FROM public.media_references r WHERE r.url = a.secure_url)
    ORDER BY created_at, id`;
  let removed = 0, failed = 0;
  for (const { id } of assets) {
    if (!apply) { console.log(JSON.stringify({ candidate: id })); continue; }
    try { if (await removeFailedUpload(`${id}.webp`, db, true)) removed++; }
    catch { failed++; console.error(JSON.stringify({ assetId: id, error: "Cleanup failed. Retry with the same command." })); }
  }
  console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", candidates: assets.length, removed, failed }));
  if (failed) process.exitCode = 1;
} catch (error) {
  console.error(error instanceof CommerceError ? error.message : "Cannot inspect media assets. Check the direct database connection and migrations.");
  process.exitCode = 1;
} finally { await closeDatabase(); }
