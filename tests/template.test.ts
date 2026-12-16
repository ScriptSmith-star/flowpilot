import { describe, expect, it } from "vitest";
import { evaluateExpression, resolveDeep, resolveTemplate, lookupPath } from "@/lib/engine/template";
import { parseTemplate } from "@/lib/validation/placeholders";
import type { RunContext } from "@/lib/engine";

const ctx: RunContext = {
  input: { baseCurrency: "EUR", n: 3, empty: null, tags: ["a", "b"] },
  steps: { fetchRates: { output: { data: { rates: { USD: 1.1 } } }, status: "success" }, skipped: { output: undefined, status: "skipped" } },
  run: { id: "run_1", startedAt: "2025-01-01T00:00:00.000Z" },
};

describe("template resolution", () => {
  it("interpolates path placeholders inside text", async () => {
    expect(await resolveTemplate("https://x/{{input.baseCurrency}}?n={{ input.n }}", ctx)).toBe("https://x/EUR?n=3");
  });
  it("keeps the type when the whole string is one placeholder", async () => {
    expect(await resolveTemplate("{{ input.n }}", ctx)).toBe(3);
    expect(await resolveTemplate("{{ steps.fetchRates.output.data.rates }}", ctx)).toEqual({ USD: 1.1 });
    expect(await resolveTemplate("{{ input.tags[1] }}", ctx)).toBe("b");
  });
  it("renders null as an empty string when interpolating", async () => {
    expect(await resolveTemplate("x{{input.empty}}y", ctx)).toBe("xy");
  });
  it("evaluates JSONata inside placeholders, including nested braces", async () => {
    expect(await resolveTemplate("{{ input.n * 2 }}", ctx)).toBe(6);
    expect(await resolveTemplate("{{ input.baseCurrency = 'EUR' ? 'yes' : 'no' }}", ctx)).toBe("yes");
    expect(await resolveTemplate('{{ {"a": {"b": input.n}} }}', ctx)).toEqual({ a: { b: 3 } });
  });
  it("resolves deep structures", async () => {
    expect(await resolveDeep({ a: ["{{input.n}}", { b: "{{run.id}}" }], c: 5 }, ctx)).toEqual({ a: [3, { b: "run_1" }], c: 5 });
  });
  it("throws a clear error for unknown references", async () => {
    await expect(resolveTemplate("{{ steps.fetchRates.output.foo }}", ctx)).rejects.toThrow("Unknown reference: steps.fetchRates.output.foo");
    await expect(resolveTemplate("{{ input.missing }}", ctx)).rejects.toThrow(/Unknown reference: input.missing/);
    await expect(resolveTemplate("{{ steps.nope.output }}", ctx)).rejects.toThrow(/Unknown reference: steps.nope.output/);
    await expect(resolveTemplate("{{ steps.skipped.output }}", ctx)).rejects.toThrow(/status "skipped"/);
  });
  it("reports invalid expressions and unterminated placeholders", async () => {
    await expect(resolveTemplate("{{ 1 + }}", ctx)).rejects.toThrow(/Invalid expression/);
    await expect(resolveTemplate("{{ input.n", ctx)).rejects.toThrow(/Unterminated/);
  });
  it("terminates resource-heavy expressions in the isolated worker", async () => {
    await expect(evaluateExpression("$count($map([1..1000000], function($i) { $map([1..100], function($j) { $i * $j }) }))", ctx)).rejects.toMatchObject({
      code: expect.stringMatching(/^EXPRESSION_(TIMEOUT|RESOURCE_LIMIT)$/),
    });
  });
  it("stops the expression worker when the run is cancelled", async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 50);
    try {
      await expect(evaluateExpression("$count($map([1..1000000], function($i) { $map([1..100], function($j) { $i * $j }) }))", ctx, controller.signal)).rejects.toMatchObject({ code: "CANCELLED" });
    } finally {
      clearTimeout(timer);
    }
  });
  it("rejects expression contexts above the configured payload cap", async () => {
    const largeContext: RunContext = { ...ctx, input: { payload: "x".repeat(2 * 1024 * 1024) } };
    await expect(evaluateExpression("input.payload", largeContext)).rejects.toMatchObject({ code: "EXPRESSION_CONTEXT_TOO_LARGE" });
  });
  it("parses segments", () => {
    expect(parseTemplate("a{{ x }}b")).toEqual([
      { type: "text", value: "a" },
      { type: "expr", value: "x" },
      { type: "text", value: "b" },
    ]);
  });
  it("lookupPath is strict", () => {
    expect(lookupPath("run.id", ctx)).toBe("run_1");
  });
});
