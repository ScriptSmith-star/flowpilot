# FlowPilot — workflow automation that actually runs

FlowPilot is a working workflow-automation app: define a workflow as JSON (or with a form builder), run it, watch every step execute **live**, and recover from failures with retries, timeouts, fallbacks, re-runs and **resume-from-failed-step**. Every run and every step attempt is persisted.

> Built as a portfolio piece to show business-process automation end to end. Only the **Outbox** (email/Slack) is simulated — and the UI says so. Everything else (HTTP calls, JSONata, retries, timeouts, cancellation, persistence) is real.

## Screenshots

| Dashboard | Live run timeline | Step drawer |
| --- | --- | --- |
| `docs/screenshots/dashboard.png` _(placeholder)_ | `docs/screenshots/run-live.png` _(placeholder)_ | `docs/screenshots/step-drawer.png` _(placeholder)_ |
| **Workflow editor** | **Docs guide** | **Outbox** |
| `docs/screenshots/editor.png` _(placeholder)_ | `docs/screenshots/docs.png` _(placeholder)_ | `docs/screenshots/outbox.png` _(placeholder)_ |

## Quick start

```bash
npm install
npm run db:push     # create tables in PostgreSQL (DATABASE_URL in .env)
npm run seed        # 3 demo workflows + historical runs (also auto-runs on first boot of an empty DB)
npm run dev         # http://localhost:3000
npm test            # engine unit tests (vitest)
```

Copy `.env.example` to `.env` if you don't have one. No API keys are needed.

> **Stack note:** the spec asked for SQLite/libSQL. This project ships on **PostgreSQL via Drizzle ORM** because that is what the target sandbox/host provides (Next.js 16 App Router, TypeScript strict, Tailwind v4, shadcn/ui, recharts, framer-motion, zod, JSONata, SWR). The engine itself is database-agnostic: it talks to an `EngineStore` interface (`src/lib/engine/types.ts`); swapping the store implementation in `src/lib/db/queries.ts` is all that is needed for another database.

## Architecture

```mermaid
flowchart LR
  UI[Next.js UI<br/>SWR polling 1s] -->|REST + zod| API[Route handlers /api/*]
  API --> SVC[engine/service.ts<br/>startRun · rerun · resume · cancel]
  SVC -->|insert queued run + pending steps| DB[(PostgreSQL<br/>workflows · runs · step_runs · outbox)]
  SVC -.setImmediate.-> RUN[engine/runner.ts<br/>executeRun]
  RUN --> REG{{Step registry<br/>http · transform · condition<br/>delay · notify · log}}
  RUN --> RETRY[retry.ts<br/>timeout · backoff · abort]
  RUN --> TPL[template.ts<br/>{{ }} + JSONata]
  RUN -->|persist after every state change| DB
  REG --> DEMO[/api/demo/* via internal:/]
  REG --> NET[(Public internet<br/>SSRF-guarded)]
  REG --> OUT[(Outbox table)]
```

```
src/
  app/                     pages + API route handlers
  components/              UI (shadcn/ui primitives in components/ui)
  db/schema.ts             Drizzle tables
  lib/engine/              runner, template, retry, ssrf, registry, steps/*, resume, service
  lib/db/queries.ts        queries + Postgres EngineStore
  lib/validation/          zod schemas, input coercion, reference checker, JSON locator
  lib/seed/                seed workflows + historical runs
  lib/demo/handlers.ts     flaky / always-fail / echo / slow demo endpoints
scripts/seed.ts            `npm run seed`
tests/                     vitest: template, retry, runner (onError), resume, ssrf, seeds, docs
```

## How the engine works

