import { Inbox, Info } from "lucide-react";
import Link from "next/link";
import { TimeAgo } from "@/components/status";
import { EmptyState, PageHeader } from "@/components/ui-bits";
import { listOutbox } from "@/lib/db/queries";
import { requirePageSession } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Outbox" };

export default async function OutboxPage() {
  const session = await requirePageSession();
  const { messages, total } = await listOutbox(session.tenantId, 1, 50);
  return (
    <>
      <PageHeader title="Outbox" description={`${total} simulated message${total === 1 ? "" : "s"} produced by notify steps.`} />
      <div className="mb-5 flex items-start gap-2.5 rounded-2xl border border-blue-500/20 bg-blue-500/5 p-4 text-sm">
        <Info className="mt-0.5 size-4 shrink-0 text-blue-600" />
        <p>
          <strong>Simulated delivery.</strong> FlowPilot does not send real emails or Slack messages. A <code className="rounded bg-muted px-1">notify</code> step writes the rendered message here so you can verify exactly what would have been delivered.
        </p>
      </div>
      {messages.length === 0 ? (
        <EmptyState icon={<Inbox className="size-5" />} title="Outbox is empty" description="Run a workflow that contains a notify step and its messages will show up here." />
      ) : (
        <ul className="space-y-3">
          {messages.map((m) => (
            <li key={m.id} className="rounded-2xl border bg-card p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium">{m.subject}</p>
                  <p className="text-sm text-muted-foreground">
                    To <span className="font-mono text-foreground">{m.to}</span>
                  </p>
                </div>
                <div className="text-right text-xs text-muted-foreground">
                  <TimeAgo date={m.createdAt} />
                  <div>
                    <Link href={`/runs/${m.runId}`} className="font-mono text-primary hover:underline">
                      {m.runId}
                    </Link>
                    {m.workflowName && <span> · {m.workflowName}</span>}
                  </div>
                </div>
              </div>
              <pre className="mt-3 rounded-xl bg-muted/50 p-3 font-sans text-sm whitespace-pre-wrap">{m.body || "(empty body)"}</pre>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
