"use client";

import { Download, Play } from "lucide-react";
import { useState } from "react";
import useSWR from "swr";
import { CopyButton } from "@/components/copy-button";
import { JsonView } from "@/components/json-view";
import { StepPipeline } from "@/components/pipeline";
import { RunDialog } from "@/components/run-dialog";
import { RunsTable, type RunListItem } from "@/components/runs-table";
import { WorkflowIcon } from "@/components/status";
import { Panel } from "@/components/ui-bits";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WorkflowEditor } from "@/components/workflow-editor";
import { WorkflowMenu, downloadJson } from "@/components/workflow-card";
import { fetcher } from "@/lib/client";
import type { WorkflowDefinition } from "@/lib/validation/workflow";

export function WorkflowDetail({ id, version, definition, initialRuns, initialTab }: { id: string; version: number; definition: WorkflowDefinition; initialRuns: RunListItem[]; initialTab: string }) {
  const [tab, setTab] = useState(initialTab);
  const [open, setOpen] = useState(false);
  const { data } = useSWR<{ runs: RunListItem[] }>(`/api/runs?workflowId=${id}&pageSize=25`, fetcher, { fallbackData: { runs: initialRuns } as { runs: RunListItem[] }, refreshInterval: 4000 });
  const json = JSON.stringify(definition, null, 2);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <WorkflowIcon name={definition.icon} className="size-12" />
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">{definition.name}</h1>
            <p className="text-sm text-muted-foreground">
              Version {version} · {definition.steps.length} steps · {definition.inputs.length} inputs
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={() => setOpen(true)} className="bg-accent-gradient text-white hover:opacity-90">
            <Play /> Run workflow
          </Button>
          <WorkflowMenu id={id} name={definition.name} />
        </div>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
        <TabsList className="mb-2">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="runs">Runs</TabsTrigger>
          <TabsTrigger value="definition">Definition</TabsTrigger>
          <TabsTrigger value="edit">Edit</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="grid gap-6 lg:grid-cols-5">
            <div className="space-y-6 lg:col-span-3">
              <Panel>
                <h2 className="mb-1 font-semibold">About</h2>
                <p className="text-sm text-muted-foreground">{definition.description || "No description."}</p>
              </Panel>
              <div>
                <h2 className="mb-3 font-semibold">Pipeline</h2>
                <StepPipeline steps={definition.steps} />
              </div>
            </div>
            <div className="space-y-6 lg:col-span-2">
              <Panel>
                <h2 className="mb-3 font-semibold">Inputs</h2>
                {definition.inputs.length === 0 ? (
                  <p className="text-sm text-muted-foreground">This workflow takes no inputs.</p>
                ) : (
                  <ul className="divide-y text-sm">
                    {definition.inputs.map((i) => (
                      <li key={i.name} className="flex items-center justify-between gap-3 py-2">
                        <span>
                          <span className="font-mono text-xs">{i.name}</span>
                          <span className="block text-xs text-muted-foreground">{i.label}</span>
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {i.type}
                          {i.required ? " · required" : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
              <Panel>
                <h2 className="mb-3 font-semibold">Output mapping</h2>
                {Object.keys(definition.output).length === 0 ? (
                  <p className="text-sm text-muted-foreground">No output mapping defined.</p>
                ) : (
                  <dl className="space-y-2 text-sm">
                    {Object.entries(definition.output).map(([k, v]) => (
                      <div key={k}>
                        <dt className="font-mono text-xs font-medium">{k}</dt>
                        <dd className="truncate font-mono text-xs text-muted-foreground" title={v}>
                          {v}
                        </dd>
                      </div>
                    ))}
                  </dl>
                )}
              </Panel>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="runs">
          <Panel className="p-2">
            <RunsTable runs={data?.runs ?? initialRuns} showWorkflow={false} />
          </Panel>
        </TabsContent>

        <TabsContent value="definition">
          <div className="mb-3 flex gap-2">
            <CopyButton text={json} label="Copy JSON" />
            <Button variant="outline" size="sm" onClick={() => downloadJson(definition.name, definition)}>
              <Download /> Export
            </Button>
          </div>
          <JsonView value={definition} copy={false} className="[&>div]:max-h-[70vh]" />
        </TabsContent>

        <TabsContent value="edit">
          <WorkflowEditor workflowId={id} initial={definition} embedded />
        </TabsContent>
      </Tabs>

      <RunDialog open={open} onOpenChange={setOpen} endpoint={`/api/workflows/${id}/run`} inputs={definition.inputs} title={`Run “${definition.name}”`} />
    </div>
  );
}
