const loopback = new Set(["localhost", "127.0.0.1", "[::1]"]);
export class DatabaseConfigurationError extends Error {}

export function databaseConnectionUrl(value, name = "DATABASE_URL") {
  let url;
  try {
    url = new URL(value);
    decodeURIComponent(url.username);
    decodeURIComponent(url.password);
  } catch {
    throw new DatabaseConfigurationError(
      `Set ${name} to a valid PostgreSQL connection URL.`,
    );
  }
  if (
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !url.hostname ||
    !url.username ||
    !/^\/[^/]+$/.test(url.pathname) ||
    url.hash
  )
    throw new DatabaseConfigurationError(
      `${name} needs a PostgreSQL hostname, database and user.`,
    );
  for (const key of url.searchParams.keys())
    if (
      ![
        "sslmode",
        "channel_binding",
        "application_name",
        "connect_timeout",
      ].includes(key)
    )
      throw new DatabaseConfigurationError(
        `${name} contains an unsupported connection parameter.`,
      );
  if (
    name === "DIRECT_URL" &&
    /-pooler\.[^.]+\.(?:.+\.)?neon\.tech$/i.test(url.hostname)
  )
    throw new DatabaseConfigurationError(
      "DIRECT_URL requires the direct Neon endpoint.",
    );
  return url;
}

export function isLocalDatabase(url) {
  return isLocalDatabaseHost(url.hostname);
}

export function isLocalDatabaseHost(host) {
  return host === "::1" || loopback.has(host);
}

export function isLocalRuntimeDatabase(env = process.env) {
  if (env.NODE_ENV === "production") return false;
  try {
    return isLocalDatabase(databaseConnectionUrl(env.DATABASE_URL));
  } catch {
    return false;
  }
}

export function databaseConfig(env = process.env, name = "DATABASE_URL") {
  const url = databaseConnectionUrl(env[name], name);
  const local = isLocalDatabase(url) && env.NODE_ENV !== "production";
  const mode = url.searchParams.get("sslmode");
  const tls = !local || (mode !== null && mode !== "disable");
  if (
    mode &&
    !["require", "verify-ca", "verify-full"].includes(mode) &&
    !(local && mode === "disable")
  )
    throw new DatabaseConfigurationError(
      `${name} requires verified TLS outside local development.`,
    );
  const binding = url.searchParams.get("channel_binding");
  if (binding && !["disable", "prefer", "require"].includes(binding))
    throw new DatabaseConfigurationError(
      `${name} has an invalid channel_binding setting.`,
    );
  // pg's URL parser replaces a caller-supplied SSL object if sslmode is present.
  url.searchParams.delete("sslmode");
  url.searchParams.delete("channel_binding");
  return {
    connectionString: url.toString(),
    ssl: tls ? { rejectUnauthorized: true } : false,
    enableChannelBinding: binding !== "disable",
    connectionTimeoutMillis: 10000,
  };
}

export function prismaDirectUrl(env = process.env) {
  if (!env.DIRECT_URL) return undefined; // Offline client generation needs no credentials.
  const config = databaseConfig(env, "DIRECT_URL");
  const url = new URL(config.connectionString);
  url.searchParams.set("sslmode", config.ssl ? "require" : "disable");
  if (config.ssl) url.searchParams.set("sslaccept", "strict");
  return url.toString();
}
