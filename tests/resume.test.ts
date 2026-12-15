import { describe, expect, it } from "vitest";
import { planResume } from "@/lib/engine/resume";
import type { StepRunRecord } from "@/lib/engine";
import { run, wf } from "./helpers";

const definition = {
  name: "t",
  inputs: [{ name: "mode", label: "mode", type: "string" }],
  steps: [
    { id: "one", name: "One", type: "transform", config: { expression: "input.mode" } },
    { id: "two", name: "Two", type: "log", config: { message: "uses {{steps.one.output}}" } },
    { id: "three", name: "Three", type: "http_request", config: { url: "internal:/api/demo/{{ input.mode = 'bad' ? 'always-fail' : 'slow?ms=10' }}" } },
    { id: "four", name: "Four", type: "log", config: { message: "done" } },
  ],
  output: { one: "{{steps.one.output}}" },
};

describe("resume from failed step", () => {
  it("plans a resume at the first failed step and reuses everything before it", async () => {
    const first = await run(wf(definition), { mode: "bad" });
    expect(first.status).toBe("failed");
    const records = [...first.store.steps.values()].map(
      (s, i) => ({ ...s, id: `s${i}`, runId: "run_test", position: i, name: s.stepId, type: "x", reused: false, logs: s.logs ?? [], error: s.error ?? null }) as unknown as StepRunRecord,
    );
    const plan = planResume(records)!;
    expect(plan.failedStepId).toBe("three");
    expect(plan.resumeIndex).toBe(2);
    expect([...plan.reuse.keys()]).toEqual(["one", "two"]);
  });

  it("executes only from the failed step onward and marks reused steps", async () => {
    const reuse = new Map([
      ["one", { status: "success" as const, attempt: 1, maxAttempts: 1, input: {}, output: "good", error: null, startedAt: null, finishedAt: null, durationMs: 5, logs: [] }],
      ["two", { status: "success" as const, attempt: 1, maxAttempts: 1, input: {}, output: { message: "uses good" }, error: null, startedAt: null, finishedAt: null, durationMs: 5, logs: [] }],
    ]);
    const r = await run(wf(definition), { mode: "ok" }, { reuse });
    expect(r.status).toBe("success");
    expect(r.step("one").reused).toBe(true);
    expect(r.step("one").output).toBe("good"); // not recomputed from the new input ("ok")
    expect(r.step("two").reused).toBe(true);
    expect(r.step("three").reused).toBeUndefined();
    expect(r.step("three").status).toBe("success");
    expect(r.store.run.output).toEqual({ one: "good" });
  });

  it("returns null when nothing failed", () => {
    expect(planResume([{ stepId: "a", status: "success", position: 0, reused: false } as unknown as StepRunRecord])).toBeNull();
  });
});
