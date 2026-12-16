import "dotenv/config";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required to run the migration");
const client = new pg.Client({ connectionString });
const MIGRATION_LOCK_ID = "202612150001";
let locked = false;
async function main() {
  try {
  await client.connect();
  await client.query("SELECT pg_advisory_lock($1::bigint)", [MIGRATION_LOCK_ID]);
  locked = true;
  const sql = await readFile(resolve(process.cwd(), "drizzle/0001_auth_tenants.sql"), "utf8");
  await client.query(sql);
  console.log("Applied migration 0001_auth_tenants.sql");
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  throw new Error("Database migration 0001_auth_tenants.sql failed; application startup must not continue", { cause: error });
} finally {
  if (locked) await client.query("SELECT pg_advisory_unlock($1::bigint)", [MIGRATION_LOCK_ID]).catch(() => undefined);
  await client.end().catch(() => undefined);
}
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
