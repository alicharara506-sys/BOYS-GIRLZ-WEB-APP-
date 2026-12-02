import {
  databaseConnectionUrl,
  isLocalDatabase,
} from "./database-connection.mjs";
import { pathToFileURL } from "node:url";

export function assertLocalDatabasePair(env) {
  const db = databaseConnectionUrl(env.DATABASE_URL);
  const direct = databaseConnectionUrl(env.DIRECT_URL, "DIRECT_URL");
  if (
    env.NODE_ENV === "production" ||
    !isLocalDatabase(db) ||
    !isLocalDatabase(direct) ||
    db.hostname !== direct.hostname ||
    (db.port || "5432") !== (direct.port || "5432") ||
    db.pathname !== direct.pathname
  )
    throw new Error(
      "Local setup requires the same loopback PostgreSQL database on both endpoints and a nonproduction environment.",
    );
  return db;
}

export function enforceLocalTestEnvironment(env = process.env) {
  if (env.BNG_TEST_DATABASE !== "1") return false;
  if (!/^\/[a-zA-Z0-9_]+_test$/.test(assertLocalDatabasePair(env).pathname))
    throw new Error(
      "Integration tests require a dedicated local database with a name ending in _test.",
    );
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!enforceLocalTestEnvironment())
    throw new Error("Select the dedicated loopback test database with BNG_TEST_DATABASE=1.");
  if (!process.env.BNG_TEST_ADMIN_EMAIL || !process.env.BNG_TEST_ADMIN_PASSWORD || !process.env.JWT_ACCESS_SECRET)
    throw new Error("Configure the disposable local test owner and signing key.");
}
