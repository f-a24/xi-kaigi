import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { HealthResponse } from "../src/shared/api";

describe("GET /api/health", () => {
  it("ok と現在時刻を返す", async () => {
    const res = await exports.default.fetch("http://example.com/api/health");
    expect(res.status).toBe(200);
    const body = (await res.json()) as HealthResponse;
    expect(body.ok).toBe(true);
    expect(Number.isNaN(Date.parse(body.time))).toBe(false);
  });

  it("未定義の API は JSON の 404 を返す", async () => {
    const res = await exports.default.fetch("http://example.com/api/unknown");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not_found" });
  });
});
