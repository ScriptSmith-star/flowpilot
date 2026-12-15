import { ArrowRight, Download } from "lucide-react";
import Link from "next/link";
import { CodeBlock, FieldTable } from "@/components/code-block";
import { CopyButton } from "@/components/copy-button";
import { buttonVariants } from "@/components/ui/button";
import { EXAMPLES } from "@/lib/docs-examples";
import { cn } from "@/lib/utils";

export const metadata = { title: "Guide: add a workflow" };

const TOC = [
  ["concepts", "1. Concept overview"],
  ["inputs", "2. Define inputs"],
  ["steps", "3. Add steps"],
  ["references", "4. Reference data"],
  ["errors", "5. Error handling"],
  ["outputs", "6. Define outputs"],
  ["testing", "7. Test, history, re-run"],
  ["example", "8. Complete example"],
];

const json = (o: unknown) => JSON.stringify(o, null, 2);
const stepOf = (key: string) => json(EXAMPLES[key].definition.steps[0]);

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24 border-b py-8 first:pt-0 last:border-0">
      <h2 className="mb-3 text-xl font-semibold tracking-tight">{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-muted-foreground [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_code]:text-foreground [&_h3]:mt-6 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-foreground [&_strong]:text-foreground">{children}</div>
    </section>
  );
}

function Flow({ items }: { items: { label: string; tone?: string }[] }) {
  return (
    <div className="my-4 flex flex-wrap items-center gap-2 text-xs">
      {items.map((it, i) => (
        <span key={i} className="flex items-center gap-2">
          <span className={cn("rounded-lg border px-2.5 py-1.5 font-medium", it.tone ?? "bg-card")}>{it.label}</span>
          {i < items.length - 1 && <ArrowRight className="size-3.5 text-muted-foreground" />}
        </span>
      ))}
    </div>
  );
}

