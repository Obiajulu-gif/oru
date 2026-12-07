import { mkdirSync } from "node:fs";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import * as schema from "./schema";

/** Shared type satisfied by both the Neon db and the PGlite test db. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

// Cached on globalThis so dev HMR / route bundles never open the PGlite dir twice.
const g = globalThis as unknown as { __oruDb?: Db; __oruReady?: Promise<void> };

const localMode = () => !process.env.DATABASE_URL && process.env.ORU_LOCAL_DB === "1";

/** Lazy: DATABASE_URL is only required on first use, not at import. */
export function getDb(): Db {
  if (!g.__oruDb) {
    if (process.env.DATABASE_URL) {
      g.__oruDb = drizzle(neon(process.env.DATABASE_URL), { schema }) as unknown as Db;
    } else if (localMode()) {
      // Dev only: file-backed PGlite. Call ensureDb() once (instrumentation / seed) to apply migrations.
      mkdirSync("./.data", { recursive: true });
      const local = drizzlePglite(new PGlite("./.data/pglite"), { schema });
      g.__oruDb = local as unknown as Db;
      g.__oruReady = migratePglite(local, { migrationsFolder: "./db/migrations" });
    } else throw new Error("DATABASE_URL is not set");
  }
  return g.__oruDb;
}

/** Resolves once the local PGlite db (if used) is migrated. No-op for Neon. */
export async function ensureDb(): Promise<Db> {
  const d = getDb();
  await g.__oruReady;
  return d;
}

export const db: Db = new Proxy({} as Db, {
  get: (_t, prop, recv) => Reflect.get(getDb(), prop, recv),
});
