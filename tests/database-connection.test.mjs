import test from "node:test";
import assert from "node:assert/strict";
import { URL } from "node:url";
import { Client } from "pg";
import {
  databaseConfig,
  isLocalRuntimeDatabase,
  prismaDirectUrl,
} from "../scripts/database-connection.mjs";
import {
  assertLocalDatabasePair,
  enforceLocalTestEnvironment,
} from "../scripts/test-environment.mjs";

const local = "postgresql://fixture@127.0.0.1:55432/shop_test";
const direct =
  "postgresql://fixture@ep-example-123.us-east-2.aws.neon.tech/shop";
const pooled = direct.replace("123.", "123-pooler.");
const env = {
  DATABASE_URL: pooled + "?sslmode=require&channel_binding=require",
  DIRECT_URL: direct,
};

test("sample commerce requires an unambiguous loopback runtime outside production", () => {
  for (const host of ["localhost", "127.0.0.1", "[::1]"])
    assert.equal(isLocalRuntimeDatabase({ DATABASE_URL: local.replace("127.0.0.1", host) }), true);
  for (const candidate of [{}, { DATABASE_URL: local, NODE_ENV: "production" }, env,
    { DATABASE_URL: local + "?host=elsewhere.invalid" }, { DATABASE_URL: "malformed" }])
    assert.equal(isLocalRuntimeDatabase(candidate), false);
});

test("runtime supports verified Neon TLS and offline generation; direct operations reject a Neon pooler", () => {
  const actual = new Client(databaseConfig(env));
  assert.equal(actual.connectionParameters.ssl.rejectUnauthorized, true);
  assert.equal(actual.enableChannelBinding, true);
  assert.equal(actual.connectionParameters.host, new URL(pooled).hostname);
  assert.equal(
    new URL(prismaDirectUrl(env)).searchParams.get("sslaccept"),
    "strict",
  );
  assert.equal(prismaDirectUrl({}), undefined);
  assert.throws(
    () => prismaDirectUrl({ DIRECT_URL: pooled }),
    /direct Neon endpoint/,
  );
  assert.throws(() => databaseConfig({}, "DIRECT_URL"), /DIRECT_URL/);
});

test("remote TLS, address and credentials cannot be replaced through URL query parameters", () => {
  for (const query of [
    "sslmode=no-verify",
    "ssl=0",
    "sslnegotiation=direct",
    "sslmode=disable",
    "sslrootcert=untrusted",
    "host=remote",
    "port=1",
    "password=other",
    "options=-csearch_path=x",
    "channel_binding=broken",
  ])
    assert.throws(() => databaseConfig({ DATABASE_URL: direct + "?" + query }));
  for (const bad of [
    "invalid-secret",
    "https://secret@db.example/secret",
    "postgresql://user:invalid%ZZ@host/db",
  ])
    assert.throws(
      () => databaseConfig({ DATABASE_URL: bad }),
      (e) => !e.message.includes("secret") && !e.message.includes("%ZZ"),
    );
  assert.equal(databaseConfig({ DATABASE_URL: local }).ssl, false);
  assert.equal(
    databaseConfig({ DATABASE_URL: local, NODE_ENV: "production" }).ssl
      .rejectUnauthorized,
    true,
  );
});

test("local setup and integration runs refuse hosted, mismatched, unmarked and production databases", () => {
  const pair = { DATABASE_URL: local, DIRECT_URL: local };
  assert.equal(enforceLocalTestEnvironment(pair), false);
  assert.equal(
    enforceLocalTestEnvironment({ ...pair, BNG_TEST_DATABASE: "1" }),
    true,
  );
  for (const change of [
    { DATABASE_URL: pooled },
    { DIRECT_URL: direct },
    { DIRECT_URL: local.replace("55432", "55433") },
    { DIRECT_URL: local.replace("shop_test", "store") },
    { NODE_ENV: "production" },
    { DATABASE_URL: local + "?host=production" },
  ])
    assert.throws(() => assertLocalDatabasePair({ ...pair, ...change }));
  const development = local.replace("shop_test", "store");
  assert.throws(() =>
    enforceLocalTestEnvironment({
      DATABASE_URL: development,
      DIRECT_URL: development,
      BNG_TEST_DATABASE: "1",
    }),
  );
});
