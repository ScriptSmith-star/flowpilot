export class ClientApiError extends Error {
  constructor(
    message: string,
    public code: string,
    public status: number,
    public details?: unknown,
  ) {
    super(message);
  }
}

function readCsrfCookie(): string | undefined {
  if (typeof document === "undefined") return undefined;
  const cookies = document.cookie.split(";").map((part) => part.trim());
  const pair = cookies.find((part) => part.startsWith("__Host-flowpilot_csrf=")) ?? cookies.find((part) => part.startsWith("flowpilot_csrf="));
  const name = pair?.startsWith("__Host-flowpilot_csrf=") ? "__Host-flowpilot_csrf=" : "flowpilot_csrf=";
  return pair?.slice(name.length);
}

export async function csrfFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const token = readCsrfCookie();
    if (token) headers.set("x-csrf-token", token);
  }
  return fetch(url, { ...init, headers });
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await csrfFetch(url, init);
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const e = (data as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    throw new ClientApiError(e?.message ?? `Request failed (${res.status})`, e?.code ?? "REQUEST_FAILED", res.status, e?.details);
  }
  return data as T;
}

export const fetcher = <T,>(url: string) => api<T>(url);

export const send = <T,>(url: string, method: "POST" | "PUT" | "DELETE", body?: unknown) =>
  api<T>(url, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
