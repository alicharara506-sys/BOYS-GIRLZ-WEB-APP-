import test, { after } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import { isAdminPath } from "../src/domain/routePathname.mjs";
import { action, loader } from "../src/routes/auth";
import {
  adminReturnPath,
  requireAdmin,
  requireAdminMutation,
} from "../src/server/admin-auth.server";
import {
  currentOwner,
  hashOwnerPassword,
  verifyOwnerPassword,
  verifyAccessToken,
} from "../src/server/owner-session.server";
import { closeDatabase, db } from "../src/server/commerce/db.server";
import { enforceLocalTestEnvironment } from "../scripts/test-environment.mjs";

const ready = enforceLocalTestEnvironment();
const email = process.env.BNG_TEST_ADMIN_EMAIL;
const password = process.env.BNG_TEST_ADMIN_PASSWORD;
if (ready && (!email || !password || !process.env.JWT_ACCESS_SECRET))
  throw new Error(
    "Provision the isolated test owner and JWT signing secret before running these integration tests.",
  );
if (!ready)
  process.env.JWT_ACCESS_SECRET = randomBytes(32).toString("base64url");
const origin = process.env.APP_ORIGIN || "http://127.0.0.1:5181";
after(async () => {
  if (ready) await closeDatabase();
});

class Browser {
  cookies = new Map<string, string>();
  csrf = "";
  get cookieHeader() {
    return [...this.cookies]
      .map(([name, value]) => name + "=" + value)
      .join("; ");
  }
  value(kind: string) {
    return (
      this.cookies.get(
        (origin.startsWith("https:") ? "__Host-" : "") + "bng-" + kind,
      ) || ""
    );
  }
  request(path: string, init?: RequestInit) {
    return new Request(origin + path, {
      ...init,
      headers: { Cookie: this.cookieHeader, Origin: origin, ...init?.headers },
    });
  }
  async call(
    operation: string,
    method: "POST" | "GET",
    input: Record<string, unknown> = {},
  ) {
    const request = this.request(
      "/api/auth/" + operation,
      method === "POST"
        ? {
            method,
            headers: {
              "Content-Type": "application/json",
              "X-CSRF-Token": this.csrf,
            },
            body: JSON.stringify(input),
          }
        : undefined,
    );
    const args = { request, params: { operation }, context: {} };
    const response = method === "GET" ? await loader(args) : await action(args);
    for (const line of response.headers.getSetCookie()) {
      assert.match(line, /HttpOnly/);
      assert.match(line, /SameSite=Lax/);
      const [name, value] = line.split(";")[0].split("=");
      if (value) this.cookies.set(name, value);
      else this.cookies.delete(name);
    }
    const data = response.status === 204 ? {} : await response.json();
    if (data.csrfToken) this.csrf = data.csrfToken;
    return { response, data };
  }
  async login() {
    assert.equal((await this.call("me", "GET")).response.status, 401);
    assert.equal(
      (await this.call("login", "POST", { email, password })).response.status,
      200,
    );
  }
}

test("Argon2id passwords use independent salts and verify only the matching password", async () => {
  const password = randomBytes(20).toString("base64url");
  const hash = await hashOwnerPassword(password);
  assert.match(hash, /^\$argon2id\$/);
  assert.notEqual(await hashOwnerPassword(password), hash);
  assert.equal(await verifyOwnerPassword(password, hash), true);
  assert.equal(await verifyOwnerPassword(password + "x", hash), false);
  assert.equal(await verifyOwnerPassword(password, null), false);
  await assert.rejects(hashOwnerPassword("short"));
});

