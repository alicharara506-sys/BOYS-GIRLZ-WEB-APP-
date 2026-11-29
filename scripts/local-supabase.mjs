import { resolve } from "node:path";
import { enforceLocalTestEnvironment } from "./test-environment.mjs";

// Setup and stop must agree on the stack identity, especially when a developer's
// business/development environment already exists alongside disposable tests.
export function localSupabasePaths(args, env = process.env, root = process.cwd()) {
  if (args.some((arg) => !["--ci", "--test"].includes(arg)))
    throw new Error("Local Supabase accepts only --ci or --test.");
  const ci = args.includes("--ci");
  const test = args.includes("--test");
  if (ci && test) throw new Error("Choose either --ci or --test, not both.");
  if (ci && env.CI !== "true")
    throw new Error("The disposable CI setup is only available on a CI runner.");
  const projectId = ci
    ? "boys-girlz-ci"
    : test ? "boys-girlz-tests" : "boys-girlz-development";
  const workdir = resolve(root, ci
    ? ".data/ci-supabase"
    : test ? ".data/test-supabase" : ".data/local-supabase");
  return {
    ci, test, projectId, workdir,
    envFile: ci || test ? resolve(workdir, "test.env") : resolve(root, ".env"),
    loginFile: ci || test ? resolve(workdir, "admin-login.txt") : resolve(root, ".data/admin-login.txt"),
  };
}

export function localSupabaseConfig(config, { projectId, test }) {
  let result = config.replace(/^project_id = .*$/m, `project_id = "${projectId}"`);
  for (const section of ["analytics", "edge_runtime"])
    result = result.replace(
      new RegExp(`(\\[${section}\\][\\s\\S]*?enabled = )true`), "$1false",
    );
  if (test) {
    // Rebase all default exposed/shadow/mail/pooler ports into the test range.
    // Values in unrelated text, passwords, or remote endpoint URLs are untouched.
    result = result.replace(
      /^(\s*(?:port|shadow_port|smtp_port|pop3_port)\s*=\s*)543(2\d)(?=\s*(?:#.*)?$)/gm,
      (_match, prefix, suffix) => `${prefix}553${suffix}`,
    );
  }
  return result;
}

export function assertTestSupabaseConfig(config) {
  const port = (section) => config.match(
    new RegExp(`\\[${section}\\][\\s\\S]*?^port\\s*=\\s*(\\d+)`, "m"),
  )?.[1];
  if (!/^project_id = "boys-girlz-tests"$/m.test(config) ||
      port("api") !== "55321" || port("db") !== "55322")
    throw new Error("The test stack must use boys-girlz-tests with API 55321 and database 55322; the existing config was preserved.");
}

export function localSupabaseValues(status, email, password, test = false) {
  const values = {
    BNG_LOCAL_SUPABASE: "true",
    SUPABASE_URL: status.API_URL,
    SUPABASE_ANON_KEY: status.ANON_KEY || status.PUBLISHABLE_KEY,
    SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY || status.SECRET_KEY,
    DATABASE_URL: status.DB_URL,
    BNG_ADMIN_EMAIL: email,
    BNG_LOCAL_ADMIN_PASSWORD: password,
    PORT: "5181",
  };
  if (Object.values(values).some((value) => !value))
    throw new Error("The Supabase CLI did not return all local connection settings.");
  // CLI output must remain local before any environment file or migrations are written.
  enforceLocalTestEnvironment({ ...values, BNG_TEST_SUPABASE: "1", NODE_ENV: "development" });
  if (test && (new URL(values.SUPABASE_URL).port !== "55321" ||
      new URL(values.DATABASE_URL).port !== "55322"))
    throw new Error("The test CLI connection must use API 55321 and database 55322.");
  if (test) Object.assign(values, {
    NODE_ENV: "development",
    BNG_TEST_SUPABASE: "1",
    BNG_TEST_ADMIN_EMAIL: email,
    BNG_TEST_ADMIN_PASSWORD: password,
  });
  return values;
}
