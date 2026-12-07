/**
 * GET /api/health?probe=1 asks each source once, and that costs a work token per client: after the bucket is empty the
 * answer still comes, from the health the engine already has, without asking the sources again.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Health } from "@/contracts";
import { getEngine } from "@/engine/engine";
import { healthResponse } from "./health";
import { API_LIMITS } from "./rate-limit";

/** A request from one client address (documentation range), as the server adapter hands it over. */
const from = (ip: string, query = "?probe=1") =>
  Object.assign(new Request(`http://x/api/health${query}`), { context: { clientAddress: ip } });

afterEach(() => vi.restoreAllMocks());

describe("health probe limit", () => {
  it("probes the sources up to the work limit per client, then answers without probing", async () => {
    const engine = getEngine();
    const probe = vi.spyOn(engine, "probe").mockImplementation(async () => engine.health());
    const { capacity } = API_LIMITS.work;
    for (let i = 0; i < capacity; i++) {
      const r = await healthResponse(from("198.51.100.10"));
      expect(r.status).toBe(200);
    }
    expect(probe).toHaveBeenCalledTimes(capacity);
    const after = await healthResponse(from("198.51.100.10"));
    expect(after.status).toBe(200);
    expect(Health.safeParse(await after.json()).success).toBe(true);
    expect(probe).toHaveBeenCalledTimes(capacity);
    // Another client has its own bucket.
    await healthResponse(from("198.51.100.11"));
    expect(probe).toHaveBeenCalledTimes(capacity + 1);
  });

  it("a plain health check never probes and takes no token", async () => {
    const engine = getEngine();
    const probe = vi.spyOn(engine, "probe").mockImplementation(async () => engine.health());
    for (let i = 0; i < API_LIMITS.work.capacity + 2; i++) await healthResponse(from("198.51.100.12", ""));
    await healthResponse(from("198.51.100.12", "?probe=0"));
    expect(probe).not.toHaveBeenCalled();
    await healthResponse(from("198.51.100.12"));
    expect(probe).toHaveBeenCalledTimes(1);
  });
});
