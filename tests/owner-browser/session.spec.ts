import { test, expect } from "../helpers/local-browser";
import { enforceLocalTestEnvironment } from "../../scripts/test-environment.mjs";

test.skip(!enforceLocalTestEnvironment(), "Requires an isolated local database.");

test("leaving the admin login for the storefront replaces its document", async ({ page }) => {
  await page.goto("/admin/login");
  for (const link of [
    page.locator(".bg-admin-login-logo"),
    page.getByRole("link", { name: "Back to the storefront" }),
  ]) {
    await Promise.all([
      page.waitForRequest((request) =>
        request.isNavigationRequest() &&
        request.frame() === page.mainFrame() &&
        new URL(request.url()).pathname === "/"
      ),
      link.click(),
    ]);
    await expect(page).toHaveURL((url) => url.pathname === "/");
    await page.evaluate(() => {
      document.documentElement.dataset.storefrontDocument = "true";
    });
    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/admin/login");
    await expect(page.locator("html")).not.toHaveAttribute("data-storefront-document", "true");
  }
});

test("two owner tabs recover a missing access cookie with one refresh", async ({ page, context, baseURL }) => {
  await page.goto("/admin/login");
  await page.getByLabel("Email address", { exact: true }).fill(process.env.BNG_TEST_ADMIN_EMAIL!);
  await page.getByLabel("Password", { exact: true }).fill(process.env.BNG_TEST_ADMIN_PASSWORD!);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/admin");

  const tab = await context.newPage();
  const check = Promise.withResolvers<void>();
  await context.route((url) => url.origin === baseURL && url.pathname === "/api/auth/me", async (route) => {
    await check.promise;
    await route.continue();
  });
  let refreshRequests = 0;
  context.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/auth/refresh")
      refreshRequests++;
  });
  await context.clearCookies({ name: "bng-access" });
  try {
    await Promise.all([
      page.goto("/admin/orders", { waitUntil: "commit" }),
      tab.goto("/admin/products", { waitUntil: "commit" }),
    ]);
    await Promise.all([page, tab].map((ownerTab) =>
      expect(ownerTab).toHaveURL((url) => url.pathname === "/admin/login")
    ));
  } finally {
    check.resolve();
  }
  await Promise.all([
    expect(page).toHaveURL((url) => url.pathname === "/admin/orders"),
    expect(tab).toHaveURL((url) => url.pathname === "/admin/products"),
  ]);
  expect(refreshRequests).toBe(1);
});
