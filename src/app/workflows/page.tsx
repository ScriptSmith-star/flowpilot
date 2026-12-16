import { Plus, Workflow } from "lucide-react";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/ui-bits";
import { WorkflowCard } from "@/components/workflow-card";
import { buttonVariants } from "@/components/ui/button";
import { listWorkflows } from "@/lib/db/queries";
import { requirePageSession } from "@/lib/auth";
import { cn } from "@/lib/utils";
import type { WorkflowBody } from "@/lib/validation/workflow";

export const dynamic = "force-dynamic";
export const metadata = { title: "Workflows" };

export default async function WorkflowsPage() {
  const session = await requirePageSession();
  const workflows = await listWorkflows(session.tenantId);
  return (
    <>
      <PageHeader
        title="Workflows"
        description="Reusable automations defined as JSON. Run them on demand, inspect every step and recover from failures."
        actions={
          <Link href="/workflows/new" className={cn(buttonVariants(), "bg-accent-gradient text-white hover:opacity-90")}>
            <Plus /> New workflow
          </Link>
        }
      />
      {workflows.length === 0 ? (
        <EmptyState
          icon={<Workflow className="size-5" />}
          title="No workflows yet"
          description="Create your first workflow from JSON or with the form builder, or import the complete example from the guide."
          action={
            <Link href="/workflows/new" className={buttonVariants()}>
              Create a workflow
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {workflows.map((w) => (
            <WorkflowCard key={w.id} wf={{ id: w.id, name: w.name, description: w.description, icon: w.icon, version: w.version, stepCount: w.stepCount, inputs: (w.definition as WorkflowBody).inputs, lastRun: w.lastRun, runCount: w.runCount }} />
          ))}
        </div>
      )}
    </>
  );
}
