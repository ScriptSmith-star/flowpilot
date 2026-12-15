import { ApiError } from "@/lib/api";
import { addOutbox, dbStore, getRun, getStepRuns, insertRunWithSteps, markRunCancelled } from "@/lib/db/queries";
import { newId } from "@/lib/ids";
import { validateInput } from "@/lib/validation/input";
import { executeRun } from "./runner";
import { planResume } from "./resume";
import type { EngineWorkflow, ReusedStep, RunTrigger } from "./types";

const g = globalThis as typeof globalThis & { __flowpilotActive?: Map<string, AbortController> };
const active = (g.__flowpilotActive ??= new Map<string, AbortController>());

export interface StartRunParams {
  workflow: EngineWorkflow;
  workflowId: string;
  workflowVersion: number;
  /** Raw (unvalidated) input from a form/API caller. */
  input?: Record<string, unknown>;
  /** Already validated input (rerun/resume with the stored input). */
  validatedInput?: Record<string, unknown>;
  trigger: RunTrigger;
  rerunOfRunId?: string;
  reuse?: Map<string, ReusedStep>;
}

/** Persists a queued run, schedules execution in-process and returns the run id immediately. */
export async function startRun(p: StartRunParams): Promise<string> {
  let values: Record<string, unknown>;
  if (p.validatedInput) values = p.validatedInput;
  else {
    const v = validateInput(p.workflow.inputs, p.input);
    if (!v.ok) throw new ApiError(400, "INVALID_INPUT", "Run input is invalid", v.errors);
    values = v.values;
  }
  const runId = newId("run");
  await insertRunWithSteps({
    id: runId,
    workflowId: p.workflowId,
    workflow: p.workflow,
    workflowVersion: p.workflowVersion,
    input: values,
    trigger: p.trigger,
    rerunOfRunId: p.rerunOfRunId,
  });
  const controller = new AbortController();
  active.set(runId, controller);
  setImmediate(() => {
    executeRun({
      store: dbStore,
      runId,
      workflow: p.workflow,
      input: values,
      reuse: p.reuse,
      signal: controller.signal,
      services: { addOutbox },
    })
      .catch((e) => console.error(`[engine] run ${runId} crashed`, e))
      .finally(() => active.delete(runId));
  });
  return runId;
}

async function loadOriginal(runId: string) {
  const run = await getRun(runId);
  if (!run) throw new ApiError(404, "RUN_NOT_FOUND", `Run ${runId} not found`);
  return run;
}

export async function rerunRun(runId: string, inputOverride?: Record<string, unknown>) {
  const run = await loadOriginal(runId);
  const workflow = run.workflowSnapshot as EngineWorkflow;
  return startRun({
    workflow,
    workflowId: run.workflowId,
    workflowVersion: run.workflowVersion,
    ...(inputOverride ? { input: inputOverride } : { validatedInput: run.input as Record<string, unknown> }),
    trigger: "rerun",
    rerunOfRunId: run.id,
  });
}

export async function resumeRun(runId: string, inputOverride?: Record<string, unknown>) {
  const run = await loadOriginal(runId);
  if (run.status !== "failed" && run.status !== "partial") {
    throw new ApiError(409, "NOT_RESUMABLE", `Only failed or partial runs can be resumed (this run is ${run.status})`);
  }
  const plan = planResume(await getStepRuns(runId));
  if (!plan) throw new ApiError(409, "NOT_RESUMABLE", "This run has no failed step to resume from");
  return startRun({
    workflow: run.workflowSnapshot as EngineWorkflow,
    workflowId: run.workflowId,
    workflowVersion: run.workflowVersion,
    ...(inputOverride ? { input: inputOverride } : { validatedInput: run.input as Record<string, unknown> }),
    trigger: "resume",
    rerunOfRunId: run.id,
    reuse: plan.reuse,
  });
}

export async function cancelRun(runId: string) {
  const run = await loadOriginal(runId);
  if (!["queued", "running"].includes(run.status)) {
    throw new ApiError(409, "NOT_CANCELLABLE", `Run is already ${run.status}`);
  }
  const controller = active.get(runId);
  if (controller) controller.abort();
  else await markRunCancelled(runId);
}
