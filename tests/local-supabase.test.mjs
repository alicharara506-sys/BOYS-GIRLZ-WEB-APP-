import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname, basename } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { spawnSync } from "node:child_process";
import process from "node:process";
import {
  localSupabasePaths, localSupabaseConfig, assertTestSupabaseConfig, localSupabaseValues,
} from "../scripts/local-supabase.mjs";

test("isolated test stack preserves development files and rebases every default exposed port", () => {
  const root = mkdtempSync(join(tmpdir(), "bng-local-isolation-"));
  try {
    mkdirSync(join(root, ".data"));
    writeFileSync(join(root, ".env"), "Existing hosted settings must remain untouched");
    writeFileSync(join(root, ".data/admin-login.txt"), "Existing audit login must remain untouched");
    const plan = localSupabasePaths(["--test"], {}, root);
    const config = localSupabaseConfig(`project_id = "existing"
[api]
port = 54321
[db]
port = 54322
shadow_port = 54320
[db.pooler]
port = 54329
[studio]
port = 54323
[inbucket]
port = 54324
smtp_port = 54325
pop3_port = 54326
[analytics]
enabled = true
port = 54327
[edge_runtime]
enabled = true
remote_url = "https://example.com:54321"
`, plan);
    assertTestSupabaseConfig(config);
    mkdirSync(plan.workdir);
    writeFileSync(plan.envFile, "Test-only settings");
    writeFileSync(plan.loginFile, "Test-only login");
    assert.equal(plan.workdir, resolve(root, ".data/test-supabase"));
    assert.equal(readFileSync(join(root, ".env"), "utf8"), "Existing hosted settings must remain untouched");
    assert.equal(readFileSync(join(root, ".data/admin-login.txt"), "utf8"), "Existing audit login must remain untouched");
    for (const port of [55320, 55321, 55322, 55323, 55324, 55325, 55326, 55327, 55329])
      assert.match(config, new RegExp(`= ${port}(?:\\n|$)`));
    assert.match(config, /remote_url = "https:\/\/example.com:54321"/);
    assert.equal((config.match(/enabled = false/g) || []).length, 2);
    assert.throws(() => assertTestSupabaseConfig(config.replace("boys-girlz-tests", "business-db")), /existing config was preserved/);
    assert.throws(() => assertTestSupabaseConfig(config.replace("55322", "54322")), /existing config was preserved/);
  } finally {
    // This is a generated test directory; no workspace or business volumes are removed.
    assert.equal(dirname(resolve(root)), resolve(tmpdir()));
    assert.match(basename(root), /^bng-local-isolation-/);
    rmSync(root, { recursive: true, force: true });
  }
});

test("local setup rejects production and conflicting modes before writing stack state", () => {
  assert.throws(() => localSupabasePaths(["--ci", "--test"], { CI: "true" }), /not both/);
  assert.throws(() => localSupabasePaths(["--ci"], {}), /CI runner/);
  assert.throws(() => localSupabasePaths(["--tests"], {}), /accepts only/);
  const root = mkdtempSync(join(tmpdir(), "bng-local-production-"));
  try {
    const child = spawnSync(process.execPath, [
      fileURLToPath(new URL("../scripts/setup-local.mjs", import.meta.url)), "--test",
    ], { cwd: root, env: { ...process.env, NODE_ENV: "production" }, encoding: "utf8" });
    assert.equal(child.status, 1);
    assert.match(child.stderr, /unavailable in production mode/);
    assert.equal(existsSync(join(root, ".data")), false);
    assert.equal(existsSync(join(root, ".env")), false);
  } finally {
    assert.equal(dirname(resolve(root)), resolve(tmpdir()));
    assert.match(basename(root), /^bng-local-production-/);
    rmSync(root, { recursive: true, force: true });
  }
});

test("CLI connection output is refused before persistence when any endpoint is hosted or overridden", () => {
  const status = {
    API_URL: "http://127.0.0.1:55321",
    DB_URL: "postgresql://postgres:test-only@127.0.0.1:55322/postgres",
    ANON_KEY: "generated-public-test-key", SERVICE_ROLE_KEY: "generated-private-test-key",
  };
  const values = localSupabaseValues(status, "owner@example.test", "generated-test-password", true);
  assert.equal(values.BNG_TEST_SUPABASE, "1");
  assert.equal(values.BNG_TEST_ADMIN_EMAIL, "owner@example.test");
  assert.equal(values.BNG_TEST_ADMIN_PASSWORD, values.BNG_LOCAL_ADMIN_PASSWORD);
  assert.equal(values.NODE_ENV, "development");
  assert.equal(localSupabaseValues(status, "owner@example.test", "test-password").BNG_TEST_SUPABASE, undefined);
  for (const changed of [
    { API_URL: "https://production.supabase.co" },
    { DB_URL: "postgresql://postgres:secret@db.production.supabase.co/postgres" },
    { DB_URL: `${status.DB_URL}?host=db.production.supabase.co` },
    { DB_URL: "postgresql://postgres:test-only@127.0.0.1:54322/postgres" },
    { SERVICE_ROLE_KEY: "" },
  ]) assert.throws(() => localSupabaseValues({ ...status, ...changed }, "owner@example.test", "test-password", true));
});
