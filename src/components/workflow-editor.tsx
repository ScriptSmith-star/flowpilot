"use client";

import { EditorView } from "@codemirror/view";
import { json as jsonLang } from "@codemirror/lang-json";
import { linter, lintGutter, type Diagnostic } from "@codemirror/lint";
import { AlertCircle, ArrowDown, ArrowUp, CheckCircle2, ChevronDown, ChevronUp, Loader2, Plus, Save, ShieldCheck, Sparkles, Trash2, TriangleAlert } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { RunDialog } from "@/components/run-dialog";
import { STEP_TYPE_META } from "@/components/status";
import { Panel, selectClass, textareaClass } from "@/components/ui-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ClientApiError, send } from "@/lib/client";
import { locateJsonPath, lineOf } from "@/lib/validation/json-locate";
import { validateReferences, type RefIssue } from "@/lib/validation/references";
import { STEP_TYPES, WORKFLOW_ICONS, workflowDefinitionSchema, zodIssues, type InputField, type ValidationIssue, type WorkflowDefinition } from "@/lib/validation/workflow";
import { cn } from "@/lib/utils";

const CodeMirror = dynamic(() => import("@uiw/react-codemirror"), { ssr: false, loading: () => <div className="h-[520px] animate-pulse rounded-xl bg-muted" /> });

/* ------------------------------ draft model ------------------------------ */
interface DStep {
  id: string;
  name: string;
  type: string;
  config: Record<string, unknown>;
  retry?: { maxAttempts: number; backoffMs: number; backoff: string };
  timeoutMs?: number;
  onError?: string;
  fallbackOutput?: unknown;
}
interface Draft {
  name: string;
  description: string;
  icon: string;
  inputs: Record<string, unknown>[];
  steps: DStep[];
  output: Record<string, string>;
}

const BLANK: Draft = {
  name: "My new workflow",
  description: "Describe what this workflow automates.",
  icon: "workflow",
  inputs: [{ name: "name", label: "Name", type: "string", required: true, default: "World" }],
  steps: [{ id: "greet", name: "Say hello", type: "log", config: { message: "Hello {{input.name}}!" }, onError: "stop" }],
  output: { greeting: "{{ steps.greet.output.message }}" },
};

function normalize(v: Record<string, unknown>): Draft {
  return {
    name: typeof v.name === "string" ? v.name : "",
    description: typeof v.description === "string" ? v.description : "",
    icon: typeof v.icon === "string" ? v.icon : "workflow",
    inputs: Array.isArray(v.inputs) ? (v.inputs.filter((x) => x && typeof x === "object") as Record<string, unknown>[]) : [],
    steps: Array.isArray(v.steps) ? (v.steps.filter((x) => x && typeof x === "object").map((s) => ({ ...(s as DStep), config: ((s as DStep).config && typeof (s as DStep).config === "object" ? (s as DStep).config : {}) as Record<string, unknown> })) as DStep[]) : [],
    output: v.output && typeof v.output === "object" && !Array.isArray(v.output) ? (v.output as Record<string, string>) : {},
  };
}

const DEFAULT_CONFIG: Record<string, Record<string, unknown>> = {
  http_request: { method: "GET", url: "https://api.example.com/items", expects: "json" },
  transform: { expression: "input" },
  condition: { expression: "true", onFalse: "skip_remaining" },
  delay: { ms: 1000 },
  notify: { to: "team@example.com", subject: "Update", body: "Hello from FlowPilot" },
  log: { message: "Something happened" },
};

