import { delayConfigSchema } from "@/lib/validation/workflow";
import { abortableSleep } from "../retry";
import { registerStep } from "../registry";

export const MAX_DELAY_MS = 10_000;

registerStep({
  type: "delay",
  label: "Delay",
  description: "Waits N milliseconds (capped at 10s). Output: { waitedMs }.",
  configSchema: delayConfigSchema,
  async execute(ctx, cfg) {
    const ms = Math.min(cfg.ms, MAX_DELAY_MS);
    if (cfg.ms > MAX_DELAY_MS) ctx.log(`Requested ${cfg.ms}ms, capped at ${MAX_DELAY_MS}ms`, "warn");
    await abortableSleep(ms, ctx.signal);
    ctx.log(`Waited ${ms}ms`);
    return { output: { waitedMs: ms } };
  },
});