test("JWT verification rejects expired, foreign, mis-signed, incorrectly typed and unauthorized claims", async () => {
  const now = Math.floor(Date.now() / 1000);
  const key = Buffer.from(process.env.JWT_ACCESS_SECRET!);
  const base = {
    iss: "boys-and-girlz",
    aud: "store-admin",
    iat: now,
    exp: now + 60,
    sub: randomUUID(),
    sid: randomUUID(),
    role: "owner",
  };
  async function token(changes: object = {}, typ = "at+jwt", secret = key) {
    return new SignJWT({ ...base, ...changes })
      .setProtectedHeader({ alg: "HS256", typ })
      .sign(secret);
  }
  assert.ok(await verifyAccessToken(await token()));
  for (const invalid of [
    await token({ exp: now - 1 }),
    await token({ iat: now + 3600 }),
    await token({ iss: "foreign" }),
    await token({ aud: "storefront" }),
    await token({ role: "customer" }),
    await token({ sid: "invalid" }),
    await token({}, "JWT"),
    await token({}, "at+jwt", randomBytes(32)),
  ])
    assert.equal(await verifyAccessToken(invalid), null);
});

test("unauthenticated API provides CSRF, rejects registration and blocks admin reads and mutations", async () => {
  const browser = new Browser();
  const me = await browser.call("me", "GET");
  assert.equal(me.response.status, 401);
  assert.ok(browser.csrf);
  assert.equal(
    (await browser.call("register", "POST", { role: "owner" })).response.status,
    404,
  );
  assert.equal((await browser.call("logout", "GET")).response.status, 405);
  await assert.rejects(
    requireAdmin(browser.request("/admin/orders")),
    (error: Response) => error.status === 302,
  );
  await assert.rejects(
    requireAdminMutation(
      browser.request("/admin/media", { method: "POST" }),
      async () => {
        throw new Error("Unauthenticated request bodies must not be read.");
      },
    ),
    (error: Response) => error.status === 302,
  );
  browser.csrf = "";
  await assert.rejects(
    browser.call("login", "POST", {
      email: "owner@example.test",
      role: "owner",
    }),
    (error: Response) => error.status === 403,
  );
  for (const path of [
    "//example.com",
    "/admin/../other",
    "/admin/login",
    "/admin/..//example.com",
    "/admin\\outside",
  ])
    assert.equal(adminReturnPath(path), "/admin");
  assert.equal(adminReturnPath("/admin/orders?page=2"), "/admin/orders?page=2");
});

test("admin analytics and frame policy recognize the same encoded and mixed-case route aliases", () => {
  for (const path of [
    "/admin",
    "/%61dmin/Orders",
    "/ADMIN/login.data",
    "/admin.data",
  ])
    assert.equal(isAdminPath(path), true);
  for (const path of ["/administrator", "/admin%2Flogin", "/product/admin"])
    assert.equal(isAdminPath(path), false);
});

test("an unavailable authentication database returns 503 and logs only the sanitized event", async (t) => {
  const browser = new Browser();
  await browser.call("me", "GET");
  const log = t.mock.method(console, "error", () => {});
  const globalClient = globalThis as typeof globalThis & { bngPrisma?: object };
  const previous = globalClient.bngPrisma;
  globalClient.bngPrisma = {
    owner: {
      findUnique: () => {
        throw new Error("private-connection-fixture");
      },
    },
  };
  try {
    const response = await browser
      .call("login", "POST", {
        email: "owner@example.test",
        password: "private-password-fixture",
      })
      .then(
        () => {
          throw new Error("Database failure should surface as a response.");
        },
        (result: Response) => result,
      );
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("Cache-Control"), "no-store, private");
    assert.doesNotMatch(await response.text(), /fixture/);
    assert.deepEqual(
      log.mock.calls.map((entry) => entry.arguments),
      [[JSON.stringify({ event: "auth_dependency_unavailable" })]],
    );
  } finally {
    if (previous) globalClient.bngPrisma = previous;
    else delete globalClient.bngPrisma;
  }
});

