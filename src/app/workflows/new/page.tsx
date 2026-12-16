import { PageHeader } from "@/components/ui-bits";
import { WorkflowEditor } from "@/components/workflow-editor";
import { EXAMPLES } from "@/lib/docs-examples";
import { requirePageSession } from "@/lib/auth";

export const metadata = { title: "New workflow" };

export default async function NewWorkflowPage({ searchParams }: { searchParams: Promise<{ example?: string }> }) {
  await requirePageSession();
  const { example } = await searchParams;
  const ex = example ? EXAMPLES[example] : undefined;
  return (
    <>
      <PageHeader title="New workflow" description={ex ? `Prefilled with the “${ex.title}” example from the guide.` : "Write the definition as JSON or assemble it with the form builder."} />
      <WorkflowEditor initial={ex?.definition} />
    </>
  );
}
