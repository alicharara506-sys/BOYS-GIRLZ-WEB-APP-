import { test, expect } from "../helpers/local-browser";
test.skip(
  process.env.BNG_TEST_DATABASE !== "1" ||
    !process.env.BNG_TEST_ADMIN_EMAIL ||
    !process.env.BNG_TEST_ADMIN_PASSWORD,
  "Needs an explicitly selected local test database and owner login.",
);
test("inline shop/category creation preserves product fields, zero-stock and unlisted sales complete", async ({
  page,
}) => {
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => {
    browserErrors.push(error.message);
    console.error("Owner browser error:", error.message);
  });
  await page.goto("/admin/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(process.env.BNG_TEST_ADMIN_EMAIL!);
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.BNG_TEST_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.locator("#admin-main .co-interactive")).toHaveAttribute(
    "aria-busy",
    "false",
  );
  await page.goto("/admin/products/new");
  const suffix = Date.now().toString(36);
  await page
    .getByLabel("Product name", { exact: true })
    .fill(`Verification ${suffix}`);
  await page
    .getByLabel("Product URL slug", { exact: false })
    .fill(`verify-${suffix}`);
  await page
    .getByRole("combobox", { name: "Shop", exact: true })
    .selectOption("__new");
  expect(browserErrors).toEqual([]);
  await expect(page.getByRole("dialog", { name: "Add shop" })).toBeVisible();
  await page
    .getByRole("dialog")
    .getByLabel("Name", { exact: true })
    .fill(`Verification shop ${suffix}`);
  await page.getByRole("button", { name: "Save shop", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByLabel("Product name", { exact: true })).toHaveValue(
    `Verification ${suffix}`,
  );
  await page
    .getByRole("combobox", { name: "Category", exact: true })
    .selectOption("__new");
  await page
    .getByRole("dialog")
    .getByLabel("Name", { exact: true })
    .fill(`Verification category ${suffix}`);
  await page
    .getByRole("button", { name: "Save category", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByLabel("Product name", { exact: true })).toHaveValue(
    `Verification ${suffix}`,
  );
  await expect(
    page.getByRole("combobox", { name: "Category", exact: true }),
  ).toHaveValue(/.+/);
  await page.getByLabel("In-store price $", { exact: true }).fill("10");
  await page.getByLabel("Online price $", { exact: true }).fill("10");
  await page.getByLabel("Default purchase cost $", { exact: true }).fill("3");
  await page
    .getByRole("combobox", { name: "Product discount", exact: true })
    .selectOption("amount");
  await page.getByLabel("Discount value (% or $)", { exact: true }).fill("2");
  await page
    .getByRole("combobox", { name: "Sell on", exact: true })
    .selectOption("pos_only");
  await page.getByRole("button", { name: "Save product", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Saved successfully." }),
  ).toBeVisible();
  const editUrl = await page
    .getByRole("link", { name: "Open saved product" })
    .getAttribute("href");
  const publicPage = await page.context().newPage();
  publicPage.on("pageerror", (error) => browserErrors.push(error.message));
  const hidden = await publicPage.goto(`/product/verify-${suffix}`);
  expect(hidden?.status()).toBe(404);
  await page.goto("/admin/pos");
  await page
    .getByLabel("Search products or scan barcode")
    .fill(`Verification ${suffix}`);
  await page.locator(".co-pos-product").click();
  await page
    .getByRole("dialog")
    .getByRole("button")
    .filter({ hasText: "Out of stock — selling allowed" })
    .first()
    .click();
  await page
    .getByRole("button", { name: "＋ Quick Sale / Unlisted Item", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Item name")
    .fill("Verification unlisted");
  await page
    .getByRole("dialog")
    .getByLabel("Sale price $", { exact: true })
    .fill("2");
  await page.getByRole("button", { name: "Add unlisted item to sale" }).click();
  await expect(page.locator(".co-cart-line")).toHaveCount(2);
  await page
    .getByRole("button", { name: "Charge $10.00", exact: false })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("combobox", { name: "Method", exact: true })
    .selectOption("whish");
  await page
    .getByRole("button", { name: "Complete sale", exact: true })
    .click();
  await expect(page.getByRole("link", { name: "Open receipt" })).toBeVisible();
  await page.goto(editUrl!);
  await page
    .getByRole("combobox", { name: "Sell on", exact: true })
    .selectOption("website_and_pos");
  expect(
    await page
      .locator(".co-editor-layout")
      .evaluate((form) => (form as HTMLFormElement).checkValidity()),
  ).toBe(true);
  await page.getByRole("button", { name: "Save product", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Saved successfully." }),
  ).toBeVisible();
  await publicPage.goto(`/product/verify-${suffix}`);
  await expect(publicPage.locator(".detail-price")).toContainText("$8.00");
  await page.getByLabel("Online price $", { exact: true }).fill("12");
  await page.getByRole("button", { name: "Save product", exact: true }).click();
  await expect(publicPage.locator(".detail-price")).toContainText("$10.00", { timeout: 55000 });
  await publicPage.close();
  expect(browserErrors).toEqual([]);
});

test("cold owner navigation keeps controls disabled until hydration and retains the draft", async ({
  page,
}) => {
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  await page.goto("/admin/login");
  await page
    .getByLabel("Email address", { exact: true })
    .fill(process.env.BNG_TEST_ADMIN_EMAIL!);
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.BNG_TEST_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.locator("#admin-main .co-interactive")).toHaveAttribute(
    "aria-busy",
    "false",
  );

  let releaseClient!: () => void;
  let clientRequested = false;
  const clientGate = new Promise<void>((resolve) => {
    releaseClient = resolve;
  });
  await page.route("**/src/entry.client.tsx*", async (route) => {
    clientRequested = true;
    await clientGate;
    await route.fallback();
  });
  await page.goto("/admin/products/new", { waitUntil: "commit" });
  try {
    await expect.poll(() => clientRequested).toBe(true);
    await expect(
      page.getByLabel("Product name", { exact: true }),
    ).toBeDisabled();
    await expect(
      page.getByRole("combobox", { name: "Shop", exact: true }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Save product", exact: true }),
    ).toBeDisabled();
    await expect(page.locator("#admin-main .co-interactive")).toHaveAttribute(
      "aria-busy",
      "true",
    );
  } finally {
    releaseClient();
  }
  await expect(page.getByLabel("Product name", { exact: true })).toBeEnabled();
  await page
    .getByLabel("Product name", { exact: true })
    .fill("Cold navigation draft");
  await page
    .getByRole("combobox", { name: "Shop", exact: true })
    .selectOption("__new");
  await expect(page.getByRole("dialog", { name: "Add shop" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByLabel("Product name", { exact: true })).toHaveValue(
    "Cold navigation draft",
  );
  expect(browserErrors).toEqual([]);
});
