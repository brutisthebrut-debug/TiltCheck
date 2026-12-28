import { describe, it, expect } from "vitest";
import { healthPayload } from "../lib/health";

describe("healthPayload", () => {
  it("reports the deployed commit when the host provides it", () => {
    expect(healthPayload({ RENDER_GIT_COMMIT: "3b8ebbf" })).toEqual({
      status: "ok",
      service: "tiltcheck-api",
      commit: "3b8ebbf",
    });
  });

  it("falls back to unknown without leaking other env", () => {
    const payload = healthPayload({ SECRET_KEY: "nope" });
    expect(payload.commit).toBe("unknown");
    expect(JSON.stringify(payload)).not.toContain("nope");
  });
});
