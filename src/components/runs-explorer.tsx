"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useState } from "react";
import useSWR from "swr";
import { RunsTable, type RunListItem } from "@/components/runs-table";
import { selectClass } from "@/components/ui-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { fetcher } from "@/lib/client";

const STATUSES = ["queued", "running", "success", "partial", "failed", "cancelled"];

export function RunsExplorer({ initial }: { initial: { q: string; status: string; workflowId: string } }) {
  const [q, setQ] = useState(initial.q);
  const [debouncedQ, setDebouncedQ] = useState(initial.q);
  const [status, setStatus] = useState(initial.status);
  const [workflowId, setWorkflowId] = useState(initial.workflowId);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => setQ(initial.q), [initial.q]);
  useEffect(() => setPage(1), [debouncedQ, status, workflowId, from, to]);

  const params = new URLSearchParams({ page: String(page) });
  if (debouncedQ) params.set("q", debouncedQ);
  if (status) params.set("status", status);
  if (workflowId) params.set("workflowId", workflowId);
  if (from) params.set("from", from);
  if (to) params.set("to", to);

  const { data, error, isLoading } = useSWR<{ runs: RunListItem[]; total: number; pageSize: number }>(`/api/runs?${params}`, fetcher, { refreshInterval: 3000, keepPreviousData: true });
  const { data: wfs } = useSWR<{ workflows: { id: string; name: string }[] }>("/api/workflows", fetcher);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const filtered = !!(q || status || workflowId || from || to);

  return (
    <div className="rounded-2xl border bg-card shadow-sm">
      <div className="grid gap-3 border-b p-4 sm:grid-cols-2 lg:grid-cols-6">
        <Input className="lg:col-span-2" aria-label="Search by run id or workflow" placeholder="Search run id or workflow…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Filter by status" className={selectClass} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select aria-label="Filter by workflow" className={selectClass} value={workflowId} onChange={(e) => setWorkflowId(e.target.value)}>
          <option value="">All workflows</option>
          {(wfs?.workflows ?? []).map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
        <Input type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <div className="flex gap-2">
          <Input type="date" aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} />
          {filtered && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Clear filters"
              onClick={() => {
                setQ("");
                setStatus("");
                setWorkflowId("");
                setFrom("");
                setTo("");
              }}
            >
              <X />
            </Button>
          )}
        </div>
      </div>
      <div className="p-2">
        {error ? (
          <p className="p-6 text-sm text-destructive">Could not load runs: {String(error.message)}</p>
        ) : isLoading && !data ? (
          <div className="space-y-2 p-3">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : (
          <RunsTable runs={data?.runs ?? []} />
        )}
      </div>
      <div className="flex items-center justify-between border-t px-4 py-3 text-sm text-muted-foreground">
        <span>{data ? `${data.total} run${data.total === 1 ? "" : "s"}` : ""}</span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon-sm" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            <ChevronLeft />
          </Button>
          <span className="tabular-nums">
            Page {page} / {pages}
          </span>
          <Button variant="outline" size="icon-sm" aria-label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  );
}
