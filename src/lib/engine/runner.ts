import { CancelledError, StepError, toErrorInfo, type ErrorInfo } from "./errors";
import { getStepDefinition, type StepExecContext } from "./registry";
import { abortableSleep, runWithRetry } from "./retry";
import "./steps";
import { evaluateExpression, resolveDeep, resolveTemplate } from "./template";
import type { EngineServices, EngineStore, EngineWorkflow, ReusedStep, RunContext, RunStatus, StepLog } from "./types";

export const DEFAULT_TIMEOUT_MS = 15_000;

export interface ExecuteRunParams {
  store: EngineStore;
  runId: string;
  workflow: EngineWorkflow;
  input: Record<string, unknown>;
  services: EngineServices;
  signal?: AbortSignal;
  /** Outputs of steps that must NOT be executed again (resume). Keyed by step id. */
  reuse?: Map<string, ReusedStep>;
  startedAt?: Date;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => Date;
}

type Halt = null | "stop" | "skip_remaining" | "cancelled";

/** Executes a workflow sequentially, persisting progress through the store after every state change. */
export async function executeRun(p: ExecuteRunParams): Promise<RunStatus> {
  const { store, runId, workflow, services } = p;
  const now = p.now ?? (() => new Date());
  const sleep = p.sleep ?? abortableSleep;
  const signal = p.signal ?? new AbortController().signal;
  const startedAt = p.startedAt ?? now();
  const ctx: RunContext = { input: p.input, steps: {}, run: { id: runId, startedAt: startedAt.toISOString() } };

  try {
    await store.updateRun(runId, { status: "running", startedAt });

    let halt: Halt = null;
    let anyFailed = false;
    let runError: string | null = null;

    for (const step of workflow.steps) {
      // 1) steps reused from a previous run (resume)
      const reused = p.reuse?.get(step.id);
      if (reused) {
        await store.updateStepRun(runId, step.id, { ...reused, reused: true });
        ctx.steps[step.id] = { output: reused.output ?? undefined, status: reused.status };
        if (reused.status === "failed") anyFailed = true;
        continue;
      }

      // 2) cancelled between steps
      if (!halt && signal.aborted) halt = "cancelled";

      // 3) already halted → skipped
      if (halt) {
        await store.updateStepRun(runId, step.id, { status: "skipped", finishedAt: now() });
        ctx.steps[step.id] = { output: undefined, status: "skipped" };
        continue;
      }

      // 4) execute
      const def = getStepDefinition(step.type);
      const maxAttempts = step.retry?.maxAttempts ?? 1;
      const stepStart = now();
      const logs: StepLog[] = [];
      let currentAttempt = 1;
      const log = (message: string, level: StepLog["level"] = "info") =>
        logs.push({ ts: now().toISOString(), level, message, attempt: currentAttempt });

      await store.updateStepRun(runId, step.id, {
        status: "running",
        attempt: 1,
        maxAttempts,
        input: step.config,
        output: null,
        error: null,
        startedAt: stepStart,
        finishedAt: null,
        durationMs: null,
        logs: [],
      });

      const sctx: StepExecContext = {
        runCtx: ctx,
        signal,
        step: { id: step.id, name: step.name },
        attempt: 1,
        services,
        log,
        resolve: (v) => resolveDeep(v, ctx, signal),
        evaluate: (e) => evaluateExpression(e, ctx, signal),
      };

      let failure: Error | null = null;
      let success: { output: unknown; control?: "skip_remaining" } | null = null;
      let attempts = 0;

      if (!def) {
        failure = new StepError(`Unknown step type "${step.type}"`, "UNKNOWN_STEP_TYPE", false);
      } else {
        let resolved: unknown;
        try {
          const parsed = def.configSchema.safeParse(step.config);
          if (!parsed.success) {
            throw new StepError(`Invalid config: ${parsed.error.issues.map((i) => `${i.path.join(".") || "config"}: ${i.message}`).join("; ")}`, "INVALID_CONFIG", false);
          }
          resolved = def.resolveConfig ? await def.resolveConfig(sctx, parsed.data) : await resolveDeep(parsed.data, ctx, signal);
          await store.updateStepRun(runId, step.id, { input: resolved });
          const final = def.configSchema.safeParse(resolved);
          if (!final.success) {
            throw new StepError(`Invalid resolved config: ${final.error.issues.map((i) => `${i.path.join(".") || "config"}: ${i.message}`).join("; ")}`, "INVALID_CONFIG", false);
          }
          const outcome = await runWithRetry({
            maxAttempts,
            backoffMs: step.retry?.backoffMs ?? 0,
            backoff: step.retry?.backoff ?? "fixed",
            timeoutMs: step.timeoutMs ?? DEFAULT_TIMEOUT_MS,
            signal,
            sleep,
            isRetryable: (err) => !(err instanceof StepError) || err.retryable,
            fn: (attempt, attemptSignal) => {
              currentAttempt = attempt;
              return def.execute({
                ...sctx,
                attempt,
                signal: attemptSignal,
                resolve: (value) => resolveDeep(value, ctx, attemptSignal),
                evaluate: (expression) => evaluateExpression(expression, ctx, attemptSignal),
              }, final.data);
            },
            onAttemptStart: async (attempt) => {
              currentAttempt = attempt;
              if (maxAttempts > 1) log(`Attempt ${attempt}/${maxAttempts} started`);
              await store.updateStepRun(runId, step.id, { status: "running", attempt, logs: [...logs] });
            },
            onAttemptFailed: async ({ attempt, error, willRetry, delayMs }) => {
              log(`Attempt ${attempt}/${maxAttempts} failed: ${error.message}`, "error");
              if (willRetry) {
                log(`Retrying in ${delayMs}ms (${step.retry?.backoff ?? "fixed"} backoff)`, "warn");
                await store.updateStepRun(runId, step.id, { status: "retrying", attempt, error: toErrorInfo(error), logs: [...logs] });
              }
            },
          });
          attempts = outcome.attempts;
          if (outcome.ok) success = outcome.value;
          else failure = outcome.error;
        } catch (e) {
          failure = e instanceof Error ? e : new Error(String(e));
          attempts = Math.max(attempts, 1);
          log(`Step failed before execution: ${failure.message}`, "error");
        }
      }

      const finishedAt = now();
      const durationMs = finishedAt.getTime() - stepStart.getTime();

      if (success) {
        const res = success as { output: unknown; control?: "skip_remaining" };
        ctx.steps[step.id] = { output: res.output, status: "success" };
        await store.updateStepRun(runId, step.id, {
          status: "success",
          attempt: attempts,
          output: res.output,
          error: null,
          finishedAt,
          durationMs,
          logs: [...logs],
        });
        if (res.control === "skip_remaining") halt = "skip_remaining";
        continue;
      }

      const err = failure ?? new Error("Unknown failure");
      const info: ErrorInfo = toErrorInfo(err);
      const cancelled = err instanceof CancelledError;
      let output: unknown = null;
      if (!cancelled && step.onError === "fallback") {
        output = step.fallbackOutput ?? null;
        log(`onError=fallback: using fallbackOutput as the step output`, "warn");
      } else if (!cancelled && step.onError === "continue") {
        log(`onError=continue: run continues without this step's output`, "warn");
      }
      await store.updateStepRun(runId, step.id, {
        status: "failed",
        attempt: Math.max(attempts, 1),
        output,
        error: info,
        finishedAt,
        durationMs,
        logs: [...logs],
      });
      if (cancelled) {
        halt = "cancelled";
        ctx.steps[step.id] = { output: undefined, status: "failed" };
      } else if (step.onError === "stop") {
        halt = "stop";
        runError = `Step "${step.name}" (${step.id}) failed: ${info.message}`;
        ctx.steps[step.id] = { output: undefined, status: "failed" };
      } else {
        anyFailed = true;
        ctx.steps[step.id] = { output: step.onError === "fallback" ? output : undefined, status: "failed" };
      }
    }

    // ---- finalize ----
    let status: RunStatus;
    let output: unknown = null;
    if (halt === "cancelled") {
      status = "cancelled";
      runError = "Run was cancelled";
    } else if (halt === "stop") {
      status = "failed";
    } else {
      status = anyFailed ? "partial" : "success";
      try {
        const out: Record<string, unknown> = {};
        for (const [key, tpl] of Object.entries(workflow.output ?? {})) out[key] = await resolveTemplate(tpl, ctx, signal);
        output = out;
      } catch (e) {
        status = "failed";
        runError = `Output mapping failed: ${toErrorInfo(e).message}`;
      }
      if (status === "partial") runError = "One or more steps failed but were tolerated (onError: continue/fallback)";
    }
    const finishedAt = now();
    await store.updateRun(runId, { status, output, error: runError, finishedAt, durationMs: finishedAt.getTime() - startedAt.getTime() });
    return status;
  } catch (e) {
    const finishedAt = now();
    await store
      .updateRun(runId, { status: "failed", error: `Engine error: ${toErrorInfo(e).message}`, finishedAt, durationMs: finishedAt.getTime() - startedAt.getTime() })
      .catch(() => undefined);
    return "failed";
  }
}
