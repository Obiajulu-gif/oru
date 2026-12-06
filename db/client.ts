import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

/** Shared type satisfied by both the Neon db and the PGlite test db. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

let _db: Db | undefined;

/** Lazy: DATABASE_URL is only required on first use, not at import. */
export function getDb(): Db {
  if (!_db) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
    _db = drizzle(neon(process.env.DATABASE_URL), { schema }) as unknown as Db;
  }
  return _db;
}

export const db: Db = new Proxy({} as Db, {
  get: (_t, prop, recv) => Reflect.get(getDb(), prop, recv),
});
