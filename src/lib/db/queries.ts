import { and, count, desc, eq, gte, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { outbox, runs, stepRuns, workflows } from "@/db/schema";
import { newId } from "@/lib/ids";
import type { EngineStore, EngineWorkflow, RunPatch, StepLog, StepRunPatch, StepRunRecord } from "@/lib/engine/types";
import type { ErrorInfo } from "@/lib/engine/errors";
import type { WorkflowBody, WorkflowDefinition } from "@/lib/validation/workflow";

/* ------------------------------ workflows ------------------------------ */
export type WorkflowRow = typeof workflows.$inferSelect;
export type RunRow = typeof runs.$inferSelect;
export type StepRunRow = typeof stepRuns.$inferSelect;
export type OutboxRow = typeof outbox.$inferSelect;

export type RunSummary = Omit<RunRow, "workflowSnapshot" | "input" | "output">;

export function rowToDefinition(row: WorkflowRow): WorkflowDefinition {
  const body = row.definition as WorkflowBody;
  return { name: row.name, description: row.description, icon: row.icon, inputs: body.inputs, steps: body.steps, output: body.output };
}

function splitDefinition(def: WorkflowDefinition) {
  return {
    name: def.name,
    description: def.description,
    icon: def.icon,
    definition: { inputs: def.inputs, steps: def.steps, output: def.output } satisfies WorkflowBody,
  };
}

export async function getWorkflow(id: string, tenantId: string): Promise<WorkflowRow | null> {
  const [row] = await db.select().from(workflows).where(and(eq(workflows.id, id), eq(workflows.tenantId, tenantId))).limit(1);
  return row ?? null;
}

export async function createWorkflow(def: WorkflowDefinition, tenantId: string, id?: string): Promise<WorkflowRow> {
  const [row] = await db
    .insert(workflows)
    .values({ id: id ?? newId("wf"), tenantId, ...splitDefinition(def) })
    .returning();
  return row;
}

export async function updateWorkflow(id: string, def: WorkflowDefinition, tenantId: string): Promise<WorkflowRow | null> {
  const existing = await getWorkflow(id, tenantId);
  if (!existing) return null;
  const next = splitDefinition(def);
  const changed = JSON.stringify(existing.definition) !== JSON.stringify(next.definition);
  const [row] = await db
    .update(workflows)
    .set({ ...next, version: changed ? existing.version + 1 : existing.version, updatedAt: new Date() })
    .where(and(eq(workflows.id, id), eq(workflows.tenantId, tenantId)))
    .returning();
  return row;
}

export async function deleteWorkflow(id: string, tenantId: string): Promise<boolean> {
  const res = await db.delete(workflows).where(and(eq(workflows.id, id), eq(workflows.tenantId, tenantId))).returning({ id: workflows.id });
  return res.length > 0;
}

const runSummaryColumns = {
  id: runs.id,
  workflowId: runs.workflowId,
  workflowName: runs.workflowName,
  workflowVersion: runs.workflowVersion,
  status: runs.status,
  error: runs.error,
  trigger: runs.trigger,
  rerunOfRunId: runs.rerunOfRunId,
  createdAt: runs.createdAt,
  startedAt: runs.startedAt,
  finishedAt: runs.finishedAt,
  durationMs: runs.durationMs,
};

export interface WorkflowListItem extends WorkflowRow {
  stepCount: number;
  lastRun: { id: string; status: string; createdAt: Date } | null;
  runCount: number;
}

export async function listWorkflows(tenantId: string): Promise<WorkflowListItem[]> {
  const [rows, counts, latestRuns] = await Promise.all([
    db.select().from(workflows).where(eq(workflows.tenantId, tenantId)).orderBy(workflows.createdAt),
    db.select({ workflowId: runs.workflowId, runCount: count() }).from(runs).where(eq(runs.tenantId, tenantId)).groupBy(runs.workflowId),
    db
      .selectDistinctOn([runs.workflowId], { id: runs.id, workflowId: runs.workflowId, status: runs.status, createdAt: runs.createdAt })
      .from(runs)
      .where(eq(runs.tenantId, tenantId))
      .orderBy(runs.workflowId, desc(runs.createdAt)),
  ]);
  const countByWorkflow = new Map(counts.map((row) => [row.workflowId, Number(row.runCount)]));
  const lastRunByWorkflow = new Map(latestRuns.map((row) => [row.workflowId, row]));
  return rows.map((row) => {
    const latest = lastRunByWorkflow.get(row.id);
    return {
      ...row,
      stepCount: ((row.definition as WorkflowBody).steps ?? []).length,
      lastRun: latest ? { id: latest.id, status: latest.status, createdAt: latest.createdAt } : null,
      runCount: countByWorkflow.get(row.id) ?? 0,
    };
  });
}

/* -------------------------------- runs --------------------------------- */
export interface RunFilters {
  status?: string;
  workflowId?: string;
  q?: string;
  from?: Date;
  to?: Date;
  page?: number;
  pageSize?: number;
}

export async function listRuns(f: RunFilters, tenantId: string) {
  const conds: SQL[] = [eq(runs.tenantId, tenantId)];
  if (f.status) {
    const list = f.status.split(",").filter(Boolean);
    if (list.length) conds.push(inArray(runs.status, list));
  }
  if (f.workflowId) conds.push(eq(runs.workflowId, f.workflowId));
  if (f.q) conds.push(or(ilike(runs.id, `%${f.q}%`), ilike(runs.workflowName, `%${f.q}%`))!);
  if (f.from) conds.push(gte(runs.createdAt, f.from));
  if (f.to) conds.push(lte(runs.createdAt, f.to));
  const where = conds.length ? and(...conds) : undefined;
  const requestedSize = Number.isFinite(f.pageSize) ? Math.trunc(f.pageSize!) : 15;
  const pageSize = Math.min(100, Math.max(1, requestedSize));
  const requestedPage = Number.isFinite(f.page) ? Math.max(1, Math.trunc(f.page!)) : 1;
  const [{ total }] = await db.select({ total: count() }).from(runs).where(where);
  const totalCount = Number(total);
  const page = Math.min(requestedPage, Math.max(1, Math.ceil(totalCount / pageSize)));
  const rows = await db
    .select(runSummaryColumns)
    .from(runs)
    .where(where)
    .orderBy(desc(runs.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return { runs: rows as RunSummary[], total: totalCount, page, pageSize };
}

export async function getRun(id: string, tenantId: string): Promise<RunRow | null> {
  const [row] = await db.select().from(runs).where(and(eq(runs.id, id), eq(runs.tenantId, tenantId))).limit(1);
  return row ?? null;
}

export async function getStepRuns(runId: string, tenantId: string): Promise<StepRunRecord[]> {
  const rows = await db.select().from(stepRuns).where(and(eq(stepRuns.runId, runId), eq(stepRuns.tenantId, tenantId))).orderBy(stepRuns.position);
  return rows.map(toStepRecord);
}

function toStepRecord(r: StepRunRow): StepRunRecord {
  return {
    id: r.id,
    runId: r.runId,
    stepId: r.stepId,
    name: r.name,
    type: r.type,
    position: r.position,
    status: r.status as StepRunRecord["status"],
    attempt: r.attempt,
    maxAttempts: r.maxAttempts,
    input: r.input,
    output: r.output,
    error: (r.error as ErrorInfo | null) ?? null,
    startedAt: r.startedAt,
    finishedAt: r.finishedAt,
    durationMs: r.durationMs,
    logs: (r.logs as StepLog[]) ?? [],
    reused: r.reused,
  };
}

export async function insertRunWithSteps(p: {
  id: string;
  tenantId: string;
  workflowId: string;
  workflow: EngineWorkflow;
  workflowVersion: number;
  input: Record<string, unknown>;
  trigger: string;
  rerunOfRunId?: string | null;
}) {
  await db.transaction(async (tx) => {
    await tx.insert(runs).values({
      id: p.id,
      tenantId: p.tenantId,
      workflowId: p.workflowId,
      workflowName: p.workflow.name,
      workflowVersion: p.workflowVersion,
      workflowSnapshot: p.workflow,
      status: "queued",
      input: p.input,
      trigger: p.trigger,
      rerunOfRunId: p.rerunOfRunId ?? null,
    });
    await tx.insert(stepRuns).values(
      p.workflow.steps.map((s, i) => ({
        id: newId("sr"),
        tenantId: p.tenantId,
        runId: p.id,
        stepId: s.id,
        name: s.name,
        type: s.type,
        position: i,
        status: "pending",
        maxAttempts: s.retry?.maxAttempts ?? 1,
      })),
    );
  });
}

/** Postgres-backed EngineStore: every engine state change is persisted immediately. */
export function createDbStore(tenantId: string): EngineStore {
  return {
    async updateRun(runId: string, patch: RunPatch) {
      await db.update(runs).set(patch).where(and(eq(runs.id, runId), eq(runs.tenantId, tenantId)));
    },
    async updateStepRun(runId: string, stepId: string, patch: StepRunPatch) {
      await db
        .update(stepRuns)
        .set(patch)
        .where(and(eq(stepRuns.runId, runId), eq(stepRuns.tenantId, tenantId), eq(stepRuns.stepId, stepId)));
    },
  };
}

export async function markRunCancelled(runId: string, tenantId: string) {
  await db
    .update(runs)
    .set({ status: "cancelled", error: "Run was cancelled", finishedAt: new Date() })
    .where(and(eq(runs.id, runId), eq(runs.tenantId, tenantId), inArray(runs.status, ["queued", "running"])));
  await db.update(stepRuns).set({ status: "skipped" }).where(and(eq(stepRuns.runId, runId), eq(stepRuns.tenantId, tenantId), inArray(stepRuns.status, ["pending"])));
  await db
    .update(stepRuns)
    .set({ status: "failed", error: { message: "Run was cancelled", code: "CANCELLED" }, finishedAt: new Date() })
    .where(and(eq(stepRuns.runId, runId), eq(stepRuns.tenantId, tenantId), inArray(stepRuns.status, ["running", "retrying"])));
}

/** On boot: anything still "running"/"queued" belonged to a dead process. */
export async function recoverStuckRuns(): Promise<number> {
  const stuck = await db.select({ id: runs.id, createdAt: runs.createdAt, startedAt: runs.startedAt }).from(runs).where(inArray(runs.status, ["running", "queued"]));
  if (!stuck.length) return 0;
  const ids = stuck.map((s) => s.id);
  const now = new Date();
  await db
    .update(runs)
    .set({ status: "failed", error: "Server restarted during execution", finishedAt: now, durationMs: sql`GREATEST(0, (extract(epoch from ${now.toISOString()}::timestamptz - coalesce(started_at, created_at)) * 1000)::int)` })
    .where(inArray(runs.id, ids));
  await db
    .update(stepRuns)
    .set({ status: "failed", error: { message: "Server restarted during execution", code: "SERVER_RESTART" }, finishedAt: now })
    .where(and(inArray(stepRuns.runId, ids), inArray(stepRuns.status, ["running", "retrying"])));
  await db.update(stepRuns).set({ status: "skipped" }).where(and(inArray(stepRuns.runId, ids), eq(stepRuns.status, "pending")));
  return ids.length;
}

/* ------------------------------- outbox -------------------------------- */
export async function addOutbox(m: { tenantId: string; runId: string; to: string; subject: string; body: string }) {
  const id = newId("msg");
  await db.insert(outbox).values({ id, tenantId: m.tenantId, runId: m.runId, toAddress: m.to, subject: m.subject, body: m.body });
  return { id };
}

export async function listOutbox(tenantId: string, requestedPage = 1, requestedSize = 30) {
  const pageSize = Math.min(100, Math.max(1, Number.isFinite(requestedSize) ? Math.trunc(requestedSize) : 30));
  const [{ total }] = await db.select({ total: count() }).from(outbox).where(eq(outbox.tenantId, tenantId));
  const totalCount = Number(total);
  const page = Math.min(Math.max(1, Number.isFinite(requestedPage) ? Math.trunc(requestedPage) : 1), Math.max(1, Math.ceil(totalCount / pageSize)));
  const rows = await db
    .select({
      id: outbox.id,
      runId: outbox.runId,
      to: outbox.toAddress,
      subject: outbox.subject,
      body: outbox.body,
      createdAt: outbox.createdAt,
      workflowName: runs.workflowName,
    })
    .from(outbox)
    .leftJoin(runs, and(eq(runs.id, outbox.runId), eq(runs.tenantId, tenantId)))
    .where(eq(outbox.tenantId, tenantId))
    .orderBy(desc(outbox.createdAt))
    .limit(pageSize)
    .offset((page - 1) * pageSize);
  return { messages: rows, total: totalCount, page, pageSize };
}

/* ------------------------------ dashboard ------------------------------ */
export async function getDashboardStats(tenantId: string) {
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const rows = await db.select(runSummaryColumns).from(runs).where(and(eq(runs.tenantId, tenantId), gte(runs.createdAt, since))).orderBy(desc(runs.createdAt));
  const finished = rows.filter((r) => ["success", "failed", "partial", "cancelled"].includes(r.status));
  const ok = finished.filter((r) => r.status === "success").length;
  const durations = finished.map((r) => r.durationMs).filter((d): d is number => typeof d === "number");
  const days: { date: string; label: string; success: number; partial: number; failed: number; other: number }[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    days.push({ date: d.toISOString().slice(0, 10), label: d.toLocaleDateString("en-US", { weekday: "short" }), success: 0, partial: 0, failed: 0, other: 0 });
  }
  const distribution: Record<string, number> = {};
  for (const r of rows) {
    distribution[r.status] = (distribution[r.status] ?? 0) + 1;
    const d = new Date(r.createdAt);
    d.setHours(0, 0, 0, 0);
    const bucket = days.find((x) => x.date === d.toISOString().slice(0, 10));
    if (!bucket) continue;
    if (r.status === "success" || r.status === "partial" || r.status === "failed") bucket[r.status]++;
    else bucket.other++;
  }
  return {
    total: rows.length,
    successRate: finished.length ? Math.round((ok / finished.length) * 100) : null,
    avgDurationMs: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
    needsAttention: rows.filter((r) => r.status === "failed").length,
    days,
    distribution,
    recent: rows.slice(0, 8) as RunSummary[],
  };
}

export async function countAll(tenantId: string) {
  const [w] = await db.select({ c: count() }).from(workflows).where(eq(workflows.tenantId, tenantId));
  const [r] = await db.select({ c: count() }).from(runs).where(eq(runs.tenantId, tenantId));
  return { workflows: Number(w.c), runs: Number(r.c) };
}
