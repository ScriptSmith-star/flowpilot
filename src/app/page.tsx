import { Activity, AlertTriangle, CheckCircle2, Timer } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DashboardCharts } from "@/components/dashboard-charts-wrap";
import { OnboardingBanner } from "@/components/onboarding-banner";
import { RunsTable } from "@/components/runs-table";
import { formatDuration } from "@/lib/format";
import { PageHeader, Panel } from "@/components/ui-bits";
import { WorkflowCard } from "@/components/workflow-card";
import { buttonVariants } from "@/components/ui/button";
import { SEED_WORKFLOWS } from "@/lib/seed/workflows";
import { cn } from "@/lib/utils";
import type { WorkflowBody } from "@/lib/validation/workflow";
import { requirePageSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

function Kpi({ icon, label, value, hint, tone }: { icon: React.ReactNode; label: string; value: string; hint: string; tone: string }) {
  return (
    <Panel className="flex items-start gap-4">
      <div className={cn("flex size-10 items-center justify-center rounded-xl", tone)}>{icon}</div>
      <div>
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="mt-0.5 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
      </div>
    </Panel>
  );
}

export default async function DashboardPage() {
  if (!process.env.DATABASE_URL) redirect("/portfolio");
  const session = await requirePageSession();
  const { getDashboardStats, listWorkflows } = await import("@/lib/db/queries");
  const [stats, workflows] = await Promise.all([getDashboardStats(session.tenantId), listWorkflows(session.tenantId)]);
  const seedIds = new Set(SEED_WORKFLOWS.map((w) => w.id));
  const ranWorkflow = stats.recent.some((r) => !r.id.startsWith("run_seed_"));
  const builtWorkflow = workflows.some((w) => !seedIds.has(w.id));
  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Live overview of everything your workflows did in the last 7 days."
        actions={
          <Link href="/workflows" className={buttonVariants({ variant: "outline" })}>
            All workflows
          </Link>
        }
      />
      <OnboardingBanner ranWorkflow={ranWorkflow} builtWorkflow={builtWorkflow} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={<Activity className="size-5" />} label="Total runs (7d)" value={String(stats.total)} hint="All triggers included" tone="bg-primary/10 text-primary" />
        <Kpi icon={<CheckCircle2 className="size-5" />} label="Success rate" value={stats.successRate === null ? "—" : `${stats.successRate}%`} hint="Of finished runs" tone="bg-emerald-500/10 text-emerald-600" />
        <Kpi icon={<Timer className="size-5" />} label="Avg. duration" value={formatDuration(stats.avgDurationMs)} hint="Finished runs only" tone="bg-blue-500/10 text-blue-600" />
        <Kpi icon={<AlertTriangle className="size-5" />} label="Needs attention" value={String(stats.needsAttention)} hint="Failed runs — open one to resume" tone="bg-red-500/10 text-red-600" />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2">
          <h2 className="mb-3 font-semibold">Runs over time</h2>
          <DashboardCharts kind="bars" days={stats.days} distribution={stats.distribution} />
        </Panel>
        <Panel>
          <h2 className="mb-3 font-semibold">Status distribution</h2>
          <DashboardCharts kind="donut" days={stats.days} distribution={stats.distribution} />
        </Panel>
      </div>
      <Panel className="mt-6 p-0">
        <div className="flex items-center justify-between px-5 pt-5">
          <h2 className="font-semibold">Recent runs</h2>
          <Link href="/runs" className="text-sm text-primary hover:underline">
            View all
          </Link>
        </div>
        <div className="p-2">
          <RunsTable runs={stats.recent} />
        </div>
      </Panel>
      <div className="mt-8 mb-3 flex items-center justify-between">
        <h2 className="font-semibold">Quick run</h2>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {workflows.map((w) => (
          <WorkflowCard
            key={w.id}
            variant="quick"
            wf={{ id: w.id, name: w.name, description: w.description, icon: w.icon, version: w.version, stepCount: w.stepCount, inputs: (w.definition as WorkflowBody).inputs, lastRun: w.lastRun, runCount: w.runCount }}
          />
        ))}
      </div>
    </>
  );
}
