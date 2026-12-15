export class StepError extends Error {
  code: string;
  retryable: boolean;
  details?: unknown;
  constructor(message: string, code = "STEP_ERROR", retryable = true, details?: unknown) {
    super(message);
    this.name = "StepError";
    this.code = code;
    this.retryable = retryable;
    this.details = details;
  }
}

export class UnknownReferenceError extends StepError {
  constructor(path: string, hint?: string) {
    super(`Unknown reference: ${path}${hint ? ` (${hint})` : ""}`, "UNKNOWN_REFERENCE", false);
    this.name = "UnknownReferenceError";
  }
}

export class CancelledError extends StepError {
  constructor(message = "Run was cancelled") {
    super(message, "CANCELLED", false);
    this.name = "CancelledError";
  }
}

export interface ErrorInfo {
  message: string;
  code: string;
  stack?: string;
}

export function toErrorInfo(e: unknown): ErrorInfo {
  if (e instanceof StepError) return { message: e.message, code: e.code, stack: e.stack };
  if (e instanceof Error) return { message: e.message, code: "UNEXPECTED_ERROR", stack: e.stack };
  return { message: String(e), code: "UNEXPECTED_ERROR" };
}
