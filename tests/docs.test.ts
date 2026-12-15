import { describe, expect, it } from "vitest";
import { EXAMPLES } from "@/lib/docs-examples";
import { workflowDefinitionSchema } from "@/lib/validation/workflow";
import { validateReferences } from "@/lib/validation/references";
import { defaultInputValues, validateInput } from "@/lib/validation/input";
import { run } from "./helpers";

describe("docs examples", () => {
  it.each(Object.entries(EXAMPLES))("%s validates, has valid references and runs offline", async (key, ex) => {
    const parsed = workflowDefinitionSchema.safeParse(ex.definition);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(validateReferences(parsed.data)).toEqual([]);
    const input = validateInput(parsed.data.inputs, defaultInputValues(parsed.data.inputs));
    expect(input.ok).toBe(true);
    if (!input.ok) return;
    const r = await run(parsed.data, input.values, { runId: `run_docs_${key}` });
    expect(r.status).toBe(key === "retry-fallback" ? "partial" : "success");
  });
});
