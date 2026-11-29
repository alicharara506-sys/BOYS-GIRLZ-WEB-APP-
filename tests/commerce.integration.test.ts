import "dotenv/config";
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomInt } from "node:crypto";
import { enforceLocalTestEnvironment } from "../scripts/test-environment.mjs";
import { db, closeDatabase } from "../src/server/commerce/db.server";
import { builtInStorefront } from "../src/server/commerce/adapters.server";
import {
  atomic,
  returnItems,
  updateOnlineOrder,
} from "../src/server/commerce/sales.server";
import {
  saveStockCounts,
  runCommand,
} from "../src/server/commerce/operations.server";
import {
  financialMetrics,
  commerceSnapshot,
} from "../src/server/commerce/queries.server";

const ready = enforceLocalTestEnvironment();
const fixtures: {
  productId: string;
  variantId: string;
  shopId: string;
  categoryId: string;
  name: string;
  phone: string;
}[] = [];
async function fixture(stock = 5, price = 2000, cost = 300) {
  const unique = randomUUID();
  const name = `Isolated commerce ${unique}`;
  const phone = `+999${randomInt(100000000, 999999999)}${randomInt(100, 999)}`;
  const shop = await db.shop.create({ data: { name } });
  const category = await db.category.create({
    data: { name: "Maternity", slug: `test-${unique}`, shopId: shop.id },
  });
  const product = await db.product.create({
    data: {
      slug: `integration-${unique}`,
      name,
      category: category.name,
      categoryId: category.id,
      shopId: shop.id,
      price,
      onlinePrice: price,
      cost,
      published: true,
      visibility: "website_and_pos",
      demo: true,
      colorDetails: {
        create: { name: "Sage", hex: "#88aa88", images: [], available: true },
      },
      variants: {
        create: {
          size: "One size",
          color: "Sage",
          sku: unique,
          barcode: unique,
          stock,
          averageCost: cost,
        },
      },
    },
    include: { variants: true },
  });
  fixtures.push({
    productId: product.id,
    variantId: product.variants[0].id,
    shopId: shop.id,
    categoryId: category.id,
    name,
    phone,
  });
  const input = {
    requestKey: randomUUID(),
    fullName: name,
    mobile: phone,
    email: "",
    governorate: "Beirut",
    cityArea: "Isolated Test",
    streetBuilding: "Test only",
    landmark: "",
    deliveryNotes: "Disposable local integration test",
    promoCode: "",
    paymentMethod: "cash_on_delivery",
    items: [
      {
        productSlug: product.slug,
        size: "One size",
        color: "Sage",
        quantity: 1,
      },
    ],
  };
  return { product, variant: product.variants[0], input };
}
after(async () => {
  if (!ready) return;
  try {
    // Exact IDs created by this file only; never reset a database or remove another test's data.
    for (const f of fixtures)
      await db.$transaction(async (tx) => {
        const orders = await tx.order.findMany({
          where: { items: { some: { productId: f.productId } } },
          select: { id: true },
        });
        const ids = orders.map((o) => o.id);
        const returns = await tx.return.findMany({
          where: { orderId: { in: ids } },
          select: { id: true },
        });
        const refs = [
          ...ids.flatMap((id) => [
            `sale:${id}`,
            `cancel:${id}`,
            `collection:${id}`,
          ]),
          ...returns.map((r) => `return:${r.id}`),
        ];
        const journals = await tx.journal.findMany({
          where: { reference: { in: refs } },
          select: { id: true },
        });
        await tx.journalLine.deleteMany({
          where: { journalId: { in: journals.map((j) => j.id) } },
        });
        await tx.journal.deleteMany({
          where: { id: { in: journals.map((j) => j.id) } },
        });
        await tx.returnLine.deleteMany({
          where: { returnId: { in: returns.map((r) => r.id) } },
        });
        await tx.return.deleteMany({ where: { orderId: { in: ids } } });
        await tx.payment.deleteMany({ where: { orderId: { in: ids } } });
        await tx.orderLine.deleteMany({ where: { orderId: { in: ids } } });
        await tx.order.deleteMany({ where: { id: { in: ids } } });
        await tx.stockMovement.deleteMany({
          where: { variantId: f.variantId },
        });
        await tx.productColor.deleteMany({ where: { productId: f.productId } });
        await tx.variant.deleteMany({ where: { productId: f.productId } });
        await tx.product.delete({ where: { id: f.productId } });
        await tx.category.delete({ where: { id: f.categoryId } });
        await tx.shop.delete({ where: { id: f.shopId } });
        // A customer is disposable only when it has this fixture's unique name.
        const customers = await tx.customer.findMany({
          where: { name: f.name },
          select: { id: true },
        });
        await tx.loyaltyEntry.deleteMany({
          where: { customerId: { in: customers.map((c) => c.id) } },
        });
        await tx.customer.deleteMany({
          where: { id: { in: customers.map((c) => c.id) } },
        });
      });
  } finally {
    await closeDatabase();
  }
});

