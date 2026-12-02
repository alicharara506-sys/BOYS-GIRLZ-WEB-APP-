import test from "node:test";
import assert from "node:assert/strict";
import process from "node:process";
import { Buffer, File } from "node:buffer";
import sharp from "sharp";
import { register } from "tsx/esm/api";
import { mockCloudinary } from "./helpers/mock-cloudinary.mjs";
register();
const { readAdminForm, saveAdminImage, removeFailedUpload } = await import("../src/server/admin-media.server.ts");
const { compressImage } = await import("../src/server/image.server.ts");
const { photoSources } = await import("../src/domain/productColors.ts");
const { isBucketPhoto, sourceOrigin } = await import("../scripts/migrate-images.ts");
const { mediaTransport } = await import("../src/server/cloudinary.server.ts");

function fixture() {
  const rows = new Map();
  const db = {
    rows, failUpdate: false, referenced: false,
    mediaAsset: {
      create: async ({ data }) => rows.set(data.id, { ...data, state: "uploading" }),
      update: async ({ where, data }) => {
        if (db.failUpdate && data.state === "ready") throw new Error("private database detail");
        Object.assign(rows.get(where.id), data);
      },
      deleteMany: async ({ where }) => rows.delete(where.id),
    },
    $transaction: (fn) => fn(db),
    $queryRaw: async (sql, key) => {
      if (sql.join("").includes("FROM public.media_references")) return db.referenced ? [{}] : [];
      const row = rows.get(key);
      return row ? [{ public_id: row.publicId, secure_url: row.secureUrl, state: row.state }] : [];
    },
  };
  return db;
}
const pngFile = async () => new File([await sharp({ create: { width: 10, height: 10, channels: 3, background: "red" } }).png().toBuffer()], "test.png", { type: "image/png" });

test("actual signed upload stores sanitized WebP bytes even when the original is smaller", async (t) => {
  const pixels = Buffer.alloc(192 * 192 * 3);
  for (let i = 0; i < pixels.length; i++) pixels[i] = (i * 7919 + (i >> 5) * 104729) % 256;
  const original = await sharp(pixels, { raw: { width: 192, height: 192, channels: 3 } })
    .webp({ quality: 1, effort: 6 }).withExif({ IFD0: { Copyright: "PRIVATE-MARKER" } }).toBuffer();
  const sanitized = await compressImage(original);
  assert.ok(original.length < sanitized.bytes.length, "fixture must trigger the old smaller-original branch");
  const database = fixture(), provider = mockCloudinary(t);
  const result = await saveAdminImage(new File([original], "input.webp", { type: "image/webp" }), { database, transport: provider.transport });
  assert.ok(result.file.endsWith(".webp"));
  assert.deepEqual(provider.bytes, sanitized.bytes);
  assert.equal((await sharp(provider.bytes).metadata()).exif, undefined);
  assert.equal(provider.bytes.includes(Buffer.from("PRIVATE-MARKER")), false);
  const record = database.rows.get(result.file.split(".")[0]);
  assert.deepEqual([record.state, record.secureUrl, record.width, record.height, record.format], ["ready", result.url, 192, 192, "webp"]);
  assert.match(photoSources(result.url, "50vw").srcSet, /c_limit,w_320,f_auto,q_auto/);
  assert.deepEqual(photoSources("https://cdn.example/old.jpg", "50vw"), {});
});

