import { inArray } from "drizzle-orm";
import { BOOTSTRAP_TENANT } from "@/lib/auth";
import { db } from "@/db";
import { outbox, runs, stepRuns, workflows } from "@/db/schema";
import { countAll } from "@/lib/db/queries";
import type { EngineWorkflow, StepLog } from "@/lib/engine/types";
import { SEED_WORKFLOWS, currencyReport, leadProcessing, resilientDemo, type SeedWorkflow } from "./workflows";

interface Msg {
  to: string;
  subject: string;
  body: string;
}
interface Hist {
  id: string;
  wf: SeedWorkflow;
  ageHours: number;
  status: "success" | "partial" | "failed";
  input: Record<string, unknown>;
  outputs: Record<string, unknown>;
  output?: unknown;
  failAt?: string;
  error?: string;
  errorCode?: string;
  stopAfter?: string;
  attempts?: Record<string, number>;
  messages?: Record<string, Msg>;
  trigger?: "manual" | "rerun" | "resume";
  rerunOf?: string;
  reusedUntil?: string;
}

const BASE_MS: Record<string, number> = { http_request: 420, transform: 6, condition: 3, delay: 500, notify: 18, log: 2 };
const tenantWorkflowId = (tenantId: string, id: string) => tenantId === BOOTSTRAP_TENANT ? id : `${tenantId}_${id}`;
const tenantRunId = (tenantId: string, id: string) => tenantId === BOOTSTRAP_TENANT ? id : `run_seed_${tenantId}_${id.replace(/^run_seed_/, "")}`;

async function insertHistory(h: Hist, tenantId: string) {
  const runId = tenantRunId(tenantId, h.id);
  const workflowId = tenantWorkflowId(tenantId, h.wf.id);
  const def = h.wf.definition;
  const snapshot: EngineWorkflow = { name: def.name, description: def.description, icon: def.icon, inputs: def.inputs, steps: def.steps, output: def.output };
  const start = Date.now() - h.ageHours * 3600_000;
  let t = start;
  let halted = false;
  let reusing = !!h.reusedUntil;
  const stepRows: (typeof stepRuns.$inferInsert)[] = [];
  const outboxRows: (typeof outbox.$inferInsert)[] = [];

  def.steps.forEach((s, i) => {
    const base = { id: `sr_${runId}_${s.id}`.slice(0, 40), tenantId, runId, stepId: s.id, name: s.name, type: s.type, position: i, maxAttempts: s.retry?.maxAttempts ?? 1 };
    if (halted) {
      stepRows.push({ ...base, status: "skipped" });
      return;
    }
    const dur = (BASE_MS[s.type] ?? 10) + ((i * 47 + h.ageHours * 13) % 160);
    const begin = new Date(t);
    const logs: StepLog[] = [];
    const at = (ms: number) => new Date(t + ms).toISOString();
    if (s.id === h.failAt) {
      const maxA = s.retry?.maxAttempts ?? 1;
      const attempts = h.attempts?.[s.id] ?? maxA;
      for (let a = 1; a <= attempts; a++) {
        if (maxA > 1) logs.push({ ts: at(a * 50), level: "info", message: `Attempt ${a}/${maxA} started`, attempt: a });
        logs.push({ ts: at(a * 60), level: "error", message: `Attempt ${a}/${maxA} failed: ${h.error}`, attempt: a });
        if (a < attempts) logs.push({ ts: at(a * 70), level: "warn", message: `Retrying in ${400 * a}ms (${s.retry?.backoff ?? "fixed"} backoff)`, attempt: a });
      }
      const total = dur + (attempts - 1) * 700;
      t += total;
      const tolerated = s.onError !== "stop";
      if (!tolerated) halted = true;
      if (s.onError === "fallback") logs.push({ ts: at(0), level: "warn", message: "onError=fallback: using fallbackOutput as the step output" });
      stepRows.push({
        ...base,
        status: "failed",
        attempt: attempts,
        input: s.config,
        output: s.onError === "fallback" ? (s.fallbackOutput ?? null) : null,
        error: { message: h.error ?? "Step failed", code: h.errorCode ?? "STEP_ERROR" },
        startedAt: begin,
        finishedAt: new Date(t),
        durationMs: total,
        logs,
      });
      return;
    }
    const attempts = h.attempts?.[s.id] ?? 1;
    for (let a = 1; a < attempts; a++) {
      logs.push({ ts: at(a * 40), level: "error", message: `Attempt ${a}/${s.retry?.maxAttempts} failed: HTTP 503 Service Unavailable — Simulated outage`, attempt: a });
      logs.push({ ts: at(a * 50), level: "warn", message: `Retrying in ${600 * 2 ** (a - 1)}ms (exponential backoff)`, attempt: a });
    }
    logs.push({ ts: at(dur), level: "info", message: s.type === "notify" ? "Message queued in Outbox" : `${s.type} completed`, attempt: attempts });
    const total = dur + (attempts > 1 ? 1800 : 0);
    t += total;
    const msg = h.messages?.[s.id];
    const output = h.outputs[s.id] ?? {};
    if (msg) {
      const id = `msg_${runId}_${s.id}`.slice(0, 40);
      outboxRows.push({ id, tenantId, runId, toAddress: msg.to, subject: msg.subject, body: msg.body, createdAt: new Date(t) });
      (output as Record<string, unknown>).messageId = id;
    }
    stepRows.push({
      ...base,
      status: "success",
      attempt: attempts,
      input: s.config,
      output,
      startedAt: begin,
      finishedAt: new Date(t),
      durationMs: total,
      logs,
      reused: reusing,
    });
    if (reusing && s.id === h.reusedUntil) reusing = false;
    if (s.id === h.stopAfter) halted = true;
  });

  await db
    .insert(runs)
    .values({
      id: runId,
      tenantId,
      workflowId,
      workflowName: def.name,
      workflowVersion: 1,
      workflowSnapshot: snapshot,
      status: h.status,
      input: h.input,
      output: h.status === "failed" ? null : (h.output ?? null),
      error: h.status === "failed" ? `Step "${def.steps.find((s) => s.id === h.failAt)?.name}" (${h.failAt}) failed: ${h.error}` : h.status === "partial" ? "One or more steps failed but were tolerated (onError: continue/fallback)" : null,
      trigger: h.trigger ?? "manual",
      rerunOfRunId: h.rerunOf ?? null,
      createdAt: new Date(start),
      startedAt: new Date(start),
      finishedAt: new Date(t),
      durationMs: t - start,
    })
    .onConflictDoNothing();
  await db.insert(stepRuns).values(stepRows).onConflictDoNothing();
  if (outboxRows.length) await db.insert(outbox).values(outboxRows).onConflictDoNothing();
}

