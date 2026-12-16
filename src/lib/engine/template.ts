import { Worker } from "node:worker_threads";
import { parseTemplate } from "@/lib/validation/placeholders";
import { CancelledError, StepError, UnknownReferenceError } from "./errors";
import type { RunContext } from "./types";

const SIMPLE_PATH = /^(input|steps|run)(\.[A-Za-z_][\w-]*|\[\d+\])*$/;
const TOKEN_RE = /\.([A-Za-z_][\w-]*)|\[(\d+)\]/g;

export function toPlain(v: unknown): unknown {
  if (v === undefined) return null;
  try {
    const s = JSON.stringify(v);
    return s === undefined ? null : JSON.parse(s);
  } catch {
    return null;
  }
}

/** Strict dotted-path lookup: a missing segment is an error, a null value is fine. */
export function lookupPath(path: string, ctx: RunContext): unknown {
  const root = path.match(/^(input|steps|run)/)![1] as keyof RunContext;
  let cur: unknown = ctx[root];
  let walked: string = root;
  for (const m of path.slice(root.length).matchAll(TOKEN_RE)) {
    const key = m[1] ?? Number(m[2]);
    const isObj = cur !== null && typeof cur === "object";
    const has = isObj && (Array.isArray(cur) ? typeof key === "number" && key < cur.length : Object.prototype.hasOwnProperty.call(cur, key));
    if (!has || (cur as Record<string | number, unknown>)[key] === undefined) {
      let hint: string | undefined;
      if (root === "input") hint = `no input named "${String(key)}"`;
      else if (root === "steps" && walked === "steps") hint = `step "${String(key)}" does not exist or has not run yet`;
      else if (root === "steps" && walked.split(".").length === 2 && key === "output") {
        const st = (cur as { status?: string }).status;
        hint = `step "${walked.split(".")[1]}" has status "${st}" and produced no output`;
      }
      throw new UnknownReferenceError(path, hint);
    }
    cur = (cur as Record<string | number, unknown>)[key];
    walked += typeof key === "number" ? `[${key}]` : `.${key}`;
  }
  return cur;
}

const EXPRESSION_TIMEOUT_MS = 5_000;
const EXPRESSION_CONTEXT_LIMIT_BYTES = 2 * 1024 * 1024;
const EXPRESSION_WORKER_SOURCE = `
  const { parentPort, workerData } = require("node:worker_threads");
  const jsonata = require("jsonata");
  try {
    const expression = jsonata(workerData.expression);
    Promise.resolve(expression.evaluate(workerData.context)).then(
      (value) => parentPort.postMessage({ ok: true, value }),
      (error) => parentPort.postMessage({ ok: false, phase: "evaluate", message: error?.message ?? String(error), code: error?.code }),
    );
  } catch (error) {
    parentPort.postMessage({ ok: false, phase: "compile", message: error?.message ?? String(error), position: error?.position });
  }
`;

type WorkerResult =
  | { ok: true; value: unknown }
  | { ok: false; phase: "compile" | "evaluate"; message: string; code?: string; position?: number };

function evaluateInWorker(expr: string, ctx: RunContext, signal?: AbortSignal): Promise<unknown> {
  if (signal?.aborted) throw new CancelledError();
  let serializedContext: string;
  try {
    const encoded = JSON.stringify(ctx);
    if (encoded === undefined) throw new Error("Expression context is not serializable");
    serializedContext = encoded;
  } catch {
    throw new StepError("Expression context must contain JSON-compatible data", "INVALID_EXPRESSION_CONTEXT", false);
  }
  if (Buffer.byteLength(serializedContext ?? "") > EXPRESSION_CONTEXT_LIMIT_BYTES) {
    throw new StepError(`Expression context exceeds ${EXPRESSION_CONTEXT_LIMIT_BYTES / 1024} KB`, "EXPRESSION_CONTEXT_TOO_LARGE", false);
  }

  const worker = new Worker(EXPRESSION_WORKER_SOURCE, {
    eval: true,
    workerData: { expression: expr, context: JSON.parse(serializedContext ?? "null") },
    resourceLimits: { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 16, stackSizeMb: 4 },
  });

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      void worker.terminate();
      fn();
    };
    const onAbort = () => finish(() => reject(new CancelledError()));
    const timer = setTimeout(() => {
      finish(() => reject(new StepError(`Expression exceeded ${EXPRESSION_TIMEOUT_MS}ms execution limit`, "EXPRESSION_TIMEOUT", false)));
    }, EXPRESSION_TIMEOUT_MS);
    worker.once("message", (result: WorkerResult) => {
      if (result.ok) {
        finish(() => resolve(result.value));
      } else if (result.phase === "compile") {
        finish(() => reject(new StepError(`Invalid expression: ${result.message}${result.position !== undefined ? ` (at position ${result.position})` : ""}`, "INVALID_EXPRESSION", false)));
      } else {
        finish(() => reject(new StepError(`Expression error${result.code ? ` [${result.code}]` : ""}: ${result.message}`, "EXPRESSION_ERROR", false)));
      }
    });
    worker.once("error", (error) => {
      finish(() => reject(new StepError(`Expression worker failed: ${error.message}`, "EXPRESSION_RESOURCE_LIMIT", false)));
    });
    worker.once("exit", (code) => {
      if (!settled) {
        const message = code === 0 ? "Expression worker exited without a result" : "Expression worker stopped (resource limit or worker failure)";
        finish(() => reject(new StepError(message, "EXPRESSION_RESOURCE_LIMIT", false)));
      }
    });
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) onAbort();
  });
}

export async function evaluateExpression(expr: string, ctx: RunContext, signal?: AbortSignal): Promise<unknown> {
  try {
    return toPlain(await evaluateInWorker(expr, ctx, signal));
  } catch (e) {
    if (e instanceof StepError) throw e;
    const err = e as { message?: string; code?: string };
    throw new StepError(`Expression worker error${err.code ? ` [${err.code}]` : ""}: ${err.message ?? String(e)}`, "EXPRESSION_RESOURCE_LIMIT", false);
  }
}

async function evalPlaceholder(expr: string, ctx: RunContext, signal?: AbortSignal): Promise<unknown> {
  if (SIMPLE_PATH.test(expr)) return toPlain(lookupPath(expr, ctx));
  return evaluateExpression(expr, ctx, signal);
}

function stringify(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** Resolves {{ }} placeholders. A string that is exactly one placeholder keeps the value's type. */
export async function resolveTemplate(input: string, ctx: RunContext, signal?: AbortSignal): Promise<unknown> {
  let segments;
  try {
    segments = parseTemplate(input);
  } catch (e) {
    throw new StepError((e as Error).message, "INVALID_TEMPLATE", false);
  }
  if (!segments.some((s) => s.type === "expr")) return input;
  if (segments.length === 1) return evalPlaceholder(segments[0].value, ctx, signal);
  let out = "";
  for (const seg of segments) out += seg.type === "text" ? seg.value : stringify(await evalPlaceholder(seg.value, ctx, signal));
  return out;
}

export async function resolveDeep<T>(value: T, ctx: RunContext, signal?: AbortSignal): Promise<T> {
  if (typeof value === "string") return (await resolveTemplate(value, ctx, signal)) as T;
  if (Array.isArray(value)) {
    const out: unknown[] = [];
    for (const item of value) out.push(await resolveDeep(item, ctx, signal));
    return out as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = await resolveDeep(v, ctx, signal);
    return out as T;
  }
  return value;
}
