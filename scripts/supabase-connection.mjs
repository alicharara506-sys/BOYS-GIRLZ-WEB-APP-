import { readFileSync } from "node:fs";

const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function databaseConnectionUrl(url) {
  let connection;
  try {
    connection = new URL(url);
  } catch {
    // Native URL errors can include the password-bearing input in their output.
    throw new Error("DATABASE_URL must be a valid PostgreSQL connection.");
  }
  if (!["postgres:", "postgresql:"].includes(connection.protocol))
    throw new Error("DATABASE_URL must be a PostgreSQL connection.");
  // pg gives query parameters precedence over the URL authority. Validate the
  // endpoint once, and prevent a later parser from substituting another target.
  for (const key of [
    "host",
    "port",
    "user",
    "password",
    "database",
    "connectionString",
  ])
    if (connection.searchParams.has(key))
      throw new Error(
        "DATABASE_URL query parameters cannot override its connection endpoint or credentials.",
      );
  // The explicit server TLS configuration must survive pg's connection-string
  // parsing; ssl and direct negotiation also override that configuration.
  for (const key of [
    "ssl",
    "sslmode",
    "sslcert",
    "sslkey",
    "sslrootcert",
    "sslnegotiation",
    "uselibpqcompat",
  ])
    connection.searchParams.delete(key);
  return connection;
}

export function isLocalSupabase(url) {
  try {
    const connection = new URL(url);
    return (
      process.env.BNG_LOCAL_SUPABASE === "true" &&
      process.env.NODE_ENV !== "production" &&
      connection.protocol === "http:" &&
      loopback.has(connection.hostname) &&
      !connection.username &&
      !connection.password &&
      connection.pathname === "/" &&
      !connection.search &&
      !connection.hash
    );
  } catch {
    return false;
  }
}

export function supabaseDatabaseConfig() {
  const url = process.env.DATABASE_URL;
  if (!url)
    throw new Error(
      "Configure the shared Supabase database connection in .env.",
    );
  const connection = databaseConnectionUrl(url);
  const local = isLocalSupabase(process.env.SUPABASE_URL || "");
  if (local) {
    if (!loopback.has(connection.hostname))
      throw new Error(
        "Local Supabase requires a loopback database connection.",
      );
  } else {
    const reference = new URL(
      process.env.SUPABASE_URL || "https://unconfigured.supabase.co",
    ).hostname.split(".")[0];
    if (
      !/(?:\.supabase\.co|\.supabase\.com)$/.test(connection.hostname) ||
      (connection.hostname !== `db.${reference}.supabase.co` &&
        !decodeURIComponent(connection.username).endsWith(`.${reference}`))
    )
      throw new Error(
        "The database connection must belong to the same Supabase project as Auth and Storage.",
      );
  }
  return {
    connectionString: connection.toString(),
    ssl: local
      ? false
      : {
          ca: readFileSync(
            new URL("../supabase/certs/prod-ca-2021.crt", import.meta.url),
            "utf8",
          ),
          rejectUnauthorized: true,
        },
  };
}
