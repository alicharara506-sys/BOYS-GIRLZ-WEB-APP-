import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { supabaseDatabaseConfig } from "../../../scripts/supabase-connection.mjs";
const globalDb = globalThis as typeof globalThis & {
  bngSupabasePrisma?: PrismaClient;
};
function client() {
  return (globalDb.bngSupabasePrisma ||= new PrismaClient({
    adapter: new PrismaPg({
      ...supabaseDatabaseConfig(),
      // Supabase's shared session pool is small; keep this app's pool bounded
      // so a full dashboard read can't exhaust the project's connections.
      max: 5,
      min: 1,
      idleTimeoutMillis: 60_000,
      connectionTimeoutMillis: 10_000,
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

// Do not instantiate a pool just to close it during startup failure or an idle shutdown.
export async function closeDatabase() {
  await globalDb.bngSupabasePrisma?.$disconnect();
}
