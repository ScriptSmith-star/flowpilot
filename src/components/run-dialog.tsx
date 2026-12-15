"use client";

import { Loader2, Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectClass } from "@/components/ui-bits";
import { ClientApiError, send } from "@/lib/client";
import { defaultInputValues, validateInput } from "@/lib/validation/input";
import type { InputField } from "@/lib/validation/workflow";

type Values = Record<string, string | boolean>;

function toFormValues(inputs: InputField[], initial?: Record<string, unknown>): Values {
  const base: Values = { ...defaultInputValues(inputs) } as Values;
  if (initial) {
    for (const f of inputs) {
      const v = initial[f.name];
      if (v === undefined) continue;
      base[f.name] = v === null ? (f.type === "boolean" ? false : "") : typeof v === "boolean" ? v : String(v);
    }
  }
  for (const f of inputs) if (base[f.name] === undefined) base[f.name] = f.type === "boolean" ? false : "";
  return base;
}

export interface RunDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  endpoint: string;
  inputs: InputField[];
  initial?: Record<string, unknown>;
  title?: string;
  description?: string;
  submitLabel?: string;
  notice?: string;
  onStarted?: (runId: string) => void;
}

export function RunDialog({ open, onOpenChange, endpoint, inputs, initial, title = "Run workflow", description, submitLabel = "Run workflow", notice, onStarted }: RunDialogProps) {
  const router = useRouter();
  const [values, setValues] = useState<Values>(() => toFormValues(inputs, initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      // This effect intentionally synchronizes a controlled dialog opening with fresh server-provided defaults.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setValues(toFormValues(inputs, initial));
      setErrors({});
    }
    // Reset only when the dialog opens, so live polling never wipes what the user typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const check = validateInput(inputs, values);
    if (!check.ok) {
      setErrors(check.errors);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const { runId } = await send<{ runId: string }>(endpoint, "POST", { input: values });
      toast.success("Run started", { description: runId });
      onOpenChange(false);
      onStarted?.(runId);
      router.push(`/runs/${runId}`);
    } catch (err) {
      if (err instanceof ClientApiError && err.details && typeof err.details === "object") setErrors(err.details as Record<string, string>);
      toast.error(err instanceof Error ? err.message : "Could not start the run");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description ?? (inputs.length ? "Fill in the inputs for this run." : "This workflow takes no inputs.")}</DialogDescription>
          </DialogHeader>
          {notice && <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">{notice}</p>}
          {inputs.map((f) => {
            const id = `in-${f.name}`;
            const err = errors[f.name];
            return (
              <div key={f.name} className="grid gap-1.5">
                {f.type === "boolean" ? (
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input id={id} type="checkbox" className="size-4 accent-[oklch(0.511_0.262_277)]" checked={Boolean(values[f.name])} onChange={(e) => setValues({ ...values, [f.name]: e.target.checked })} />
                    {f.label}
                  </label>
                ) : (
                  <>
                    <Label htmlFor={id}>
                      {f.label}
                      {f.required && <span className="text-destructive"> *</span>}
                    </Label>
                    {f.type === "select" ? (
                      <select id={id} className={selectClass} value={String(values[f.name] ?? "")} onChange={(e) => setValues({ ...values, [f.name]: e.target.value })} aria-invalid={!!err}>
                        {!f.required && <option value="">—</option>}
                        {(f.options ?? []).map((o) => (
                          <option key={o} value={o}>
                            {o}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Input
                        id={id}
                        type={f.type === "number" ? "number" : f.type === "email" ? "email" : f.type === "url" ? "url" : "text"}
                        step={f.type === "number" ? "any" : undefined}
                        value={String(values[f.name] ?? "")}
                        onChange={(e) => setValues({ ...values, [f.name]: e.target.value })}
                        aria-invalid={!!err}
                        aria-describedby={err ? `${id}-err` : undefined}
                      />
                    )}
                  </>
                )}
                {f.description && !err && <p className="text-xs text-muted-foreground">{f.description}</p>}
                {err && (
                  <p id={`${id}-err`} role="alert" className="text-xs text-destructive">
                    {err}
                  </p>
                )}
              </div>
            );
          })}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy} className="bg-accent-gradient text-white hover:opacity-90">
              {busy ? <Loader2 className="animate-spin" /> : <Play />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