1. **Start** — `startRun` validates input, persists `Run(queued)` plus one `StepRun(pending)` per step, returns the `runId` immediately and schedules `executeRun` with `setImmediate`.
2. **Execute** — steps run strictly in order. Before a step: `StepRun(running)`; after it: output/error/duration/logs. Everything is written to the DB as it happens, so the UI (polling `GET /api/runs/:id` every second while active) shows live progress.
3. **Templates** — `{{ … }}` inside any config string. A plain path (`steps.a.output.b`) is looked up strictly and throws `Unknown reference: …` when missing; anything else is evaluated as JSONata. A string that is a single placeholder keeps the value's type.
4. **Retry/timeout** — `runWithRetry` wraps each attempt in an `AbortController` timeout (default 15 s). Failures set `retrying`, wait `fixed` or `exponential` backoff, and every attempt's error is appended to the step log. Non-retryable errors (bad config, unknown reference, SSRF block, 4xx) are not retried.
5. **onError** — `stop` fails the run and marks later steps `skipped`; `continue` keeps going (run ends `partial`); `fallback` uses `fallbackOutput` (run ends `partial`). A false `condition` follows its `onFalse` (`skip_remaining` ends the run early as a success).
6. **Cancel** — an `AbortController` per active run is checked between steps and aborts the in-flight step.
7. **Re-run / Resume** — rerun reuses the stored input and workflow snapshot. Resume (`planResume`) reuses the outputs of all steps before the first failed one (shown as “success (reused)”) and executes from the failed step on.
8. **Crash safety** — `instrumentation.ts` marks runs left in `running`/`queued` as `failed` with “Server restarted during execution” on boot.
9. **SSRF** — `http_request` resolves DNS and blocks loopback/private/link-local ranges (also on every redirect hop). The built-in `/api/demo/*` endpoints are reachable only through the `internal:` prefix, which dispatches in-process.

## How to add a step type (plugin-style registry)

Create `src/lib/engine/steps/my-step.ts`:

```ts
import { z } from "zod";
import { registerStep } from "../registry";

registerStep({
  type: "uppercase",
  label: "Uppercase",
  description: "Uppercases a string",
  configSchema: z.object({ text: z.string() }),
  // optional: resolveConfig(ctx, config) — default resolves every string as a {{template}}
  async execute(ctx, config) {
    ctx.log(`Uppercasing ${config.text.length} chars`);
    return { output: { text: config.text.toUpperCase() } };
  },
});
```

Then import it in `steps/index.ts` and add a matching entry to the `stepSchema` union and `STEP_TYPE_META` (for the UI). `ctx` gives you `resolve`, `evaluate`, `signal` (honour it for cancellation/timeouts), `log`, `services.addOutbox` and the run context.

## Deploy

FlowPilot executes runs **in-process on the Node server after the HTTP response is returned**, so it must run on a **long-running Node host** (Docker, Railway, Render, Fly.io, a VM). Serverless platforms that freeze the process after the response (e.g. Vercel functions) are not suitable.

```bash
docker build -t flowpilot .
docker run -p 3000:3000 -e DATABASE_URL=postgresql://user:pass@host:5432/db flowpilot
```

The container pushes the schema on start and the server seeds an empty database (`AUTO_SEED=false` disables this). Run a single instance (cancellation uses in-process controllers).

## Demo script (5 minutes for a client)

1. **Dashboard (30 s)** — KPIs, runs-over-time, status donut, onboarding checklist. “Everything here is real history from the database.”
2. **Happy path (45 s)** — Workflows → *New Lead Processing* → Run. Watch the timeline fill in. Open a step: resolved input, output, attempt log. Open the **Outbox** to see the simulated sales + welcome emails.
3. **Retries live (60 s)** — *Resilient API Demo* → `recovers-after-retries`. The “Call flaky service” step goes **retrying → success** (attempt 3/4); open its drawer to see each failed attempt logged with exponential backoff.
4. **Failure + resume (90 s)** — run `fails-hard`. The run **fails**, the last step is **skipped**. Click **Resume with new input**, choose `recovers-after-retries`: earlier steps show **success (reused)**, only the failed step re-executes, and the new run links back to the original.
5. **Partial (20 s)** — run `continue-on-error`: status **partial** (orange) because the optional call failed but was tolerated.
6. **Build your own (60 s)** — Docs → *Complete example* → **Import**. The editor opens prefilled; break a reference to see inline errors with line numbers, press **Dry validation**, then **Save & test run**.
7. **Close (15 s)** — Runs page: filter by status, re-run any run; mention that restarting the server keeps all history.

## Testing

`npm test` runs vitest: template resolution, retry/backoff, onError behaviours, cancellation, resume planning and reuse, SSRF guard, input validation, reference checking, the three seed workflows (with mocked network) and every docs example (offline).
