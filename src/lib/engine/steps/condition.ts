import { conditionConfigSchema } from "@/lib/validation/workflow";
import { StepError } from "../errors";
import { registerStep } from "../registry";

function truthy(v: unknown): boolean {
  if (Array.isArray(v)) return v.length > 0;
  return Boolean(v);
}

registerStep({
  type: "condition",
  label: "Condition",
  description: "Evaluates a JSONata boolean. When false: skip_remaining | continue | fail.",
  configSchema: conditionConfigSchema,
  resolveConfig: async (_ctx, cfg) => ({ expression: cfg.expression, onFalse: cfg.onFalse }),
  async execute(ctx, cfg) {
    const result = truthy(await ctx.evaluate(cfg.expression));
    ctx.log(`Condition evaluated to ${result}`);
    if (result) return { output: { result } };
    if (cfg.onFalse === "fail") throw new StepError("Condition evaluated to false", "CONDITION_FALSE", false);
    if (cfg.onFalse === "skip_remaining") {
      ctx.log("Condition is false — skipping the remaining steps", "warn");
      return { output: { result }, control: "skip_remaining" };
    }
    ctx.log("Condition is false — continuing", "warn");
    return { output: { result } };
  },
});
