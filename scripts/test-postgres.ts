import "dotenv/config";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import pg from "pg";

const adminUrl = process.env.POSTGRES_TEST_ADMIN_URL;
if (!adminUrl || process.env.ALLOW_DESTRUCTIVE_TEST_DATABASES !== "1") {
  throw new Error("Set POSTGRES_TEST_ADMIN_URL to a disposable local PostgreSQL server and ALLOW_DESTRUCTIVE_TEST_DATABASES=1");
}
const parsedAdminUrl = new URL(adminUrl);
if (!["localhost", "127.0.0.1", "::1"].includes(parsedAdminUrl.hostname) || parsedAdminUrl.pathname !== "/postgres") {
  throw new Error("PostgreSQL integration tests only accept localhost and the postgres maintenance database");
}

const suffix = `${process.pid}_${randomBytes(4).toString("hex")}`;
const cleanDbName = `flowpilot_clean_${suffix}`;
const upgradeDbName = `flowpilot_upgrade_${suffix}`;
const admin = new pg.Client({ connectionString: adminUrl });
let adminConnected = false;
const quoteIdentifier = (value: string) => `"${value.replaceAll('"', '""')}"`;
const databaseUrl = (name: string) => {
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  return url.toString();
};

async function runMigration(url: string) {
  execFileSync("npm", ["run", "db:migrate"], { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
}

async function assertMigrationData(url: string) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const preserved = await client.query(`
      SELECT w.name AS workflow_name, w.definition, w.tenant_id AS workflow_tenant,
             r.input, r.output, r.duration_ms, r.tenant_id AS run_tenant,
             s.output AS step_output, s.tenant_id AS step_tenant,
             o.body AS outbox_body, o.tenant_id AS outbox_tenant
      FROM workflows w
      JOIN runs r ON r.workflow_id = w.id
      JOIN step_runs s ON s.run_id = r.id
      JOIN outbox o ON o.run_id = r.id
      WHERE w.id = 'legacy-wf' AND r.id = 'legacy-run' AND s.id = 'legacy-step' AND o.id = 'legacy-message'
    `);
    if (preserved.rowCount !== 1) throw new Error("Legacy workflow/run/step/outbox records were not preserved by migration");
    const row = preserved.rows[0];
    if (row.workflow_name !== "Legacy workflow" || row.input.from !== "old-db" || row.output.ok !== true || row.duration_ms !== 123 || row.step_output.logged !== true || row.outbox_body !== "preserve me") {
      throw new Error("Migration changed existing workflow/run/step/outbox business data");
    }
    if ([row.workflow_tenant, row.run_tenant, row.step_tenant, row.outbox_tenant].some((tenantId) => tenantId !== "tenant_default")) {
      throw new Error("Pre-existing records were not assigned to tenant_default");
    }
    const constraints = await client.query(`
      SELECT conname FROM pg_constraint
      WHERE convalidated AND conname IN (
        'memberships_user_fk', 'memberships_tenant_fk', 'memberships_role_check',
        'sessions_user_fk', 'sessions_tenant_fk', 'sessions_membership_fk', 'workflows_tenant_fk',
        'runs_tenant_fk', 'step_runs_tenant_fk', 'outbox_tenant_fk',
        'step_runs_run_tenant_fk', 'outbox_run_tenant_fk'
      )
    `);
    if (constraints.rowCount !== 12) throw new Error(`Expected 12 validated integrity constraints, got ${constraints.rowCount}`);
  } finally {
    await client.end();
  }
}

async function assertCleanDatabase(url: string) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    const result = await client.query(`
      SELECT to_regclass('public.tenants') AS tenants,
             to_regclass('public.users') AS users,
             to_regclass('public.memberships') AS memberships,
             to_regclass('public.sessions') AS sessions,
             to_regclass('public.workflows') AS workflows,
             to_regclass('public.runs') AS runs,
             to_regclass('public.step_runs') AS step_runs,
             to_regclass('public.outbox') AS outbox
    `);
    if (Object.values(result.rows[0]).some((table) => table === null)) throw new Error("Clean install migration did not create every required table");
    const tenant = await client.query("SELECT id FROM tenants WHERE id = 'tenant_default'");
    if (tenant.rowCount !== 1) throw new Error("Clean install migration did not provision tenant_default");
  } finally {
    await client.end();
  }
}

async function dropDatabase(name: string) {
  await admin.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()", [name]).catch(() => undefined);
  await admin.query(`DROP DATABASE IF EXISTS ${quoteIdentifier(name)}`).catch(() => undefined);
}

async function main() {
  try {
  await admin.connect();
  adminConnected = true;
  await admin.query(`CREATE DATABASE ${quoteIdentifier(cleanDbName)}`);
  await admin.query(`CREATE DATABASE ${quoteIdentifier(upgradeDbName)}`);

  const oldSchema = await readFile(resolve(process.cwd(), "tests/fixtures/legacy-schema.sql"), "utf8");
  const upgradeClient = new pg.Client({ connectionString: databaseUrl(upgradeDbName) });
  await upgradeClient.connect();
  await upgradeClient.query(oldSchema);
  await upgradeClient.end();

  await runMigration(databaseUrl(cleanDbName));
  await runMigration(databaseUrl(cleanDbName));
  await runMigration(databaseUrl(upgradeDbName));
  await runMigration(databaseUrl(upgradeDbName));
  await assertCleanDatabase(databaseUrl(cleanDbName));
  await assertMigrationData(databaseUrl(upgradeDbName));
  console.log("Clean install and legacy upgrade migrations passed; legacy records were preserved.");

  execFileSync("npm", ["run", "test:postgres:routes"], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: databaseUrl(upgradeDbName), AUTH_COOKIE_SECURE: "false" },
  });
} finally {
  if (adminConnected) {
    await dropDatabase(cleanDbName);
    await dropDatabase(upgradeDbName);
  }
  await admin.end().catch(() => undefined);
}
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
