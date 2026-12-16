# FlowPilot — workflow automation that actually runs

FlowPilot is a working workflow-automation app: define a workflow as JSON (or with a form builder), run it, watch every step execute **live**, and recover from failures with retries, timeouts, fallbacks, re-runs and **resume-from-failed-step**. Every run and every step attempt is persisted.

> Built as a portfolio piece to show business-process automation end to end. Only the **Outbox** (email/Slack) is simulated — and the UI says so. Everything else (HTTP calls, JSONata, retries, timeouts, cancellation, persistence) is real.
>
> **Security boundary:** workflow APIs and workspace pages require a database-backed login and every persisted workflow, run, step, dashboard, and outbox query is scoped to the active tenant. The first administrator is provisioned from `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`; use unique production credentials and HTTPS. Workflow executions run in-process, so deploy with appropriate resource limits and operational monitoring.

## Product highlights

- **A live control room:** operational KPIs, run history, status trends, reusable workflow cards, and a responsive navigation shell.
- **An explainable workflow builder:** JSON editor with schema-aware diagnostics and a visual form builder, plus dry reference validation before saving.
- **A real execution engine:** ordered steps, timeouts, bounded retries with backoff, cancellation, error policies, resumable failures, and persisted per-attempt logs.
- **A transparent demo boundary:** HTTP and data transforms execute for real; notification delivery is intentionally simulated and clearly labeled in the Outbox.

## Portfolio projects and FlowPilot demos

The `/portfolio` page presents three distinct runnable portfolio projects, with two live embedded Python demos and a captioned MP4 reel. Separately, FlowPilot ships three illustrative sample workflows (lead processing, daily currency report, and resilient API demo); these are demonstrations inside one FlowPilot product, not three separate FlowPilot products. Each portfolio project runs independently:

| Product | What it demonstrates | Run it |
| --- | --- | --- |
| FlowPilot | Full-stack workflow orchestration, retries and recovery | `cp .env.example .env && docker compose up --build` |
| MarketLens | Python CSV validation, sales aggregation, dashboard + JSON API | `cd projects/sales-insights && python3 -m sales_insights.app` |
| Northstar | Python concurrent endpoint monitoring, history + status API | `cd projects/uptime-sentinel && python3 -m uptime_sentinel.app` |

Compose starts the app, its two Python demo services, and PostgreSQL. All published HTTP ports bind to loopback (`127.0.0.1`) only; this limits accidental LAN/internet exposure but is **not authentication**. Open the portfolio at `http://localhost:3000/portfolio`, MarketLens at `http://localhost:8051`, and Northstar at `http://localhost:8052`. The Python projects use only the standard library. Their separate READMEs document endpoints, input formats and security boundaries.

`npm run test:all` runs the Node quality gates plus both offline Python test suites. GitHub Actions also runs a full dependency audit and the production web build. The project-specific scope estimate and tailored client proposal are in `SCOPE_ESTIMATES.fa.md` and `TECHNICAL_PROPOSAL.fa.md`.

## Quick start

Use Node.js 24 for local FlowPilot development (`.nvmrc`; enforced by `package.json`, CI, and Docker). For the **whole portfolio and all three live services**, Docker Compose is the shortest path:

```bash
cp .env.example .env
# Set a URL-safe POSTGRES_PASSWORD and unique bootstrap admin credentials in .env.
docker compose up --build
# The app container applies the idempotent SQL migration before startup.
# Published ports are loopback-only (127.0.0.1).
# Portfolio: http://localhost:3000/portfolio
# FlowPilot sign-in: http://localhost:3000/login
# MarketLens: http://localhost:8051
# Northstar: http://localhost:8052
```

For FlowPilot alone without Compose:

```bash
npm ci
cp .env.example .env  # set DATABASE_URL to PostgreSQL and replace the bootstrap credentials
npm run db:migrate
npm run seed
npm run dev
```

The Python projects can each run directly with Python 3.11+ and no package installation. No API keys are required.

## Authentication and workspace access