const RATES: Record<string, Record<string, number>> = {
  USD: { EUR: 0.92, GBP: 0.79, JPY: 151.4, IRR: 42050 },
  EUR: { USD: 1.09, GBP: 0.86, JPY: 164.7, IRR: 45800 },
};

function currency(id: string, ageHours: number, base: string, failed = false, alert?: number): Hist {
  const rates = RATES[base] ?? RATES.USD;
  const picked = Object.fromEntries(Object.entries(rates).filter(([k]) => ["EUR", "GBP", "JPY", "IRR"].includes(k)));
  const table = Object.entries(picked).map(([c, r]) => ({ currency: c, rate: r }));
  const hit = alert !== undefined && Object.values(picked).some((v) => v >= alert);
  return {
    id,
    wf: currencyReport,
    ageHours,
    status: failed ? "failed" : "success",
    input: { baseCurrency: base, targets: "EUR,GBP,JPY,IRR", minRateAlert: alert ?? null },
    failAt: failed ? "fetchRates" : undefined,
    error: "Network error: ENOTFOUND",
    errorCode: "NETWORK_ERROR",
    outputs: {
      fetchRates: { status: 200, headers: { "content-type": "application/json" }, data: { result: "success", base_code: base, time_last_update_utc: "Mon, 05 Jan 2026 00:02:31 +0000", rates: { ...rates, [base]: 1 } } },
      pickTargets: { base, updatedAt: "Mon, 05 Jan 2026 00:02:31 +0000", rates: picked, missing: [] },
      checkThreshold: { result: alert === undefined ? true : hit },
      logDone: { message: "Report sent for 4 currencies" },
    },
    output: { base, updatedAt: "Mon, 05 Jan 2026 00:02:31 +0000", table, missing: [], alertTriggered: hit },
    messages: {
      sendReport: {
        to: "finance-team@flowpilot.demo",
        subject: `Daily ${base} rates — Mon, 05 Jan 2026 00:02:31 +0000`,
        body: `Base currency: ${base}\n\n${Object.entries(picked).map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${hit ? `ALERT: at least one rate reached ${alert}` : "No alert threshold reached."}`,
      },
    },
    attempts: failed ? { fetchRates: 3 } : undefined,
  };
}

