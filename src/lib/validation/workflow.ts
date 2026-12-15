import { z } from "zod";

export const SLUG_RE = /^[a-zA-Z][a-zA-Z0-9_]*$/;
const slugMsg = "must start with a letter and contain only letters, numbers and underscores";

export const INPUT_TYPES = ["string", "number", "boolean", "select", "email", "url"] as const;
export const STEP_TYPES = ["http_request", "transform", "condition", "delay", "notify", "log"] as const;

export const inputFieldSchema = z
  .object({
    name: z.string().regex(SLUG_RE, `Input name ${slugMsg}`),
    label: z.string().min(1, "Label is required").max(80),
    type: z.enum(INPUT_TYPES),
    required: z.boolean().default(false),
    default: z.union([z.string(), z.number(), z.boolean()]).nullable().optional(),
    options: z.array(z.string().min(1)).optional(),
    description: z.string().max(200).optional(),
  })
  .superRefine((f, ctx) => {
    if (f.type === "select" && (!f.options || f.options.length === 0)) {
      ctx.addIssue({ code: "custom", path: ["options"], message: "Select inputs need at least one option" });
    }
  });

export const retrySchema = z.object({
  maxAttempts: z.number().int().min(1, "maxAttempts must be 1-5").max(5, "maxAttempts must be 1-5"),
  backoffMs: z.number().int().min(0).max(30000).default(500),
  backoff: z.enum(["fixed", "exponential"]).default("fixed"),
});

/* ---------- per-type config schemas ---------- */
export const httpConfigSchema = z.object({
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).default("GET"),
  url: z
    .string()
    .min(1, "URL is required")
    .refine((u) => /^(https?:\/\/|internal:\/|\{\{)/.test(u.trim()), "URL must start with http://, https://, internal:/ or a {{ template }}"),
  headers: z.record(z.string(), z.string()).optional(),
  body: z.any().optional(),
  expects: z.enum(["json", "text"]).default("json"),
});
export const transformConfigSchema = z.object({ expression: z.string().min(1, "JSONata expression is required") });
export const conditionConfigSchema = z.object({
  expression: z.string().min(1, "JSONata expression is required"),
  onFalse: z.enum(["skip_remaining", "continue", "fail"]).default("skip_remaining"),
});
export const delayConfigSchema = z.object({ ms: z.number().int().min(0, "ms must be >= 0") });
export const notifyConfigSchema = z.object({
  to: z.string().min(1, "Recipient is required"),
  subject: z.string().min(1, "Subject is required"),
  body: z.string().default(""),
});
export const logConfigSchema = z.object({ message: z.string().min(1, "Message is required") });

const baseStep = {
  id: z.string().regex(SLUG_RE, `Step id ${slugMsg}`).max(40),
  name: z.string().min(1, "Step name is required").max(80),
  retry: retrySchema.optional(),
  timeoutMs: z.number().int().min(100, "timeoutMs must be >= 100").max(120000).optional(),
  onError: z.enum(["stop", "continue", "fallback"]).default("stop"),
  fallbackOutput: z.any().optional(),
};

export const stepSchema = z.discriminatedUnion("type", [
  z.object({ ...baseStep, type: z.literal("http_request"), config: httpConfigSchema }),
  z.object({ ...baseStep, type: z.literal("transform"), config: transformConfigSchema }),
  z.object({ ...baseStep, type: z.literal("condition"), config: conditionConfigSchema }),
  z.object({ ...baseStep, type: z.literal("delay"), config: delayConfigSchema }),
  z.object({ ...baseStep, type: z.literal("notify"), config: notifyConfigSchema }),
  z.object({ ...baseStep, type: z.literal("log"), config: logConfigSchema }),
]);

export const workflowDefinitionSchema = z
  .object({
    name: z.string().min(1, "Workflow name is required").max(100),
    description: z.string().max(500).default(""),
    icon: z.string().max(40).default("workflow"),
    inputs: z.array(inputFieldSchema).default([]),
    steps: z.array(stepSchema).min(1, "A workflow needs at least one step"),
    output: z.record(z.string(), z.string()).default({}),
  })
  .superRefine((wf, ctx) => {
    const seen = new Set<string>();
    wf.steps.forEach((s, i) => {
      if (seen.has(s.id)) ctx.addIssue({ code: "custom", path: ["steps", i, "id"], message: `Duplicate step id "${s.id}"` });
      seen.add(s.id);
      if (s.onError === "fallback" && s.fallbackOutput === undefined) {
        ctx.addIssue({ code: "custom", path: ["steps", i, "fallbackOutput"], message: 'onError "fallback" requires a fallbackOutput value' });
      }
    });
    const names = new Set<string>();
    wf.inputs.forEach((f, i) => {
      if (names.has(f.name)) ctx.addIssue({ code: "custom", path: ["inputs", i, "name"], message: `Duplicate input name "${f.name}"` });
      names.add(f.name);
    });
  });

export type InputField = z.infer<typeof inputFieldSchema>;
export type StepDef = z.infer<typeof stepSchema>;
export type StepType = StepDef["type"];
export type WorkflowDefinition = z.infer<typeof workflowDefinitionSchema>;
/** Shape persisted in workflows.definition (name/description/icon live in columns) */
export type WorkflowBody = Pick<WorkflowDefinition, "inputs" | "steps" | "output">;

export interface ValidationIssue {
  path: (string | number)[];
  pathText: string;
  message: string;
}

export function pathToText(path: PropertyKey[]): string {
  return path.reduce<string>((acc, seg) => (typeof seg === "number" ? `${acc}[${seg}]` : acc ? `${acc}.${String(seg)}` : String(seg)), "");
}

export function zodIssues(error: z.ZodError): ValidationIssue[] {
  return error.issues.map((i) => {
    const path = i.path.map((p) => (typeof p === "symbol" ? String(p) : p));
    return { path, pathText: pathToText(path), message: i.message };
  });
}

export const WORKFLOW_ICONS = ["workflow", "banknote", "user-plus", "shield-check", "mail", "database", "bell", "file-text", "zap", "globe", "bot", "shopping-cart"] as const;
