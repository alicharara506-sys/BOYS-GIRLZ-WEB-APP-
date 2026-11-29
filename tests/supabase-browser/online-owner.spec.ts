import { randomInt, randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { db } from "../../src/server/commerce/db.server";
import { enforceLocalTestEnvironment } from "../../scripts/test-environment.mjs";

const ready = enforceLocalTestEnvironment();
test.skip(!ready, "Requires the explicitly selected isolated local Supabase stack.");
test.afterAll(async () => { if (ready) await db.$disconnect(); });

// Acceptance records stay in the dedicated test stack for inspection, just like
// the existing owner workflow. This test never sends a payment or a message.
test("real online quote, lost-response recovery and owner cancellation preserve one order", async ({ page }) => {
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  const unique = randomUUID();
  const promoCode = `LOCAL-${unique.slice(0, 8).toUpperCase()}`;
  const color = "Local lavender";
  const shop = await db.shop.create({ data: { name: `Online acceptance ${unique}` } });
  const category = await db.category.create({ data: { shopId: shop.id, name: "Maternity", slug: `acceptance-${unique}` } });
  const product = await db.product.create({
    data: {
      name: `Local online acceptance ${unique}`, slug: `acceptance-${unique}`,
      shopId: shop.id, categoryId: category.id, category: "Maternity",
      price: 9900, onlinePrice: 9900, cost: 300, demo: true,
      published: true, visibility: "website_and_pos",
      colorDetails: { create: { name: color, hex: "#b6a0cf", images: [], available: true } },
      variants: { create: { sku: unique, barcode: unique, size: "One size", color, stock: 1, averageCost: 300 } },
    }, include: { variants: true },
  });
  await db.promo.create({ data: { code: promoCode, kind: "fixed", amount: 100 } });

  await page.goto("/shop");
  const colorFilter = page.getByRole("group", { name: "Color", exact: true })
    .getByRole("button", { name: `Filter ${color}`, exact: true });
  await expect(colorFilter).toBeVisible();
  await colorFilter.click();
  await expect(page.getByRole("link", { name: product.name, exact: true }).first()).toBeVisible();
  let catalogSubscribed = false;
  page.on("websocket", (socket) => {
    socket.on("framereceived", ({ payload }) => {
      try {
        const raw = JSON.parse(String(payload));
        const frame = Array.isArray(raw)
          ? { topic: raw[2], event: raw[3], payload: raw[4] }
          : raw;
        if (frame.topic === "realtime:catalog-refresh" && frame.event === "phx_reply" && frame.payload?.status === "ok")
          catalogSubscribed = true;
      } catch { /* Other socket frames are unrelated to catalog subscription. */ }
    });
  });
  await page.goto(`/product/${product.slug}`);
  await page.getByRole("button", { name: /Add to bag —/ }).click();
  await expect.poll(() => catalogSubscribed).toBe(true);
  await db.productColor.updateMany({ where: { productId: product.id }, data: { available: false } });
  await expect(page.locator(".add-main")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Shopping bag, 0 items", exact: true })).toBeVisible();
  await db.productColor.updateMany({ where: { productId: product.id }, data: { available: true } });
  await expect(page.locator(".add-main")).toBeEnabled();
  await page.locator(".add-main").click();
  await expect(page.getByRole("button", { name: "Shopping bag, 1 items", exact: true })).toBeVisible();
  await page.goto("/checkout");
  await page.getByLabel("Full name", { exact: true }).fill(`Local acceptance ${unique}`);
  await page.getByLabel("Lebanese mobile number").fill(`+96171${randomInt(100000, 999999)}`);
  await page.getByLabel("Governorate", { exact: true }).selectOption("Beirut");
  await page.getByLabel("City or area").fill("Local acceptance test");
  await page.getByLabel("Street and building").fill("Disposable test address");
  await page.getByLabel("Promo code (optional)").fill(promoCode);
  await page.getByRole("button", { name: "Review order", exact: true }).click();
  await expect(page.locator(".summary-strong")).toContainText("$103.00");
  const requestKey = await page.evaluate(() => sessionStorage.getItem("boys-girlz:checkout-request"));
  if (!requestKey) throw new Error("The quoted order must have a durable retry key.");

  let placements = 0;
  let resolveLost!: () => void;
  let placementError: string | undefined;
  const responseLost = new Promise<void>((resolve) => { resolveLost = resolve; });
  await page.route("**/checkout*", async (route) => {
    const request = route.request();
    if (request.method() === "POST" && request.postDataJSON()?.intent === "place-order") {
      placements++;
      try {
        const response = await route.fetch();
        if (!response.ok()) placementError = `Order action returned ${response.status()}.`;
      } finally {
        await route.abort("failed");
        resolveLost();
      }
    } else await route.continue();
  });
  await page.getByRole("button", { name: "Place Cash on Delivery order", exact: true }).click();
  await responseLost;
  expect(placementError).toBeUndefined();
  // Simulate genuine reconciliation removing the now-unavailable last unit.
  await page.evaluate(() => localStorage.setItem("boys-girlz:v1", JSON.stringify({ cart: [], wishlist: [] })));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your order has been received." })).toBeVisible();
  await expect(page.locator(".checkout-done-total")).toContainText("$103.00");
  expect(placements).toBe(1);

  const order = await db.order.findUniqueOrThrow({ where: { requestKey } });
  expect({ total: order.total, shipping: order.shipping, discount: order.discount }).toEqual({ total: 10300, shipping: 500, discount: 100 });
  expect(await db.order.count({ where: { requestKey } })).toBe(1);
  expect((await db.promo.findUniqueOrThrow({ where: { code: promoCode } })).used).toBe(1);
  expect((await db.variant.findUniqueOrThrow({ where: { id: product.variants[0].id } })).stock).toBe(0);

  await page.goto("/admin/login");
  await page.getByLabel("Email address", { exact: true }).fill(process.env.BNG_TEST_ADMIN_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.BNG_TEST_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.locator("#admin-main .co-interactive")).toHaveAttribute("aria-busy", "false");
  await page.goto(`/admin/orders/${order.id}`);
  await page.getByLabel("Tracking number", { exact: true }).fill("LOCAL-TRACKING");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.poll(async () => (await db.order.findUniqueOrThrow({ where: { id: order.id } })).tracking).toBe("LOCAL-TRACKING");
  await page.getByRole("combobox", { name: "Order status", exact: true }).selectOption("cancelled");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect.poll(async () => (await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("cancelled");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Saved");
  expect((await db.variant.findUniqueOrThrow({ where: { id: product.variants[0].id } })).stock).toBe(1);
  expect(await db.journal.count({ where: { reference: `cancel:${order.id}` } })).toBe(1);
  expect(browserErrors).toEqual([]);
});
