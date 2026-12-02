import { createHash } from "node:crypto";
import { CommerceError } from "./commerce/rules";
import { db } from "./commerce/db.server";

type CloudReply = Record<string, unknown>;

// Test fixtures supply a local fake as an internal dependency. The HTTP routes
// accept no transport or provider configuration from requests.
export async function mediaTransport(database = db, localFake?: typeof fetch) {
  if (localFake) return localFake;
  const testDatabase = [process.env.DATABASE_URL, process.env.DIRECT_URL].some((value) =>
    value && /_test$/i.test(decodeURIComponent(new URL(value).pathname)));
  if (testDatabase || process.env.BNG_TEST_DATABASE === "1" || process.env.NODE_ENV === "test")
    throw new CommerceError("External image transfers are disabled for test and demo shops.", 403);
  const demo = await database.setting.findFirst({
    where: { OR: [{ key: "seed-v1" }, { key: "shop", value: { path: ["demo"], equals: true } }] },
    select: { key: true },
  });
  if (demo)
    throw new CommerceError("External image transfers are disabled for test and demo shops.", 403);
  return fetch;
}

export function cloudinaryConfig() {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME || "";
  const key = process.env.CLOUDINARY_API_KEY;
  const secret = process.env.CLOUDINARY_API_SECRET;
  if (!/^[a-zA-Z0-9_-]+$/.test(cloud) || !key || !secret)
    throw new CommerceError("Image storage is unavailable.", 503);
  return { cloud, key, secret };
}

// Signed Upload API requests (https://cloudinary.com/documentation/authentication_signatures).
// Only server-generated parameters participate. Credentials never enter the delivery URL.
async function signedRequest(http: typeof fetch, action: "upload" | "destroy", params: Record<string, string>, file?: Blob) {
  const { cloud, key, secret } = cloudinaryConfig();
  const fields = { ...params, timestamp: String(Math.floor(Date.now() / 1000)) };
  const canonical = Object.entries(fields).sort(([a], [b]) => a < b ? -1 : 1)
    .map(([name, value]) => `${name}=${value}`).join("&");
  const form = new FormData();
  for (const [name, value] of Object.entries(fields)) form.set(name, value);
  form.set("api_key", key);
  form.set("signature", createHash("sha256").update(canonical + secret).digest("hex"));
  if (file) form.set("file", file, "photo.webp");
  try {
    const result = await http(`https://api.cloudinary.com/v1_1/${cloud}/image/${action}`, {
      method: "POST", body: form, redirect: "error", signal: AbortSignal.timeout(30_000),
    });
    if (result.ok) return { cloud, reply: await result.json() as CloudReply };
  } catch { /* Provider responses can contain internal configuration. */ }
  throw new CommerceError(action === "upload" ? "Image upload failed." : "The photo could not be removed. Please try again.", 502);
}

export async function uploadCloudImage(publicId: string, bytes: Buffer, http: typeof fetch) {
  const { reply, cloud } = await signedRequest(http, "upload", { public_id: publicId, overwrite: "false" },
    new Blob([Uint8Array.from(bytes)], { type: "image/webp" }));
  const { width, height, format, version } = reply;
  const secureUrl = `https://res.cloudinary.com/${cloud}/image/upload/v${version}/${publicId}.webp`;
  if (reply.public_id !== publicId || reply.resource_type !== "image" || reply.secure_url !== secureUrl ||
    format !== "webp" || !Number.isSafeInteger(version) || typeof width !== "number" || !Number.isSafeInteger(width) ||
    width <= 0 || typeof height !== "number" || !Number.isSafeInteger(height) || height <= 0)
    throw new CommerceError("Image upload could not be verified.", 502);
  return { secureUrl, format, width, height };
}

export async function destroyCloudImage(publicId: string, http: typeof fetch) {
  const { reply } = await signedRequest(http, "destroy", { public_id: publicId, invalidate: "true" });
  if (reply.result !== "ok" && reply.result !== "not found")
    throw new CommerceError("The photo could not be removed. Please try again.", 502);
}
