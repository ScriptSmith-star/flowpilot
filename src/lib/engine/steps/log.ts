import { logConfigSchema } from "@/lib/validation/workflow";
import { registerStep } from "../registry";

registerStep({
  type: "log",
  label: "Log",
  description: "Writes a message to the run log. Output: { message }.",
  configSchema: logConfigSchema,
  async execute(ctx, cfg) {
    const message = String(cfg.message);
    ctx.log(message);
    return { output: { message } };
  },
});
