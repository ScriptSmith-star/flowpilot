import { transformConfigSchema } from "@/lib/validation/workflow";
import { registerStep } from "../registry";

registerStep({
  type: "transform",
  label: "Transform",
  description: "Evaluates a JSONata expression against the run context. Output = the result.",
  configSchema: transformConfigSchema,
  // The expression is JSONata, not a template — keep it untouched.
  resolveConfig: async (_ctx, cfg) => ({ expression: cfg.expression }),
  async execute(ctx, cfg) {
    const result = await ctx.evaluate(cfg.expression);
    ctx.log("Expression evaluated");
    return { output: result };
  },
});
