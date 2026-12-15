import type { InputField } from "./workflow";

export type InputValues = Record<string, string | number | boolean | null>;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Validates + coerces raw form/API input against a workflow's input definition. */
export function validateInput(
  fields: InputField[],
  raw: Record<string, unknown> | undefined,
): { ok: true; values: InputValues } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const values: InputValues = {};
  const src = raw ?? {};
  for (const f of fields) {
    let v = src[f.name];
    const empty = v === undefined || v === null || (typeof v === "string" && v.trim() === "");
    if (empty) {
      if (f.type === "boolean") {
        values[f.name] = typeof f.default === "boolean" ? f.default : false;
        continue;
      }
      if (f.required && (f.default === undefined || f.default === null || f.default === "")) {
        errors[f.name] = `${f.label} is required`;
        continue;
      }
      values[f.name] = f.default === undefined ? null : f.default;
      continue;
    }
    switch (f.type) {
      case "number": {
        const n = typeof v === "number" ? v : Number(String(v).trim());
        if (!Number.isFinite(n)) errors[f.name] = `${f.label} must be a number`;
        else values[f.name] = n;
        break;
      }
      case "boolean": {
        v = typeof v === "string" ? v === "true" : Boolean(v);
        values[f.name] = v as boolean;
        break;
      }
      case "select": {
        const s = String(v);
        if (!f.options?.includes(s)) errors[f.name] = `${f.label} must be one of: ${(f.options ?? []).join(", ")}`;
        else values[f.name] = s;
        break;
      }
      case "email": {
        const s = String(v).trim();
        if (!EMAIL_RE.test(s)) errors[f.name] = `${f.label} must be a valid email address`;
        else values[f.name] = s;
        break;
      }
      case "url": {
        const s = String(v).trim();
        try {
          const u = new URL(s);
          if (!/^https?:$/.test(u.protocol)) throw new Error("protocol");
          values[f.name] = s;
        } catch {
          errors[f.name] = `${f.label} must be a valid http(s) URL`;
        }
        break;
      }
      default:
        values[f.name] = String(v);
    }
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, values };
}

export function defaultInputValues(fields: InputField[]): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const f of fields) {
    if (f.default !== undefined && f.default !== null) out[f.name] = f.default;
    else if (f.type === "boolean") out[f.name] = false;
    else if (f.type === "select" && f.options?.length && f.required) out[f.name] = f.options[0];
  }
  return out;
}
