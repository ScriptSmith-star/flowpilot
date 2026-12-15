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

export async function readJson(req: Request): Promise<unknown> {
  try {
    const text = await req.text();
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
      return jsonError(500, "INTERNAL_ERROR", e instanceof Error ? e.message : "Unexpected error");
    }
  };
}
