"use client";

import { Copy, Download, MoreHorizontal, Pencil, Play, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { RunDialog } from "@/components/run-dialog";
import { StatusBadge, TimeAgo, WorkflowIcon } from "@/components/status";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { api, send } from "@/lib/client";
import type { InputField, WorkflowDefinition } from "@/lib/validation/workflow";

export interface WorkflowCardData {
  id: string;
  name: string;
  description: string;
  icon: string;
  version: number;
  stepCount: number;
  inputs: InputField[];
  lastRun: { id: string; status: string; createdAt: string | Date } | null;
  runCount: number;
}

export function downloadJson(name: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.workflow.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function WorkflowMenu({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);

  async function load() {
    const { workflow } = await api<{ workflow: { name: string; description: string; icon: string; definition: { inputs: unknown; steps: unknown; output: unknown } } }>(`/api/workflows/${id}`);
    return { name: workflow.name, description: workflow.description, icon: workflow.icon, ...workflow.definition } as unknown as WorkflowDefinition;
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${name}`} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem onClick={() => router.push(`/workflows/${id}?tab=edit`)}>
            <Pencil /> Edit
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={async () => {
              try {
                const def = await load();
                const { workflow } = await send<{ workflow: { id: string } }>("/api/workflows", "POST", { ...def, name: `${def.name} (copy)` });
                toast.success("Workflow duplicated");
                router.push(`/workflows/${workflow.id}`);
                router.refresh();
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Could not duplicate");
              }
            }}
          >
            <Copy /> Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={async () => {
              try {
                downloadJson(name, await load());
                toast.success("Exported workflow JSON");
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Export failed");
              }
            }}
          >
            <Download /> Export JSON
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setConfirm(true)}>
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        destructive
        title={`Delete “${name}”?`}
        description="The workflow definition will be removed. Existing runs stay in the history with their saved snapshot."
        confirmLabel="Delete workflow"
        onConfirm={async () => {
          try {
            await send(`/api/workflows/${id}`, "DELETE");
            toast.success("Workflow deleted");
            router.push("/workflows");
            router.refresh();
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Could not delete");
          }
        }}
      />
    </>
  );
}

export function WorkflowCard({ wf, variant = "full" }: { wf: WorkflowCardData; variant?: "full" | "quick" }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="group flex flex-col rounded-2xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="flex items-start gap-3">
        <WorkflowIcon name={wf.icon} />
        <div className="min-w-0 flex-1">
          <Link href={`/workflows/${wf.id}`} className="block truncate font-semibold hover:text-primary">
            {wf.name}
          </Link>
          <p className="text-xs text-muted-foreground">
            {wf.stepCount} steps · v{wf.version} · {wf.runCount} runs
          </p>
        </div>
        {variant === "full" && <WorkflowMenu id={wf.id} name={wf.name} />}
      </div>
      <p className="mt-3 line-clamp-3 flex-1 text-sm text-muted-foreground">{wf.description || "No description."}</p>
      <div className="mt-4 flex items-center justify-between gap-2">
        <div className="min-w-0 text-xs text-muted-foreground">
          {wf.lastRun ? (
            <Link href={`/runs/${wf.lastRun.id}`} className="inline-flex items-center gap-1.5 hover:text-foreground">
              <StatusBadge status={wf.lastRun.status} />
              <TimeAgo date={wf.lastRun.createdAt} />
            </Link>
          ) : (
            "Never run"
          )}
        </div>
        <Button size="sm" onClick={() => setOpen(true)} className="bg-accent-gradient text-white hover:opacity-90" aria-label={`Run ${wf.name}`}>
          <Play /> Run
        </Button>
      </div>
      <RunDialog open={open} onOpenChange={setOpen} endpoint={`/api/workflows/${wf.id}/run`} inputs={wf.inputs} title={`Run “${wf.name}”`} />
    </div>
  );
}
