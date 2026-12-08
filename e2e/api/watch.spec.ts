import { TEST_WALLET, expect, test } from "../fixtures";

/**
 * The Watch API on the CI server: offline and without VAPID keys, so push is not configured. Contract-valid answers
 * only; no watch can be made and no push can leave. (The full flow, with keys made in memory and a mock push service,
 * is in src/server/watch/watch.test.ts.)
 */
test.describe("Watch API (push not configured in CI)", () => {
  // Server-side only: one project is enough.
  test.skip(({ isMobile }) => isMobile, "API only");

  const UNKNOWN = "AAAAAAAAAAAAAAAAAAAAAAAA";
  const body = {
    address: TEST_WALLET,
    rules: { noBuyers: true, poolDropsByHalf: true, pctRealBelow: 60, quietHours: null },
    // A made-up subscription: it is refused before anything would be sent.
    push: {
      endpoint: "https://fcm.googleapis.com/fcm/send/e2e",
      keys: { p256dh: `B${"A".repeat(86)}`, auth: "A".repeat(22) },
    },
  };

  test("config says push is not configured; creating a watch is a 503, never a fake success", async ({ request }) => {
    const config = await request.get("/api/watch/config");
    expect(config.status()).toBe(200);
    expect(await config.json()).toEqual({ push: "not_configured", vapidPublicKey: null, checkEveryMinutes: 5 });

    const created = await request.post("/api/watch", { data: body });
    expect(created.status()).toBe(503);
    expect(await created.json()).toEqual({
      error: { code: "service_unavailable", feature: "push", message: expect.any(String), retryAfterSec: null },
    });
  });

  test("an unknown watch is a 404; bad bodies are a 400", async ({ request }) => {
    for (const r of [
      await request.get(`/api/watch/${UNKNOWN}`),
      await request.patch(`/api/watch/${UNKNOWN}`, { data: { enabled: false } }),
      await request.delete(`/api/watch/${UNKNOWN}`),
      await request.post(`/api/watch/${UNKNOWN}/test`),
    ]) {
      expect(r.status()).toBe(404);
      expect((await r.json()).error.code).toBe("not_found");
    }
    const notJson = await request.post("/api/watch", { headers: { "content-type": "text/plain" }, data: "hello" });
    expect(notJson.status()).toBe(400);
    expect((await notJson.json()).error.code).toBe("invalid_request");
  });
});
