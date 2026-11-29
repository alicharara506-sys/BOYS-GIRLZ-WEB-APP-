import test from "node:test";
import assert from "node:assert/strict";
import process from "node:process";
import { Buffer, File } from "node:buffer";
import sharp from "sharp";
import { register } from "tsx/esm/api";
register();
const { Response } = globalThis;
const { saveAdminImage, removeFailedUpload } = await import("../src/server/admin-media.server.ts");
const { compressImage } = await import("../src/server/image.server.ts");

test("actual upload stores sanitized WebP bytes even when the original is smaller", async () => {
  const pixels = Buffer.alloc(192 * 192 * 3);
  for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 7919 + (i >> 5) * 104729) % 256;
  const original = await sharp(pixels, { raw: { width: 192, height: 192, channels: 3 } })
    .webp({ quality: 1, effort: 6 }).withExif({ IFD0: { Copyright: "PRIVATE-MARKER" } }).toBuffer();
  const sanitized = await compressImage(original);
  assert.ok(original.length < sanitized.bytes.length, "fixture must trigger the old smaller-original branch");
  process.env.BNG_LOCAL_SUPABASE = "true";
  process.env.SUPABASE_URL = "http://127.0.0.1:59999";
  process.env.SUPABASE_ANON_KEY = "sb_publishable_fixture";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture-secret";
  const previousFetch = globalThis.fetch;
  let stored;
  globalThis.fetch = async (url, init) => {
    assert.ok(String(url).startsWith("http://127.0.0.1:59999/storage/v1/object/product-images/"), "never contact a real service");
    stored = Buffer.from(init.body);
    return Response.json({ Key: "fixture" });
  };
  try {
    const result = await saveAdminImage(new File([original], "input.webp", { type: "image/webp" }));
    assert.ok(result.file.endsWith(".webp"));
    assert.deepEqual(stored, sanitized.bytes);
    assert.equal((await sharp(stored).metadata()).exif, undefined);
    assert.equal(stored.includes(Buffer.from("PRIVATE-MARKER")), false);
  } finally { globalThis.fetch = previousFetch; }
});

test("upload rejects unsupported, malformed and oversized files without storage access", async () => {
  await assert.rejects(saveAdminImage(new File(["not a photo"], "input.svg")), /valid JPG/);
  await assert.rejects(saveAdminImage(new File([Buffer.from("RIFFxxxxWEBPbad")], "bad.webp")), /couldn't be read/);
  await assert.rejects(saveAdminImage(new File([Buffer.alloc(15 * 1024 * 1024 + 1)], "big.png")), /15 MB/);
});

test("storage deletion failure is exposed instead of reporting successful removal", async () => {
  process.env.BNG_LOCAL_SUPABASE = "true";
  process.env.SUPABASE_URL = "http://127.0.0.1:59999";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture-secret";
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert.ok(String(url).startsWith("http://127.0.0.1:59999/storage/v1/object/product-images"));
    return Response.json({ message: "fixture failure" }, { status: 403 });
  };
  try { await assert.rejects(removeFailedUpload("fixture.webp"), /could not be removed/); }
  finally { globalThis.fetch = previousFetch; }
});
