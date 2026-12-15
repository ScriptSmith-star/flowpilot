import { describe, expect, it } from "vitest";
import { run, wf } from "./helpers";

const flakyUrl = "internal:/api/demo/flaky?key={{run.id}}-{{input.k}}&failTimes=2";

describe("onError behaviours", () => {
  const steps = (onError: string) => ({
    name: "t",
    steps: [
      { id: "a", name: "A", type: "log", config: { message: "hello" } },
      { id: "b", name: "B", type: "http_request", config: { url: "internal:/api/demo/always-fail" }, onError, fallbackOutput: { status: 0, data: "fallback" } },
      { id: "c", name: "C", type: "log", config: { message: "after" } },
    ],
    output: { c: "{{ steps.c.output.message }}" },
  });

  it("stop: run fails and remaining steps are skipped", async () => {
    const r = await run(wf(steps("stop")));
    expect(r.status).toBe("failed");
    expect(r.step("a").status).toBe("success");
    expect(r.step("b").status).toBe("failed");
    expect(r.step("c").status).toBe("skipped");
    expect(r.store.run.error).toMatch(/failed: HTTP 500/);
  });

  it("continue: run finishes partial and later steps still run", async () => {
    const r = await run(wf(steps("continue")));
    expect(r.status).toBe("partial");
    expect(r.step("b").status).toBe("failed");
    expect(r.step("b").error?.code).toBe("HTTP_500");
    expect(r.step("c").status).toBe("success");
    expect(r.store.run.output).toEqual({ c: "after" });
  });

  it("fallback: uses fallbackOutput and ends partial", async () => {
    const r = await run(wf(steps("fallback")));
    expect(r.status).toBe("partial");
    expect(r.step("b").output).toEqual({ status: 0, data: "fallback" });
    expect(r.step("c").status).toBe("success");
  });
});

describe("retries inside the runner", () => {
  it("goes running → retrying → success and records each attempt", async () => {
    const r = await run(
      wf({
        name: "t",
        inputs: [{ name: "k", label: "k", type: "string" }],
        steps: [{ id: "flaky", name: "Flaky", type: "http_request", config: { url: flakyUrl }, retry: { maxAttempts: 4, backoffMs: 100, backoff: "exponential" } }],
      }),
      { k: "retry-ok" },
    );
    expect(r.status).toBe("success");
    expect(r.step("flaky").attempt).toBe(3);
    expect(r.sleeps).toEqual([100, 200]);
    expect(r.store.history.filter((h) => h.startsWith("flaky:"))).toEqual(["flaky:running", "flaky:running", "flaky:retrying", "flaky:running", "flaky:retrying", "flaky:running", "flaky:success"]);
    const logs = r.step("flaky").logs!.map((l) => l.message).join("\n");
    expect(logs).toMatch(/Attempt 1\/4 failed: HTTP 503/);
    expect(logs).toMatch(/Attempt 2\/4 failed/);
  });

  it("fails after exhausting attempts", async () => {
    const r = await run(wf({ name: "t", steps: [{ id: "x", name: "X", type: "http_request", config: { url: "internal:/api/demo/always-fail" }, retry: { maxAttempts: 3, backoffMs: 10, backoff: "fixed" } }] }));
    expect(r.status).toBe("failed");
    expect(r.step("x").attempt).toBe(3);
  });
});

describe("conditions", () => {
  const def = (onFalse: string) =>
    wf({
      name: "t",
      inputs: [{ name: "n", label: "n", type: "number" }],
      steps: [
        { id: "check", name: "Check", type: "condition", config: { expression: "input.n > 5", onFalse } },
        { id: "next", name: "Next", type: "log", config: { message: "ran" } },
      ],
      output: { ran: "{{ steps.next.status = 'success' }}" },
    });
  it("skip_remaining finishes as success and skips later steps", async () => {
    const r = await run(def("skip_remaining"), { n: 1 });
    expect(r.status).toBe("success");
    expect(r.step("check").output).toEqual({ result: false });
    expect(r.step("next").status).toBe("skipped");
    expect(r.store.run.output).toEqual({ ran: false });
  });
  it("continue keeps going", async () => {
    const r = await run(def("continue"), { n: 1 });
    expect(r.status).toBe("success");
    expect(r.step("next").status).toBe("success");
  });
  it("fail stops the run", async () => {
    const r = await run(def("fail"), { n: 1 });
    expect(r.status).toBe("failed");
    expect(r.step("next").status).toBe("skipped");
  });
  it("true condition runs on", async () => {
    const r = await run(def("fail"), { n: 10 });
    expect(r.status).toBe("success");
  });
});

