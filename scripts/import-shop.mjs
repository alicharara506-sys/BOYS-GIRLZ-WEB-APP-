// Offline, pre-cutover transfer of application rows. Normal runtime never imports this module.
import "dotenv/config";
import { Client } from "pg";
import { pathToFileURL } from "node:url";
import {
  databaseConfig,
  DatabaseConfigurationError,
  isLocalDatabaseHost,
} from "./database-connection.mjs";

// Parents first. Catalog revisions and migration ledgers are destination-local bookkeeping.
export const legacyTables = [
  "shops",
  "categories",
  "products",
  "product_variants",
  "product_colors",
  "suppliers",
  "accounts",
  "customers",
  "children",
  "orders",
  "order_lines",
  "drawers",
  "payments",
  "returns",
  "return_lines",
  "cash_events",
  "parked_sales",
  "stock_movements",
  "purchases",
  "purchase_lines",
  "supplier_payments",
  "expenses",
  "journals",
  "journal_lines",
  "gift_cards",
  "loyalty_entries",
  "promos",
  "settings",
  "campaigns",
  "campaign_recipients",
  "liabilities",
  "owners",
  "whatsapp_keys",
];
const internal = new Set(["catalog_revision", "bng_migrations"]);
const primaryKeys = { accounts: "code", promos: "code", settings: "key" };
const pageSize = 250;
const quote = (name) => '"' + name.replaceAll('"', '""') + '"';
const publicTable = (name) => "public." + quote(name);
const diagnostic = (value) => JSON.stringify(String(value).slice(0, 120));

class ImportError extends Error {}

async function schema(client) {
  const { rows } = await client.query(`
    SELECT t.table_name,c.column_name,c.udt_name,c.is_generated
    FROM information_schema.tables t JOIN information_schema.columns c
      ON (c.table_schema,c.table_name)=(t.table_schema,t.table_name)
    WHERE t.table_schema='public' AND t.table_type='BASE TABLE' ORDER BY c.ordinal_position
  `);
  const tables = new Map();
  for (const row of rows) {
    if (!tables.has(row.table_name)) tables.set(row.table_name, []);
    tables.get(row.table_name).push(row);
  }
  return tables;
}

async function insertRows(dest, table, columns, key, batch) {
  const names = columns.map(quote).join(",");
  const sql = `INSERT INTO ${publicTable(table)} (${names})
    SELECT ${names} FROM jsonb_populate_recordset(NULL::${publicTable(table)}, $1::jsonb)
    ON CONFLICT (${quote(key)}) DO NOTHING`;
  const payload = "[" + batch.map((row) => row.payload).join(",") + "]";
  await dest.query("SAVEPOINT import_batch");
  try {
    const inserted = await dest.query(sql, [payload]);
    await dest.query("RELEASE SAVEPOINT import_batch");
    return inserted.rowCount;
  } catch (error) {
    await dest.query("ROLLBACK TO SAVEPOINT import_batch");
    // Identify the offending row in the same transaction, including inter-row unique collisions.
    // PostgreSQL detail/message can contain customer records, URLs or session keys.
    for (const row of batch) {
      try {
        await dest.query(sql, ["[" + row.payload + "]"]);
      } catch (rowError) {
        throw new ImportError(
          `${table} key ${diagnostic(row.id)} failed SQLSTATE ${rowError.code || "unknown"}.`,
        );
      }
    }
    throw new ImportError(
      `${table} batch failed SQLSTATE ${error.code || "unknown"}.`,
    );
  }
}

