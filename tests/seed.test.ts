import { describe, expect, it } from "vitest";
import { SEED_WORKFLOWS, currencyReport, leadProcessing, resilientDemo } from "@/lib/seed/workflows";
import { workflowDefinitionSchema } from "@/lib/validation/workflow";
import { validateReferences } from "@/lib/validation/references";
import { validateInput } from "@/lib/validation/input";
import { locateJsonPath } from "@/lib/validation/json-locate";
import { run, wf } from "./helpers";

const pub = async () => [{ address: "93.184.216.34", family: 4 }];
const ok = (body: unknown) => (async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;

describe("seed workflows", () => {
  it.each(SEED_WORKFLOWS.map((w) => [w.definition.name, w] as const))("%s is valid and references resolve", (_n, w) => {
    expect(workflowDefinitionSchema.safeParse(w.definition).success).toBe(true);
    expect(validateReferences(workflowDefinitionSchema.parse(w.definition))).toEqual([]);
  });

  it("currency report picks targets, evaluates the threshold and builds a table", async () => {
    const def = wf(currencyReport.definition);
    const fetchImpl = ok({ base_code: "USD", time_last_update_utc: "Mon, 01 Jan 2025", rates: { EUR: 0.9, GBP: 0.8, JPY: 150, IRR: 42000 } });
    const input = validateInput(def.inputs, { baseCurrency: "USD", targets: "eur, gbp, xyz", minRateAlert: "0.85" });
    if (!input.ok) throw new Error("bad input");
    const r = await run(def, input.values, { fetchImpl, lookup: pub });
    expect(r.status).toBe("success");
    expect(r.step("pickTargets").output).toEqual({ base: "USD", updatedAt: "Mon, 01 Jan 2025", rates: { EUR: 0.9, GBP: 0.8 }, missing: ["XYZ"] });
    expect(r.step("checkThreshold").output).toEqual({ result: true });
    expect(r.store.run.output).toMatchObject({ table: [{ currency: "EUR", rate: 0.9 }, { currency: "GBP", rate: 0.8 }], alertTriggered: true });
    expect(r.store.outbox[0].body).toContain("EUR: 0.9");
  });

  it("lead processing: qualified lead goes through all steps (fallback on enrichment failure → partial)", async () => {
    const def = wf(leadProcessing.definition);
    const fetchImpl = (async () => new Response("down", { status: 503 })) as unknown as typeof fetch;
    const r = await run(def, { fullName: "ada LOVELACE", email: "Ada@Engines.io", company: "Engines", budget: 12000 }, { fetchImpl, lookup: pub });
    expect(r.status).toBe("partial");
    expect(r.step("validateLead").output).toMatchObject({ fullName: "Ada Lovelace", score: 100, tier: "hot", emailType: "business" });
    expect(r.step("enrichProfile").status).toBe("failed");
    expect((r.step("enrichProfile").output as { data: { results: unknown[] } }).data.results).toHaveLength(1);
    expect(r.step("createCrmRecord").status).toBe("success");
    expect(r.store.outbox.map((m) => m.to)).toEqual(["sales@flowpilot.demo", "ada@engines.io"]);
    expect(r.store.run.output).toMatchObject({ qualified: true, score: 100, crmRecordCreated: true, profileSource: "fallback profile" });
  });

  it("lead processing: unqualified lead finishes as success with qualified=false", async () => {
    const r = await run(wf(leadProcessing.definition), { fullName: "bob", email: "bob@gmail.com", company: null, budget: null });
    expect(r.status).toBe("success");
    expect(r.step("createCrmRecord").status).toBe("skipped");
    expect(r.store.run.output).toMatchObject({ qualified: false, score: 0, crmRecordCreated: false, profileSource: "not executed" });
  });

  it.each([
    ["recovers-after-retries", "success", "success"],
    ["continue-on-error", "partial", "success"],
    ["fails-hard", "failed", "skipped"],
  ])("resilient demo scenario %s → %s", async (scenario, status, finalNotify) => {
    const r = await run(wf(resilientDemo.definition), { scenario }, { runId: `run_${scenario}` });
    expect(r.status).toBe(status);
    expect(r.step("finalNotify").status).toBe(finalNotify);
    expect(r.step("unstableCall").attempt).toBe(3);
  });
});

describe("validation", () => {
  it("rejects invalid definitions with readable paths", () => {
    const res = workflowDefinitionSchema.safeParse({
      name: "x",
      steps: [
        { id: "a", name: "A", type: "http_request", config: { url: "ftp://nope" } },
        { id: "a", name: "B", type: "delay", config: { ms: -1 }, retry: { maxAttempts: 9 } },
        { id: "c", name: "C", type: "log", config: { message: "m" }, onError: "fallback" },
      ],
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      const text = res.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("\n");
      expect(text).toMatch(/steps\.0\.config\.url/);
      expect(text).toMatch(/Duplicate step id "a"/);
      expect(text).toMatch(/maxAttempts must be 1-5/);
      expect(text).toMatch(/requires a fallbackOutput/);
    }
  });
  it("dry validation flags unknown and forward references", () => {
    const def = wf({
      name: "t",
      inputs: [{ name: "a", label: "a", type: "string" }],
      steps: [
        { id: "s1", name: "S1", type: "log", config: { message: "{{input.b}} {{steps.s2.output}}" } },
        { id: "s2", name: "S2", type: "transform", config: { expression: "steps.ghost.output" } },
      ],
      output: { x: "{{steps.s2.output.foo}}", y: "{{run.nope}}" },
    });
    const msgs = validateReferences(def).map((i) => i.message).join("\n");
    expect(msgs).toMatch(/input\.b/);
    expect(msgs).toMatch(/steps\.s2\.output — step "s2" does not run before/);
    expect(msgs).toMatch(/steps\.ghost/);
    expect(msgs).toMatch(/run\.nope/);
  });
  it("coerces and validates run input", () => {
    const fields = wf({ name: "t", inputs: [{ name: "n", label: "N", type: "number", required: true }, { name: "e", label: "E", type: "email" }, { name: "s", label: "S", type: "select", options: ["a", "b"] }], steps: [{ id: "a", name: "A", type: "log", config: { message: "m" } }] }).inputs;
    expect(validateInput(fields, { n: "5", s: "a" })).toEqual({ ok: true, values: { n: 5, e: null, s: "a" } });
    const bad = validateInput(fields, { e: "nope", s: "z" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.errors).sort()).toEqual(["e", "n", "s"]);
  });
  it("locates JSON paths for inline error hints", () => {
    const text = '{\n  "steps": [\n    { "id": "a" },\n    { "id": 5 }\n  ]\n}';
    const loc = locateJsonPath(text, ["steps", 1, "id"]);
    expect(text.slice(loc.from, loc.to)).toBe("5");
  });
});
