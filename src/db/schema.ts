import { foreignKey, index, integer, jsonb, pgTable, text, timestamp, boolean, uniqueIndex, primaryKey } from "drizzle-orm/pg-core";

export const tenants = pgTable("tenants", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
});

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  passwordHash: text("password_hash").notNull(),
  disabledAt: timestamp("disabled_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (t) => [uniqueIndex("users_email_idx").on(t.email)]);

export const memberships = pgTable("memberships", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tenantId: text("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  role: text("role").$type<"admin" | "user">().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.userId, t.tenantId] }), index("memberships_tenant_idx").on(t.tenantId)]);

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  tokenHash: text("token_hash").notNull(),
  csrfTokenHash: text("csrf_token_hash").notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tenantId: text("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (t) => [
  uniqueIndex("sessions_token_hash_idx").on(t.tokenHash),
  index("sessions_expires_idx").on(t.expiresAt),
  index("sessions_user_tenant_idx").on(t.userId, t.tenantId),
  foreignKey({ columns: [t.userId, t.tenantId], foreignColumns: [memberships.userId, memberships.tenantId], name: "sessions_membership_fk" }).onDelete("cascade"),
]);

export const workflows = pgTable("workflows", {
  tenantId: text("tenant_id").notNull().default("tenant_default").references(() => tenants.id),
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  icon: text("icon").notNull().default("workflow"),
  version: integer("version").notNull().default(1),
  /** { inputs, steps, output } */
  definition: jsonb("definition").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, (t) => [index("workflows_tenant_created_idx").on(t.tenantId, t.createdAt)]);

export const runs = pgTable(
  "runs",
  {
    tenantId: text("tenant_id").notNull().default("tenant_default").references(() => tenants.id),
    id: text("id").primaryKey(),
    workflowId: text("workflow_id").notNull(),
    workflowName: text("workflow_name").notNull(),
    workflowVersion: integer("workflow_version").notNull(),
    workflowSnapshot: jsonb("workflow_snapshot").notNull(),
    status: text("status").notNull().default("queued"),
    input: jsonb("input").notNull().default({}),
    output: jsonb("output"),
    error: text("error"),
    trigger: text("trigger").notNull().default("manual"),
    rerunOfRunId: text("rerun_of_run_id"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }),
    finishedAt: timestamp("finished_at", { withTimezone: true, mode: "date" }),
    durationMs: integer("duration_ms"),
  },
  (t) => [
    index("runs_workflow_idx").on(t.workflowId),
    index("runs_status_idx").on(t.status),
    index("runs_created_idx").on(t.createdAt),
    index("runs_tenant_created_idx").on(t.tenantId, t.createdAt),
    index("runs_tenant_workflow_idx").on(t.tenantId, t.workflowId),
    uniqueIndex("runs_tenant_id_id_idx").on(t.tenantId, t.id),
  ],
);

export const stepRuns = pgTable(
  "step_runs",
  {
    tenantId: text("tenant_id").notNull().default("tenant_default").references(() => tenants.id),
    id: text("id").primaryKey(),
    runId: text("run_id").notNull(),
    stepId: text("step_id").notNull(),
    name: text("name").notNull(),
    type: text("type").notNull(),
    position: integer("position").notNull(),
    status: text("status").notNull().default("pending"),
    attempt: integer("attempt").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(1),
    input: jsonb("input"),
    output: jsonb("output"),
    error: jsonb("error"),
    startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }),
    finishedAt: timestamp("finished_at", { withTimezone: true, mode: "date" }),
    durationMs: integer("duration_ms"),
    logs: jsonb("logs").notNull().default([]),
    reused: boolean("reused").notNull().default(false),
  },
  (t) => [
    index("step_runs_run_idx").on(t.runId),
    index("step_runs_tenant_run_idx").on(t.tenantId, t.runId),
    foreignKey({ columns: [t.tenantId, t.runId], foreignColumns: [runs.tenantId, runs.id], name: "step_runs_run_tenant_fk" }).onDelete("cascade"),
  ],
);

export const outbox = pgTable(
  "outbox",
  {
    tenantId: text("tenant_id").notNull().default("tenant_default").references(() => tenants.id),
    id: text("id").primaryKey(),
    runId: text("run_id").notNull(),
    toAddress: text("to_address").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  },
  (t) => [
    index("outbox_run_idx").on(t.runId),
    index("outbox_tenant_created_idx").on(t.tenantId, t.createdAt),
    foreignKey({ columns: [t.tenantId, t.runId], foreignColumns: [runs.tenantId, runs.id], name: "outbox_run_tenant_fk" }).onDelete("cascade"),
  ],
);
