import "dotenv/config";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { enforceLocalTestEnvironment } from "../scripts/test-environment.mjs";
import { storefrontCatalog } from "../src/server/commerce/queries.server";
import { db } from "../src/server/commerce/db.server";
import { saveCommerceProduct } from "../src/server/commerce/operations.server";
import { createSale } from "../src/server/commerce/sales.server";
import { financials } from "../src/domain/financials";
const ready = enforceLocalTestEnvironment();
after(async () => {
  if (ready) await db.$disconnect();
});
test("isolated PostgreSQL: liability USD projections preserve integer-cent accounting", { skip: !ready }, async () => {
  const fixture = await db.liability.create({ data: { creditor: "Disposable currency check", amount: 100, settled: 40 } });
  try {
    const [row] = await db.$queryRaw<{ amount: string; settled: string }[]>`SELECT amount::text, settled::text FROM public.liabilities WHERE id = ${fixture.id}`;
    assert.equal(Number(row.amount), 1);
    assert.equal(Number(row.settled), 0.4);
  } finally {
    await db.liability.delete({ where: { id: fixture.id } });
  }
});
test(
  "isolated PostgreSQL: anonymous visibility, private costs, negative stock and quick-sale integrity",
  { skip: !ready },
  async () => {
    const shop = await db.shop.create({
      data: { name: `Verification ${randomUUID()}` },
    });
    const category = await db.category.create({
      data: {
        name: "Verification",
        slug: `verification-${randomUUID()}`,
        shopId: shop.id,
      },
    });
    const fields = {
      name: "Verification product",
      slug: `verify-${randomUUID()}`,
      shopId: shop.id,
      categoryId: category.id,
      category: category.name,
      gender: "Unisex",
      brand: "Boys & Girlz",
      season: "All season",
      description: "Verification",
      imageUrl: "",
      price: 1000,
      onlinePrice: 1000,
      cost: 300,
      threshold: 2,
      published: true,
      featured: false,
      sizes: ["2y"],
      colors: ["Blue"],
      visibility: "pos_only",
      discountType: "amount",
      discountValue: 200,
    };
    const product = await saveCommerceProduct(fields);
    const variant = await db.variant.findFirstOrThrow({
      where: { productId: product.id },
    });
    const listing = async () => (await storefrontCatalog()).products.find(p => p.id === fields.slug);
    assert.equal(await listing(), undefined);
    const sale = await createSale({
      requestKey: randomUUID(),
      demo: true,
      note: "Verification test — not a customer sale",
      items: [
        { variantId: variant.id, quantity: 1 },
        { name: "Unlisted item", price: 200, quantity: 1 },
      ],
      payments: [{ method: "whish", amount: 1000 }],
    });
    assert.equal(
      (await db.variant.findUniqueOrThrow({ where: { id: variant.id } })).stock,
      -1,
    );
    assert.equal(sale.items.find((l) => l.isQuickSale)?.productId, null);
    assert.equal(sale.items.find((l) => l.isQuickSale)?.unitCost, null);
    const journal = await db.journal.findUniqueOrThrow({
      where: { reference: `sale:${sale.id}` },
      include: { lines: true },
    });
    assert.equal(
      journal.lines.reduce((s, l) => s + l.debit - l.credit, 0),
      0,
    );
    await saveCommerceProduct({
      ...fields,
      id: product.id,
      visibility: "website_and_pos",
    });
    const published = await listing();
    assert.ok(published);
    for (const key of ["cost", "cost_cents", "unitCost", "averageCost"]) assert.equal(key in published, false);
    const value = financials(
      journal.lines.map((line) => ({
        code: line.accountId,
        type: line.accountId.startsWith("4")
          ? "income"
          : line.accountId.startsWith("5")
            ? "expense"
            : "asset",
        debit: line.debit,
        credit: line.credit,
      })),
      0,
    );
    assert.equal(value.Sales, 1000);
    assert.equal(value.COGS, 300);
    // Keep linked verification transactions for audit; remove the product from public listings.
    await db.product.update({
      where: { id: product.id },
      data: { archived: true },
    });
  },
);
