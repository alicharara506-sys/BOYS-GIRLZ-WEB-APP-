import "dotenv/config";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { assertLocalDatabasePair } from "./test-environment.mjs";

// Validate both endpoints before invoking a command that writes a row.
assertLocalDatabasePair(process.env);
if (process.argv.length !== 2)
  throw new Error("Pass local PostgreSQL settings via the environment.");
const prisma = fileURLToPath(
  new URL("../node_modules/prisma/build/index.js", import.meta.url),
);
for (const args of [
  [prisma, "generate"],
  [prisma, "migrate", "deploy"],
  ["--import", "tsx", "scripts/initialize-shop.ts"],
]) {
  const result = spawnSync(process.execPath, args, { stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status || 1);
}
