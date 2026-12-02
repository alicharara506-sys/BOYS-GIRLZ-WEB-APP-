import test from "node:test";
import assert from "node:assert/strict";
import { parse } from "pgsql-parser";
import { readFileSync, readdirSync } from "node:fs";
import { URL } from "node:url";
test("all Supabase migrations parse with the PostgreSQL parser", async () => {
  const directory = new URL("../supabase/migrations/", import.meta.url);
  const files = readdirSync(directory)
    .filter((file) => /^\d{12}_[a-z0-9_]+\.sql$/.test(file))
    .sort();
  assert.ok(files.includes("202611180002_checkout_fingerprint.sql"));
  assert.ok(files.includes("202611180003_product_condition.sql"));
  for (const file of files) {
    const result = await parse(readFileSync(new URL(file, directory), "utf8"));
    assert.ok(result.stmts.length > 0, file);
  }
});

test("all current Prisma migration files parse as PostgreSQL", async () => {
  const dir = new URL("../prisma/migrations/", import.meta.url);
  const names = readdirSync(dir)
    .filter((f) => /^\d+_/.test(f))
    .sort();
  for (const name of [
    "202611300001_shop",
    "202611300002_owner_sessions",
    "202611300003_cloudinary_media",
  ])
    assert.ok(names.includes(name));
  for (const name of names) {
    const { stmts } = await parse(
      readFileSync(new URL(name + "/migration.sql", dir), "utf8"),
    );
    assert.ok(stmts.length > 0, name);
  }
});
