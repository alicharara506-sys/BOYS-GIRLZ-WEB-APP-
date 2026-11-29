import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile, appendFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { createClient } from "@supabase/supabase-js";
import { Client } from "pg";
import { parse } from "dotenv";
import { localSupabasePaths, localSupabaseConfig, assertTestSupabaseConfig, localSupabaseValues } from "./local-supabase.mjs";

// Keep CLI state separate so application migrations are applied exactly once by npm run setup.
const plan = localSupabasePaths(process.argv.slice(2));
const { ci, test, workdir, envFile, loginFile } = plan;
if (ci && !process.env.GITHUB_ENV)
  throw new Error("The CI environment file was not provided.");
if (process.env.NODE_ENV === "production")
  throw new Error("Local Supabase setup is unavailable in production mode.");
const require = createRequire(import.meta.url);
const cliPackage = require.resolve("supabase/package.json");
const cli = resolve(
  cliPackage,
  "..",
  JSON.parse(await readFile(cliPackage, "utf8")).bin.supabase,
);
if (process.platform === "win32" && !process.env.DOCKER_HOST)
  process.env.DOCKER_HOST = "npipe:////./pipe/dockerDesktopLinuxEngine";
async function run(file, args, env = process.env, quiet = false) {
  return new Promise((accept, reject) => {
    const javascript = /\.m?js$/.test(file);
    const child = spawn(
      javascript ? process.execPath : file,
      javascript ? [file, ...args] : args,
      {
        env,
        stdio: ["ignore", "pipe", quiet ? "pipe" : "inherit"],
      },
    );
    let output = "";
    let errors = "";
    child.stdout.on("data", (part) => {
      output += part;
    });
    if (quiet)
      child.stderr.on("data", (part) => {
        errors += part;
      });
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? accept(output)
        : reject(new Error(`Local setup command failed (${code}). ${errors}`)),
    );
  });
}

await mkdir(workdir, { recursive: true });
let existing = "";
try {
  existing = await readFile(envFile, "utf8");
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const previous = parse(existing);
if (previous.SUPABASE_URL && previous.BNG_LOCAL_SUPABASE !== "true")
  throw new Error(
    "An existing hosted .env was preserved. Use a separate local checkout or .env before running local setup.",
  );

const configPath = resolve(workdir, "supabase/config.toml");
try {
  await readFile(configPath);
} catch (error) {
  if (error.code !== "ENOENT") throw error;
  await run(cli, ["init", "--workdir", workdir], process.env, true);
  let config = await readFile(configPath, "utf8");
  config = localSupabaseConfig(config, plan);
  await writeFile(configPath, config);
}
if (test) assertTestSupabaseConfig(await readFile(configPath, "utf8"));
console.log(
  "Starting local Supabase (the first run downloads Docker images)...",
);
await run(cli, ["start", "--workdir", workdir]);
const status = JSON.parse(
  await run(
    cli,
    ["status", "--workdir", workdir, "--output", "json"],
    process.env,
    true,
  ),
);
const email = previous.BNG_ADMIN_EMAIL || "admin@boys-girlz.local";
const password =
  previous.BNG_LOCAL_ADMIN_PASSWORD || randomBytes(18).toString("base64url");
const values = localSupabaseValues(status, email, password, test);
let envText = existing || (await readFile(".env.example", "utf8"));
for (const [name, value] of Object.entries(values)) {
  const pattern = new RegExp(`^${name}=.*$`, "m");
  const line = `${name}=${value}`;
  envText = pattern.test(envText)
    ? envText.replace(pattern, () => line)
    : `${envText.trimEnd()}\n${line}\n`;
}
await writeFile(envFile, envText);
const env = { ...process.env, ...values };
await run(resolve("scripts/setup-supabase.mjs"), [], env);

const auth = createClient(
  values.SUPABASE_URL,
  values.SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: { persistSession: false, autoRefreshToken: false },
  },
);
const db = new Client({ connectionString: values.DATABASE_URL, ssl: false });
await db.connect();
try {
  const owner = await db.query("SELECT id FROM public.owners LIMIT 1");
  const users = await auth.auth.admin.listUsers();
  if (users.error) throw users.error;
  let user = users.data.users.find((user) => user.email === email);
  if (!user) {
    const created = await auth.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (created.error) throw created.error;
    user = created.data.user;
  } else {
    const updated = await auth.auth.admin.updateUserById(user.id, {
      password,
      email_confirm: true,
    });
    if (updated.error) throw updated.error;
  }
  if (!owner.rowCount)
    await db.query("INSERT INTO public.owners(id) VALUES($1)", [user.id]);
  await db.query(
    `INSERT INTO public.settings(key,value) VALUES('shop','{"demo":true}') ON CONFLICT(key) DO NOTHING`,
  );
} finally {
  await db.end();
}
await run(resolve("node_modules/prisma/build/index.js"), ["generate"], env);
await writeFile(
  loginFile,
  `Local development only\nURL: http://127.0.0.1:5181/admin\nEmail: ${email}\nPassword: ${password}\n`,
);
if (ci) {
  const testValues = {
    ...values,
    BNG_TEST_SUPABASE: "1",
    BNG_TEST_ADMIN_EMAIL: email,
    BNG_TEST_ADMIN_PASSWORD: password,
  };
  // GitHub masks private generated values; only its environment file receives credentials.
  for (const name of [
    "SUPABASE_SERVICE_ROLE_KEY",
    "BNG_LOCAL_ADMIN_PASSWORD",
    "BNG_TEST_ADMIN_PASSWORD",
    "DATABASE_URL",
  ])
    console.log(`::add-mask::${testValues[name]}`);
  await appendFile(
    process.env.GITHUB_ENV,
    Object.entries(testValues)
      .map(([name, value]) => `${name}=${value}\n`)
      .join(""),
  );
  console.log("Dedicated CI database, Auth and Storage are ready.");
} else if (test)
  console.log("Isolated test Supabase is ready. Settings: .data/test-supabase/test.env; login: .data/test-supabase/admin-login.txt. Existing development settings were preserved.");
else
  console.log(
    "Local database, Auth and Storage are ready. Login: .data/admin-login.txt. Run npm start.",
  );