test(
  "local DB: concurrent identical checkout recovers exactly one order and balanced ledger",
  { skip: !ready },
  async () => {
    const f = await fixture();
    const result = await builtInStorefront.quoteOrder(f.input);
    assert.ok("quote" in result);
    const input = { ...f.input, quoteToken: result.quote.token };
    const replies = await Promise.all([
      builtInStorefront.placeOrder(input),
      builtInStorefront.placeOrder(input),
    ]);
    assert.deepEqual(replies[0], replies[1]);
    const orders = await db.order.findMany({
      where: { requestKey: f.input.requestKey },
    });
    assert.equal(orders.length, 1);
    assert.equal(
      (await db.variant.findUniqueOrThrow({ where: { id: f.variant.id } }))
        .stock,
      4,
    );
    const journal = await db.journal.findUniqueOrThrow({
      where: { reference: `sale:${orders[0].id}` },
      include: { lines: true },
    });
    assert.equal(
      journal.lines.reduce((sum, line) => sum + line.debit - line.credit, 0),
      0,
    );
    await db.product.update({
      where: { id: f.product.id },
      data: { archived: true },
    });
    assert.deepEqual(
      await builtInStorefront.recoverOrder({
        requestKey: input.requestKey,
        recoveryProof: result.quote.recoveryProof,
      }),
      replies[0],
    );
  },
);

test(
  "local DB: concurrent customers cannot oversell and a failed transaction leaves no order effects",
  { skip: !ready },
  async () => {
    const f = await fixture(1);
    const result = await builtInStorefront.quoteOrder(f.input);
    assert.ok("quote" in result);
    const input = { ...f.input, quoteToken: result.quote.token };
    const outcomes = await Promise.allSettled([
      builtInStorefront.placeOrder(input),
      builtInStorefront.placeOrder({ ...input, requestKey: randomUUID() }),
    ]);
    assert.equal(outcomes.filter((o) => o.status === "fulfilled").length, 1);
    assert.equal(
      (await db.variant.findUniqueOrThrow({ where: { id: f.variant.id } }))
        .stock,
      0,
    );
    assert.equal(
      await db.order.count({
        where: { items: { some: { productId: f.product.id } } },
      }),
      1,
    );
    assert.equal(
      await db.stockMovement.count({ where: { variantId: f.variant.id } }),
      1,
    );
  },
);

