import "dotenv/config";
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { Client } from "pg";
import { enforceLocalTestEnvironment } from "../scripts/test-environment.mjs";
import { databaseConfig } from "../scripts/database-connection.mjs";
import { db, closeDatabase } from "../src/server/commerce/db.server";
import { loader as pollRevision } from "../src/routes/catalog-revision";
import { catalogRevision } from "../src/server/commerce/queries.server";
import {
  clearCatalogCache,
  commerceSnapshot,
  storefrontCatalog,
} from "../src/server/commerce/queries.server";

const ready = enforceLocalTestEnvironment();
const unique = randomUUID();
const prefix = `catalog-${unique}`;
const inventoryQuery = `Inventory ${unique}`;
const productIds = Array.from({ length: 1001 }, () => randomUUID());
const variantIds = productIds.map(() => randomUUID());
const slug = (index: number) => `${prefix}-${String(index).padStart(4, "0")}`;
const sku = (index: number) => `${prefix}-sku-${String(index).padStart(4, "0")}`;

test("revision endpoint supports conditional reads and committed category changes advance the revision", { skip: !ready }, async () => {
  const poll = (headers?: Record<string, string>) => pollRevision({
    request: new Request("http://127.0.0.1/api/catalog/revision", { headers }), params: {}, context: {},
  });
  const first = await poll();
  const etag = first.headers.get("etag");
  assert.equal(first.status, 200);
  assert.ok(etag);
  const { revision } = await first.json();
  assert.equal((await poll({ "If-None-Match": etag })).status, 304);
  const shop = await db.shop.create({ data: { name: prefix } });
  try {
    const group = await db.category.create({ data: { name: "Revision check", slug: prefix, shopId: shop.id } });
    assert.notEqual(await catalogRevision(), revision);
    const saved = await catalogRevision();
    await db.category.delete({ where: { id: group.id } });
    assert.notEqual(await catalogRevision(), saved);
  } finally {
    await db.shop.delete({ where: { id: shop.id } });
  }
});

before(async () => {
  if (!ready) return;
  const now = Date.now();
  await db.product.createMany({
    data: productIds.map((id, index) => ({
      id,
      slug: slug(index),
      name: index < 61 ? `${inventoryQuery} ${index}` : `Catalog fixture ${unique} ${index}`,
      category: "Maternity",
      condition: "new",
      gender: "Unisex",
      colorMode: "single",
      price: 1000,
      onlinePrice: 1000,
      cost: 200,
      threshold: 5,
      published: true,
      visibility: "website_and_pos",
      demo: true,
      createdAt: new Date(now - index * 1000),
    })),
  });
  await db.variant.createMany({
    data: productIds.map((productId, index) => ({
      id: variantIds[index],
      productId,
      size: "One size",
      color: "Default",
      sku: sku(index),
      barcode: `${prefix}-barcode-${index}`,
      stock: index < 31 ? 2 : 9,
      averageCost: 200,
      active: true,
    })),
  });
});

after(async () => {
  if (!ready) return;
  try {
    // Only this file's exact generated IDs are disposable. Other browser/integration
    // records, owners, settings, and volumes are never reset or removed.
    await db.productColor.deleteMany({ where: { productId: { in: productIds } } });
    await db.variant.deleteMany({ where: { id: { in: variantIds } } });
    await db.product.deleteMany({ where: { id: { in: productIds } } });
  } finally {
    await closeDatabase();
  }
});

test("local DB: public catalog serves more than 1,000 database rows without losing fixture products", { skip: !ready }, async (t) => {
  assert.equal(await db.product.count({ where: { slug: { startsWith: prefix } } }), 1001);

  clearCatalogCache();
  const started = performance.now();
  const cold = await storefrontCatalog();
  const coldMs = performance.now() - started;
  const fixtureProducts = cold.products.filter((product) => product.id.startsWith(`${prefix}-`));
  assert.equal(fixtureProducts.length, 1001);
  assert.equal(new Set(fixtureProducts.map((product) => product.id)).size, 1001);
  assert.ok(fixtureProducts.some((product) => product.id === slug(1000)));

  const warmStarted = performance.now();
  const warm = await storefrontCatalog();
  const warmMs = performance.now() - warmStarted;
  assert.equal(warm.products.filter((product) => product.id.startsWith(`${prefix}-`)).length, 1001);
  t.diagnostic(JSON.stringify({ fixtureProducts: 1001, coldMs: Math.round(coldMs), warmMs: Math.round(warmMs) }));
});

test("local DB: authoritative revision refreshes cached price, stock, owner color and public metadata", { skip: !ready }, async () => {
  const prior = await storefrontCatalog();
  assert.equal(prior.products.find((product) => product.id === slug(0))?.price, 10);
  assert.equal(prior.products.find((product) => product.id === slug(1))?.available, true);

  await db.$transaction(async (tx) => {
    await tx.product.update({ where: { id: productIds[0] }, data: { onlinePrice: 1234 } });
    await tx.variant.update({ where: { id: variantIds[0] }, data: { stock: 0 } });
    await tx.productColor.create({ data: { productId: productIds[1], name: "Default", hex: "#aabbcc", images: [], available: false } });
    await tx.product.update({ where: { id: productIds[2] }, data: { category: "Accessories", condition: "like-new" } });
    await tx.product.update({ where: { id: productIds[3] }, data: { published: false } });
  });
  // Do not clear the process cache: only the actual database revision can invalidate it.
  const updated = await storefrontCatalog();
  const changed = updated.products.find((product) => product.id === slug(0));
  assert.equal(changed?.price, 12.34);
  assert.equal(changed?.available, false);
  assert.equal(updated.products.find((product) => product.id === slug(1))?.available, false);
  assert.equal(updated.products.find((product) => product.id === slug(2))?.category, "Accessories");
  assert.equal(updated.products.find((product) => product.id === slug(2))?.condition, "like-new");
  assert.equal(updated.products.some((product) => product.id === slug(3)), false);
});

