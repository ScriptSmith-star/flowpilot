"use client";

import { ExternalLink, History, Loader2, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui-bits";
import { StatusBadge, TRIGGER_LABEL, TimeAgo, formatDuration } from "@/components/status";
import { send } from "@/lib/client";

export interface RunListItem {
  id: string;
  workflowId: string;
  workflowName: string;
  status: string;
  trigger: string;
  rerunOfRunId: string | null;
  createdAt: string | Date;
  startedAt: string | Date | null;
  durationMs: number | null;
}

export function RunsTable({ runs, showWorkflow = true, compact }: { runs: RunListItem[]; showWorkflow?: boolean; compact?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  async function rerun(id: string) {
    setBusy(id);
    try {
      const { runId } = await send<{ runId: string }>(`/api/runs/${id}/rerun`, "POST", {});
      toast.success("Re-run started", { description: runId });
      router.push(`/runs/${runId}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not re-run");
    } finally {
      setBusy(null);
    }
  }

  if (runs.length === 0) {
    return <EmptyState icon={<History className="size-5" />} title="No runs yet" description="Runs appear here as soon as a workflow is executed." />;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="px-3 py-2.5 font-medium">Run</th>
            {showWorkflow && <th className="px-3 py-2.5 font-medium">Workflow</th>}
            <th className="px-3 py-2.5 font-medium">Status</th>
            {!compact && <th className="px-3 py-2.5 font-medium">Trigger</th>}
            <th className="px-3 py-2.5 font-medium">Started</th>
            <th className="px-3 py-2.5 font-medium">Duration</th>
            <th className="px-3 py-2.5 text-right font-medium">Actions</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.id} className="border-b last:border-0 hover:bg-muted/40">
              <td className="px-3 py-2.5">
                <Link href={`/runs/${r.id}`} className="font-mono text-xs font-medium text-primary hover:underline">
                  {r.id}
                </Link>
              </td>
              {showWorkflow && <td className="max-w-56 truncate px-3 py-2.5">{r.workflowName}</td>}
              <td className="px-3 py-2.5">
                <StatusBadge status={r.status} />
              </td>
              {!compact && (
                <td className="px-3 py-2.5 text-muted-foreground">
                  {TRIGGER_LABEL[r.trigger] ?? r.trigger}
                  {r.rerunOfRunId && (
                    <Link href={`/runs/${r.rerunOfRunId}`} className="ml-1 text-xs text-primary hover:underline" title="Original run">
                      ↩
                    </Link>
                  )}
                </td>
              )}
              <td className="px-3 py-2.5 whitespace-nowrap text-muted-foreground">
                <TimeAgo date={r.startedAt ?? r.createdAt} />
              </td>
              <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-muted-foreground">{formatDuration(r.durationMs)}</td>
              <td className="px-3 py-2.5">
                <div className="flex justify-end gap-1">
                  <Link href={`/runs/${r.id}`} aria-label={`Open run ${r.id}`} className="inline-flex size-7 items-center justify-center rounded-lg hover:bg-muted">
                    <ExternalLink className="size-3.5" />
                  </Link>
                  <Button variant="ghost" size="icon-sm" aria-label={`Re-run ${r.id}`} title="Run again with the same input" disabled={busy === r.id} onClick={() => rerun(r.id)}>
                    {busy === r.id ? <Loader2 className="animate-spin" /> : <RotateCcw />}
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
