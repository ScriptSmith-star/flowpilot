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

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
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
