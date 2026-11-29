import "dotenv/config";
import { readFile, readdir } from "node:fs/promises";
import { Client } from "pg";
import { supabaseDatabaseConfig } from "./supabase-connection.mjs";
const db = new Client(supabaseDatabaseConfig());
await db.connect();
try {
  await db.query(
    "CREATE TABLE IF NOT EXISTS public.bng_migrations(name text PRIMARY KEY, applied_at timestamptz DEFAULT now())",
  );
  await db.query(
    "REVOKE ALL ON public.bng_migrations FROM anon, authenticated",
  );
  const migrationDirectory = new URL("../supabase/migrations/", import.meta.url);
  for (const file of (await readdir(migrationDirectory)).filter((file) => /^\d{12}_[a-z0-9_]+\.sql$/.test(file)).sort()) {
    if (
      (
        await db.query("SELECT 1 FROM public.bng_migrations WHERE name=$1", [
          file,
        ])
      ).rowCount
    )
      continue;
    const sql = await readFile(
      new URL(`../supabase/migrations/${file}`, import.meta.url),
      "utf8",
    );
    await db.query("BEGIN");
    try {
      await db.query(sql);
      await db.query("INSERT INTO public.bng_migrations(name) VALUES($1)", [
        file,
      ]);
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
  }
  console.log(
    "Supabase schema, policies and image bucket are ready. Add the owner Auth user’s UUID to public.owners in the Supabase SQL editor.",
  );
} finally {
  await db.end();
}
