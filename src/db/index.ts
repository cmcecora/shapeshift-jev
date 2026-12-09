import { drizzle } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import * as schema from "./schema";

const databaseUrl =
  process.env.DATABASE_URL ?? process.env.DATABASE_URL_UNPOOLED;

export function buildPgPoolConfig(connectionString: string): PoolConfig {
  // pg-connection-string emits a deprecation warning whenever the URL
  // contains sslmode=prefer/require/verify-ca, because pg v9 will change
  // their meaning. Strip sslmode from the URL and set ssl explicitly so
  // the behavior is stable across pg versions and the warning goes away.
  const url = new URL(connectionString);
  url.searchParams.delete("sslmode");
  return {
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true },
  };
}

// Defer the missing-URL error to the first query so that the app boots and
// static/public routes work even without DATABASE_URL configured. Routes
// that actually hit the DB catch the error and return 404 via notFound().
const missingUrlError = databaseUrl
  ? null
  : new Error("DATABASE_URL or DATABASE_URL_UNPOOLED must be set");

const pool = databaseUrl ? new Pool(buildPgPoolConfig(databaseUrl)) : null;

export const db: ReturnType<typeof drizzle<typeof schema>> = pool
  ? drizzle(pool, { schema })
  : (new Proxy({} as ReturnType<typeof drizzle<typeof schema>>, {
      get() {
        throw missingUrlError;
      },
    }) as ReturnType<typeof drizzle<typeof schema>>);
