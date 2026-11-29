import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { localSupabasePaths, assertTestSupabaseConfig } from "./local-supabase.mjs";
if (process.platform === "win32" && !process.env.DOCKER_HOST)
  process.env.DOCKER_HOST = "npipe:////./pipe/dockerDesktopLinuxEngine";
const { test, workdir } = localSupabasePaths(process.argv.slice(2));
if (test) assertTestSupabaseConfig(readFileSync(resolve(workdir, "supabase/config.toml"), "utf8"));
const require = createRequire(import.meta.url);
const cliPackage = require.resolve("supabase/package.json");
const cli = resolve(
  cliPackage,
  "..",
  JSON.parse(readFileSync(cliPackage, "utf8")).bin.supabase,
);
const javascript = /\.m?js$/.test(cli);
const child = spawn(
  javascript ? process.execPath : cli,
  [
    ...(javascript ? [cli] : []),
    "stop",
    "--workdir",
    workdir,
  ],
  { stdio: "inherit" },
);
child.on("error", (error) => {
  console.error(`Local shutdown failed: ${error.message}`);
  process.exitCode = 1;
});
child.on("exit", (code) => {
  process.exitCode = code || 0;
});
