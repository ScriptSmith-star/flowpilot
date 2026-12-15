import { notifyConfigSchema } from "@/lib/validation/workflow";
import { registerStep } from "../registry";

registerStep({
  type: "notify",
  label: "Notify (Outbox)",
  description: "Writes a simulated email/Slack message to the in-app Outbox. Output: { messageId }.",
  configSchema: notifyConfigSchema,
  async execute(ctx, cfg) {
    const { id } = await ctx.services.addOutbox({
      runId: ctx.runCtx.run.id,
      to: String(cfg.to),
      subject: String(cfg.subject),
      body: String(cfg.body ?? ""),
    });
    ctx.log(`Message ${id} queued in Outbox for ${cfg.to}`);
    return { output: { messageId: id } };
  },
});
