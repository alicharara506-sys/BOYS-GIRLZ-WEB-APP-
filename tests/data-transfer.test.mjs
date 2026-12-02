import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { URL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { importShop, legacyTables } from "../scripts/import-shop.mjs";

const files = new URL("../", import.meta.url);
const sql = (path) => readFile(new URL(path, files), "utf8");
// pg and PGlite share SQL/parameter semantics, but use different affected-row field names.
const pg = (db, host = "127.0.0.1", database = "business") => ({
  connectionParameters: { host, database },
  query: async (text, params) => {
    const result = await db.query(text, params);
    return { rows: result.rows, rowCount: result.affectedRows };
  },
});

test("remote transfer rejects test databases and mixed demo records before sending any rows in every mode", async () => {
  const src = await PGlite.create();
  const remote = {
    connectionParameters: { host: "example.invalid", database: "business" },
    query: () =>
      assert.fail(
        "Destination received a query before the source passed the local-data guard",
      ),
  };
  try {
    await src.exec(`CREATE TABLE products(demo boolean); CREATE TABLE orders(demo boolean);
      CREATE TABLE customers(demo boolean); CREATE TABLE settings(key text,value jsonb);
      INSERT INTO products VALUES(false); INSERT INTO orders VALUES(false); INSERT INTO customers VALUES(false)`);
    for (const mode of ["--dry-run", "--verify", "--apply"]) {
      await assert.rejects(
        importShop(pg(src, "localhost", "bng_test"), remote, mode, {}),
        /loopback destination/,
      );
      await assert.rejects(
        importShop(pg(src), remote, mode, { BNG_TEST_DATABASE: "1" }),
        /loopback destination/,
      );
      for (const table of ["products", "orders", "customers"]) {
        await src.exec(`INSERT INTO ${table} VALUES(true)`);
        await assert.rejects(
          importShop(pg(src), remote, mode, {}),
          /source contains test or demo data/,
        );
        await src.exec(`DELETE FROM ${table} WHERE demo`);
      }
      for (const [key, value] of [
        ["seed-v1", "true"],
        ["shop", '{"demo":true}'],
      ]) {
        await src.query("INSERT INTO settings VALUES($1,$2::jsonb)", [
          key,
          value,
        ]);
        await assert.rejects(
          importShop(pg(src), remote, mode, {}),
          /source contains test or demo data/,
        );
        await src.query("DELETE FROM settings WHERE key=$1", [key]);
      }
    }
    assert.equal(
      (await src.query("SELECT count(*)::int AS n FROM products")).rows[0].n,
      1,
    );
  } finally {
    await src.close();
  }
});

test("legacy PostgreSQL schema transfers to Neon migrations, with exact retry, verification and conflict rollback", async () => {
  const source = await PGlite.create();
  const target = await PGlite.create();
  try {
    // Minimal legacy service objects used by the original migrations, on this disposable source only.
    await source.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated;
      CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT null::uuid $$;
      CREATE SCHEMA storage; CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      CREATE TABLE storage.objects(id text PRIMARY KEY,bucket_id text); CREATE PUBLICATION supabase_realtime;`);
    for (const file of (await readdir(new URL("supabase/migrations/", files)))
      .filter((n) => n.endsWith(".sql"))
      .sort())
      await source.exec(await sql("supabase/migrations/" + file));
    for (const dir of (await readdir(new URL("prisma/migrations/", files)))
      .filter((n) => /^\d+_/.test(n))
      .sort())
      await target.exec(
        await sql("prisma/migrations/" + dir + "/migration.sql"),
      );
    await source.exec(`
      INSERT INTO products(id,slug,name,category,price_cents,online_price_cents,cost_cents,image_url) VALUES ('p1','romper','Romper','Tops',1200,1300,500,'https://legacy.example/photo');
      INSERT INTO product_variants(id,product_id,size,color,sku,barcode,stock) VALUES ('v1','p1','one','Sage','sku','code',3);
      INSERT INTO product_colors(id,product_id,name,hex,images,created_at) VALUES ('c1','p1','Sage','#aabbcc','[{"url":"https://legacy.example/photo","alt":"Sage"}]','2026-01-22T12:00:00.123456Z');
      INSERT INTO auth.users VALUES ('00000000-0000-4000-8000-000000000001'); INSERT INTO owners(id) SELECT id FROM auth.users;
      INSERT INTO orders(id,number,request_key,channel,status,subtotal_cents,discount_cents,tax_cents,total_cents,cost_cents)
        VALUES('o1',87,'r1','pos','paid',1300,0,0,1300,500);
      SELECT setval('orders_number_seq',99);
      INSERT INTO settings(key,value) VALUES ('integer-preservation','{"exact":9007199254740993}');
    `);
    const transfer = (mode) => importShop(pg(source), pg(target), mode);
    const dry = await transfer("--dry-run");
    assert.equal(Object.keys(dry.tables).length, legacyTables.length);
    assert.equal(dry.tables.product_variants.inserted, 1);
    assert.equal(
      (await target.query("SELECT count(*)::int AS n FROM products")).rows[0].n,
      0,
    );
    assert.equal(
      (await target.query("SELECT is_called FROM orders_number_seq")).rows[0]
        .is_called,
      false,
    );
    const applied = await transfer("--apply");
    assert.deepEqual(applied.source, applied.destination);
    assert.ok(applied.verifiedRelationships > 20);
    assert.equal(applied.source.active_stock, "3");
    assert.equal(applied.source.color_images, "1");
    assert.equal(
      (await target.query("SELECT email,password_hash FROM owners")).rows[0]
        .password_hash,
      null,
    );
    assert.equal(
      (
        await target.query(
          "SELECT value->>'exact' AS n FROM settings WHERE key='integer-preservation'",
        )
      ).rows[0].n,
      "9007199254740993",
    );
    assert.equal(
      (await target.query("SELECT nextval('orders_number_seq')::text AS n"))
        .rows[0].n,
      "100",
    );
    assert.ok(
      Object.values((await transfer("--apply")).tables).every(
        (row) => row.inserted === 0,
      ),
    );
    await transfer("--verify");
    await source.exec(
      "INSERT INTO shops(id,name) VALUES ('earlier','Copy must roll back'); UPDATE products SET name='Changed' WHERE id='p1'",
    );
    await assert.rejects(transfer("--apply"), /products key "p1" is different/);
    assert.equal(
      (
        await target.query(
          "SELECT count(*)::int AS n FROM shops WHERE id='earlier'",
        )
      ).rows[0].n,
      0,
    );
    assert.equal(
      (await target.query("SELECT name FROM products WHERE id='p1'")).rows[0]
        .name,
      "Romper",
    );
    assert.equal(
      (
        await target.query(
          "SELECT tgenabled FROM pg_trigger WHERE tgname='sync_variant_stock'",
        )
      ).rows[0].tgenabled,
      "O",
    );
    await assert.rejects(transfer("--verify"), /missing/);
  } finally {
    await source.close();
    await target.close();
  }
});
