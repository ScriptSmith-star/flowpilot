import { ZodError } from "zod";
import { zodIssues } from "@/lib/validation/workflow";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export function jsonError(status: number, code: string, message: string, details?: unknown): Response {
  return Response.json({ error: { code, message, ...(details !== undefined ? { details } : {}) } }, { status });
}

const MAX_JSON_BODY_BYTES = 1_048_576;

export async function readJson(req: Request): Promise<unknown> {
  const declaredLength = Number(req.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_JSON_BODY_BYTES) {
    throw new ApiError(413, "BODY_TOO_LARGE", `Request body exceeds ${MAX_JSON_BODY_BYTES / 1024} KB`);
  }
  let text = "";
  if (req.body) {
    const reader = req.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_JSON_BODY_BYTES) {
          await reader.cancel().catch(() => undefined);
          throw new ApiError(413, "BODY_TOO_LARGE", `Request body exceeds ${MAX_JSON_BODY_BYTES / 1024} KB`);
        }
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
    } finally {
      reader.releaseLock();
    }
  }
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new ApiError(400, "INVALID_JSON", "Request body is not valid JSON");
  }
}

/** Wraps a route handler so every failure uses the { error: { code, message, details } } shape. */
export function route<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (e) {
      if (e instanceof ApiError) return jsonError(e.status, e.code, e.message, e.details);
      if (e instanceof ZodError) return jsonError(400, "VALIDATION_ERROR", "Request validation failed", zodIssues(e));
      console.error("[api] unexpected error", e);
      return jsonError(500, "INTERNAL_ERROR", "An unexpected server error occurred");
    }
  };
}