const HISTORY: Hist[] = [
  currency("run_seed_cur_1", 150, "USD"),
  currency("run_seed_cur_2", 102, "EUR", false, 100),
  currency("run_seed_cur_3", 54, "USD", true),
  currency("run_seed_cur_4", 6, "USD", false, 40000),
  {
    id: "run_seed_lead_1",
    wf: leadProcessing,
    ageHours: 128,
    status: "success",
    input: { fullName: "Grace Hopper", email: "grace@navy-software.com", company: "Navy Software", budget: 15000 },
    outputs: {
      validateLead: { fullName: "Grace Hopper", email: "grace@navy-software.com", company: "Navy Software", budget: 15000, emailType: "business", score: 100, tier: "hot" },
      isQualified: { result: true },
      enrichProfile: { status: 200, headers: {}, data: { results: [{ name: { first: "Grace", last: "Hopper" }, location: { city: "Portland", country: "United States" } }] } },
      createCrmRecord: { status: 200, headers: { "content-type": "application/json" }, data: { source: "flowpilot", lead: { fullName: "Grace Hopper", score: 100 } } },
    },
    output: { qualified: true, score: 100, lead: { fullName: "Grace Hopper", score: 100, tier: "hot" }, crmRecordCreated: true, profileSource: "randomuser.me" },
    messages: {
      notifySales: { to: "sales@flowpilot.demo", subject: "New hot lead: Grace Hopper (100/100)", body: "Company: Navy Software\nEmail: grace@navy-software.com (business)\nBudget: $15000/month\nLocation: Portland, United States" },
      welcomeEmail: { to: "grace@navy-software.com", subject: "Welcome aboard, Grace!", body: "Hi Grace Hopper,\n\nThanks for your interest. A member of our team will reach out within one business day.\n\n— The FlowPilot team" },
    },
  },
  {
    id: "run_seed_lead_2",
    wf: leadProcessing,
    ageHours: 76,
    status: "partial",
    input: { fullName: "Linus T", email: "linus@kernel-labs.org", company: "Kernel Labs", budget: 4000 },
    failAt: "enrichProfile",
    error: "HTTP 503 Service Unavailable from GET https://randomuser.me/api/?inc=name,location,picture&noinfo",
    errorCode: "HTTP_503",
    outputs: {
      validateLead: { fullName: "Linus T", email: "linus@kernel-labs.org", company: "Kernel Labs", budget: 4000, emailType: "business", score: 80, tier: "warm" },
      isQualified: { result: true },
      createCrmRecord: { status: 200, headers: { "content-type": "application/json" }, data: { source: "flowpilot", lead: { fullName: "Linus T", score: 80 } } },
    },
    output: { qualified: true, score: 80, lead: { fullName: "Linus T", score: 80, tier: "warm" }, crmRecordCreated: true, profileSource: "fallback profile" },
    messages: {
      notifySales: { to: "sales@flowpilot.demo", subject: "New warm lead: Linus T (80/100)", body: "Company: Kernel Labs\nEmail: linus@kernel-labs.org (business)\nBudget: $4000/month\nLocation: Unknown, Unknown" },
      welcomeEmail: { to: "linus@kernel-labs.org", subject: "Welcome aboard, Linus!", body: "Hi Linus T,\n\nThanks for your interest. A member of our team will reach out within one business day.\n\n— The FlowPilot team" },
    },
  },
  {
    id: "run_seed_lead_3",
    wf: leadProcessing,
    ageHours: 30,
    status: "success",
    input: { fullName: "Tom Browser", email: "tom.browser@gmail.com", company: null, budget: null },
    stopAfter: "isQualified",
    outputs: {
      validateLead: { fullName: "Tom Browser", email: "tom.browser@gmail.com", company: "Independent", budget: 0, emailType: "personal", score: 0, tier: "cold" },
      isQualified: { result: false },
    },
    output: { qualified: false, score: 0, lead: { fullName: "Tom Browser", score: 0, tier: "cold" }, crmRecordCreated: false, profileSource: "not executed" },
  },
  {
    id: "run_seed_res_1",
    wf: resilientDemo,
    ageHours: 98,
    status: "success",
    input: { scenario: "recovers-after-retries" },
    attempts: { unstableCall: 3 },
    outputs: {
      warmup: { waitedMs: 500 },
      unstableCall: { status: 200, headers: { "content-type": "application/json" }, data: { ok: true, attempt: 3, message: "Recovered after 2 failed call(s)" } },
      optionalCall: { status: 200, headers: {}, data: { ok: true, waitedMs: 100 } },
      criticalCall: { status: 200, headers: {}, data: { ok: true, waitedMs: 100 } },
    },
    output: { scenario: "recovers-after-retries", flakyServiceAnsweredOnAttempt: 3, optionalCall: "success", criticalCall: "success" },
    messages: { finalNotify: { to: "ops@flowpilot.demo", subject: "Resilient API Demo finished (recovers-after-retries)", body: "The flaky service answered on attempt 3.\nOptional call status: success\nCritical call status: success" } },
  },
  {
    id: "run_seed_res_2",
    wf: resilientDemo,
    ageHours: 52,
    status: "partial",
    input: { scenario: "continue-on-error" },
    attempts: { unstableCall: 3 },
    failAt: "optionalCall",
    error: 'HTTP 500 from GET internal:/api/demo/always-fail — {"error":{"code":"DEMO_ALWAYS_FAIL","message":"This endpoint always fails with HTTP 500"}}',
    errorCode: "HTTP_500",
    outputs: {
      warmup: { waitedMs: 500 },
      unstableCall: { status: 200, headers: {}, data: { ok: true, attempt: 3, message: "Recovered after 2 failed call(s)" } },
      criticalCall: { status: 200, headers: {}, data: { ok: true, waitedMs: 100 } },
    },
    output: { scenario: "continue-on-error", flakyServiceAnsweredOnAttempt: 3, optionalCall: "failed", criticalCall: "success" },
    messages: { finalNotify: { to: "ops@flowpilot.demo", subject: "Resilient API Demo finished (continue-on-error)", body: "The flaky service answered on attempt 3.\nOptional call status: failed\nCritical call status: success" } },
  },
  {
    id: "run_seed_res_3",
    wf: resilientDemo,
    ageHours: 20,
    status: "failed",
    input: { scenario: "fails-hard" },
    attempts: { unstableCall: 3 },
    failAt: "criticalCall",
    error: 'HTTP 500 from GET internal:/api/demo/always-fail — {"error":{"code":"DEMO_ALWAYS_FAIL","message":"This endpoint always fails with HTTP 500"}}',
    errorCode: "HTTP_500",
    outputs: {
      warmup: { waitedMs: 500 },
      unstableCall: { status: 200, headers: {}, data: { ok: true, attempt: 3, message: "Recovered after 2 failed call(s)" } },
      optionalCall: { status: 200, headers: {}, data: { ok: true, waitedMs: 100 } },
    },
  },
];

