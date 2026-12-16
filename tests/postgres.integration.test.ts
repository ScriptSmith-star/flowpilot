import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { db, pool } from "@/db";
import { eq } from "drizzle-orm";
import { memberships, outbox, runs, sessions, stepRuns, tenants, users, workflows } from "@/db/schema";
import { hashPassword, createSession, sessionCookieName } from "@/lib/auth";
import { addOutbox, createWorkflow, getDashboardStats, getRun, insertRunWithSteps } from "@/lib/db/queries";
import { GET as listWorkflows } from "@/app/api/workflows/route";
import { GET as getWorkflowRoute, PUT as putWorkflowRoute, DELETE as deleteWorkflowRoute } from "@/app/api/workflows/[id]/route";
import { POST as startWorkflowRoute } from "@/app/api/workflows/[id]/run/route";
import { GET as listRuns } from "@/app/api/runs/route";
import { GET as getRunRoute } from "@/app/api/runs/[id]/route";
import { POST as cancelRunRoute } from "@/app/api/runs/[id]/cancel/route";
import { POST as rerunRunRoute } from "@/app/api/runs/[id]/rerun/route";
import { POST as resumeRunRoute } from "@/app/api/runs/[id]/resume/route";
import { GET as listOutbox } from "@/app/api/outbox/route";
import { GET as directDemoRoute } from "@/app/api/demo/[name]/route";
import { POST as switchTenantRoute } from "@/app/api/auth/switch-tenant/route";
import { POST as addMemberRoute, DELETE as removeMemberRoute } from "@/app/api/tenant/members/route";
import type { EngineWorkflow } from "@/lib/engine/types";

const origin = "http://integration.flowpilot.test";
type Principal = { userId: string; tenantId: string; role: "admin" | "user"; token: string; csrfToken: string };
let tenantA: string;
let tenantB: string;
let workflowA: string;
let workflowB: string;
let runA: string;
let runB: string;
let adminA: Principal;
let adminB: Principal;
let userOnlyA: Principal;
let removableA: Principal;
let testUserIds: string[];

function makeRequest(path: string, principal?: Principal, method = "GET", body?: unknown): Request {
  const headers = new Headers();
  if (principal) headers.set("cookie", `${sessionCookieName()}=${principal.token}; flowpilot_csrf=${principal.csrfToken}`);
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    headers.set("origin", origin);
    if (principal) headers.set("x-csrf-token", principal.csrfToken);
  }
  if (body !== undefined) headers.set("content-type", "application/json");
  return new Request(`${origin}${path}`, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}

function workflowDef(label: string) {
  return {
    name: label,
    description: "Integration fixture",
    icon: "workflow",
    inputs: [],
    steps: [{ id: "log", name: "Write log", type: "log" as const, config: { message: label }, onError: "stop" as const }],
    output: {},
  };
}

async function principal(userId: string, tenantId: string, role: "admin" | "user"): Promise<Principal> {
  const { token, csrfToken } = await createSession(userId, tenantId);
  return { userId, tenantId, role, token, csrfToken };
}

beforeAll(async () => {
  const suffix = randomUUID().replaceAll("-", "");
  tenantA = `it_tenant_a_${suffix}`;
  tenantB = `it_tenant_b_${suffix}`;
  workflowA = `it_wf_a_${suffix}`;
  workflowB = `it_wf_b_${suffix}`;
  runA = `it_run_a_${suffix}`;
  runB = `it_run_b_${suffix}`;
  const userAId = `it_user_a_${suffix}`;
  const userBId = `it_user_b_${suffix}`;
  const userOnlyId = `it_user_role_${suffix}`;
  const removableId = `it_user_remove_${suffix}`;
  testUserIds = [userAId, userBId, userOnlyId, removableId];

  await db.insert(tenants).values([
    { id: tenantA, name: "Workspace A" },
    { id: tenantB, name: "Workspace B" },
  ]);
  const passwordHash = await hashPassword("integration-password-24-characters");
  await db.insert(users).values([
    { id: userAId, email: `${userAId}@example.test`, passwordHash },
    { id: userBId, email: `${userBId}@example.test`, passwordHash },
    { id: userOnlyId, email: `${userOnlyId}@example.test`, passwordHash },
    { id: removableId, email: `${removableId}@example.test`, passwordHash },
  ]);
  await db.insert(memberships).values([
    { userId: userAId, tenantId: tenantA, role: "admin" },
    { userId: userBId, tenantId: tenantB, role: "admin" },
    { userId: userOnlyId, tenantId: tenantA, role: "user" },
    { userId: removableId, tenantId: tenantA, role: "user" },
  ]);
  adminA = await principal(userAId, tenantA, "admin");
  adminB = await principal(userBId, tenantB, "admin");
  userOnlyA = await principal(userOnlyId, tenantA, "user");
  removableA = await principal(removableId, tenantA, "user");

  const defA = workflowDef("Only Workspace A");
  const defB = workflowDef("Only Workspace B");
  const rowA = await createWorkflow(defA, tenantA, workflowA);
  const rowB = await createWorkflow(defB, tenantB, workflowB);
  const engineA = { ...defA } as EngineWorkflow;
  const engineB = { ...defB } as EngineWorkflow;
  await insertRunWithSteps({ id: runA, tenantId: tenantA, workflowId: rowA.id, workflow: engineA, workflowVersion: 1, input: {}, trigger: "manual" });
  await insertRunWithSteps({ id: runB, tenantId: tenantB, workflowId: rowB.id, workflow: engineB, workflowVersion: 1, input: {}, trigger: "manual" });
  await db.update(runs).set({ status: "success", output: { owner: "A" }, finishedAt: new Date(), durationMs: 10 }).where(eq(runs.id, runA));
  await db.update(runs).set({ status: "success", output: { owner: "B" }, finishedAt: new Date(), durationMs: 20 }).where(eq(runs.id, runB));
  await addOutbox({ tenantId: tenantA, runId: runA, to: "a@example.test", subject: "A secret", body: "Only A" });
  await addOutbox({ tenantId: tenantB, runId: runB, to: "b@example.test", subject: "B secret", body: "Only B" });
});

