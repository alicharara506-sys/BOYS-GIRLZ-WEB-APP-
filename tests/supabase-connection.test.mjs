import test from "node:test";
import assert from "node:assert/strict";
import process from "node:process";
import { URL } from "node:url";
import { Client } from "pg";
import {
  isLocalSupabase,
  supabaseDatabaseConfig,
} from "../scripts/supabase-connection.mjs";

test("local Supabase requires explicit development opt-in and a loopback database", () => {
  const names = [
    "BNG_LOCAL_SUPABASE",
    "NODE_ENV",
    "SUPABASE_URL",
    "DATABASE_URL",
  ];
  const previous = Object.fromEntries(
    names.map((name) => [name, process.env[name]]),
  );
  try {
    process.env.NODE_ENV = "development";
    process.env.BNG_LOCAL_SUPABASE = "false";
    assert.equal(isLocalSupabase("http://127.0.0.1:54321"), false);
    process.env.BNG_LOCAL_SUPABASE = "true";
    process.env.SUPABASE_URL = "http://127.0.0.1:54321";
    process.env.DATABASE_URL =
      "postgresql://postgres:postgres@127.0.0.1:54322/postgres?sslmode=require";
    assert.equal(supabaseDatabaseConfig().ssl, false);
    assert.equal(new URL(supabaseDatabaseConfig().connectionString).search, "");
    for (const url of [
      "http://example.com",
      "http://127.0.0.1.example.com",
      "http://user@localhost:54321",
      "http://localhost:54321/path",
    ])
      assert.equal(isLocalSupabase(url), false);
    process.env.DATABASE_URL =
      "postgresql://postgres:postgres@db.example.com/postgres";
    assert.throws(supabaseDatabaseConfig, /loopback/);
    process.env.NODE_ENV = "production";
    assert.equal(isLocalSupabase(process.env.SUPABASE_URL), false);
    assert.throws(supabaseDatabaseConfig, /same Supabase project/);
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.DATABASE_URL =
      "postgresql://postgres:password@db.example.supabase.co/postgres";
    assert.equal(supabaseDatabaseConfig().ssl.rejectUnauthorized, true);
    for (const query of [
      "ssl=no-verify",
      "ssl=0",
      "sslnegotiation=direct",
      "sslmode=disable",
      "sslrootcert=untrusted",
    ]) {
      process.env.DATABASE_URL = `postgresql://postgres:password@db.example.supabase.co/postgres?${query}`;
      const client = new Client(supabaseDatabaseConfig());
      assert.equal(client.connectionParameters.ssl.rejectUnauthorized, true);
      assert.ok(client.connectionParameters.ssl.ca);
    }
    process.env.DATABASE_URL =
      "postgresql://postgres:password@db.example.supabase.co/postgres?host=unrelated.example";
    assert.throws(supabaseDatabaseConfig, /override/);
    process.env.DATABASE_URL =
      "postgresql://postgres:password@db.other.supabase.co/postgres";
    assert.throws(supabaseDatabaseConfig, /same Supabase project/);
  } finally {
    for (const [name, value] of Object.entries(previous))
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
  }
});
