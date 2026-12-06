/**
 * The end-to-end test hook (LOWTIDE_E2E_PUSH_SINK): off when unset, refused unless it names a loopback HTTP port, and
 * when on, every push goes to that local mock push service and never to a browser push service. The VAPID pair and
 * the browser keys are made here, in memory. No request leaves this process: every send goes through a fake fetch.
 */
import { createECDH, randomBytes } from "node:crypto";
import webpush from "web-push";
import { describe, expect, it } from "vitest";
import { PUSH_SINK_ENV, pushSenderFor, pushSinkFromEnv, type PushFetch } from "./push";

const keys = webpush.generateVAPIDKeys();
const VAPID = { publicKey: keys.publicKey, privateKey: keys.privateKey, subject: "https://lowtide.test/watch" };
const browserKey = createECDH("prime256v1").generateKeys().toString("base64url");
const SUB = {
  endpoint: "https://fcm.googleapis.com/fcm/send/unit-device",
  keys: { p256dh: browserKey, auth: randomBytes(16).toString("base64url") },
};
const PAYLOAD = {
  title: "Lowtide" as const,
  body: "Test alert: alerts from Lowtide will look like this.",
  url: "/watch",
  tag: "test_unit_1",
};
const env = (v?: string) => (v === undefined ? {} : { [PUSH_SINK_ENV]: v }) as NodeJS.ProcessEnv;

function recorder() {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetchImpl: PushFetch = async (url, init) => {
    calls.push({ url, headers: init.headers });
    return { status: 201 };
  };
  const logs: string[] = [];
  return { calls, fetchImpl, logs, log: (m: string) => logs.push(m) };
}

describe("the push sink test hook (LOWTIDE_E2E_PUSH_SINK)", () => {
  it("is off when unset or blank", () => {
    expect(pushSinkFromEnv(env())).toEqual({ sink: null, problem: null });
    expect(pushSinkFromEnv(env("  "))).toEqual({ sink: null, problem: null });
  });

  it("takes only http://127.0.0.1:<port> or http://localhost:<port>", () => {
    expect(pushSinkFromEnv(env("http://127.0.0.1:4331"))).toEqual({ sink: "http://127.0.0.1:4331", problem: null });
    expect(pushSinkFromEnv(env("http://localhost:4331/"))).toEqual({ sink: "http://localhost:4331", problem: null });
    for (const bad of [
      "https://127.0.0.1:4331",
      "http://127.0.0.1",
      "http://10.0.0.7:4331",
      "http://[::1]:4331",
      "http://127.0.0.2:4331",
      "http://localhost.attacker.test:4331",
      "http://127.0.0.1.nip.io:4331",
      "http://fcm.googleapis.com:4331",
      "http://user:pw@127.0.0.1:4331",
      "http://127.0.0.1:4331/push",
      "http://127.0.0.1:4331/?x=1",
      "ftp://127.0.0.1:4331",
      "not a url",
    ]) {
      const r = pushSinkFromEnv(env(bad));
      expect(r.sink, bad).toBeNull();
      expect(r.problem, bad).toMatch(/must be http:\/\/127\.0\.0\.1:<port> or http:\/\/localhost:<port>/);
    }
  });

  it("unset: online pushes go to the browser push service, offline none at all; no line in the log", async () => {
    const online = recorder();
    const send = pushSenderFor(VAPID, { offline: false, env: env(), fetchImpl: online.fetchImpl, log: online.log })!;
    expect(await send(SUB, PAYLOAD)).toEqual({ ok: true, status: 201 });
    expect(online.calls.map((c) => c.url)).toEqual([SUB.endpoint]);
    expect(online.calls[0]!.headers["x-push-endpoint"]).toBeUndefined();
    const offline = recorder();
    const none = pushSenderFor(VAPID, { offline: true, env: env(), fetchImpl: offline.fetchImpl, log: offline.log })!;
    expect(await none(SUB, PAYLOAD)).toMatchObject({ ok: false, gone: false });
    expect(offline.calls).toEqual([]);
    expect([...online.logs, ...offline.logs]).toEqual([]);
    expect(pushSenderFor(null, { offline: false, env: env("http://127.0.0.1:4331") })).toBeNull();
  });

  it("on: every push goes to the local sink (offline too), with the push service URL it was for, and it says so once", async () => {
    for (const offline of [true, false]) {
      const r = recorder();
      const send = pushSenderFor(VAPID, {
        offline,
        env: env("http://127.0.0.1:4331"),
        fetchImpl: r.fetchImpl,
        log: r.log,
      })!;
      expect(await send(SUB, PAYLOAD)).toEqual({ ok: true, status: 201 });
      expect(r.calls.map((c) => c.url)).toEqual(["http://127.0.0.1:4331/push"]);
      expect(r.calls[0]!.headers["x-push-endpoint"]).toBe(SUB.endpoint);
      expect(r.calls[0]!.headers.Authorization).toMatch(/^vapid t=/);
      expect(r.logs).toHaveLength(1);
      expect(r.logs[0]).toMatch(/TEST HOOK ON .*http:\/\/127\.0\.0\.1:4331/);
      // The log line never carries a key.
      expect(r.logs[0]).not.toContain(VAPID.privateKey);
      expect(r.logs[0]).not.toContain(VAPID.publicKey);
    }
  });

  it("on: the push services allowlist still applies (any other endpoint is never sent anywhere)", async () => {
    const r = recorder();
    const send = pushSenderFor(VAPID, { offline: true, env: env("http://127.0.0.1:4331"), fetchImpl: r.fetchImpl })!;
    expect(await send({ ...SUB, endpoint: "https://attacker.test/push" }, PAYLOAD)).toMatchObject({ ok: false });
    expect(r.calls).toEqual([]);
  });

  it("refused: no push is sent at all (never a real push service), and the log says why", async () => {
    const r = recorder();
    const send = pushSenderFor(VAPID, {
      offline: false,
      env: env("https://push.example.test:443"),
      fetchImpl: r.fetchImpl,
      log: r.log,
    })!;
    expect(await send(SUB, PAYLOAD)).toMatchObject({ ok: false, gone: false });
    expect(r.calls).toEqual([]);
    expect(r.logs).toEqual([expect.stringMatching(/test push sink refused, no push will be sent/)]);
  });
});