const TEMPLATES: { key: string; label: string; hint: string; make: (id: string) => DStep }[] = [
  { key: "http", label: "HTTP fetch", hint: "GET JSON with retry", make: (id) => ({ id, name: "Fetch data", type: "http_request", config: { method: "GET", url: "https://open.er-api.com/v6/latest/USD", expects: "json" }, retry: { maxAttempts: 3, backoffMs: 500, backoff: "exponential" }, timeoutMs: 10000, onError: "stop" }) },
  { key: "transform", label: "Transform", hint: "Reshape data with JSONata", make: (id) => ({ id, name: "Transform data", type: "transform", config: { expression: '{ "greeting": "Hello " & input.name }' }, onError: "stop" }) },
  { key: "condition", label: "Condition", hint: "Branch or stop early", make: (id) => ({ id, name: "Check condition", type: "condition", config: { expression: "$exists(input.name)", onFalse: "skip_remaining" }, onError: "stop" }) },
  { key: "notify", label: "Notify", hint: "Message to the Outbox", make: (id) => ({ id, name: "Send notification", type: "notify", config: { to: "team@example.com", subject: "Workflow {{run.id}} finished", body: "Details: {{run.id}}" }, onError: "continue" }) },
];

function uniqueId(base: string, steps: DStep[]) {
  const ids = new Set(steps.map((s) => s.id));
  if (!ids.has(base)) return base;
  let n = 2;
  while (ids.has(`${base}${n}`)) n++;
  return `${base}${n}`;
}

/* -------------------------------- analysis -------------------------------- */
interface Analysis {
  syntax?: { message: string; line: number; from: number };
  issues: (ValidationIssue & { line: number; from: number; to: number })[];
  data?: WorkflowDefinition;
}

function analyze(text: string): Analysis {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    const msg = (e as Error).message;
    const pos = Number(msg.match(/position (\d+)/)?.[1] ?? 0);
    return { syntax: { message: `Invalid JSON: ${msg.replace(/ in JSON at position.*/, "")}`, line: lineOf(text, pos), from: Math.min(pos, text.length) }, issues: [] };
  }
  const res = workflowDefinitionSchema.safeParse(parsed);
  if (res.success) return { issues: [], data: res.data };
  return {
    issues: zodIssues(res.error).map((i) => {
      const loc = locateJsonPath(text, i.path);
      return { ...i, line: lineOf(text, loc.from), from: loc.from, to: loc.to };
    }),
  };
}

const schemaLinter = linter(
  (view): Diagnostic[] => {
    const text = view.state.doc.toString();
    const a = analyze(text);
    if (a.syntax) return [{ from: a.syntax.from, to: Math.min(a.syntax.from + 1, text.length), severity: "error", message: a.syntax.message }];
    return a.issues.map((i) => ({ from: i.from, to: Math.max(i.to, i.from + 1), severity: "error" as const, message: `${i.pathText || "workflow"}: ${i.message}` }));
  },
  { delay: 250 },
);