/** Idempotent: upserts the demo workflows and (once) inserts the historical runs. */
export async function seedDatabase(tenantId = BOOTSTRAP_TENANT): Promise<{ workflows: number; runs: number }> {
  for (const w of SEED_WORKFLOWS) {
    const d = w.definition;
    const definition = { inputs: d.inputs, steps: d.steps, output: d.output };
    const id = tenantWorkflowId(tenantId, w.id);
    await db
      .insert(workflows)
      .values({ id, tenantId, name: d.name, description: d.description, icon: d.icon, definition })
      .onConflictDoUpdate({ target: workflows.id, set: { tenantId, name: d.name, description: d.description, icon: d.icon, definition, updatedAt: new Date() } });
  }
  const seedRunIds = HISTORY.map((h) => tenantRunId(tenantId, h.id));
  const existing = await db.select({ id: runs.id }).from(runs).where(inArray(runs.id, seedRunIds));
  const have = new Set(existing.map((e) => e.id));
  let inserted = 0;
  for (const h of HISTORY) {
    if (have.has(tenantRunId(tenantId, h.id))) continue;
    await insertHistory(h, tenantId);
    inserted++;
  }
  return { workflows: SEED_WORKFLOWS.length, runs: inserted };
}

export async function seedIfEmpty(tenantId = BOOTSTRAP_TENANT): Promise<boolean> {
  const c = await countAll(tenantId);
  if (c.workflows > 0 || c.runs > 0) return false;
  await seedDatabase(tenantId);
  return true;
}