test(
  "local DB: concurrent zero-value cancellations release stock once without a journal guard",
  { skip: !ready },
  async () => {
    const f = await fixture(5, 0, 0);
    const order = await atomic(async (tx) => {
      await tx.variant.update({
        where: { id: f.variant.id },
        data: { stock: { decrement: 1 } },
      });
      return tx.order.create({
        data: {
          requestKey: randomUUID(),
          channel: "online",
          status: "pending",
          subtotal: 0,
          discount: 0,
          shipping: 0,
          total: 0,
          cost: 0,
          demo: true,
          items: {
            create: {
              variantId: f.variant.id,
              productId: f.product.id,
              name: f.product.name,
              sku: f.variant.sku,
              size: f.variant.size,
              color: f.variant.color,
              category: f.product.category,
              quantity: 1,
              unitPrice: 0,
              unitCost: 0,
              discount: 0,
              net: 0,
            },
          },
        },
      });
    });
    await Promise.all([
      updateOnlineOrder(order.id, "cancelled", "", "", "whish"),
      updateOnlineOrder(order.id, "cancelled", "", "", "whish"),
    ]);
    assert.equal(
      (await db.variant.findUniqueOrThrow({ where: { id: f.variant.id } }))
        .stock,
      5,
    );
    assert.equal(
      await db.stockMovement.count({
        where: { variantId: f.variant.id, reason: "Cancelled order" },
      }),
      1,
    );
  },
);

test(
  "local DB: concurrent recounts reject stale expected stock",
  { skip: !ready },
  async () => {
    const f = await fixture();
    const count = (onHand: number) =>
      atomic((tx) =>
        saveStockCounts(tx, {
          productId: f.product.id,
          reason: "correction",
          counts: [{ variantId: f.variant.id, expectedStock: 5, onHand }],
        }),
      );
    const outcomes = await Promise.allSettled([count(7), count(8)]);
    assert.equal(outcomes.filter((o) => o.status === "fulfilled").length, 1);
    assert.ok(
      [7, 8].includes(
        (await db.variant.findUniqueOrThrow({ where: { id: f.variant.id } }))
          .stock,
      ),
    );
    assert.equal(
      await db.stockMovement.count({ where: { variantId: f.variant.id } }),
      1,
    );
  },
);

test(
  "local DB: concurrent exchange retries create one return and one replacement sale",
  { skip: !ready },
  async () => {
    const f = await fixture();
    f.input.items[0].quantity = 2;
    const quoted = await builtInStorefront.quoteOrder(f.input);
    assert.ok("quote" in quoted);
    await builtInStorefront.placeOrder({
      ...f.input,
      quoteToken: quoted.quote.token,
    });
    const order = await db.order.findUniqueOrThrow({
      where: { requestKey: f.input.requestKey },
      include: { items: true },
    });
    await updateOnlineOrder(order.id, "packed", "", "", "whish");
    await updateOnlineOrder(order.id, "shipped", "", "", "whish");
    await updateOnlineOrder(order.id, "delivered", "", "", "whish");
    const input = {
      requestKey: randomUUID(),
      orderId: order.id,
      items: [{ lineId: order.items[0].id, quantity: 1, restock: true }],
      method: "credit",
      reason: "Isolated exchange",
      replacement: {
        requestKey: randomUUID(),
        customerId: order.customerId,
        items: [{ variantId: f.variant.id, quantity: 1 }],
        payments: [{ method: "credit", amount: 2000 }],
      },
    };
    await Promise.all([
      runCommand("exchange", input),
      runCommand("exchange", {
        ...input,
        replacement: { ...input.replacement, requestKey: randomUUID() },
      }),
    ]);
    const returned = await db.return.findUniqueOrThrow({
      where: { requestKey: input.requestKey },
    });
    assert.equal(await db.return.count({ where: { orderId: order.id } }), 1);
    assert.equal(
      await db.order.count({
        where: { requestKey: `exchange:${returned.id}` },
      }),
      1,
    );
    assert.equal(
      await db.order.count({
        where: { items: { some: { productId: f.product.id } } },
      }),
      2,
    );
    assert.equal(
      (await db.variant.findUniqueOrThrow({ where: { id: f.variant.id } }))
        .stock,
      3,
    );
    assert.equal(
      (
        await db.customer.findUniqueOrThrow({
          where: { id: order.customerId! },
        })
      ).credit,
      0,
    );
  },
);

