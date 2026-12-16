import { PageHeader } from "@/components/ui-bits";
import { RunsExplorer } from "@/components/runs-explorer";
import { requirePageSession } from "@/lib/auth";

export const metadata = { title: "Runs" };

export default async function RunsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePageSession();
  const sp = await searchParams;
  return (
    <>
      <PageHeader title="Runs" description="Every execution, persisted. Filter by status, workflow or date and jump into any run." />
      <RunsExplorer initial={{ q: sp.q ?? "", status: sp.status ?? "", workflowId: sp.workflowId ?? "" }} />
    </>
  );
}
