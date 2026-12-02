import { test, expect } from "../helpers/local-browser";
import { enforceLocalTestEnvironment } from "../../scripts/test-environment.mjs";

test.skip(!enforceLocalTestEnvironment(), "Requires an isolated local database.");
test("public clients cannot claim ownership, access financial data or attach product photos", async ({ localRequest: request, baseURL }) => {
  const me = await request.get("/api/auth/me");
  expect(me.status()).toBe(401);
  const { csrfToken } = await me.json();
  const headers = { Origin: baseURL!, "X-CSRF-Token": csrfToken };
  expect((await request.post("/api/auth/register", { headers, data: { role: "owner" } })).status()).toBe(404);
  for (const path of ["/admin", "/admin/export?type=customers", "/admin/financial-metrics"]) {
    const page = await request.get(path, { maxRedirects: 0 });
    expect(page.status()).toBe(302);
    expect(page.headers().location).toContain("/admin/login");
  }
  for (const [path, intent] of [["/admin", "liability"], ["/admin/media", "upload"]]) {
    const response = await request.post(path, {
      headers, maxRedirects: 0, form: { intent, csrfToken, role: "owner", payload: "{}" },
    });
    expect(response.status()).toBe(302);
    expect(response.headers().location).toContain("/admin/login");
  }
});
