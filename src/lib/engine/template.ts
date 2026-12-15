import jsonata from "jsonata";
import { parseTemplate } from "@/lib/validation/placeholders";
import { StepError, UnknownReferenceError } from "./errors";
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

export async function evaluateExpression(expr: string, ctx: RunContext): Promise<unknown> {
  let compiled: jsonata.Expression;
  try {
    compiled = jsonata(expr);
  } catch (e) {
    const err = e as { message?: string; position?: number };
    throw new StepError(`Invalid expression: ${err.message ?? String(e)}${err.position !== undefined ? ` (at position ${err.position})` : ""}`, "INVALID_EXPRESSION", false);
  }
  try {
    return toPlain(await compiled.evaluate(ctx));
  } catch (e) {
    if (e instanceof StepError) throw e;
    const err = e as { message?: string; code?: string };
    throw new StepError(`Expression error${err.code ? ` [${err.code}]` : ""}: ${err.message ?? String(e)}`, "EXPRESSION_ERROR", false);
  }
}

async function evalPlaceholder(expr: string, ctx: RunContext): Promise<unknown> {
  if (SIMPLE_PATH.test(expr)) return toPlain(lookupPath(expr, ctx));
  return evaluateExpression(expr, ctx);
}

function stringify(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

/** Resolves {{ }} placeholders. A string that is exactly one placeholder keeps the value's type. */
export async function resolveTemplate(input: string, ctx: RunContext): Promise<unknown> {
  let segments;
  try {
    segments = parseTemplate(input);
  } catch (e) {
    throw new StepError((e as Error).message, "INVALID_TEMPLATE", false);
  }
  if (!segments.some((s) => s.type === "expr")) return input;
  if (segments.length === 1) return evalPlaceholder(segments[0].value, ctx);
  let out = "";
  for (const seg of segments) out += seg.type === "text" ? seg.value : stringify(await evalPlaceholder(seg.value, ctx));
  return out;
}

export async function resolveDeep<T>(value: T, ctx: RunContext): Promise<T> {
  if (typeof value === "string") return (await resolveTemplate(value, ctx)) as T;
  if (Array.isArray(value)) return (await Promise.all(value.map((v) => resolveDeep(v, ctx)))) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = await resolveDeep(v, ctx);
    return out as T;
  }
  return value;
}
