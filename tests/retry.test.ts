import { describe, expect, it } from "vitest";
import { computeBackoff, runWithRetry } from "@/lib/engine/retry";
import { CancelledError, StepError } from "@/lib/engine/errors";

const noSleep = async () => {};

describe("backoff", () => {
  it("fixed backoff is constant", () => {
    expect([1, 2, 3].map((a) => computeBackoff({ backoffMs: 200, backoff: "fixed" }, a))).toEqual([200, 200, 200]);
  });
  it("exponential backoff doubles and is capped", () => {
    expect([1, 2, 3].map((a) => computeBackoff({ backoffMs: 100, backoff: "exponential" }, a))).toEqual([100, 200, 400]);
    expect(computeBackoff({ backoffMs: 20000, backoff: "exponential" }, 4)).toBe(30000);
  });
});

describe("runWithRetry", () => {
  const base = { backoffMs: 100, backoff: "exponential" as const, timeoutMs: 1000, sleep: noSleep };

  it("retries until success and reports the attempts", async () => {
    let calls = 0;
    const failures: number[] = [];
    const delays: number[] = [];
    const out = await runWithRetry({
      ...base,
      maxAttempts: 4,
      sleep: async (ms) => void delays.push(ms),
      fn: async () => {
        if (++calls < 3) throw new Error("boom");
        return "ok";
      },
      onAttemptFailed: ({ attempt }) => void failures.push(attempt),
    });
    expect(out).toEqual({ ok: true, value: "ok", attempts: 3 });
    expect(failures).toEqual([1, 2]);
    expect(delays).toEqual([100, 200]);
  });

  it("gives up after maxAttempts", async () => {
    const out = await runWithRetry({ ...base, maxAttempts: 2, fn: async () => Promise.reject(new Error("nope")) });
    expect(out.ok).toBe(false);
    expect(out.attempts).toBe(2);
  });

  it("does not retry non-retryable errors", async () => {
    let calls = 0;
    const out = await runWithRetry({
      ...base,
      maxAttempts: 5,
      isRetryable: (e) => !(e instanceof StepError) || e.retryable,
      fn: async () => {
        calls++;
        throw new StepError("bad config", "X", false);
      },
    });
    expect(calls).toBe(1);
    expect(out.ok).toBe(false);
  });

  it("times out slow attempts with a TIMEOUT error", async () => {
    const out = await runWithRetry({ ...base, maxAttempts: 1, timeoutMs: 30, fn: () => new Promise(() => {}) });
    expect(out.ok).toBe(false);
    if (!out.ok) expect((out.error as StepError).code).toBe("TIMEOUT");
  });

  it("stops when cancelled", async () => {
    const ctrl = new AbortController();
    const p = runWithRetry({ ...base, maxAttempts: 3, signal: ctrl.signal, fn: () => new Promise(() => {}) });
    setTimeout(() => ctrl.abort(), 20);
    const out = await p;
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.error).toBeInstanceOf(CancelledError);
  });
});
