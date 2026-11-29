// Integration tests never accept hosted endpoints, even when explicitly opted in.
import { databaseConnectionUrl } from "./supabase-connection.mjs";

export function enforceLocalTestEnvironment(env = process.env) {
  if (env.BNG_TEST_SUPABASE !== "1") return false;
  const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
  let api, database;
  try {
    api = new URL(env.SUPABASE_URL);
    database = databaseConnectionUrl(env.DATABASE_URL);
  } catch {
    throw new Error(
      "Integration tests require a dedicated local Supabase environment.",
    );
  }
  if (
    env.BNG_LOCAL_SUPABASE !== "true" ||
    env.NODE_ENV === "production" ||
    api.protocol !== "http:" ||
    !loopback.has(api.hostname) ||
    !["postgres:", "postgresql:"].includes(database.protocol) ||
    !loopback.has(database.hostname)
  )
    throw new Error(
      "Integration tests refuse hosted or production databases. Use the isolated local test setup.",
    );
  return true;
}
