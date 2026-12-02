import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after } from "node:test";
import sharp from "sharp";
import { enforceLocalTestEnvironment } from "../scripts/test-environment.mjs";
import { db, closeDatabase } from "../src/server/commerce/db.server";
import { saveCommerceProduct } from "../src/server/commerce/operations.server";
import { saveAdminImage, removeFailedUpload } from "../src/server/admin-media.server";
import { isBucketPhoto, legacyImageSources, migrateImage } from "../scripts/migrate-images";
import { mockCloudinary } from "./helpers/mock-cloudinary.mjs";

const ready = enforceLocalTestEnvironment();
after(async () => { if (ready) await closeDatabase(); });

test("upload, color ordering, rollback, shared-reference deletion and repeatable legacy transfer", { skip: !ready }, async (t) => {
  const suffix = randomUUID(), origin = "https://legacy.example";
  const source = `${origin}/storage/v1/object/public/product-images/${suffix}.png`;
  const png = await sharp({ create: { width: 192, height: 192, channels: 3, background: "#ccaa66" } }).png().toBuffer();
  const file = new File([Uint8Array.from(png)], "test.png", { type: "image/png" });
  let deliveryOk = false, sourceReads = 0;
  const provider = mockCloudinary(t, async (url: string, init: RequestInit) => {
    if (url === source) {
      sourceReads++;
      assert.equal(init.redirect, "error");
      return new Response(file, { headers: { "content-type": "image/png" } });
    }
    assert.ok(url.startsWith("https://res.cloudinary.com/media-fixture/image/upload/v1/"));
    assert.equal(init.method, "HEAD");
    return new Response(null, { status: deliveryOk ? 200 : 503, headers: { "content-type": "image/webp" } });
  });
  const shop = await db.shop.create({ data: { name: "Media test " + suffix } });
  const category = await db.category.create({ data: { name: "Media test", slug: "media-" + suffix, shopId: shop.id } });
  const ids: string[] = [];
  try {
    await assert.rejects(saveAdminImage(file), /disabled for test and demo shops/);
    await assert.rejects(migrateImage(source, origin), /disabled for test and demo shops/);
    assert.equal(sourceReads, 0);
    const a = (await saveAdminImage(file, { transport: provider.transport }))!, b = (await saveAdminImage(file, { transport: provider.transport }))!;
    ids.push(a.file.split(".")[0], b.file.split(".")[0]);
    const fields = {
      name: "Media integration", slug: "media-" + suffix, description: "", shopId: shop.id, categoryId: category.id,
      category: category.name, gender: "Unisex", brand: "Test", season: "All season", imageUrl: "", cost: 0,
      price: 1500, onlinePrice: 1200, threshold: 1, featured: false, sizes: ["One size"], colors: ["Red", "Blue"],
      visibility: "website_and_pos", colorMode: "multiple",
      colorDetails: [
        { name: "Red", hex: "#ff0000", images: [a, { url: b.url, file: "invented.webp" }], available: true },
        { name: "Blue", hex: "#0000ff", images: [a], available: true },
      ],
    };
    const product = await saveCommerceProduct(fields);
    assert.equal(product.imageUrl, a.url);
    const colors = () => db.productColor.findMany({ where: { productId: product.id }, orderBy: { position: "asc" } });
    let saved = await colors();
    assert.deepEqual(saved.map((color) => color.images), [[a, b], [a]]);
    const red = await db.variant.findFirstOrThrow({ where: { productId: product.id, color: "Red" } });
    await db.variant.update({ where: { id: red.id }, data: { stock: 7 } });
    const edit = { ...fields, id: product.id };
    await assert.rejects(saveCommerceProduct({ ...edit, colorDetails: [
      { ...fields.colorDetails[0], images: [{ url: b.url.replace("/v1/", "/v2/") }] }, fields.colorDetails[1],
    ] }), /uploaded through the product editor/);
    assert.deepEqual((await colors()).map((color) => color.images), [[a, b], [a]]);
    assert.equal(await removeFailedUpload(a.file, db, false, provider.transport), false);
    await saveCommerceProduct({ ...edit, colorDetails: undefined, imageUrl: b.url });
    assert.deepEqual((await colors()).map((color) => color.images), [[b], [a]]);
    assert.equal(await removeFailedUpload(a.file, db, false, provider.transport), false);
    await saveCommerceProduct({ ...edit, colorDetails: fields.colorDetails.map((color) => ({ ...color, images: [b] })) });
    assert.equal(await db.mediaAsset.findUniqueOrThrow({ where: { id: ids[0] } }).then((row) => row.state), "deleting");
    assert.equal(await removeFailedUpload(a.file, db, false, provider.transport), true);
    assert.equal(await removeFailedUpload(b.file, db, false, provider.transport), false);
    assert.equal(provider.destroyed.length, 1);
    // Simulate the imported cover and gallery JSON. Check that delivery failure changes no slots.
    saved = await colors();
    await db.product.update({ where: { id: product.id }, data: { imageUrl: source } });
    await db.productColor.update({ where: { id: saved[0].id }, data: { images: [b, { url: source, file: "legacy.png" }] } });
    const unsupported = [
      `${origin}/storage/v1/object/sign/product-images/${suffix}.png?token=fixture`,
      `${origin}/storage/v1/render/image/public/product-images/${suffix}.png?width=320`,
      `${origin}/unrecognized/${suffix}.png`,
      `https://different-legacy.example/storage/v1/object/public/product-images/${suffix}.png`,
    ];
    const unrelated = `https://unrelated.example/${suffix}.png?origin=${origin}`;
    await db.productColor.update({ where: { id: saved[1].id }, data: { images: [
      { url: source }, ...unsupported.map((url) => ({ url })), { url: unrelated },
    ] } });
    const discovered = (await legacyImageSources(origin)).filter(({ url }) => url.includes(suffix));
    assert.deepEqual(new Map(discovered.map(({ url, slots }) => [url, slots])), new Map([
      [source, 3], ...unsupported.map((url): [string, number] => [url, 1]),
    ]));
    assert.deepEqual(discovered.filter(({ url }) => isBucketPhoto(url, origin)).map(({ url }) => url), [source]);
    await db.productColor.update({ where: { id: saved[1].id }, data: { images: [{ url: source }] } });
    await assert.rejects(migrateImage(source, origin, provider.transport), /delivery verification failed/);
    assert.equal((await db.product.findUniqueOrThrow({ where: { id: product.id } })).imageUrl, source);
    deliveryOk = true;
    const result = await migrateImage(source, origin, provider.transport);
    assert.equal(result.slotsVerified, 3);
    assert.equal((await migrateImage(source, origin, provider.transport)).slotsVerified, 0);
    assert.equal(sourceReads, 1);
    const asset = await db.mediaAsset.findUniqueOrThrow({ where: { sourceUrl: source } });
    assert.equal(result.publicId, asset.publicId);
    const imported = { url: asset.secureUrl, file: asset.id + ".webp" };
    assert.deepEqual((await colors()).map((color) => color.images), [[b, imported], [imported]]);
    assert.equal((await db.variant.findUniqueOrThrow({ where: { id: red.id } })).stock, 7);
    assert.equal(provider.destroyed.length, 1);
  } finally {
    await db.variant.deleteMany({ where: { product: { shopId: shop.id } } });
    await db.product.deleteMany({ where: { shopId: shop.id } });
    await db.category.delete({ where: { id: category.id } });
    await db.shop.delete({ where: { id: shop.id } });
    await db.mediaAsset.deleteMany({ where: { OR: [{ id: { in: ids } }, { sourceUrl: source }] } });
  }
});