test("local DB: inventory searches and low-stock selection precede 50-row pagination", { skip: !ready }, async () => {
  const first = await commerceSnapshot(undefined, undefined, { section: "inventory", query: inventoryQuery, page: 1 });
  const second = await commerceSnapshot(undefined, undefined, { section: "inventory", query: inventoryQuery, page: 2 });
  assert.equal(first.pagination.total, 61);
  assert.equal(first.products.length, 50);
  assert.equal(second.pagination.total, 61);
  assert.equal(second.products.length, 11);
  const firstIds = new Set(first.products.map((product) => product.id));
  assert.ok(second.products.every((product) => !firstIds.has(product.id)));
  assert.ok(second.products.some((product) => product.id === productIds[60]));

  const exactSku = await commerceSnapshot(undefined, undefined, { section: "inventory", query: sku(60) });
  assert.equal(exactSku.pagination.total, 1);
  assert.deepEqual(exactSku.products.map((product) => product.id), [productIds[60]]);

  const low = await commerceSnapshot(undefined, undefined, { section: "inventory", query: inventoryQuery, lowStock: true });
  assert.equal(low.pagination.total, 31);
  assert.equal(low.products.length, 31);
  assert.ok(low.products.every((product) => product.variants.some((variant) => variant.stock <= product.threshold)));

  const emptyPage = await commerceSnapshot(undefined, undefined, { section: "inventory", query: inventoryQuery, page: 3 });
  assert.equal(emptyPage.pagination.total, 61);
  assert.equal(emptyPage.products.length, 0);
});

test("local DB: foreign keys, unique SKU/barcodes and product condition CHECK reject invalid writes", { skip: !ready }, async (t) => {
  const attemptedVariantIds = Array.from({ length: 3 }, () => randomUUID());
  const attemptedProductId = randomUUID();
  const missingProductId = randomUUID();
  const [validProduct, validVariant, productCount, variantCount] = await Promise.all([
    db.product.findUniqueOrThrow({ where: { id: productIds[10] } }),
    db.variant.findUniqueOrThrow({ where: { id: variantIds[10] } }),
    db.product.count({ where: { id: { in: productIds } } }),
    db.variant.count({ where: { id: { in: variantIds } } }),
  ]);
  assert.equal(await db.product.count({ where: { id: missingProductId } }), 0);
  try {
    await assert.rejects(db.variant.create({ data: {
      id: attemptedVariantIds[0], productId: missingProductId,
      size: "FK fixture", color: "Default", sku: `${prefix}-invalid-fk`, barcode: `${prefix}-invalid-fk`,
    } }), { code: "P2003" });
    await assert.rejects(db.variant.create({ data: {
      id: attemptedVariantIds[1], productId: validProduct.id,
      size: "Duplicate SKU fixture", color: "Default", sku: validVariant.sku, barcode: `${prefix}-unique-barcode`,
    } }), { code: "P2002" });
    await assert.rejects(db.variant.create({ data: {
      id: attemptedVariantIds[2], productId: validProduct.id,
      size: "Duplicate barcode fixture", color: "Default", sku: `${prefix}-unique-sku`, barcode: validVariant.barcode,
    } }), { code: "P2002" });

    // Execute directly in PostgreSQL so the CHECK assertion proves SQLSTATE and
    // the named database constraint, rather than accepting client validation.
    const connection = new Client(databaseConfig());
    try {
      await connection.connect();
      await assert.rejects(connection.query(
        `INSERT INTO public.products (id, slug, name, category, condition, price_cents, online_price_cents, cost_cents, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP)`,
        [attemptedProductId, `${prefix}-invalid-condition`, "Invalid condition fixture", "Maternity", "damaged", 1000, 1000, 200],
      ), { code: "23514", constraint: "product_condition" });
    } finally {
      await connection.end();
    }

    assert.equal(await db.variant.count({ where: { id: { in: attemptedVariantIds } } }), 0);
    assert.equal(await db.product.count({ where: { id: attemptedProductId } }), 0);
    assert.deepEqual(await db.product.findUniqueOrThrow({ where: { id: validProduct.id } }), validProduct);
    assert.deepEqual(await db.variant.findUniqueOrThrow({ where: { id: validVariant.id } }), validVariant);
    assert.equal(await db.product.count({ where: { id: { in: productIds } } }), productCount);
    assert.equal(await db.variant.count({ where: { id: { in: variantIds } } }), variantCount);
    t.diagnostic(JSON.stringify({ foreignKey: "P2003", duplicateSku: "P2002", duplicateBarcode: "P2002", conditionCheck: "23514/product_condition", unchangedProducts: productCount, unchangedVariants: variantCount }));
  } finally {
    // If a constraint regresses and an insert unexpectedly succeeds, remove only
    // the exact IDs this case generated before the parent fixture cleanup runs.
    await db.variant.deleteMany({ where: { id: { in: attemptedVariantIds } } });
    await db.product.deleteMany({ where: { id: attemptedProductId } });
  }
});