async function copyTable(
  source,
  dest,
  table,
  sourceSchema,
  targetSchema,
  verifyOnly,
) {
  const key = primaryKeys[table] || "id";
  const src = sourceSchema.get(table);
  const dst = targetSchema.get(table);
  if (!src || !dst) throw new ImportError(`Required table missing: ${table}.`);
  const targetColumns = new Map(dst.map((c) => [c.column_name, c]));
  for (const column of src) {
    const to = targetColumns.get(column.column_name);
    if (
      !to ||
      column.udt_name !== to.udt_name ||
      column.is_generated !== to.is_generated
    )
      throw new ImportError(
        `Schema mismatch at ${table}.${column.column_name}.`,
      );
  }
  if (
    table === "owners" &&
    src.some((c) => !["id", "created_at", "updated_at"].includes(c.column_name))
  )
    throw new ImportError(
      "Unexpected legacy owner columns. Only allowlist identity and timestamps may transfer.",
    );
  const extras = dst
    .filter((d) => !src.some((s) => s.column_name === d.column_name))
    .map((c) => c.column_name);
  const expectedExtras =
    table === "owners" ? ["email", "password_hash", "role"] : [];
  if (extras.some((name) => !expectedExtras.includes(name)))
    throw new ImportError(
      `Legacy table ${table} is missing expected application columns. Review the source migration history.`,
    );
  const columns = src
    .filter((c) => c.is_generated === "NEVER")
    .map((c) => c.column_name);
  let cursor = null;
  let count = 0;
  let inserted = 0;
  for (;;) {
    // PostgreSQL emits JSON text directly to preserve numeric precision and microseconds.
    const { rows } = await source.query(
      `SELECT ${quote(key)}::text AS id, to_jsonb(t)::text AS payload
      FROM ${publicTable(table)} t ${cursor === null ? "" : `WHERE ${quote(key)} > $1`}
      ORDER BY ${quote(key)} LIMIT ${pageSize}`,
      cursor === null ? [] : [cursor],
    );
    if (!rows.length) break;
    if (!verifyOnly)
      inserted += await insertRows(dest, table, columns, key, rows);
    const differences = await dest.query(
      `SELECT s.value->>$2 AS id, CASE WHEN d.${quote(key)} IS NULL THEN 'missing' ELSE 'different' END AS problem
      FROM jsonb_array_elements($1::jsonb) s LEFT JOIN ${publicTable(table)} d
        ON d.${quote(key)} = (jsonb_populate_record(NULL::${publicTable(table)},s.value)).${quote(key)}
      WHERE (to_jsonb(d) - $3::text[]) IS DISTINCT FROM s.value LIMIT 1`,
      ["[" + rows.map((r) => r.payload).join(",") + "]", key, extras],
    );
    if (differences.rows.length) {
      const row = differences.rows[0];
      throw new ImportError(
        `${table} key ${diagnostic(row.id)} is ${row.problem} in destination.`,
      );
    }
    cursor = rows.at(-1).id;
    count += rows.length;
  }
  const destCount = (
    await dest.query(`SELECT count(*)::text AS n FROM ${publicTable(table)}`)
  ).rows[0].n;
  if (String(count) !== destCount)
    throw new ImportError(
      `${table} contains destination-only rows. Source ${count}, destination ${destCount}.`,
    );
  return { source: count, destination: Number(destCount), inserted };
}

async function totals(client) {
  return (
    await client.query(`SELECT
    (SELECT count(*) FROM public.products)::text AS products,
    (SELECT count(*) FROM public.categories)::text AS categories,
    (SELECT coalesce(sum(stock),0) FROM public.product_variants)::text AS variant_stock,
    (SELECT coalesce(sum(stock),0) FROM public.product_variants WHERE active)::text AS active_stock,
    (SELECT count(*) FROM public.products WHERE image_url <> '')::text AS product_covers,
    (SELECT coalesce(sum(jsonb_array_length(images)),0) FROM public.product_colors)::text AS color_images,
    (SELECT count(*) FROM public.products p WHERE p.stock <> COALESCE((SELECT SUM(v.stock)
       FROM public.product_variants v WHERE v.product_id=p.id AND v.active),0))::text AS stock_discrepancies
  `)
  ).rows[0];
}

async function sequenceNext(client, table) {
  const seq = (
    await client.query("SELECT pg_get_serial_sequence($1,'number') AS seq", [
      "public." + table,
    ])
  ).rows[0].seq;
  // Only inspect standard app-owned SERIAL sequences from the checked-in schema.
  if (seq !== "public." + table + "_number_seq")
    throw new ImportError(`Unexpected sequence for ${table}.`);
  const state = (
    await client.query(`SELECT last_value::text AS last,is_called FROM ${seq}`)
  ).rows[0];
  return BigInt(state.last) + (state.is_called ? 1n : 0n);
}