The first administrator is created on app startup from `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` after the SQL migration succeeds. Passwords are stored as salted scrypt hashes; browser sessions are random, database-backed, and stored by token hash. The administrator can create additional workspaces and provision user/admin accounts in **Workspace settings**; accounts are not emailed, so share initial passwords through a separate secure channel. Users can only read and execute data within a workspace they belong to, and workflow create/update/delete operations require the workspace admin role. `AUTH_COOKIE_SECURE` defaults to `true` in production and should stay enabled behind HTTPS; disable it only for local HTTP-only test setups.

The SQL migration assigns pre-existing workflows, runs, step runs, and outbox messages to the `tenant_default` workspace without deleting or rewriting their business data. New workspaces start with no data. The workflow engine still runs in-process, so use a single app instance until a durable worker/queue is introduced.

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
projects/sales-insights/   MarketLens: Python CSV analytics dashboard + API
projects/uptime-sentinel/  Northstar: Python uptime dashboard + API
scripts/seed.ts            `npm run seed`
scripts/test-all.sh        all Node + Python quality gates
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
9. **SSRF and payload limits** — `http_request` resolves DNS, blocks private/reserved/special-use IPv4 and IPv6 ranges, and pins the outbound socket to the exact checked DNS answers to prevent rebinding (rechecked on every redirect hop); empty DNS answers fail closed. Responses are capped at 1 MiB to keep a single workflow from exhausting server memory. Direct `/api/demo/*` route access requires a session; workflow steps using `internal:/api/demo/*` dispatch in-process without a network request.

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
docker run -p 127.0.0.1:3000:3000 \
  -e DATABASE_URL=postgresql://user:pass@host:5432/db \
  -e BOOTSTRAP_ADMIN_EMAIL=admin@example.com \
  -e BOOTSTRAP_ADMIN_PASSWORD='use-a-unique-12-character-or-longer-secret' \
  flowpilot
```

The container applies the explicit idempotent migration on start, and the server seeds an empty database (`AUTO_SEED=false` disables seeding). Run a single instance (cancellation uses in-process controllers). Compose and this example bind to loopback only. JSONata expressions run in a terminable Worker Thread with a 5-second deadline, V8 worker memory limits, a 2 MiB context cap, and run-cancellation termination. This is defense-in-depth, not a full OS/container sandbox; use infrastructure limits and review before admitting untrusted workloads.

## Demo script (5 minutes for a client)

1. **Dashboard (30 s)** — KPIs, runs-over-time, status donut, onboarding checklist. “Everything here is real history from the database.”
2. **Happy path (45 s)** — Workflows → *New Lead Processing* → Run. Watch the timeline fill in. Open a step: resolved input, output, attempt log. Open the **Outbox** to see the simulated sales + welcome emails.
3. **Retries live (60 s)** — *Resilient API Demo* → `recovers-after-retries`. The “Call flaky service” step goes **retrying → success** (attempt 3/4); open its drawer to see each failed attempt logged with exponential backoff.
4. **Failure + resume (90 s)** — run `fails-hard`. The run **fails**, the last step is **skipped**. Click **Resume with new input**, choose `recovers-after-retries`: earlier steps show **success (reused)**, only the failed step re-executes, and the new run links back to the original.
5. **Partial (20 s)** — run `continue-on-error`: status **partial** (orange) because the optional call failed but was tolerated.
6. **Build your own (60 s)** — Docs → *Complete example* → **Import**. The editor opens prefilled; break a reference to see inline errors with line numbers, press **Dry validation**, then **Save & test run**.
7. **Close (15 s)** — Runs page: filter by status, re-run any run; mention that restarting the server keeps all history.

## Testing

`npm run test:all` runs the Vitest and Python unit suites, TypeScript checks, ESLint, and Python compilation. The full suite and production build are run before deployment; the Compose integration test exercises auth, service routing, and restart recovery in CI. Docker is not installed in this local sandbox, so Compose integration has not been verified here. The unit and build checks do not substitute for a production security review. Regenerate the silent captioned reel with `pip install -r requirements-video.txt && python scripts/build-portfolio-video.py`.
