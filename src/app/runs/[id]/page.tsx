import { RunDetail } from "@/components/run-detail";
import { requirePageSession } from "@/lib/auth";

export const metadata = { title: "Run details" };

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePageSession();
  const { id } = await params;
  return <RunDetail runId={id} />;
}