test("upload rejects unsupported, malformed, mismatched MIME and oversized files without storage access", async () => {
  await assert.rejects(saveAdminImage(new File(["not a photo"], "input.svg")), /valid JPG/);
  await assert.rejects(saveAdminImage(new File([Buffer.from("RIFFxxxxWEBPbad")], "bad.webp")), /couldn't be read/);
  await assert.rejects(saveAdminImage(new File([Buffer.alloc(15 * 1024 * 1024 + 1)], "big.png")), /15 MB/);
  const file = await pngFile();
  await assert.rejects(saveAdminImage(new File([file], "mismatch.jpg", { type: "image/jpeg" })), /valid JPG/);
  process.env.IMAGE_MAX_UPLOAD_BYTES = "100";
  try { await assert.rejects(saveAdminImage(new File([Buffer.alloc(101)], "big.png")), /or smaller/); }
  finally { delete process.env.IMAGE_MAX_UPLOAD_BYTES; }
});

test("provider failure and unexpected metadata leave a durable recovery record and no assignable URL", async (t) => {
  const database = fixture(), provider = mockCloudinary(t);
  provider.rejectUpload = true;
  await assert.rejects(saveAdminImage(await pngFile(), { database, transport: provider.transport }), /^Error: Image upload failed\.$/);
  provider.rejectUpload = false; provider.badMetadata = true;
  await assert.rejects(saveAdminImage(await pngFile(), { database, transport: provider.transport }), /could not be verified/);
  assert.deepEqual([...database.rows.values()].map((row) => row.state), ["uploading", "uploading"]);
});

test("database failure after upload compensates by destroying exactly the reserved asset", async (t) => {
  const database = fixture(), provider = mockCloudinary(t);
  database.failUpdate = true;
  await assert.rejects(saveAdminImage(await pngFile(), { database, transport: provider.transport }), /photo could not be saved/);
  assert.equal(provider.destroyed.length, 1);
  assert.equal(database.rows.size, 0);
});

test("deletion keeps shared photos and retries provider failures from the durable deletion queue", async (t) => {
  const database = fixture(), provider = mockCloudinary(t);
  const photo = await saveAdminImage(await pngFile(), { database, transport: provider.transport });
  const id = photo.file.split(".")[0];
  database.referenced = true;
  assert.equal(await removeFailedUpload(photo.file, database, false, provider.transport), false);
  assert.deepEqual(provider.destroyed, []);
  database.referenced = false; provider.rejectDestroy = true;
  await assert.rejects(removeFailedUpload(photo.file, database, false, provider.transport), /could not be removed/);
  assert.equal(database.rows.get(id).state, "deleting");
  provider.rejectDestroy = false;
  assert.equal(await removeFailedUpload(photo.file, database, false, provider.transport), true);
  assert.equal(await removeFailedUpload(photo.file, database, false, provider.transport), true);
  assert.equal(database.rows.size, 0);
});

test("image transfer requires the exact configured public bucket and rejects untrusted origins", () => {
  const origin = sourceOrigin("https://legacy.example");
  const path = "/storage/v1/object/public/product-images/photo.webp";
  assert.equal(isBucketPhoto(origin + path, origin), true);
  for (const input of ["https://legacy.example.attacker.tld" + path, origin + path + "?token=old",
    "https://user@legacy.example" + path, origin + "/storage/v1/object/public/else/photo.webp"])
    assert.equal(isBucketPhoto(input, origin), false);
  assert.throws(() => sourceOrigin("http://localhost"));
});

test("real provider transport fails closed for test database names, test mode and seeded installations", async (t) => {
  const keys = ["DATABASE_URL", "DIRECT_URL", "BNG_TEST_DATABASE", "NODE_ENV"];
  const before = new Map(keys.map((key) => [key, process.env[key]]));
  t.after(() => { for (const [key, value] of before) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  const database = { setting: { findFirst: async () => null } };
  const provider = mockCloudinary(t);
  for (const [key, value] of [["DATABASE_URL", "postgres://local@127.0.0.1/shop_test"], ["DIRECT_URL", "postgres://local@127.0.0.1/shop%5ftest"], ["NODE_ENV", "test"], ["BNG_TEST_DATABASE", "1"]]) {
    for (const env of keys) delete process.env[env];
    process.env[key] = value;
    await assert.rejects(mediaTransport(database), /disabled for test and demo shops/);
    assert.equal(await mediaTransport(database, provider.transport), provider.transport);
  }
  for (const env of keys) delete process.env[env];
  for (const marker of ["seed-v1", "shop"]) {
    database.setting.findFirst = async ({ where }) => {
      assert.deepEqual(where.OR, [{ key: "seed-v1" }, { key: "shop", value: { path: ["demo"], equals: true } }]);
      return { key: marker };
    };
    await assert.rejects(mediaTransport(database), /disabled for test and demo shops/);
  }
  assert.deepEqual(provider.destroyed, []);
});

test("both authenticated multipart routes share an address limit before buffering and leave other forms usable", async () => {
  const headers = { "x-bng-client-address": "media-limit-test" };
  const form = new globalThis.FormData();
  form.set("intent", "remove");
  const submit = (path, body) => readAdminForm(new globalThis.Request("http://127.0.0.1" + path, { method: "POST", headers, body }));
  for (let i = 0; i < 120; i++) await submit(i % 2 ? "/admin" : "/admin/media", form);
  for (const path of ["/admin", "/admin/media"])
    await assert.rejects(submit(path, form), (error) => error.status === 429 && error.headers.get("retry-after") === "60");
  assert.equal((await submit("/admin", new globalThis.URLSearchParams({ intent: "inventory" }))).get("intent"), "inventory");
});
