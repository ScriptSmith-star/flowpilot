"use client";

import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { CopyButton } from "./copy-button";

function Scalar({ v }: { v: unknown }) {
  if (v === null) return <span className="text-zinc-500">null</span>;
  if (typeof v === "string") return <span className="break-all text-emerald-700 dark:text-emerald-400">&quot;{v}&quot;</span>;
  if (typeof v === "number") return <span className="text-blue-700 dark:text-blue-400">{String(v)}</span>;
  if (typeof v === "boolean") return <span className="text-violet-700 dark:text-violet-400">{String(v)}</span>;
  return <span>{String(v)}</span>;
}

function Node({ name, value, depth }: { name?: string; value: unknown; depth: number }) {
  const isObj = value !== null && typeof value === "object";
  const [open, setOpen] = useState(depth < 2);
  const label = name !== undefined ? <span className="text-foreground/80">{name}: </span> : null;
  if (!isObj) {
    return (
      <div className="py-px pl-4">
        {label}
        <Scalar v={value} />
      </div>
    );
  }
  const entries = Array.isArray(value) ? value.map((v, i) => [String(i), v] as const) : Object.entries(value as Record<string, unknown>);
  const [o, c] = Array.isArray(value) ? ["[", "]"] : ["{", "}"];
  return (
    <div className="py-px">
      <button type="button" onClick={() => setOpen(!open)} className="-ml-0.5 inline-flex items-center gap-0.5 rounded hover:bg-muted" aria-expanded={open}>
        <ChevronRight className={cn("size-3.5 transition-transform", open && "rotate-90")} />
        {label}
        <span className="text-muted-foreground">
          {o}
          {!open && (
            <>
              {" "}
              {entries.length} {Array.isArray(value) ? "items" : "keys"} {c}
            </>
          )}
        </span>
      </button>
      {open && (
        <>
          <div className="ml-2 border-l pl-2">
            {entries.length === 0 && <div className="pl-4 text-muted-foreground">empty</div>}
            {entries.map(([k, v]) => (
              <Node key={k} name={Array.isArray(value) ? undefined : k} value={v} depth={depth + 1} />
            ))}
          </div>
          <span className="pl-4 text-muted-foreground">{c}</span>
        </>
      )}
    </div>
  );
}

export function JsonView({ value, className, copy = true }: { value: unknown; className?: string; copy?: boolean }) {
  if (value === undefined) return <p className="text-sm text-muted-foreground">No data</p>;
  return (
    <div className={cn("relative rounded-xl border bg-muted/40 p-3 font-mono text-xs leading-relaxed", className)}>
      {copy && (
        <div className="absolute top-2 right-2">
          <CopyButton text={() => JSON.stringify(value, null, 2)} label="Copy" size="xs" variant="ghost" />
        </div>
      )}
      <div className="max-h-96 overflow-auto pr-14">
        <Node value={value} depth={0} />
      </div>
    </div>
  );
}

/** Renders an array of flat objects as a table, otherwise falls back to the JSON viewer. */
export function OutputView({ value }: { value: unknown }) {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const tables = Object.entries(value as Record<string, unknown>).filter(
      ([, v]) => Array.isArray(v) && v.length > 0 && v.every((r) => r && typeof r === "object" && !Array.isArray(r) && Object.values(r).every((x) => x === null || typeof x !== "object")),
    );
    if (tables.length) {
      return (
        <div className="space-y-4">
          {tables.map(([k, rows]) => {
            const list = rows as Record<string, unknown>[];
            const cols = Object.keys(list[0]);
            return (
              <div key={k}>
                <p className="mb-1.5 text-xs font-medium text-muted-foreground uppercase">{k}</p>
                <div className="overflow-x-auto rounded-xl border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                      <tr>
                        {cols.map((c) => (
                          <th key={c} className="px-3 py-2 font-medium">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((r, i) => (
                        <tr key={i} className="border-t">
                          {cols.map((c) => (
                            <td key={c} className="px-3 py-1.5 font-mono text-xs">
                              {String(r[c] ?? "—")}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
          <JsonView value={value} />
        </div>
      );
    }
  }
  return <JsonView value={value} />;
}