test(
  "local DB: identical partial return retries preserve original costs and request idempotency",
  { skip: !ready },
  async () => {
    const f = await fixture(5);
    const quoted = await builtInStorefront.quoteOrder(f.input);
    assert.ok("quote" in quoted);
    await builtInStorefront.placeOrder({
      ...f.input,
      quoteToken: quoted.quote.token,
    });
    const order = await db.order.findUniqueOrThrow({
      where: { requestKey: f.input.requestKey },
      include: { items: true },
    });
    await updateOnlineOrder(order.id, "packed", "", "", "whish");
    await updateOnlineOrder(order.id, "shipped", "", "", "whish");
    await updateOnlineOrder(order.id, "delivered", "", "", "whish");
    const input = {
      requestKey: randomUUID(),
      orderId: order.id,
      items: [{ lineId: order.items[0].id, quantity: 1, restock: true }],
      method: "whish",
      reason: "Isolated test",
    };
    const returns = await Promise.all([
      atomic((tx) => returnItems(tx, input)),
      atomic((tx) => returnItems(tx, input)),
    ]);
    assert.equal(returns[0].id, returns[1].id);
    assert.equal(
      (await db.variant.findUniqueOrThrow({ where: { id: f.variant.id } }))
        .stock,
      5,
    );
    assert.equal(await db.return.count({ where: { orderId: order.id } }), 1);
    const journal = await db.journal.findUniqueOrThrow({
      where: { reference: `return:${returns[0].id}` },
      include: { lines: true },
    });
    assert.equal(
      journal.lines.find((line) => line.accountId === "5000")?.credit,
      300,
    );
    assert.equal(
      journal.lines.reduce((sum, line) => sum + line.debit - line.credit, 0),
      0,
    );
    // Executes the real aggregation SQL and scoped loader against the migrated schema.
    await financialMetrics("2000-01-01", "2099-12-31");
    const report = await commerceSnapshot("2000-01-01", "2099-12-31", {
      section: "reports",
    });
    assert.ok(report.orders.length <= 50);
  },
);

async function deliveredFixture(quantity: number) {
  const f = await fixture(5);
  f.input.items[0].quantity = quantity;
  const quoted = await builtInStorefront.quoteOrder(f.input);
  assert.ok("quote" in quoted);
  await builtInStorefront.placeOrder({
    ...f.input,
    quoteToken: quoted.quote.token,
  });
  const order = await db.order.findUniqueOrThrow({
    where: { requestKey: f.input.requestKey },
    include: { items: true },
  });
  await updateOnlineOrder(order.id, "packed", "", "", "whish");
  await updateOnlineOrder(order.id, "shipped", "", "", "whish");
  await updateOnlineOrder(order.id, "delivered", "", "", "whish");
  const request = () => ({
    requestKey: randomUUID(),
    orderId: order.id,
    items: [{ lineId: order.items[0].id, quantity: 1, restock: true }],
    method: "whish",
    reason: "Distinct isolated partial return",
  });
  return { f, order, request };
}

test(
  "local DB: distinct concurrent partial returns each restore exactly one of two units",
  { skip: !ready },
  async () => {
    const { f, order, request } = await deliveredFixture(2);
    const requests = [request(), request()];
    const returns = await Promise.all(
      requests.map((input) => atomic((tx) => returnItems(tx, input))),
    );
    assert.notEqual(returns[0].id, returns[1].id);
    assert.equal(await db.return.count({ where: { orderId: order.id } }), 2);
    assert.equal(
      (
        await db.orderLine.findUniqueOrThrow({
          where: { id: order.items[0].id },
        })
      ).returned,
      2,
    );
    assert.equal(
      (await db.variant.findUniqueOrThrow({ where: { id: f.variant.id } }))
        .stock,
      5,
    );
    const journals = await db.journal.findMany({
      where: {
        reference: { in: returns.map((returned) => `return:${returned.id}`) },
      },
      include: { lines: true },
    });
    assert.equal(journals.length, 2);
    for (const journal of journals) {
      assert.equal(
        journal.lines.find((line) => line.accountId === "5000")?.credit,
        300,
      );
      assert.equal(
        journal.lines.reduce((sum, line) => sum + line.debit - line.credit, 0),
        0,
      );
    }
  },
);

