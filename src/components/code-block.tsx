import { Play } from "lucide-react";
import Link from "next/link";
import { CopyButton } from "@/components/copy-button";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function CodeBlock({ code, title, tryExample }: { code: string; title?: string; tryExample?: string }) {
  return (
    <div className="my-3 overflow-hidden rounded-xl border bg-muted/40">
      <div className="flex items-center justify-between gap-2 border-b bg-muted/60 px-3 py-1.5">
        <span className="text-xs font-medium text-muted-foreground">{title ?? "JSON"}</span>
        <div className="flex items-center gap-1.5">
          {tryExample && (
            <Link href={`/workflows/new?example=${tryExample}`} className={cn(buttonVariants({ variant: "secondary", size: "xs" }))}>
              <Play /> Try it
            </Link>
          )}
          <CopyButton text={code} size="xs" variant="ghost" />
        </div>
      </div>
      <pre className="max-h-96 overflow-auto p-3 font-mono text-xs leading-relaxed">{code}</pre>
    </div>
  );
}

export function FieldTable({ rows }: { rows: [string, string, string][] }) {
  return (
    <div className="my-3 overflow-x-auto rounded-xl border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">Field</th>
            <th className="px-3 py-2 font-medium">Type</th>
            <th className="px-3 py-2 font-medium">Description</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([f, t, d]) => (
            <tr key={f} className="border-t align-top">
              <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">{f}</td>
              <td className="px-3 py-2 font-mono text-xs whitespace-nowrap text-muted-foreground">{t}</td>
              <td className="px-3 py-2 text-muted-foreground">{d}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
