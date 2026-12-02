import { Prisma, PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { databaseConfig } from "../../../scripts/database-connection.mjs";
const globalDb = globalThis as typeof globalThis & {
  bngPrisma?: PrismaClient;
};
let endpoint = "DATABASE_URL";

/** A standalone administrative process opts in before its first query. */
export function useDirectDatabase() {
  if (globalDb.bngPrisma) throw new Error("Select the direct database before opening connections.");
  endpoint = "DIRECT_URL";
}
function client() {
  return (globalDb.bngPrisma ||= new PrismaClient({
    adapter: new PrismaPg({
      ...databaseConfig(process.env, endpoint),
      max: endpoint === "DIRECT_URL" ? 1 : 5,
      min: 0,
      idleTimeoutMillis: 30_000,
    }),
  }));
}
export const db = new Proxy({} as PrismaClient, {
  get(_target, key) {
    const instance = client();
    const value = Reflect.get(instance, key);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
export const commerceEnabled = () => true;

// Check grants without writing business data or taking a sequence value. Keep the
// runtime grants in SETUP.md in sync with these application relations.
export const databaseReadinessQuery = Prisma.sql`
  WITH required_privileges(relation, privilege) AS (
    SELECT name, 'SELECT' FROM unnest(ARRAY[
      'accounts', 'cash_events', 'catalog_revision', 'categories', 'children',
      'customers', 'drawers', 'expenses', 'gift_cards', 'journal_lines',
      'journals', 'liabilities', 'loyalty_entries', 'media_assets', 'media_references',
      'order_lines', 'orders', 'owner_refresh_tokens', 'owner_sessions', 'owners',
      'parked_sales', 'payments', 'product_colors', 'product_variants', 'products',
      'promos', 'purchase_lines', 'purchases', 'return_lines', 'returns', 'settings',
      'shops', 'stock_movements', 'supplier_payments', 'suppliers'
    ]) AS name
    UNION ALL
    SELECT name, 'INSERT' FROM unnest(ARRAY[
      'cash_events', 'categories', 'children', 'customers', 'drawers', 'expenses',
      'gift_cards', 'journal_lines', 'journals', 'liabilities', 'loyalty_entries',
      'media_assets', 'order_lines', 'orders', 'owner_refresh_tokens', 'owner_sessions',
      'parked_sales', 'payments', 'product_colors', 'product_variants', 'products',
      'promos', 'purchase_lines', 'purchases', 'return_lines', 'returns', 'settings',
      'shops', 'stock_movements', 'supplier_payments', 'suppliers'
    ]) AS name
    UNION ALL
    SELECT name, 'UPDATE' FROM unnest(ARRAY[
      'catalog_revision', 'categories', 'customers', 'drawers', 'gift_cards',
      'liabilities', 'media_assets', 'order_lines', 'orders', 'owner_refresh_tokens',
      'owner_sessions', 'product_colors', 'product_variants', 'products', 'promos',
      'purchases', 'settings', 'suppliers'
    ]) AS name
    UNION ALL
    SELECT name, 'DELETE' FROM unnest(ARRAY[
      'categories', 'children', 'media_assets', 'owner_sessions', 'parked_sales',
      'product_colors', 'settings'
    ]) AS name
  )
  SELECT revision FROM public.catalog_revision
  WHERE id = 1
    AND NOT EXISTS (
      SELECT FROM required_privileges
      WHERE pg_catalog.has_table_privilege(
        pg_catalog.to_regclass('public.' || relation), privilege
      ) IS DISTINCT FROM TRUE
    )
    AND pg_catalog.has_sequence_privilege(pg_catalog.to_regclass('public.orders_number_seq'), 'USAGE')
    AND pg_catalog.has_sequence_privilege(pg_catalog.to_regclass('public.purchases_number_seq'), 'USAGE')`;

export async function checkDatabase() {
  const rows = await db.$queryRaw<{ revision: bigint }[]>(databaseReadinessQuery);
  if (rows.length !== 1) throw new Error("Database schema or runtime grants unavailable.");
}

// Do not instantiate a pool just to close it during startup failure or an idle shutdown.
export async function closeDatabase() {
  await globalDb.bngPrisma?.$disconnect();
  delete globalDb.bngPrisma;
}