async function checkRelationships(client) {
  const { rows } = await client.query(
    `
    SELECT child.relname AS child, attr.attname AS column, parent.relname AS parent,
           ref.attname AS reference, c.confupdtype, c.confdeltype, c.convalidated, cardinality(c.conkey) AS keys
    FROM pg_constraint c JOIN pg_class child ON child.oid=c.conrelid
    JOIN pg_class parent ON parent.oid=c.confrelid
    JOIN pg_attribute attr ON (attr.attrelid,attr.attnum)=(child.oid,c.conkey[1])
    JOIN pg_attribute ref ON (ref.attrelid,ref.attnum)=(parent.oid,c.confkey[1])
    WHERE c.contype='f' AND child.relnamespace='public'::regnamespace AND parent.relnamespace='public'::regnamespace
      AND child.relname=ANY($1) AND parent.relname=ANY($1)
    ORDER BY child.relname,attr.attname,parent.relname,ref.attname`,
    [legacyTables],
  );
  if (!rows.length || rows.some((r) => !r.convalidated || r.keys !== 1))
    throw new ImportError("Unexpected or unvalidated shop foreign keys.");
  // Check even pre-existing target rows that were skipped by ON CONFLICT.
  const checks = rows.map(
    (r, index) => `SELECT ${index} AS n WHERE EXISTS (
    SELECT 1 FROM ${publicTable(r.child)} c WHERE c.${quote(r.column)} IS NOT NULL AND NOT EXISTS
      (SELECT 1 FROM ${publicTable(r.parent)} p WHERE p.${quote(r.reference)}=c.${quote(r.column)})
  )`,
  );
  const invalid = await client.query(checks.join(" UNION ALL ") + " LIMIT 1");
  if (invalid.rows.length) {
    const r = rows[invalid.rows[0].n];
    throw new ImportError(
      `Broken relationship in ${r.child}.${r.column} → ${r.parent}.${r.reference}.`,
    );
  }
  return rows;
}

function remoteDestination(source, dest, env) {
  const host = dest.connectionParameters?.host;
  const sourceName = source.connectionParameters?.database;
  if (!host || !sourceName)
    throw new ImportError("Cannot identify the transfer endpoints.");
  if (isLocalDatabaseHost(host)) return false;
  const testMode = !["", "0", "false"].includes(
    String(env.BNG_TEST_DATABASE || "").toLowerCase(),
  );
  if (testMode || /_test$/i.test(sourceName))
    throw new ImportError(
      "Test databases can transfer only to a loopback destination.",
    );
  return true;
}

