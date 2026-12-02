import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { URL } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { databaseReadinessQuery } from "../src/server/commerce/db.server.ts";

test("readiness requires the documented runtime grants without using sequences or writing rows", async () => {
  const directory = new URL("../prisma/migrations/", import.meta.url);
  const pg = await PGlite.create();
  try {
    const migrations = (await readdir(directory)).filter((name) => /^\d+_/.test(name)).sort();
    for (const migration of migrations) {
      const sql = await readFile(new URL(`${migration}/migration.sql`, directory), "utf8");
      await pg.exec(sql);
    }
    const setup = await readFile(new URL("../SETUP.md", import.meta.url), "utf8");
    const grants = setup.match(/```sql\r?\n(CREATE ROLE bng_runtime\b[\s\S]*?)\r?\n```/)?.[1];
    assert.ok(grants, "The setup guide provides executable runtime grants.");
    await pg.exec(grants.replace("ON DATABASE shopdb", "ON DATABASE postgres"));
    const probe = async () => (await pg.query(databaseReadinessQuery.text, databaseReadinessQuery.values)).rows;

    await pg.exec("SET ROLE bng_runtime");
    assert.equal((await probe()).length, 1);
    await pg.exec(`INSERT INTO public.products(id,slug,name,category,price_cents,online_price_cents,cost_cents)
      VALUES ('fixture','fixture','Fixture','Tops',1000,1000,500);
      INSERT INTO public.product_variants(id,product_id,size,color,sku,barcode,stock)
      VALUES ('fixture-variant','fixture','one','Sage','fixture','fixture',3);`);
    const stock = await pg.query("SELECT stock::int FROM public.products WHERE id = 'fixture'");
    assert.deepEqual(stock.rows, [{ stock: 3 }]);
    assert.deepEqual((await pg.query("SELECT url FROM public.media_references")).rows, []);
    const before = await probe();

    for (const [privilege, kind, relation] of [
      ["SELECT", "TABLE", "owners"],
      ["SELECT", "TABLE", "media_references"],
      ["INSERT", "TABLE", "orders"],
      ["UPDATE", "TABLE", "catalog_revision"],
      ["DELETE", "TABLE", "owner_sessions"],
      ["USAGE", "SEQUENCE", "orders_number_seq"],
    ]) {
      await pg.exec(`RESET ROLE; REVOKE ${privilege} ON ${kind} public.${relation} FROM bng_runtime; SET ROLE bng_runtime;`);
      assert.deepEqual(await probe(), [], `readiness should fail without ${privilege} on ${relation}`);
      await pg.exec(`RESET ROLE; GRANT ${privilege} ON ${kind} public.${relation} TO bng_runtime; SET ROLE bng_runtime;`);
    }
    assert.deepEqual(await probe(), before);
    await pg.exec("RESET ROLE");
    assert.equal((await pg.query("SELECT is_called FROM public.orders_number_seq")).rows[0].is_called, false);
    assert.equal((await pg.query("SELECT is_called FROM public.purchases_number_seq")).rows[0].is_called, false);
  } finally {
    await pg.close();
  }
});
