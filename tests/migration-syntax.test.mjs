import test from "node:test";
import assert from "node:assert/strict";
import { parse } from "pgsql-parser";
import { readFileSync, readdirSync } from "node:fs";
import { URL } from "node:url";
test("all Supabase migrations parse with the PostgreSQL parser", async () => {
  const directory = new URL("../supabase/migrations/", import.meta.url);
  const files = readdirSync(directory).filter((file) => /^\d{12}_[a-z0-9_]+\.sql$/.test(file)).sort();
  assert.ok(files.includes("202611180002_checkout_fingerprint.sql"));
  assert.ok(files.includes("202611180003_product_condition.sql"));
  for (const file of files) {
    const result = await parse(readFileSync(new URL(file, directory), "utf8"));
    assert.ok(result.stmts.length > 0, file);
  }
});
