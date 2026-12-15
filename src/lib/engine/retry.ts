import { CancelledError, StepError } from "./errors";

export const MAX_BACKOFF_MS = 30_000;

export interface BackoffConfig {
  backoffMs: number;
  backoff: "fixed" | "exponential";
}

/** Delay before the next attempt, given the attempt (1-based) that just failed. */
export function computeBackoff(cfg: BackoffConfig, failedAttempt: number): number {
  const base = Math.max(0, cfg.backoffMs);
  const ms = cfg.backoff === "exponential" ? base * 2 ** (failedAttempt - 1) : base;
  return Math.min(ms, MAX_BACKOFF_MS);
}

export function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new CancelledError());
    const onAbort = () => {
      clearTimeout(t);
      reject(new CancelledError());
    };
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface RetryOptions<T> extends BackoffConfig {
  maxAttempts: number;
  timeoutMs: number;
  signal?: AbortSignal;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  isRetryable?: (error: Error) => boolean;
  fn: (attempt: number, signal: AbortSignal) => Promise<T>;
  onAttemptStart?: (attempt: number) => Promise<void> | void;
  onAttemptFailed?: (info: { attempt: number; error: Error; willRetry: boolean; delayMs: number }) => Promise<void> | void;
}

export type RetryOutcome<T> = { ok: true; value: T; attempts: number } | { ok: false; error: Error; attempts: number };

async function runAttempt<T>(o: RetryOptions<T>, attempt: number): Promise<T> {
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, o.timeoutMs);
  const onParent = () => ctrl.abort();
  o.signal?.addEventListener("abort", onParent, { once: true });
  const timeoutError = () => new StepError(`Step timed out after ${o.timeoutMs}ms`, "TIMEOUT", true);
  try {
    const aborted = new Promise<never>((_, reject) => {
      ctrl.signal.addEventListener("abort", () => reject(timedOut && !o.signal?.aborted ? timeoutError() : new CancelledError()), { once: true });
    });
    return await Promise.race([o.fn(attempt, ctrl.signal), aborted]);
  } catch (e) {
    if (o.signal?.aborted) throw new CancelledError();
    if (timedOut) throw timeoutError();
    throw e;
  } finally {
    clearTimeout(timer);
    o.signal?.removeEventListener("abort", onParent);
  }
}

/** Runs fn with per-attempt timeout, retry and backoff. Never throws: returns an outcome. */
export async function runWithRetry<T>(o: RetryOptions<T>): Promise<RetryOutcome<T>> {
  const sleep = o.sleep ?? abortableSleep;
  for (let attempt = 1; attempt <= o.maxAttempts; attempt++) {
    if (o.signal?.aborted) return { ok: false, error: new CancelledError(), attempts: Math.max(0, attempt - 1) };
    await o.onAttemptStart?.(attempt);
    try {
      const value = await runAttempt(o, attempt);
      return { ok: true, value, attempts: attempt };
    } catch (e) {
      const error = e instanceof Error ? e : new Error(String(e));
      const isCancel = error instanceof CancelledError;
      const retryable = !isCancel && (o.isRetryable ? o.isRetryable(error) : true);
      const willRetry = attempt < o.maxAttempts && retryable;
      const delayMs = willRetry ? computeBackoff(o, attempt) : 0;
      await o.onAttemptFailed?.({ attempt, error, willRetry, delayMs });
      if (!willRetry) return { ok: false, error, attempts: attempt };
      try {
        await sleep(delayMs, o.signal);
      } catch {
        return { ok: false, error: new CancelledError(), attempts: attempt };
      }
    }
  }
  return { ok: false, error: new Error("No attempts were made"), attempts: 0 };
}