describe("errors & safety", () => {
  it("unknown reference becomes a clear step error, not a crash", async () => {
    const r = await run(wf({ name: "t", steps: [{ id: "a", name: "A", type: "log", config: { message: "{{ steps.fetchRates.output.foo }}" } }] }));
    expect(r.status).toBe("failed");
    expect(r.step("a").error?.message).toBe('Unknown reference: steps.fetchRates.output.foo (step "fetchRates" does not exist or has not run yet)');
    expect(r.step("a").error?.code).toBe("UNKNOWN_REFERENCE");
  });

  it("blocks private addresses (SSRF) without retrying", async () => {
    const r = await run(wf({ name: "t", steps: [{ id: "a", name: "A", type: "http_request", config: { url: "http://localhost:3000/api/health" }, retry: { maxAttempts: 3, backoffMs: 1, backoff: "fixed" } }] }));
    expect(r.status).toBe("failed");
    expect(r.step("a").error?.code).toBe("SSRF_BLOCKED");
    expect(r.step("a").attempt).toBe(1);
  });

  it("blocks hostnames that resolve to private IPs", async () => {
    const r = await run(wf({ name: "t", steps: [{ id: "a", name: "A", type: "http_request", config: { url: "https://evil.example.com/x" } }] }), {}, { lookup: async () => [{ address: "10.0.0.5", family: 4 }] });
    expect(r.step("a").error?.code).toBe("SSRF_BLOCKED");
  });

  it("calls public hosts through the provided fetch and parses JSON", async () => {
    const fetchImpl = (async () => new Response(JSON.stringify({ hello: "world" }), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;
    const r = await run(wf({ name: "t", steps: [{ id: "a", name: "A", type: "http_request", config: { url: "https://api.example.com/x" } }] }), {}, { fetchImpl, lookup: async () => [{ address: "93.184.216.34", family: 4 }] });
    expect(r.status).toBe("success");
    expect((r.step("a").output as { data: unknown }).data).toEqual({ hello: "world" });
  });

  it("caps HTTP response bodies to protect the runner from unbounded payloads", async () => {
    const fetchImpl = (async () => new Response("x".repeat(1_048_577), { status: 200 })) as typeof fetch;
    const r = await run(wf({ name: "t", steps: [{ id: "a", name: "A", type: "http_request", config: { url: "https://api.example.com/large" } }] }), {}, { fetchImpl, lookup: async () => [{ address: "93.184.216.34", family: 4 }] });
    expect(r.status).toBe("failed");
    expect(r.step("a").error?.code).toBe("RESPONSE_TOO_LARGE");
  });

  it("times out slow steps", async () => {
    const r = await run(wf({ name: "t", steps: [{ id: "a", name: "A", type: "http_request", config: { url: "internal:/api/demo/slow?ms=2000" }, timeoutMs: 100 }] }));
    expect(r.status).toBe("failed");
    expect(r.step("a").error?.code).toBe("TIMEOUT");
  });

  it("cancelling aborts the running step and skips the rest", async () => {
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(), 50);
    const r = await run(
      wf({
        name: "t",
        steps: [
          { id: "a", name: "A", type: "http_request", config: { url: "internal:/api/demo/slow?ms=3000" } },
          { id: "b", name: "B", type: "log", config: { message: "x" } },
        ],
      }),
      {},
      { signal: ctrl.signal },
    );
    expect(r.status).toBe("cancelled");
    expect(r.step("b").status).toBe("skipped");
  });

  it("writes notify messages to the outbox", async () => {
    const r = await run(wf({ name: "t", inputs: [{ name: "who", label: "w", type: "string" }], steps: [{ id: "n", name: "N", type: "notify", config: { to: "{{input.who}}@x.io", subject: "Hi {{input.who}}", body: "b" } }] }), { who: "ann" });
    expect(r.store.outbox).toHaveLength(1);
    expect(r.store.outbox[0]).toMatchObject({ to: "ann@x.io", subject: "Hi ann", runId: "run_test" });
    expect(r.step("n").output).toEqual({ messageId: "msg_1" });
  });
});