export default function DocsPage() {
  const complete = EXAMPLES.complete;
  return (
    <div>
      <div className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight">
          How to add a <span className="text-accent-gradient">new workflow</span>
        </h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">A step-by-step guide from an empty page to a tested, recoverable automation. Every example below runs offline against the built-in demo endpoints — click <strong>Try it</strong> to open it in the editor.</p>
      </div>
      <div className="grid gap-10 lg:grid-cols-[14rem_1fr]">
        <aside className="lg:sticky lg:top-24 lg:h-fit">
          <nav aria-label="Table of contents" className="rounded-2xl border bg-card p-3 text-sm">
            <p className="px-2 pb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">On this page</p>
            <ul className="space-y-0.5">
              {TOC.map(([id, label]) => (
                <li key={id}>
                  <a href={`#${id}`} className="block rounded-lg px-2 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </aside>

        <article className="min-w-0 max-w-3xl">
          <Section id="concepts" title="1. Concept overview">
            <p>
              A <strong>workflow</strong> is a JSON document: a list of <strong>inputs</strong> (the form shown when you run it), an ordered list of <strong>steps</strong> executed one after another, and an <strong>output</strong> mapping that builds the final result.
            </p>
            <p>Every run keeps a snapshot of the definition it executed, so editing a workflow later never rewrites history. While a run executes, each step can read the <strong>context</strong>:</p>
            <FieldTable
              rows={[
                ["input.<field>", "any", "Values entered when the run was started"],
                ["steps.<id>.output", "any", "Output of a previous step"],
                ["steps.<id>.status", "string", "success | failed | skipped"],
                ["run.id / run.startedAt", "string", "Identity of the current run"],
              ]}
            />
            <Flow items={[{ label: "Inputs" }, { label: "Step 1" }, { label: "Step 2" }, { label: "Step n" }, { label: "Output", tone: "bg-primary/10 text-primary" }]} />
          </Section>

          <Section id="inputs" title="2. Define inputs">
            <p>Each input becomes a validated form field. Types: <code>string</code>, <code>number</code>, <code>boolean</code>, <code>select</code>, <code>email</code>, <code>url</code>. Optional inputs that are left empty resolve to <code>null</code> (or their default).</p>
            <CodeBlock title="inputs" code={json(EXAMPLES.complete.definition.inputs.slice(3))} tryExample="complete" />
            <FieldTable
              rows={[
                ["name", "slug", "Letters, numbers, underscores — used as input.<name>"],
                ["label", "string", "Shown in the run form"],
                ["type", "enum", "string | number | boolean | select | email | url"],
                ["required", "boolean", "Blocks the run when empty (unless a default exists)"],
                ["default", "string | number | boolean", "Prefilled value"],
                ["options", "string[]", "Required for select"],
              ]}
            />
          </Section>

          <Section id="steps" title="3. Add steps">
            <p>Steps run strictly in order. Each has an <code>id</code> (unique slug), a <code>name</code>, a <code>type</code>, a type-specific <code>config</code> and optional <code>retry</code>, <code>timeoutMs</code>, <code>onError</code> and <code>fallbackOutput</code>.</p>

            <h3>http_request</h3>
            <p>Calls an HTTP endpoint and fails on any non-2xx response. Output: <code>{"{ status, headers, data }"}</code>. Private and local addresses are blocked (SSRF protection); use the <code>internal:</code> prefix for the built-in <code>/api/demo/*</code> endpoints.</p>
            <FieldTable rows={[["method", "GET|POST|PUT|PATCH|DELETE", "Default GET"], ["url", "string (templated)", "http(s):// or internal:/api/demo/…"], ["headers", "object", "Header values can be templated"], ["body", "any (templated)", "Objects are sent as JSON"], ["expects", "json | text", "How to parse the response (default json)"]]} />
            <CodeBlock title="http_request step" code={stepOf("http-fetch")} tryExample="http-fetch" />

            <h3>transform</h3>
            <p>Evaluates a <a className="text-primary hover:underline" href="https://docs.jsonata.org" target="_blank" rel="noreferrer">JSONata</a> expression against the context. The result is the step output. Expressions are sandboxed — no <code>eval</code>.</p>
            <FieldTable rows={[["expression", "JSONata", "Not a template: write plain JSONata, no {{ }}"]]} />
            <CodeBlock title="transform step" code={stepOf("transform")} tryExample="transform" />

            <h3>condition</h3>
            <p>Evaluates a JSONata boolean. Output: <code>{"{ result }"}</code>. When false, <code>onFalse</code> decides: <code>skip_remaining</code> (finish early as a success), <code>continue</code>, or <code>fail</code>.</p>
            <FieldTable rows={[["expression", "JSONata boolean", "e.g. input.score >= 70"], ["onFalse", "skip_remaining | continue | fail", "Default skip_remaining"]]} />
            <CodeBlock title="condition step" code={json(EXAMPLES.condition.definition.steps[0])} tryExample="condition" />

            <h3>delay</h3>
            <p>Waits <code>ms</code> milliseconds (capped at 10 000). Output: <code>{"{ waitedMs }"}</code>.</p>
            <CodeBlock title="delay step" code={json({ id: "pause", name: "Wait half a second", type: "delay", config: { ms: 500 } })} />

            <h3>notify</h3>
            <p><strong>Simulated.</strong> Writes a message to the in-app <Link className="text-primary hover:underline" href="/outbox">Outbox</Link> — nothing is actually emailed. Output: <code>{"{ messageId }"}</code>.</p>
            <FieldTable rows={[["to", "string (templated)", "Recipient"], ["subject", "string (templated)", ""], ["body", "string (templated)", "Plain text"]]} />
            <CodeBlock title="notify step" code={stepOf("notify")} tryExample="notify" />

            <h3>log</h3>
            <p>Writes a line to the step log. Output: <code>{"{ message }"}</code>.</p>
            <CodeBlock title="log step" code={json({ id: "note", name: "Write a log line", type: "log", config: { message: "Processed {{input.name}}" } })} />
          </Section>

          <Section id="references" title="4. Reference data between steps">
            <p>Anywhere a value is templated you can use <code>{"{{ … }}"}</code>. A simple path like <code>{"{{ steps.fetchRates.output.data.rates }}"}</code> is resolved strictly — a missing value fails the step with <code>Unknown reference: steps.fetchRates.output.foo</code>. Anything else inside the braces is evaluated as JSONata. If a string is <em>only</em> one placeholder the value keeps its type (number, object, array…); otherwise values are interpolated as text.</p>
            <CodeBlock
              title="Templates"
              code={`"https://open.er-api.com/v6/latest/{{input.baseCurrency}}"      // interpolation
"{{ steps.calc.output }}"                                         // keeps the object
"{{ input.score >= 70 ? 'pass' : 'fail' }}"                      // JSONata inside
"{{ $exists(steps.maybe.output) ? steps.maybe.output.id : null }}" // guard optional steps`}
              />
            <h3>JSONata cheat sheet</h3>
            <FieldTable
              rows={[
                ["a.b.c", "path", "Navigate objects; arrays are mapped automatically"],
                ["a & \" \" & b", "string", "Concatenate; $uppercase, $lowercase, $trim, $split, $join, $substring, $contains"],
                ["cond ? x : y", "conditional", "Ternary; = (equals), != , and , or"],
                ["$map(arr, function($v){ … })", "map", "Also $filter, $reduce, $count, $sum, $sort"],
                ["$each(obj, function($v,$k){ … })", "object→array", "Turn { EUR: 0.9 } into rows"],
                ["$exists(x)", "test", "True when a path resolves to a value"],
                ["[ expr ]", "force array", "Avoids single-item arrays collapsing to a scalar"],
              ]}
            />
          </Section>

          <Section id="errors" title="5. Error handling">
            <p>Every step can be hardened without writing code:</p>
            <FieldTable
              rows={[
                ["retry", "{ maxAttempts 1-5, backoffMs, backoff fixed|exponential }", "Retries retryable failures (network errors, 5xx, 408/429, timeouts). Each attempt is logged."],
                ["timeoutMs", "number (default 15000)", "Per-attempt limit enforced with an AbortController"],
                ["onError", "stop | continue | fallback", "What to do after the last attempt fails"],
                ["fallbackOutput", "any", "Used as the step output when onError = fallback"],
              ]}
            />
            <Flow
              items={[
                { label: "Attempt" },
                { label: "Fails?", tone: "bg-amber-500/10" },
                { label: "Attempts left? → wait (backoff) → retry", tone: "bg-amber-500/10" },
                { label: "Out of attempts", tone: "bg-red-500/10" },
                { label: "onError" },
              ]}
            />
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ["stop", "Run fails, remaining steps are skipped. Resume is available.", "border-red-500/30 bg-red-500/5"],
                ["continue", "Step is marked failed, the run keeps going and ends partial.", "border-orange-500/30 bg-orange-500/5"],
                ["fallback", "fallbackOutput becomes the output; the run ends partial.", "border-orange-500/30 bg-orange-500/5"],
              ].map(([k, d, c]) => (
                <div key={k} className={cn("rounded-xl border p-3", c)}>
                  <p className="font-mono text-xs font-semibold text-foreground">onError: {k}</p>
                  <p className="mt-1 text-xs">{d}</p>
                </div>
              ))}
            </div>
            <CodeBlock title="Retry + fallback" code={stepOf("retry-fallback")} tryExample="retry-fallback" />
          </Section>

          <Section id="outputs" title="6. Define outputs">
            <p>The <code>output</code> object maps keys to templates evaluated after the last step (only when the run did not fail). It is shown in the <strong>Final output</strong> panel; arrays of flat objects render as tables.</p>
            <CodeBlock title="output" code={json(complete.definition.output)} />
          </Section>

          <Section id="testing" title="7. Test, view history, re-run and resume">
            <ul className="list-disc space-y-1.5 pl-5">
              <li><strong>Dry validation</strong> in the editor checks that every reference points to an existing input or an <em>earlier</em> step. <strong>Save &amp; test run</strong> saves and opens the run form.</li>
              <li>Open any run from <Link className="text-primary hover:underline" href="/runs">Runs</Link>. Click a step to see its resolved input, output, error, attempt log and timings.</li>
              <li><strong>Run again</strong> repeats the same input. <strong>Edit input &amp; re-run</strong> opens the form prefilled. Both link back to the original run.</li>
              <li><strong>Resume from failed step</strong> creates a new run that reuses the successful outputs of earlier steps (badge “success (reused)”) and executes from the failed step onward, using the original workflow snapshot.</li>
              <li><strong>Cancel</strong> stops a running run between steps and aborts the in-flight step.</li>
            </ul>
          </Section>

          <Section id="example" title="8. Complete example">
            <p>“{complete.title}” combines a JSONata transform, retries against a flaky service, a condition, an HTTP POST, two notifications and an output mapping. Import it to open the editor prefilled, then save and run it — no internet needed.</p>
            <div className="flex flex-wrap gap-2">
              <Link href="/workflows/new?example=complete" className={cn(buttonVariants(), "bg-accent-gradient text-white hover:opacity-90")}>
                <Download /> Import into the editor
              </Link>
              <CopyButton text={json(complete.definition)} label="Copy to clipboard" size="default" />
            </div>
            <CodeBlock title="Support Ticket Triage — workflow JSON" code={json(complete.definition)} tryExample="complete" />
          </Section>
        </article>
      </div>
    </div>
  );
}