test(
  "local DB: distinct competing returns cannot refund or restock the same last unit",
  { skip: !ready },
  async () => {
    const { f, order, request } = await deliveredFixture(1);
    const requests = [request(), request()];
    const outcomes = await Promise.allSettled(
      requests.map((input) => atomic((tx) => returnItems(tx, input))),
    );
    assert.equal(
      outcomes.filter((outcome) => outcome.status === "fulfilled").length,
      1,
    );
    assert.equal(
      outcomes.filter((outcome) => outcome.status === "rejected").length,
      1,
    );
    assert.equal(
      (
        await db.orderLine.findUniqueOrThrow({
          where: { id: order.items[0].id },
        })
      ).returned,
      1,
    );
    assert.equal(
      (await db.variant.findUniqueOrThrow({ where: { id: f.variant.id } }))
        .stock,
      5,
    );
    const returns = await db.return.findMany({ where: { orderId: order.id } });
    assert.equal(returns.length, 1);
    assert.equal(
      await db.journal.count({
        where: { reference: `return:${returns[0].id}` },
      }),
      1,
    );
    assert.equal(
      await db.stockMovement.count({
        where: { variantId: f.variant.id, reason: "Return" },
      }),
      1,
    );
  },
);

test(
  "local DB: cash history pagination retains the independent active session",
  { skip: !ready },
  async () => {
    const ids: string[] = Array.from({ length: 60 }, () => randomUUID());
    const beforeCount = await db.drawer.count({
      where: { closedAt: { not: null } },
    });
    const existingActive = await db.drawer.findFirst({
      where: { closedAt: null },
      orderBy: [{ openedAt: "desc" }, { id: "desc" }],
    });
    let ownActiveId: string | undefined;
    try {
      await db.drawer.createMany({
        data: ids.map((id, index) => ({
          id,
          opening: 1000,
          counted: 1000,
          expected: 1000,
          variance: 0,
          openedAt: new Date("2089-12-31T12:00:00Z"),
          closedAt: new Date(Date.UTC(2090, 0, 1, 0, index)),
          note: "Isolated cash history fixture",
        })),
      });
      const active =
        existingActive ||
        (await db.drawer.create({
          data: {
            opening: 2500,
            cashEvents: {
              create: { amount: -500, reason: "Isolated session expense" },
            },
          },
        }));
      if (!existingActive) ownActiveId = active.id;
      const snapshot = await commerceSnapshot(undefined, undefined, {
        section: "cash-drawer",
        page: 2,
      });
      assert.equal(snapshot.activeDrawer?.id, active.id);
      assert.equal(snapshot.pagination.total, beforeCount + 60);
      assert.equal(snapshot.drawers.length, Math.min(50, beforeCount + 10));
      assert.equal(
        snapshot.drawers.filter((drawer) => ids.includes(drawer.id)).length,
        10,
      );
      assert.ok(snapshot.drawers.every((drawer) => drawer.closedAt !== null));
      if (ownActiveId) {
        assert.equal(snapshot.activeDrawer?.opening, 2500);
        assert.equal(
          snapshot.activeDrawer?.cashEvents.reduce(
            (sum, event) => sum + event.amount,
            0,
          ),
          -500,
        );
      }
    } finally {
      // Remove exact disposable IDs only, preserving any preexisting session and history.
      if (ownActiveId) {
        await db.cashEvent.deleteMany({ where: { drawerId: ownActiveId } });
        await db.drawer.deleteMany({ where: { id: ownActiveId } });
      }
      await db.drawer.deleteMany({ where: { id: { in: ids } } });
    }
  },
);