test(
  "local DB: owner login, role enforcement, CSRF rotation, bad credentials and public response fields",
  { skip: !ready },
  async () => {
    const browser = new Browser();
    await browser.call("me", "GET");
    const originalCsrf = browser.csrf;
    assert.equal(
      (
        await browser.call("login", "POST", {
          email,
          password: "wrong",
          id: randomUUID(),
          role: "owner",
        })
      ).response.status,
      401,
    );
    assert.equal(
      (
        await browser.call("login", "POST", {
          email: randomUUID() + "@example.test",
          password,
          role: "owner",
        })
      ).response.status,
      401,
    );
    const result = await browser.call("login", "POST", {
      email: email?.toUpperCase(),
      password,
      id: randomUUID(),
      role: "customer",
    });
    assert.equal(result.response.status, 200);
    assert.deepEqual(Object.keys(result.data.user).sort(), [
      "email",
      "id",
      "role",
    ]);
    assert.equal(result.data.user.email, email);
    assert.equal(result.data.user.role, "owner");
    assert.notEqual(browser.csrf, originalCsrf);
    assert.equal(
      (await browser.call("me", "GET")).data.user.id,
      result.data.user.id,
    );
    assert.equal(
      (await requireAdmin(browser.request("/admin/export"))).id,
      result.data.user.id,
    );
    const form = new FormData();
    form.set("csrfToken", browser.csrf);
    assert.equal(
      (
        await requireAdminMutation(
          browser.request("/admin", { method: "POST" }),
          async () => form,
        )
      ).user.email,
      email,
    );
    await assert.rejects(
      requireAdminMutation(
        browser.request("/admin", {
          method: "POST",
          headers: { Origin: "https://elsewhere.test" },
        }),
        async () => form,
      ),
      (error: Response) => error.status === 403,
    );
    const raw = browser.value("refresh");
    const digest = createHash("sha256").update(raw).digest("hex");
    assert.ok(await db.ownerRefreshToken.findUnique({ where: { digest } }));
    assert.equal(
      await db.ownerRefreshToken.findUnique({ where: { digest: raw } }),
      null,
    );
    await browser.call("logout", "POST");
  },
);

test(
  "local DB: rotated token replay revokes its family and access immediately while another session stays active",
  { skip: !ready },
  async () => {
    const owner = new Browser(),
      separate = new Browser();
    await owner.login();
    await separate.login();
    const attacker = new Browser();
    attacker.cookies = new Map(owner.cookies);
    attacker.csrf = owner.csrf;
    const claims = await verifyAccessToken(owner.value("access"));
    const original = owner.value("refresh");
    assert.equal((await owner.call("refresh", "POST")).response.status, 200);
    assert.notEqual(owner.value("refresh"), original);
    assert.equal(
      await db.ownerRefreshToken.count({
        where: { sessionId: claims!.sessionId, usedAt: null },
      }),
      1,
    );
    assert.equal((await attacker.call("refresh", "POST")).response.status, 401);
    assert.equal(await currentOwner(owner.value("access")), null);
    assert.equal((await owner.call("refresh", "POST")).response.status, 401);
    assert.equal((await separate.call("me", "GET")).response.status, 200);
    const stolen = separate.value("access");
    assert.equal((await separate.call("logout", "POST")).response.status, 204);
    assert.equal(await currentOwner(stolen), null);
    assert.equal(separate.cookies.size, 0);
  },
);

test(
  "local DB: simultaneous refresh of a copied token admits one rotation then revokes the family",
  { skip: !ready },
  async () => {
    const browser = new Browser();
    await browser.login();
    const copy = new Browser();
    copy.cookies = new Map(browser.cookies);
    copy.csrf = browser.csrf;
    const replies = await Promise.all([
      browser.call("refresh", "POST"),
      copy.call("refresh", "POST"),
    ]);
    assert.deepEqual(
      replies.map((reply) => reply.response.status).sort(),
      [200, 401],
    );
    assert.equal(
      await currentOwner(browser.value("access") || copy.value("access")),
      null,
    );
  },
);
