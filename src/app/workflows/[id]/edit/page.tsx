import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui-bits";
import { WorkflowEditor } from "@/components/workflow-editor";
import { getWorkflow, rowToDefinition } from "@/lib/db/queries";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit workflow" };

export default async function EditWorkflowPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const wf = await getWorkflow(id);
  if (!wf) notFound();
  return (
    <>
      <PageHeader title={`Edit “${wf.name}”`} description="Changes create a new workflow version. Existing runs keep their original snapshot." />
      <WorkflowEditor workflowId={wf.id} initial={rowToDefinition(wf)} />
    </>
  );
}
