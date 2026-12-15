import { describe, expect, it, vi } from "vitest";
import { readJson, route } from "@/lib/api";

describe("API boundary", () => {
  it("returns a stable 400 for malformed JSON", async () => {
    await expect(readJson(new Request("http://flowpilot.test", { method: "POST", body: "{oops" }))).rejects.toMatchObject({
      status: 400,
      code: "INVALID_JSON",
    });
  });

  it("rejects oversized bodies before parsing", async () => {
    await expect(readJson(new Request("http://flowpilot.test", {
      method: "POST",
      headers: { "content-length": "1048577" },
      body: "{}",
    }))).rejects.toMatchObject({ status: 413, code: "BODY_TOO_LARGE" });
  });

  it("does not expose internal exception messages in 500 responses", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const handler = route(async () => {
        throw new Error("database password leaked");
      });
      const response = await handler();
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: { code: "INTERNAL_ERROR", message: "An unexpected server error occurred" } });
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});