afterAll(async () => {
  if (tenantA && tenantB) {
    await db.delete(outbox).where(eq(outbox.tenantId, tenantA));
    await db.delete(outbox).where(eq(outbox.tenantId, tenantB));
    await db.delete(stepRuns).where(eq(stepRuns.tenantId, tenantA));
    await db.delete(stepRuns).where(eq(stepRuns.tenantId, tenantB));
    await db.delete(runs).where(eq(runs.tenantId, tenantA));
    await db.delete(runs).where(eq(runs.tenantId, tenantB));
    await db.delete(workflows).where(eq(workflows.tenantId, tenantA));
    await db.delete(workflows).where(eq(workflows.tenantId, tenantB));
    await db.delete(sessions).where(eq(sessions.userId, testUserIds[0]));
    for (const userId of testUserIds.slice(1)) await db.delete(sessions).where(eq(sessions.userId, userId));
    for (const userId of testUserIds) await db.delete(users).where(eq(users.id, userId));
    await db.delete(tenants).where(eq(tenants.id, tenantA));
    await db.delete(tenants).where(eq(tenants.id, tenantB));
  }
  await pool.end();
});

describe("PostgreSQL tenant isolation through real route handlers", () => {
  it("lists only the active tenant's workflows and hides foreign workflow IDs", async () => {
    const response = await listWorkflows(makeRequest("/api/workflows", adminA));
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.workflows.map((wf: { id: string }) => wf.id)).toEqual([workflowA]);

    const foreign = await getWorkflowRoute(makeRequest(`/api/workflows/${workflowB}`, adminA), { params: Promise.resolve({ id: workflowB }) });
    expect(foreign.status).toBe(404);
    expect((await foreign.json()).error.code).toBe("WORKFLOW_NOT_FOUND");
  });

  it("prevents cross-tenant workflow update, deletion, and execution without revealing existence", async () => {
    const ctx = { params: Promise.resolve({ id: workflowB }) };
    const update = await putWorkflowRoute(makeRequest(`/api/workflows/${workflowB}`, adminA, "PUT", workflowDef("tampered")), ctx);
    const remove = await deleteWorkflowRoute(makeRequest(`/api/workflows/${workflowB}`, adminA, "DELETE"), ctx);
    const execute = await startWorkflowRoute(makeRequest(`/api/workflows/${workflowB}/run`, adminA, "POST", { input: {} }), { params: Promise.resolve({ id: workflowB }) });
    expect([update.status, remove.status, execute.status]).toEqual([404, 404, 404]);
    expect(await getRun(runB, tenantA)).toBeNull();
  });

  it("enforces admin roles before allowing workflow mutations", async () => {
    const response = await listWorkflows(makeRequest("/api/workflows", userOnlyA, "GET"));
    expect(response.status).toBe(200);
    const create = await (await import("@/app/api/workflows/route")).POST(makeRequest("/api/workflows", userOnlyA, "POST", workflowDef("forbidden")));
    expect(create.status).toBe(403);
    const update = await putWorkflowRoute(makeRequest(`/api/workflows/${workflowA}`, userOnlyA, "PUT", workflowDef("forbidden")), { params: Promise.resolve({ id: workflowA }) });
    expect(update.status).toBe(403);
  });

  it("scopes run lists, run details, and step records to tenant ownership", async () => {
    const list = await listRuns(makeRequest("/api/runs", adminA));
    expect(list.status).toBe(200);
    const runsPayload = await list.json();
    expect(runsPayload.runs.map((run: { id: string }) => run.id)).toEqual([runA]);

    const detail = await getRunRoute(makeRequest(`/api/runs/${runA}`, adminA), { params: Promise.resolve({ id: runA }) });
    expect(detail.status).toBe(200);
    const detailPayload = await detail.json();
    expect(detailPayload.run.id).toBe(runA);
    expect(detailPayload.stepRuns).toHaveLength(1);
    expect(detailPayload.stepRuns[0].runId).toBe(runA);

    const foreign = await getRunRoute(makeRequest(`/api/runs/${runB}`, adminA), { params: Promise.resolve({ id: runB }) });
    expect(foreign.status).toBe(404);
    expect((await foreign.json()).error.code).toBe("RUN_NOT_FOUND");
  });

  it("rejects cross-tenant run actions and enforces tenant-consistent child-row foreign keys", async () => {
    const path = `/api/runs/${runB}`;
    const ctx = { params: Promise.resolve({ id: runB }) };
    const cancel = await cancelRunRoute(makeRequest(`${path}/cancel`, adminA, "POST", {}), ctx);
    const rerun = await rerunRunRoute(makeRequest(`${path}/rerun`, adminA, "POST", {}), ctx);
    const resume = await resumeRunRoute(makeRequest(`${path}/resume`, adminA, "POST", {}), ctx);
    expect([cancel.status, rerun.status, resume.status]).toEqual([404, 404, 404]);

    await expect(db.insert(stepRuns).values({
      id: `it_cross_step_${randomUUID()}`, tenantId: tenantA, runId: runB,
      stepId: "cross", name: "Cross-tenant", type: "log", position: 0,
    })).rejects.toThrow();
    await expect(db.insert(outbox).values({
      id: `it_cross_outbox_${randomUUID()}`, tenantId: tenantA, runId: runB,
      toAddress: "cross@example.test", subject: "cross", body: "must not persist",
    })).rejects.toThrow();
  });

  it("keeps dashboard aggregates and outbox results tenant-scoped", async () => {
    expect((await getDashboardStats(tenantA)).total).toBe(1);
    expect((await getDashboardStats(tenantB)).total).toBe(1);
    const response = await listOutbox(makeRequest("/api/outbox", adminA));
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.messages.map((message: { body: string }) => message.body)).toEqual(["Only A"]);
  });

  it("rejects workspace switching without membership and enforces CSRF tokens", async () => {
    const switchResponse = await switchTenantRoute(makeRequest("/api/auth/switch-tenant", adminA, "POST", { tenantId: tenantB }));
    expect(switchResponse.status).toBe(403);
    expect((await switchResponse.json()).error.code).toBe("TENANT_ACCESS_DENIED");

    const noCsrf = new Request(`${origin}/api/auth/switch-tenant`, {
      method: "POST",
      headers: { origin, cookie: `${sessionCookieName()}=${adminA.token}; flowpilot_csrf=wrong`, "x-csrf-token": "wrong", "content-type": "application/json" },
      body: JSON.stringify({ tenantId: tenantA }),
    });
    const blocked = await switchTenantRoute(noCsrf);
    expect(blocked.status).toBe(403);
    expect((await blocked.json()).error.code).toBe("CSRF_BLOCKED");
  });

  it("protects direct demo routes and isolates stateful demo keys by tenant", async () => {
    const unauthorized = await directDemoRoute(makeRequest("/api/demo/echo"));
    expect(unauthorized.status).toBe(401);
    const key = `isolated-${randomUUID()}`;
    const path = `/api/demo/flaky?key=${key}&failTimes=1`;
    const firstA = await directDemoRoute(makeRequest(path, adminA));
    const firstB = await directDemoRoute(makeRequest(path, adminB));
    const secondA = await directDemoRoute(makeRequest(path, adminA));
    expect([firstA.status, firstB.status, secondA.status]).toEqual([503, 503, 200]);
  });

  it("revokes a removed member's sessions and does not allow deleting the last admin", async () => {
    const lastAdmin = await removeMemberRoute(makeRequest(`/api/tenant/members?userId=${adminA.userId}`, adminA, "DELETE"));
    expect(lastAdmin.status).toBe(409);

    const removed = await removeMemberRoute(makeRequest(`/api/tenant/members?userId=${removableA.userId}`, adminA, "DELETE"));
    expect(removed.status).toBe(200);
    const oldSession = await listWorkflows(makeRequest("/api/workflows", removableA));
    expect(oldSession.status).toBe(401);
  });

  it("assigns an existing account only after an explicit admin membership request", async () => {
    const response = await addMemberRoute(makeRequest("/api/tenant/members", adminA, "POST", {
      email: `${adminB.userId}@example.test`, role: "user",
    }));
    expect(response.status).toBe(201);
    const payload = await response.json();
    expect(payload.member.existingAccount).toBe(true);
    expect(payload.member.userId).toBe(adminB.userId);
  });
});
