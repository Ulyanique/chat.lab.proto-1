import path from "node:path";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { PGlite } from "@electric-sql/pglite";
import { Pool, type QueryResultRow } from "pg";

const databaseUrl = process.env.DATABASE_URL;
export const isDemoMode = !databaseUrl;
const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
  __arenaPglite?: PGlite;
  __arenaPgliteReady?: Promise<void>;
};

let pgPool: Pool | null = null;
let pglite: PGlite | null = null;
let embeddedReady: Promise<void> | null = null;

if (databaseUrl) {
  pgPool =
    globalForDb.__arenaNextJsPostgresqlPool ??
    new Pool({ connectionString: databaseUrl });
  if (process.env.NODE_ENV !== "production") {
    globalForDb.__arenaNextJsPostgresqlPool = pgPool;
  }
} else {
  // The embedded fallback is a disposable preview/demo store. Production and
  // personal persistent installs should provide DATABASE_URL.
  pglite = globalForDb.__arenaPglite ?? new PGlite();
  if (process.env.NODE_ENV !== "production") globalForDb.__arenaPglite = pglite;
}

/** Use a file-backed embedded PostgreSQL for local preview; configured PostgreSQL takes precedence. */
export const db = pgPool ? drizzlePg(pgPool) : drizzlePglite(pglite!);

/** Raw query compatibility for the two existing maintenance paths. */
export const pool = {
  async query<T extends QueryResultRow = QueryResultRow>(text: string, values?: unknown[]) {
    if (pgPool) return pgPool.query<T>(text, values);
    const result = await pglite!.query<T>(text, values);
    return { ...result, rows: result.rows };
  },
};

/** Ensure the embedded store has the schema before any API accesses it. */
export function ensureDatabaseReady(): Promise<void> {
  if (pgPool) return Promise.resolve();
  if (!embeddedReady) {
    embeddedReady = (async () => {
      await migratePglite(db as ReturnType<typeof drizzlePglite>, {
        migrationsFolder: path.resolve(process.cwd(), "drizzle"),
      });
    })().catch((error) => {
      embeddedReady = null;
      throw error;
    });
  }
  return embeddedReady;
}
