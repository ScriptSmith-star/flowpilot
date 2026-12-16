import { describe, expect, it } from "vitest";
import { routeDemo } from "@/lib/demo/handlers";

describe("built-in demo handlers", () => {
  it("echoes JSON bodies for in-process workflow calls", async () => {
    const response = await routeDemo(new Request("http://flowpilot.test/api/demo/echo", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ok: true }),
    }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
  });

  it("keeps the same demo key isolated between tenants", async () => {
    const request = () => new Request("http://flowpilot.test/api/demo/flaky?key=shared&failTimes=1");
    expect((await routeDemo(request(), "tenant-a")).status).toBe(503);
    expect((await routeDemo(request(), "tenant-b")).status).toBe(503);
    expect((await routeDemo(request(), "tenant-a")).status).toBe(200);
  });

  it("caps echo body size before parsing", async () => {
    const body = "x".repeat(1_048_577);
    const response = await routeDemo(new Request("http://flowpilot.test/api/demo/echo", {
      method: "POST",
      headers: { "content-length": String(new TextEncoder().encode(body).byteLength) },
      body,
    }));
    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({ error: { code: "BODY_TOO_LARGE" } });
  });
});