export async function importShop(
  source,
  dest,
  mode = "--dry-run",
  env = process.env,
) {
  if (!["--dry-run", "--apply", "--verify"].includes(mode))
    throw new ImportError("Choose --dry-run, --apply or --verify.");
  const remote = remoteDestination(source, dest, env);
  const verifyOnly = mode === "--verify";
  await source.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    // Scan the same complete snapshot that the copier will read. Check before any
    // destination query, including verification queries that carry source payloads.
    await source.query("SET LOCAL row_security = off");
    await source.query("SET LOCAL TIME ZONE 'UTC'");
    if (remote) {
      const { rows } =
        await source.query(`SELECT current_database() ~* '_test$' AS test_database,
        EXISTS (SELECT 1 FROM public.products WHERE demo)
          OR EXISTS (SELECT 1 FROM public.orders WHERE demo)
          OR EXISTS (SELECT 1 FROM public.customers WHERE demo)
          OR EXISTS (SELECT 1 FROM public.settings WHERE key='seed-v1'
              OR (key='shop' AND lower(value->>'demo') IN ('true','1','yes','on'))) AS demo_data`);
      if (rows[0].test_database || rows[0].demo_data)
        throw new ImportError(
          "The source contains test or demo data. Transfer the entire dataset to a loopback destination, or select a verified business-only source for the remote import.",
        );
    }
    await dest.query(
      verifyOnly
        ? "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
        : "BEGIN ISOLATION LEVEL REPEATABLE READ",
    );
    try {
      await dest.query("SET LOCAL TIME ZONE 'UTC'");
      // Like pg_dump, fail immediately if filtering would silently omit records.
      await dest.query("SET LOCAL row_security = off");
      const sourceSchema = await schema(source);
      const targetSchema = await schema(dest);
      const history = sourceSchema.has("bng_migrations")
        ? (
            await source.query(
              "SELECT name FROM public.bng_migrations ORDER BY name",
            )
          ).rows.map((row) => {
            if (!/^\d{12}_[a-z0-9_]+\.sql$/.test(row.name))
              throw new ImportError(
                "Unrecognized source migration ledger entry.",
              );
            return row.name;
          })
        : null;
      for (const table of sourceSchema.keys())
        if (!legacyTables.includes(table) && !internal.has(table))
          throw new ImportError(
            `Unmapped public source table ${diagnostic(table)}. Review before transfer.`,
          );
      if (
        !targetSchema.has("owner_sessions") ||
        !targetSchema.has("media_assets")
      )
        throw new ImportError(
          "Apply all destination migrations before import.",
        );
      if (!verifyOnly) {
        await dest.query("SET LOCAL lock_timeout='5s'");
        await dest.query(
          `LOCK TABLE ${legacyTables.map(publicTable).join(",")} IN SHARE ROW EXCLUSIVE MODE`,
        );
        // Source products already carry exact stock and last-modified timestamps. Suppress only
        // this derived aggregate inside our exclusive transaction. All FK/CHECKs stay active.
        await dest.query(
          "ALTER TABLE public.product_variants DISABLE TRIGGER sync_variant_stock",
        );
      }
      const tables = {};
      for (const table of legacyTables)
        tables[table] = await copyTable(
          source,
          dest,
          table,
          sourceSchema,
          targetSchema,
          verifyOnly,
        );
      if (!verifyOnly)
        await dest.query(
          "ALTER TABLE public.product_variants ENABLE TRIGGER sync_variant_stock",
        );
      const sourceRelationships = await checkRelationships(source);
      const destinationRelationships = await checkRelationships(dest);
      if (
        JSON.stringify(sourceRelationships) !==
        JSON.stringify(destinationRelationships)
      )
        throw new ImportError(
          "Foreign-key definitions differ across shop schemas.",
        );
      const sourceTotals = await totals(source);
      const destinationTotals = await totals(dest);
      if (
        sourceTotals.stock_discrepancies !== "0" ||
        JSON.stringify(sourceTotals) !== JSON.stringify(destinationTotals)
      )
        throw new ImportError(
          "Source or destination stock aggregates are inconsistent. Reconcile before cutover.",
        );
      for (const table of ["orders", "purchases"]) {
        const src = await sequenceNext(source, table);
        const dst = await sequenceNext(dest, table);
        const max =
          BigInt(
            (
              await dest.query(
                `SELECT coalesce(max(number),0)::text AS n FROM ${publicTable(table)}`,
              )
            ).rows[0].n,
          ) + 1n;
        const next = src > max ? src : max;
        if (dst < next) {
          if (verifyOnly)
            throw new ImportError(
              `Destination ${table} sequence would reuse a number.`,
            );
          // ALTER ... RESTART is transactional, unlike setval(), including in a dry run.
          await dest.query(
            `ALTER SEQUENCE public.${table}_number_seq RESTART WITH ${next}`,
          );
        }
      }
      await dest.query(mode === "--apply" ? "COMMIT" : "ROLLBACK");
      return {
        mode,
        sourceMigrationHistory: history,
        tables,
        verifiedRelationships: sourceRelationships.length,
        source: sourceTotals,
        destination: destinationTotals,
      };
    } catch (error) {
      await dest.query("ROLLBACK");
      throw error;
    }
  } finally {
    await source.query("ROLLBACK");
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  let source, dest;
  try {
    if (process.argv.length > 3) throw new ImportError("Pass one import mode.");
    const src = databaseConfig(process.env, "SOURCE_DATABASE_URL");
    const dst = databaseConfig(process.env, "DIRECT_URL");
    const from = new URL(src.connectionString),
      to = new URL(dst.connectionString);
    if (from.host === to.host && from.pathname === to.pathname)
      throw new ImportError(
        "Source and destination must be different databases.",
      );
    source = new Client(src);
    dest = new Client(dst);
    remoteDestination(source, dest, process.env);
    await source.connect();
    await dest.connect();
    console.log(
      JSON.stringify(await importShop(source, dest, process.argv[2]), null, 2),
    );
  } catch (error) {
    console.error(
      error instanceof ImportError ||
        error instanceof DatabaseConfigurationError
        ? error.message
        : `Database transfer failed (${error.code || error.name}).`,
    );
    process.exitCode = 1;
  } finally {
    await Promise.all([source?.end(), dest?.end()]);
  }
}
