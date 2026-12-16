import { ArrowLeft, Check, Clock3, ShieldCheck, Terminal } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Panel, PageHeader } from "@/components/ui-bits";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const documents = {
  brief: {
    title: "Portfolio brief",
    description: "Three independent projects, built to solve operational problems and to be run locally.",
    label: "Overview",
    sections: [
      { title: "01 · FlowPilot", text: "A PostgreSQL-backed workflow builder and execution engine. Demonstrates orchestration, retries, cancellation, run history and recovery from failure. Start with Docker Compose." },
      { title: "02 · MarketLens", text: "A no-dependency Python analytics tool that validates a sample sales CSV and serves a date-filterable revenue dashboard and JSON endpoints." },
      { title: "03 · Northstar", text: "A local Python uptime monitor that runs bounded concurrent checks against an explicit trusted config, then exposes status and history." },
      { title: "The delivery stance", text: "The products include runnable demos, sample data/config, tests, scopes and a client-specific technical proposal. FlowPilot now has database-backed sign-in and tenant-scoped persistence; durable queue workers and production operational controls remain future work." },
    ],
  },
  scope: {
    title: "Scope & estimates",
    description: "MVP estimates with acceptance criteria and an explicit out-of-scope list.",
    label: "Planning",
    sections: [
      { title: "Estimated effort", text: "FlowPilot: 8–10 working days. MarketLens: 3–4 days. Northstar: 3–4 days. Portfolio delivery, documentation and QA: 2–3 days. Total initial estimate: 16–21 working days for one engineer." },
      { title: "In scope", text: "Executable local products, sample input, JSON APIs, tests, error handling, quality gates, independent setup instructions and limitations." },
      { title: "Out of scope", text: "Tenant self-service administration, SSO/advanced RBAC, durable queue workers, production SLA, real email/Slack delivery and private client-system integrations." },
      { title: "Acceptance", text: "A clean install runs without paid services; automated tests pass; invalid input is rejected clearly; demo failure paths remain observable; and each product documents its security and persistence boundary." },
    ],
  },
  proposal: {
    title: "Technical proposal · lead processing",
    description: "A solution tailored to sales teams that need traceable CRM intake and safe recovery.",
    label: "Client proposal",
    sections: [
      { title: "The problem", text: "Sales leads arrive with incomplete fields; enrichment and CRM outages create duplicate work; operators cannot see which steps succeeded." },
      { title: "Proposed MVP", text: "Validate name/email/company/budget; apply transparent rule-based scoring; enrich through one HTTP adapter; write to a CRM sandbox with an idempotency key; retain a versioned execution trace and allow operators to resume after a transient failure." },
      { title: "Architecture", text: "Next.js UI → validated API → workflow service → PostgreSQL-backed run history and isolated external adapters. Before go-live, move execution to a durable queue and complete secret management, retention policy, security review and operational alerting." },
      { title: "Delivery & acceptance", text: "8–10 working days after CRM sandbox access: contract and mapping, workflow and validation, integration/retry/idempotency, integration tests and runbook, then UAT. Invalid leads create no side effects; successful CRM writes are not replayed on resume; sensitive values are redacted from routine logs." },
    ],
  },
  guide: {
    title: "Independent install guide",
    description: "Run each product on its own; Python demos require no package installation or API key.",
    label: "Getting started",
    sections: [
      { title: "FlowPilot · full-stack app", text: "Requires Docker with Compose. Copy .env.example to .env, set a unique bootstrap admin email/password, then run docker compose up --build. Open http://localhost:3000/login. Stop with Ctrl+C; data is retained in the flowpilot-data volume." },
      { title: "MarketLens · Python CSV API", text: "cd projects/sales-insights && python3 -m sales_insights.app --port 8051. Open http://127.0.0.1:8051. Use --csv /path/to/sales.csv for another dataset." },
      { title: "Northstar · Python monitor", text: "cd projects/uptime-sentinel && python3 -m uptime_sentinel.app --port 8052. Edit config/targets.json to choose trusted endpoints before running." },
      { title: "Run all local quality checks", text: "From repository root: npm ci && npm run test:all. CI additionally runs the production build. Python unit tests use injected local probes and do not need public internet." },
      { title: "Security reminder", text: "FlowPilot workspace routes require authentication and tenant-scoped database queries. Use unique credentials and HTTPS, and complete a production security review before admitting untrusted workloads. Compose binds published ports to loopback only. FlowPilot runs in-process and is single-instance; Northstar checks only targets from its trusted local config." },
    ],
  },
} as const;

export function generateStaticParams() {
  return Object.keys(documents).map((document) => ({ document }));
}

export default async function PortfolioDocumentPage({ params }: { params: Promise<{ document: string }> }) {
  const { document } = await params;
  if (!Object.hasOwn(documents, document)) notFound();
  const doc = documents[document as keyof typeof documents];
  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      <Link href="/portfolio" className={cn(buttonVariants({ variant: "ghost" }), "-ml-3 w-fit")}><ArrowLeft /> Back to overview</Link>
      <PageHeader title={doc.title} description={doc.description} />
      <div className="flex items-center gap-2 text-xs font-semibold tracking-[.15em] text-primary uppercase"><Check className="size-4" /> {doc.label} · project-specific, scoped and runnable</div>
      <div className="grid gap-3 sm:grid-cols-2">
        {doc.sections.map((section, index) => <Panel key={section.title} className="min-h-36"><div className="flex items-start gap-3"><span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">{document === "scope" ? <Clock3 className="size-4" /> : document === "guide" && index === 0 ? <Terminal className="size-4" /> : document === "proposal" && index === 2 ? <ShieldCheck className="size-4" /> : <span className="font-mono text-xs">0{index + 1}</span>}</span><div><h2 className="font-semibold">{section.title}</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">{section.text}</p></div></div></Panel>)}
      </div>
      <Panel><p className="text-sm leading-6 text-muted-foreground">The full Persian documents are included in the repository: <code>SCOPE_ESTIMATES.fa.md</code>, <code>TECHNICAL_PROPOSAL.fa.md</code> and <code>PORTFOLIO_OVERVIEW.fa.md</code>.</p></Panel>
    </div>
  );
}
