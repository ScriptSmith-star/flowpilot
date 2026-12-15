import { notFound } from "next/navigation";
import { WorkflowDetail } from "@/components/workflow-detail";
import { getWorkflow, listRuns, rowToDefinition } from "@/lib/db/queries";

export const dynamic = "force-dynamic";

export default async function WorkflowPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { id } = await params;
  const { tab } = await searchParams;
  const wf = await getWorkflow(id);
  if (!wf) notFound();
  const { runs } = await listRuns({ workflowId: id, pageSize: 25 });
  return <WorkflowDetail id={wf.id} version={wf.version} definition={rowToDefinition(wf)} initialRuns={runs} initialTab={["overview", "runs", "definition", "edit"].includes(tab ?? "") ? tab! : "overview"} />;
}