/* --------------------------------- fields --------------------------------- */
function JsonField({ value, onChange, rows = 4, placeholder, label, id, mode = "json" }: { value: unknown; onChange: (v: unknown) => void; rows?: number; placeholder?: string; label: string; id: string; mode?: "json" | "body" }) {
  const toText = (v: unknown) => (v === undefined ? "" : typeof v === "string" && mode === "body" ? v : JSON.stringify(v, null, 2));
  const [text, setText] = useState(toText(value));
  const [err, setErr] = useState<string | null>(null);
  const last = useRef(JSON.stringify(value));
  useEffect(() => {
    if (JSON.stringify(value) !== last.current) {
      last.current = JSON.stringify(value);
      setText(toText(value));
      setErr(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  function change(t: string) {
    setText(t);
    const trimmed = t.trim();
    let next: unknown;
    if (trimmed === "") next = undefined;
    else if (mode === "body" && !/^[[{]/.test(trimmed)) next = t;
    else {
      try {
        next = JSON.parse(t);
      } catch (e) {
        setErr((e as Error).message);
        return;
      }
    }
    setErr(null);
    last.current = JSON.stringify(next);
    onChange(next);
  }
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <textarea id={id} rows={rows} className={textareaClass} placeholder={placeholder} value={text} onChange={(e) => change(e.target.value)} aria-invalid={!!err} spellCheck={false} />
      {err && <p className="text-xs text-destructive">Invalid JSON: {err}</p>}
    </div>
  );
}

function Field({ label, id, children, hint }: { label: string; id: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function num(v: string): number | undefined {
  if (v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

type Commit = (m: (d: Draft) => void) => void;

function StepConfig({ step, i, commit }: { step: DStep; i: number; commit: Commit }) {
  const c = step.config;
  const set = (patch: Record<string, unknown>) =>
    commit((d) => {
      const cfg = { ...d.steps[i].config, ...patch };
      for (const k of Object.keys(cfg)) if (cfg[k] === undefined) delete cfg[k];
      d.steps[i].config = cfg;
    });
  const s = (k: string) => String(c[k] ?? "");
  const p = `s${i}`;
  switch (step.type) {
    case "http_request":
      return (
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-[8rem_1fr_8rem]">
            <Field label="Method" id={`${p}-m`}>
              <select id={`${p}-m`} className={selectClass} value={s("method") || "GET"} onChange={(e) => set({ method: e.target.value })}>
                {["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </Field>
            <Field label="URL" id={`${p}-u`} hint="Supports {{ templates }}. Use internal:/api/demo/echo for built-in demo endpoints.">
              <Input id={`${p}-u`} value={s("url")} onChange={(e) => set({ url: e.target.value })} className="font-mono text-xs" />
            </Field>
            <Field label="Expects" id={`${p}-e`}>
              <select id={`${p}-e`} className={selectClass} value={s("expects") || "json"} onChange={(e) => set({ expects: e.target.value })}>
                <option value="json">json</option>
                <option value="text">text</option>
              </select>
            </Field>
          </div>
          <JsonField id={`${p}-h`} label="Headers (JSON object)" value={c.headers} rows={3} placeholder='{ "authorization": "Bearer …" }' onChange={(v) => set({ headers: v })} />
          <JsonField id={`${p}-b`} label="Body (JSON or text, templated)" mode="body" value={c.body} rows={4} placeholder='{ "name": "{{input.name}}" }' onChange={(v) => set({ body: v })} />
        </div>
      );
    case "transform":
      return (
        <Field label="JSONata expression" id={`${p}-x`} hint="Evaluated against { input, steps, run }. The result becomes the step output.">
          <textarea id={`${p}-x`} rows={6} className={textareaClass} value={s("expression")} onChange={(e) => set({ expression: e.target.value })} spellCheck={false} />
        </Field>
      );
    case "condition":
      return (
        <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
          <Field label="JSONata boolean expression" id={`${p}-x`}>
            <textarea id={`${p}-x`} rows={3} className={textareaClass} value={s("expression")} onChange={(e) => set({ expression: e.target.value })} spellCheck={false} />
          </Field>
          <Field label="When false" id={`${p}-f`}>
            <select id={`${p}-f`} className={selectClass} value={s("onFalse") || "skip_remaining"} onChange={(e) => set({ onFalse: e.target.value })}>
              <option value="skip_remaining">skip_remaining</option>
              <option value="continue">continue</option>
              <option value="fail">fail</option>
            </select>
          </Field>
        </div>
      );
    case "delay":
      return (
        <Field label="Delay (ms, capped at 10000)" id={`${p}-d`}>
          <Input id={`${p}-d`} type="number" min={0} value={s("ms")} onChange={(e) => set({ ms: num(e.target.value) ?? 0 })} />
        </Field>
      );
    case "notify":
      return (
        <div className="grid gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="To" id={`${p}-to`}>
              <Input id={`${p}-to`} value={s("to")} onChange={(e) => set({ to: e.target.value })} />
            </Field>
            <Field label="Subject" id={`${p}-sub`}>
              <Input id={`${p}-sub`} value={s("subject")} onChange={(e) => set({ subject: e.target.value })} />
            </Field>
          </div>
          <Field label="Body" id={`${p}-body`} hint="Simulated: the message is written to the Outbox, not delivered.">
            <textarea id={`${p}-body`} rows={4} className={textareaClass} value={s("body")} onChange={(e) => set({ body: e.target.value })} />
          </Field>
        </div>
      );
    default:
      return (
        <Field label="Message" id={`${p}-msg`}>
          <Input id={`${p}-msg`} value={s("message")} onChange={(e) => set({ message: e.target.value })} />
        </Field>
      );
  }
}

function StepCard({ step, i, total, commit }: { step: DStep; i: number; total: number; commit: Commit }) {
  const [open, setOpen] = useState(false);
  const meta = STEP_TYPE_META[step.type];
  const Icon = meta?.icon;
  const patch = (p: Partial<DStep>) =>
    commit((d) => {
      d.steps[i] = { ...d.steps[i], ...p };
      for (const k of Object.keys(d.steps[i]) as (keyof DStep)[]) if (d.steps[i][k] === undefined) delete d.steps[i][k];
    });
  const id = `s${i}`;
  return (
    <div className="rounded-2xl border bg-card shadow-xs">
      <div className="flex items-center gap-2 p-3">
        <span className="flex size-7 items-center justify-center rounded-lg bg-muted text-xs font-semibold">{i + 1}</span>
        {Icon && <Icon className="size-4 text-muted-foreground" />}
        <button type="button" className="min-w-0 flex-1 truncate text-left text-sm font-medium" onClick={() => setOpen(!open)} aria-expanded={open}>
          {step.name || "(unnamed step)"} <span className="font-mono text-xs font-normal text-muted-foreground">{step.id}</span>
        </button>
        <Button variant="ghost" size="icon-sm" aria-label="Move step up" disabled={i === 0} onClick={() => commit((d) => void d.steps.splice(i - 1, 0, d.steps.splice(i, 1)[0]))}>
          <ArrowUp />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Move step down" disabled={i === total - 1} onClick={() => commit((d) => void d.steps.splice(i + 1, 0, d.steps.splice(i, 1)[0]))}>
          <ArrowDown />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label="Remove step" onClick={() => commit((d) => void d.steps.splice(i, 1))}>
          <Trash2 className="text-destructive" />
        </Button>
        <Button variant="ghost" size="icon-sm" aria-label={open ? "Collapse step" : "Expand step"} onClick={() => setOpen(!open)}>
          {open ? <ChevronUp /> : <ChevronDown />}
        </Button>
      </div>
      {open && (
        <div className="grid gap-4 border-t p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Step id" id={`${id}-id`} hint="Used as steps.<id> in templates">
              <Input id={`${id}-id`} value={step.id} className="font-mono text-xs" onChange={(e) => patch({ id: e.target.value })} />
            </Field>
            <Field label="Name" id={`${id}-name`}>
              <Input id={`${id}-name`} value={step.name} onChange={(e) => patch({ name: e.target.value })} />
            </Field>
            <Field label="Type" id={`${id}-type`}>
              <select id={`${id}-type`} className={selectClass} value={step.type} onChange={(e) => patch({ type: e.target.value, config: structuredClone(DEFAULT_CONFIG[e.target.value] ?? {}) })}>
                {STEP_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {STEP_TYPE_META[t].label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <StepConfig step={step} i={i} commit={commit} />
          <div className="grid gap-3 rounded-xl bg-muted/40 p-3 sm:grid-cols-3">
            <Field label="On error" id={`${id}-oe`}>
              <select id={`${id}-oe`} className={selectClass} value={step.onError ?? "stop"} onChange={(e) => patch({ onError: e.target.value, fallbackOutput: e.target.value === "fallback" ? (step.fallbackOutput ?? {}) : undefined })}>
                <option value="stop">stop — fail the run</option>
                <option value="continue">continue — run becomes partial</option>
                <option value="fallback">fallback — use fallbackOutput</option>
              </select>
            </Field>
            <Field label="Timeout (ms)" id={`${id}-to`} hint="Default 15000">
              <Input id={`${id}-to`} type="number" min={100} value={step.timeoutMs ?? ""} placeholder="15000" onChange={(e) => patch({ timeoutMs: num(e.target.value) })} />
            </Field>
            <div className="grid content-start gap-1.5">
              <Label htmlFor={`${id}-retry`}>Retry</Label>
              <div className="flex h-8 items-center gap-2">
                <Switch id={`${id}-retry`} checked={!!step.retry} onCheckedChange={(on) => patch({ retry: on ? { maxAttempts: 3, backoffMs: 500, backoff: "exponential" } : undefined })} />
                <span className="text-xs text-muted-foreground">{step.retry ? "enabled" : "off"}</span>
              </div>
            </div>
            {step.retry && (
              <>
                <Field label="Max attempts (1-5)" id={`${id}-ma`}>
                  <Input id={`${id}-ma`} type="number" min={1} max={5} value={step.retry.maxAttempts} onChange={(e) => patch({ retry: { ...step.retry!, maxAttempts: num(e.target.value) ?? 1 } })} />
                </Field>
                <Field label="Backoff (ms)" id={`${id}-bm`}>
                  <Input id={`${id}-bm`} type="number" min={0} value={step.retry.backoffMs} onChange={(e) => patch({ retry: { ...step.retry!, backoffMs: num(e.target.value) ?? 0 } })} />
                </Field>
                <Field label="Backoff type" id={`${id}-bt`}>
                  <select id={`${id}-bt`} className={selectClass} value={step.retry.backoff} onChange={(e) => patch({ retry: { ...step.retry!, backoff: e.target.value } })}>
                    <option value="fixed">fixed</option>
                    <option value="exponential">exponential</option>
                  </select>
                </Field>
              </>
            )}
            {step.onError === "fallback" && (
              <div className="sm:col-span-3">
                <JsonField id={`${id}-fb`} label="fallbackOutput (JSON)" value={step.fallbackOutput} rows={3} onChange={(v) => patch({ fallbackOutput: v === undefined ? null : v })} />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function InputsBuilder({ draft, commit }: { draft: Draft; commit: Commit }) {
  return (
    <Panel>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-semibold">Inputs</h3>
        <Button variant="outline" size="sm" onClick={() => commit((d) => void d.inputs.push({ name: `field${d.inputs.length + 1}`, label: "New field", type: "string", required: false }))}>
          <Plus /> Add input
        </Button>
      </div>
      {draft.inputs.length === 0 && <p className="text-sm text-muted-foreground">No inputs. The workflow runs without a form.</p>}
      <div className="space-y-3">
        {draft.inputs.map((f, i) => {
          const field = f as unknown as InputField;
          const set = (patch: Record<string, unknown>) =>
            commit((d) => {
              d.inputs[i] = { ...d.inputs[i], ...patch };
              for (const k of Object.keys(d.inputs[i])) if (d.inputs[i][k] === undefined) delete d.inputs[i][k];
            });
          return (
            <div key={i} className="grid gap-3 rounded-xl border p-3 sm:grid-cols-6">
              <Field label="Name" id={`in${i}-n`}>
                <Input id={`in${i}-n`} className="font-mono text-xs" value={String(f.name ?? "")} onChange={(e) => set({ name: e.target.value })} />
              </Field>
              <Field label="Label" id={`in${i}-l`}>
                <Input id={`in${i}-l`} value={String(f.label ?? "")} onChange={(e) => set({ label: e.target.value })} />
              </Field>
              <Field label="Type" id={`in${i}-t`}>
                <select id={`in${i}-t`} className={selectClass} value={String(f.type ?? "string")} onChange={(e) => set({ type: e.target.value, options: e.target.value === "select" ? (field.options ?? ["option1", "option2"]) : undefined })}>
                  {["string", "number", "boolean", "select", "email", "url"].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </Field>
              <Field label="Default" id={`in${i}-d`}>
                <Input id={`in${i}-d`} value={f.default === undefined || f.default === null ? "" : String(f.default)} onChange={(e) => set({ default: e.target.value === "" ? undefined : field.type === "number" ? (num(e.target.value) ?? e.target.value) : field.type === "boolean" ? e.target.value === "true" : e.target.value })} />
              </Field>
              {field.type === "select" ? (
                <Field label="Options (comma separated)" id={`in${i}-o`}>
                  <Input id={`in${i}-o`} value={(field.options ?? []).join(",")} onChange={(e) => set({ options: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} />
                </Field>
              ) : (
                <div />
              )}
              <div className="flex items-end justify-between gap-2 pb-1">
                <label className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" className="size-4 accent-[oklch(0.511_0.262_277)]" checked={!!f.required} onChange={(e) => set({ required: e.target.checked })} /> Required
                </label>
                <Button variant="ghost" size="icon-sm" aria-label="Remove input" onClick={() => commit((d) => void d.inputs.splice(i, 1))}>
                  <Trash2 className="text-destructive" />
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function OutputBuilder({ draft, commit }: { draft: Draft; commit: Commit }) {
  const entries = Object.entries(draft.output);
  const rebuild = (list: [string, string][]) =>
    commit((d) => {
      d.output = Object.fromEntries(list);
    });
  return (
    <Panel>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-semibold">Output mapping</h3>
        <Button variant="outline" size="sm" onClick={() => rebuild([...entries, [`key${entries.length + 1}`, "{{ }}"]])}>
          <Plus /> Add key
        </Button>
      </div>
      {entries.length === 0 && <p className="text-sm text-muted-foreground">No output mapping — the run output will be an empty object.</p>}
      <div className="space-y-2">
        {entries.map(([k, v], i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-[12rem_1fr_auto]">
            <Input aria-label="Output key" className="font-mono text-xs" value={k} onChange={(e) => rebuild(entries.map((x, j) => (j === i ? [e.target.value, x[1]] : x)))} />
            <Input aria-label="Output template" className="font-mono text-xs" value={v} onChange={(e) => rebuild(entries.map((x, j) => (j === i ? [x[0], e.target.value] : x)))} />
            <Button variant="ghost" size="icon-sm" aria-label="Remove output key" onClick={() => rebuild(entries.filter((_, j) => j !== i))}>
              <Trash2 className="text-destructive" />
            </Button>
          </div>
        ))}
      </div>
    </Panel>
  );
}

/* --------------------------------- editor --------------------------------- */
export function WorkflowEditor({ workflowId, initial, embedded }: { workflowId?: string; initial?: WorkflowDefinition; embedded?: boolean }) {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const initialDraft = useMemo(() => normalize((initial ?? BLANK) as unknown as Record<string, unknown>), [initial]);
  const [text, setText] = useState(() => JSON.stringify(initialDraft, null, 2));
  const [tab, setTab] = useState("json");
  const [gallery, setGallery] = useState(false);
  const [refIssues, setRefIssues] = useState<RefIssue[] | null>(null);
  const [serverIssues, setServerIssues] = useState<string[]>([]);
  const [saving, setSaving] = useState<null | "save" | "test">(null);
  const [savedId, setSavedId] = useState(workflowId);
  const [runTarget, setRunTarget] = useState<{ id: string; inputs: InputField[] } | null>(null);
  const [draft, setDraft] = useState<Draft>(initialDraft);

  const analysis = useMemo(() => analyze(text), [text]);
  const commit: Commit = (mutate) => {
    const next = structuredClone(draft);
    mutate(next);
    setDraft(next);
    setText(JSON.stringify(next, null, 2));
    setRefIssues(null);
  };

  function updateJson(value: string) {
    setText(value);
    setRefIssues(null);
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) setDraft(normalize(parsed as Record<string, unknown>));
    } catch {
      // Keep the last valid form-builder draft while the JSON is being edited.
    }
  }

  function addTemplate(t: (typeof TEMPLATES)[number]) {
    commit((d) => void d.steps.push(t.make(uniqueId(t.key === "http" ? "fetchData" : t.key === "notify" ? "notifyTeam" : t.key === "condition" ? "checkCondition" : "transformData", d.steps))));
    toast.success(`Inserted “${t.label}” step`);
    setGallery(false);
  }

  function dryValidate() {
    if (!analysis.data) {
      toast.error("Fix the validation errors first — references can only be checked on a valid definition");
      return;
    }
    const issues = validateReferences(analysis.data);
    setRefIssues(issues);
    if (issues.length === 0) toast.success("All {{ references }} resolve to existing inputs and earlier steps");
    else toast.warning(`${issues.length} reference problem${issues.length === 1 ? "" : "s"} found`);
  }

  async function save(testRun: boolean) {
    if (!analysis.data) {
      toast.error(analysis.syntax ? analysis.syntax.message : "The definition has validation errors");
      return;
    }
    setSaving(testRun ? "test" : "save");
    setServerIssues([]);
    try {
      const res = savedId ? await send<{ workflow: { id: string } }>(`/api/workflows/${savedId}`, "PUT", analysis.data) : await send<{ workflow: { id: string } }>("/api/workflows", "POST", analysis.data);
      const id = res.workflow.id;
      setSavedId(id);
      toast.success(savedId ? "Workflow saved" : "Workflow created");
      if (testRun) setRunTarget({ id, inputs: analysis.data.inputs });
      else if (embedded) router.refresh();
      else router.push(`/workflows/${id}`);
      router.refresh();
    } catch (e) {
      if (e instanceof ClientApiError && Array.isArray(e.details)) setServerIssues((e.details as ValidationIssue[]).map((d) => `${d.pathText}: ${d.message}`));
      toast.error(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(null);
    }
  }

  const problemCount = (analysis.syntax ? 1 : 0) + analysis.issues.length;
  const jsonExtensions = useMemo(() => [jsonLang(), schemaLinter, lintGutter(), EditorView.lineWrapping], []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => setGallery(!gallery)} aria-expanded={gallery}>
            <Sparkles /> Insert template
          </Button>
          <Button variant="outline" onClick={dryValidate}>
            <ShieldCheck /> Dry validation
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" disabled={!!saving || problemCount > 0} onClick={() => save(false)}>
            {saving === "save" ? <Loader2 className="animate-spin" /> : <Save />} Save
          </Button>
          <Button disabled={!!saving || problemCount > 0} onClick={() => save(true)} className="bg-accent-gradient text-white hover:opacity-90">
            {saving === "test" ? <Loader2 className="animate-spin" /> : <Save />} Save &amp; test run
          </Button>
        </div>
      </div>

      {gallery && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {TEMPLATES.map((t) => (
            <button key={t.key} type="button" onClick={() => addTemplate(t)} className="rounded-2xl border bg-card p-4 text-left transition-colors hover:border-primary/50">
              <p className="font-medium">{t.label}</p>
              <p className="text-xs text-muted-foreground">{t.hint}</p>
              <p className="mt-2 text-xs text-primary">Add to workflow →</p>
            </button>
          ))}
        </div>
      )}

      <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
        <TabsList>
          <TabsTrigger value="json">JSON editor</TabsTrigger>
          <TabsTrigger value="form">Form builder</TabsTrigger>
        </TabsList>
        <TabsContent value="json">
          <div className="overflow-hidden rounded-2xl border">
            <CodeMirror value={text} height="520px" theme={resolvedTheme === "dark" ? "dark" : "light"} extensions={jsonExtensions} onChange={updateJson} basicSetup={{ lineNumbers: true, foldGutter: true, highlightActiveLine: true }} aria-label="Workflow definition JSON" />
          </div>
        </TabsContent>
        <TabsContent value="form">
          {analysis.syntax && <p className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm">The JSON has a syntax error, so the form shows the last valid version. Fix the JSON to keep editing here.</p>}
          <div className={cn("space-y-4", analysis.syntax && "pointer-events-none opacity-50")}>
            <Panel>
              <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
                <Field label="Workflow name" id="wf-name">
                  <Input id="wf-name" value={draft.name} onChange={(e) => commit((d) => void (d.name = e.target.value))} />
                </Field>
                <Field label="Icon" id="wf-icon">
                  <select id="wf-icon" className={selectClass} value={draft.icon} onChange={(e) => commit((d) => void (d.icon = e.target.value))}>
                    {WORKFLOW_ICONS.map((i) => (
                      <option key={i}>{i}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="mt-3">
                <Field label="Description" id="wf-desc">
                  <textarea id="wf-desc" rows={2} className={cn(textareaClass, "font-sans text-sm")} value={draft.description} onChange={(e) => commit((d) => void (d.description = e.target.value))} />
                </Field>
              </div>
            </Panel>
            <InputsBuilder draft={draft} commit={commit} />
            <Panel>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">Steps</h3>
                <div className="flex flex-wrap gap-2">
                  {STEP_TYPES.map((t) => (
                    <Button key={t} variant="outline" size="sm" onClick={() => commit((d) => void d.steps.push({ id: uniqueId(t.replace(/_(\w)/g, (_, c: string) => c.toUpperCase()), d.steps), name: STEP_TYPE_META[t].label, type: t, config: structuredClone(DEFAULT_CONFIG[t]), onError: "stop" }))}>
                      <Plus /> {STEP_TYPE_META[t].label}
                    </Button>
                  ))}
                </div>
              </div>
              {draft.steps.length === 0 && <p className="text-sm text-muted-foreground">No steps yet — add one above.</p>}
              <div className="space-y-2">
                {draft.steps.map((s, i) => (
                  <StepCard key={i} step={s} i={i} total={draft.steps.length} commit={commit} />
                ))}
              </div>
            </Panel>
            <OutputBuilder draft={draft} commit={commit} />
          </div>
        </TabsContent>
      </Tabs>

      <Panel className={cn("p-4", problemCount === 0 && "border-emerald-500/30")} >
        <div className="flex items-center gap-2 text-sm font-medium" role="status">
          {problemCount === 0 ? (
            <>
              <CheckCircle2 className="size-4 text-emerald-500" /> Definition is valid
            </>
          ) : (
            <>
              <AlertCircle className="size-4 text-destructive" /> {problemCount} problem{problemCount === 1 ? "" : "s"}
            </>
          )}
        </div>
        {(analysis.syntax || analysis.issues.length > 0) && (
          <ul className="mt-3 space-y-1.5 text-sm">
            {analysis.syntax && (
              <li className="flex gap-2">
                <span className="shrink-0 rounded bg-red-500/10 px-1.5 font-mono text-xs text-red-600">line {analysis.syntax.line}</span>
                <span>{analysis.syntax.message}</span>
              </li>
            )}
            {analysis.issues.map((i, k) => (
              <li key={k} className="flex gap-2">
                <span className="shrink-0 rounded bg-red-500/10 px-1.5 font-mono text-xs text-red-600">line {i.line}</span>
                <span>
                  <span className="font-mono text-xs text-muted-foreground">{i.pathText || "(root)"}</span> — {i.message}
                </span>
              </li>
            ))}
          </ul>
        )}
        {serverIssues.length > 0 && (
          <ul className="mt-3 space-y-1 text-sm text-destructive">
            {serverIssues.map((s, k) => (
              <li key={k}>Server: {s}</li>
            ))}
          </ul>
        )}
        {refIssues && (
          <div className="mt-3 border-t pt-3">
            <p className="mb-1.5 flex items-center gap-1.5 text-sm font-medium">
              {refIssues.length === 0 ? <CheckCircle2 className="size-4 text-emerald-500" /> : <TriangleAlert className="size-4 text-amber-500" />}
              Dry validation: {refIssues.length === 0 ? "all references are valid" : `${refIssues.length} issue(s)`}
            </p>
            <ul className="space-y-1 text-sm">
              {refIssues.map((r, k) => (
                <li key={k}>
                  <span className="font-mono text-xs text-muted-foreground">{r.location}</span> — {r.message}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Panel>

      {runTarget && (
        <RunDialog
          open
          onOpenChange={(o) => {
            if (!o) {
              const id = runTarget.id;
              setRunTarget(null);
              if (!embedded) router.push(`/workflows/${id}`);
            }
          }}
          endpoint={`/api/workflows/${runTarget.id}/run`}
          inputs={runTarget.inputs}
          title="Test run"
          description="Saved. Provide inputs to start a test run."
        />
      )}
    </div>
  );
}
