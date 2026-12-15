import { parseTemplate } from "./placeholders";
import type { WorkflowBody } from "./workflow";

export interface RefIssue {
  location: string;
  message: string;
}

const REF_RE = /(?<![\w$.])(input|steps|run)((?:\.[A-Za-z_][\w]*)+)/g;

function stripStrings(expr: string): string {
  return expr.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
}

function collectStrings(value: unknown, out: string[]) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => collectStrings(v, out));
}

/**
 * Dry validation: checks that every input.* / steps.* / run.* reference points to
 * something that exists (and, for steps, something that has run *before* the current step).
 */
export function validateReferences(wf: WorkflowBody): RefIssue[] {
  const issues: RefIssue[] = [];
  const inputNames = new Set(wf.inputs.map((i) => i.name));
  const stepIndex = new Map(wf.steps.map((s, i) => [s.id, i]));

  const check = (expr: string, location: string, currentIndex: number) => {
    const text = stripStrings(expr);
    for (const m of text.matchAll(REF_RE)) {
      const root = m[1];
      const parts = m[2].slice(1).split(".");
      const ref = `${root}.${parts.join(".")}`;
      if (root === "input") {
        if (!inputNames.has(parts[0])) issues.push({ location, message: `Unknown reference: ${ref} — no input named "${parts[0]}"` });
      } else if (root === "run") {
        if (!["id", "startedAt"].includes(parts[0])) issues.push({ location, message: `Unknown reference: ${ref} — only run.id and run.startedAt exist` });
      } else {
        const idx = stepIndex.get(parts[0]);
        if (idx === undefined) issues.push({ location, message: `Unknown reference: ${ref} — no step with id "${parts[0]}"` });
        else if (idx >= currentIndex) issues.push({ location, message: `Invalid reference: ${ref} — step "${parts[0]}" does not run before this point` });
        else if (parts[1] && !["output", "status"].includes(parts[1])) issues.push({ location, message: `Unknown reference: ${ref} — use steps.${parts[0]}.output or steps.${parts[0]}.status` });
      }
    }
  };

  const checkTemplate = (text: string, location: string, idx: number) => {
    try {
      for (const seg of parseTemplate(text)) if (seg.type === "expr") check(seg.value, location, idx);
    } catch (e) {
      issues.push({ location, message: (e as Error).message });
    }
  };

  wf.steps.forEach((step, i) => {
    const loc = `steps[${i}] (${step.id})`;
    if (step.type === "transform" || step.type === "condition") {
      check(step.config.expression, `${loc}.config.expression`, i);
    } else {
      const strings: string[] = [];
      collectStrings(step.config, strings);
      strings.forEach((s) => checkTemplate(s, `${loc}.config`, i));
    }
  });
  for (const [key, tpl] of Object.entries(wf.output)) checkTemplate(tpl, `output.${key}`, wf.steps.length);
  return issues;
}
