import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

// The production build only needs a Pool instance to analyze server modules; it never connects.
// Keep the runtime requirement strict while allowing `npm run build` without production secrets.
const databaseUrl = process.env.DATABASE_URL ?? (process.env.NEXT_PHASE === "phase-production-build" ? "postgresql://postgres:postgres@127.0.0.1:5432/flowpilot_build" : undefined);

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required");
}

const globalForDb = globalThis as typeof globalThis & {
  __arenaNextJsPostgresqlPool?: Pool;
};

export const pool =
  globalForDb.__arenaNextJsPostgresqlPool ??
  new Pool({
    connectionString: databaseUrl,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__arenaNextJsPostgresqlPool = pool;
}

export const db = drizzle(pool);
