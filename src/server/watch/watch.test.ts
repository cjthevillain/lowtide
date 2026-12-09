/**
 * The Watch API and the watcher end to end, with an ephemeral VAPID pair and browser keys made in memory, and a mock
 * push service that records what it is sent: each push is decrypted (RFC 8291, aes128gcm) and its VAPID signature
 * checked here, independently of the web-push package. No real push service is ever called.
 * TEST DATA: wallets, amounts and times are synthetic.
 */
import { createECDH, randomBytes, type ECDH } from "node:crypto";
import webpush from "web-push";
import { beforeEach, describe, expect, it } from "vitest";
import { WATCH_TEST_TEXT, WatchPushPayload, WatchState, type WalletReport, type WatchRules } from "@/contracts";
import { TEST_WALLET, testHolding, testMint, testReport } from "@/contracts/test-factory";
import type { EngineResult, WatchView } from "@/engine/engine";
import { createPushSender, isPushService, vapidFromEnv, type PushFetch, type Vapid } from "./push";
import {
  createResult,
  createWatchDeps,
  deleteResult,
  getResult,
  readJson,
  testResult,
  updateResult,
  watchCapacity,
  type WatchDeps,
} from "./service";
import { emptyChecksToEnd, WATCH_LEASE_DAYS, WATCH_MAX_PER_NETWORK } from "./lease";
import { WatchStore } from "./store";
import { Watcher } from "./watcher";
import { decryptPush, vapidClaims } from "../../../e2e/support/push-kit";

const MIN = 60_000;
const START = Date.parse("2026-12-03T12:00:00.000Z");
const RULES: WatchRules = {
  noBuyers: true,
  poolDropsByHalf: true,
  tokensLeave: true,
  pctRealBelow: null,
  quietHours: null,
};
const OTHER_WALLET = testMint(99);

// ---------------------------------------------------------------- a browser, a server key pair, a mock push service

const keys = webpush.generateVAPIDKeys();
const VAPID: Vapid = { publicKey: keys.publicKey, privateKey: keys.privateKey, subject: "https://lowtide.test/watch" };

function browser(n = 1) {
  const ua = createECDH("prime256v1");
  ua.generateKeys();
  const auth = randomBytes(16);
  return {
    ua,
    auth,
    push: {
      endpoint: `https://fcm.googleapis.com/fcm/send/mock-device-${n}`,
      keys: { p256dh: ua.getPublicKey().toString("base64url"), auth: auth.toString("base64url") },
    },
  };
}

type Delivery = { url: string; headers: Record<string, string>; body: Buffer };

function mockPushService() {
  const delivered: Delivery[] = [];
  const service = { delivered, status: 201 };
  const fetchImpl: PushFetch = async (url, init) => {
    delivered.push({ url, headers: init.headers, body: Buffer.from(init.body) });
    return { status: service.status };
  };
  return { service, send: createPushSender(VAPID, fetchImpl) };
}

/** RFC 8291 + RFC 8188 (aes128gcm, one record), as the browser does it (e2e/push-kit.ts, shared with the e2e). */
const decrypt = (body: Buffer, ua: ECDH, auth: Buffer): unknown => decryptPush(body, ua, auth);

/** The VAPID header: an ES256 JWT for the push service's origin, signed by the server's key. */
function checkVapid(d: Delivery): void {
  const claims = vapidClaims(d.headers.Authorization, d.url, VAPID.publicKey);
  expect(claims.aud).toBe(new URL(d.url).origin);
  expect(claims.sub).toBe(VAPID.subject);
  expect(d.headers["Content-Encoding"]).toBe("aes128gcm");
}

// ---------------------------------------------------------------- the API

let clock = START;
let deps: WatchDeps;
let pushes: ReturnType<typeof mockPushService>;
beforeEach(() => {
  clock = START;
  pushes = mockPushService();
  deps = createWatchDeps({
    store: new WatchStore(null),
    vapid: VAPID,
    send: pushes.send,
    now: () => clock,
    everyMinutes: 5,
    maxAddresses: 2,
  });
});

async function created(dev = browser(), address = TEST_WALLET, rules = RULES, ip = "203.0.113.7") {
  const r = await createResult({ address, rules, push: dev.push }, ip, deps);
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
}

describe("Watch API", () => {
  it("the config says whether push is ready, with the VAPID public key", async () => {
    const { configOf } = await import("./service");
    expect(configOf(deps)).toEqual({ push: "ready", vapidPublicKey: VAPID.publicKey, checkEveryMinutes: 5 });
    expect(configOf(createWatchDeps({ store: new WatchStore(null) }))).toEqual({
      push: "not_configured",
      vapidPublicKey: null,
      checkEveryMinutes: 5,
    });
  });

  it("VAPID keys come from the environment, all three, as a matching pair", () => {
    expect(vapidFromEnv({} as NodeJS.ProcessEnv)).toEqual({ vapid: null, problem: null });
    const env = {
      VAPID_PUBLIC_KEY: VAPID.publicKey,
      VAPID_PRIVATE_KEY: VAPID.privateKey,
      VAPID_SUBJECT: "mailto:alerts@lowtide.test",
    } as NodeJS.ProcessEnv;
    expect(vapidFromEnv(env).vapid?.publicKey).toBe(VAPID.publicKey);
    expect(vapidFromEnv({ ...env, VAPID_SUBJECT: "" }).problem).toMatch(/all be set/);
    expect(vapidFromEnv({ ...env, VAPID_SUBJECT: "http://lowtide.test" }).problem).toMatch(
      /mailto: address or an https URL/,
    );
    expect(vapidFromEnv({ ...env, VAPID_PUBLIC_KEY: webpush.generateVAPIDKeys().publicKey }).problem).toMatch(
      /does not belong/,
    );
    expect(vapidFromEnv({ ...env, VAPID_PRIVATE_KEY: "nope" }).problem).toMatch(/not P-256/);
  });

  it("creates a watch (201) with a long random id; without VAPID keys it is a 503", async () => {
    const r = await createResult({ address: TEST_WALLET, rules: RULES, push: browser().push }, "ip-a", deps);
    expect(r.ok && r.status).toBe(201);
    if (!r.ok) return;
    expect(WatchState.parse(r.value)).toEqual(r.value);
    expect(r.value).toMatchObject({
      subscription: { address: TEST_WALLET, enabled: true, rules: RULES, push: "on" },
      alerts: [],
      lastCheckedAt: null,
      checkEveryMinutes: 5,
    });
    expect(r.value.watchId).toMatch(/^[A-Za-z0-9_-]{24}$/);
    const off = await createResult(
      { address: TEST_WALLET, rules: RULES, push: browser().push },
      "ip-b",
      createWatchDeps({ store: new WatchStore(null) }),
    );
    expect(off).toMatchObject({ ok: false, status: 503, error: { code: "service_unavailable", feature: "push" } });
  });

  it("checks the input: the address, the rules, a known push service, a real browser key", async () => {
    const dev = browser();
    const ask = (body: unknown) => createResult(body, `ip-${Math.random()}`, deps);
    expect(await ask({ address: "nope", rules: RULES, push: dev.push })).toMatchObject({
      status: 400,
      error: { code: "invalid_address", field: "address" },
    });
    expect(await ask({ address: TEST_WALLET, rules: { ...RULES, pctRealBelow: 0 }, push: dev.push })).toMatchObject({
      status: 400,
      error: { code: "invalid_request", issues: [{ path: "rules.pctRealBelow" }] },
    });
    expect(await ask(null)).toMatchObject({ status: 400, error: { code: "invalid_request" } });
    for (const endpoint of [
      "https://push.attacker.test/x",
      "https://fcm.googleapis.com:8443/x",
      "https://user:pw@fcm.googleapis.com/x",
      "https://fcm.googleapis.com.attacker.test/x",
    ]) {
      expect(isPushService(endpoint), endpoint).toBe(false);
      expect(await ask({ address: TEST_WALLET, rules: RULES, push: { ...dev.push, endpoint } })).toMatchObject({
        status: 400,
        error: { issues: [{ path: "push.endpoint" }] },
      });
    }
    for (const endpoint of [
      "https://updates.push.services.mozilla.com/wpush/v2/x",
      "https://web.push.apple.com/x",
      "https://wns2-par02p.notify.windows.com/w/?token=x",
    ])
      expect(isPushService(endpoint), endpoint).toBe(true);
    // 65 bytes that are not a point on the curve.
    const notAPoint = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString("base64url");
    expect(
      await ask({
        address: TEST_WALLET,
        rules: RULES,
        push: { ...dev.push, keys: { ...dev.push.keys, p256dh: notAPoint } },
      }),
    ).toMatchObject({ status: 400, error: { issues: [{ path: "push.keys.p256dh" }] } });
  });

  it("reads JSON bodies only, at most 8 KB", async () => {
    const req = (body: string, type = "application/json") =>
      new Request("http://localhost/api/watch", { method: "POST", headers: { "content-type": type }, body });
    expect(await readJson(req('{"a":1}'))).toEqual({ ok: true, body: { a: 1 } });
    expect(await readJson(req('{"a":1}', "text/plain"))).toMatchObject({
      ok: false,
      status: 400,
      error: { issues: [{ message: "content-type must be application/json" }] },
    });
    expect(await readJson(req('{"a":'))).toMatchObject({
      ok: false,
      status: 400,
      error: { issues: [{ message: "not valid JSON" }] },
    });
    expect(await readJson(req(JSON.stringify({ pad: "x".repeat(9000) })))).toMatchObject({
      ok: false,
      status: 400,
      error: { message: "That request is too big." },
    });
  });

  it("limits creating per IP (429) and refuses new wallets past the watcher capacity (503 watch)", async () => {
    for (let k = 0; k < 5; k++) await created(browser(k), TEST_WALLET, RULES, "ip-busy");
    expect(
      await createResult({ address: TEST_WALLET, rules: RULES, push: browser().push }, "ip-busy", deps),
    ).toMatchObject({ status: 429, error: { code: "rate_limited" } });
    await created(browser(), OTHER_WALLET, RULES, "ip-other");
    const third = testMint(98);
    expect(await createResult({ address: third, rules: RULES, push: browser().push }, "ip-third", deps)).toMatchObject({
      status: 503,
      error: { code: "service_unavailable", feature: "watch" },
    });
    // A wallet already watched can take another device.
    expect(
      (await createResult({ address: OTHER_WALLET, rules: RULES, push: browser().push }, "ip-third", deps)).ok,
    ).toBe(true);
  });

  it("gets, pauses, changes the rules and deletes a watch; an unknown or malformed id is a 404", async () => {
    const s = await created();
    expect(await getResult(s.watchId, "ip", deps)).toMatchObject({
      ok: true,
      status: 200,
      value: { watchId: s.watchId },
    });
    const paused = await updateResult(s.watchId, { enabled: false }, "ip", deps);
    expect(paused).toMatchObject({ ok: true, value: { subscription: { enabled: false, rules: RULES } } });
    const rules = { ...RULES, pctRealBelow: 55, quietHours: { from: "22:00", to: "07:00", timeZone: "UTC" } } as const;
    expect(await updateResult(s.watchId, { rules }, "ip", deps)).toMatchObject({
      ok: true,
      value: { subscription: { enabled: false, rules } },
    });
    expect(await updateResult(s.watchId, {}, "ip", deps)).toMatchObject({ status: 400 });
    expect(await deleteResult(s.watchId, "ip", deps)).toEqual({ ok: true, status: 204, value: null });
    expect(await getResult(s.watchId, "ip", deps)).toMatchObject({ status: 404, error: { code: "not_found" } });
    expect(await getResult("../../etc/passwd", "ip", deps)).toMatchObject({ status: 404 });
    expect(await deleteResult(s.watchId, "ip", deps)).toMatchObject({ status: 404 });
  });

  it("sends one encrypted, signed test push (202), at most one a minute", async () => {
    const dev = browser();
    const s = await created(dev);
    expect(await testResult(s.watchId, "ip", deps)).toMatchObject({ ok: true, status: 202 });
    expect(pushes.service.delivered).toHaveLength(1);
    const d = pushes.service.delivered[0]!;
    expect(d.url).toBe(dev.push.endpoint);
    checkVapid(d);
    expect(d.headers.TTL).toBe("300");
    const payload = WatchPushPayload.parse(decrypt(d.body, dev.ua, dev.auth));
    expect(payload).toMatchObject({ title: "Lowtide", body: WATCH_TEST_TEXT, url: "/watch" });
    clock += 30_000;
    expect(await testResult(s.watchId, "ip", deps)).toMatchObject({
      status: 429,
      error: { code: "rate_limited", retryAfterSec: 30 },
    });
    clock += 31_000;
    expect((await testResult(s.watchId, "ip", deps)).ok).toBe(true);
    expect(pushes.service.delivered).toHaveLength(2);
  });

  it("a push service that says the subscription is gone deletes the watch; a failing one is a 503", async () => {
    const s = await created();
    pushes.service.status = 500;
    expect(await testResult(s.watchId, "ip", deps)).toMatchObject({
      status: 503,
      error: { code: "service_unavailable", feature: "push" },
    });
    clock += 61_000;
    pushes.service.status = 410;
    expect(await testResult(s.watchId, "ip", deps)).toMatchObject({ status: 404 });
    expect(deps.store.get(s.watchId)).toBeNull();
  });
});

// ---------------------------------------------------------------- the watcher

/** A fake engine: each call gives the next report of a script (TEST DATA). */
function scripted(reports: (WalletReport | "down")[]) {
  const asked: string[] = [];
  const view = async (address: string): Promise<EngineResult<WatchView>> => {
    asked.push(address);
    const r = reports.shift() ?? "down";
    if (r === "down")
      return {
        ok: false,
        error: {
          code: "upstream_unavailable",
          message: "down in this test",
          source: "solana_rpc",
          retryAfterSec: null,
        },
      };
    return {
      ok: true,
      value: { report: r, reserves: new Map(), held: new Set(r.holdings.map((h) => h.token.mint)), reused: false },
    };
  };
  return { asked, view };
}
const sells = (gets: number | null) => testReport([testHolding(1, 1520, gets), testHolding(2, 50, 49)]);

describe("the watcher", () => {
  it("checks each wallet once for all its watches, saves alerts first, then pushes them (decryptable, tagged)", async () => {
    const a = browser(1);
    const b = browser(2);
    const s1 = await created(a);
    const s2 = await created(b, TEST_WALLET, { ...RULES, noBuyers: false });
    const script = scripted([sells(640), sells(null), sells(null)]);
    const w = new Watcher({
      store: deps.store,
      view: script.view,
      send: pushes.send,
      now: () => clock,
      everyMinutes: 5,
    });

    expect(w.due()).toEqual([TEST_WALLET]);
    const first = await w.round();
    expect(first).toEqual([expect.objectContaining({ ok: true, watches: 2, alerts: 0 })]);
    expect(w.due()).toEqual([]); // checked just now
    clock += 5 * MIN;
    await w.round();
    clock += 5 * MIN;
    const third = await w.round();
    expect(third).toEqual([expect.objectContaining({ ok: true, watches: 2, alerts: 1, pushed: 1 })]);
    expect(script.asked).toEqual([TEST_WALLET, TEST_WALLET, TEST_WALLET]);

    const state = await getResult(s1.watchId, "ip", deps);
    if (!state.ok) throw new Error("missing");
    expect(state.value.lastCheckedAt).toBe(new Date(clock).toISOString());
    expect(state.value.alerts).toHaveLength(1);
    const alert = state.value.alerts[0]!;
    expect(alert).toMatchObject({
      kind: "no_buyers",
      example: false,
      address: TEST_WALLET,
      token: { symbol: "TST1" },
      from: { value: 640 },
      to: { value: 0, source: "jupiter" },
    });
    expect(alert.text).toBe(
      "TST1: no buyers right now. A sale of your whole bag finds no buyer; on screen it shows $1,520.",
    );
    // The watch with the rule off got nothing.
    expect((await getResult(s2.watchId, "ip", deps)).ok && (await getResult(s2.watchId, "ip", deps))).toMatchObject({
      value: { alerts: [] },
    });

    const d = pushes.service.delivered;
    expect(d).toHaveLength(1);
    checkVapid(d[0]!);
    expect(d[0]!.headers.TTL).toBe(String(6 * 3600));
    expect(decrypt(d[0]!.body, a.ua, a.auth)).toEqual({
      title: "Lowtide",
      body: alert.text,
      url: "/watch",
      tag: alert.id,
    });
  });

  it("a token that left, then the wallet emptied: listed and pushed like every alert, one wallet alert for the rest", async () => {
    const dev = browser();
    const s = await created(dev);
    const rest = () => testReport([testHolding(2, 50, 49)]);
    const script = scripted([sells(640), rest(), rest(), testReport([]), testReport([])]);
    const w = new Watcher({
      store: deps.store,
      view: script.view,
      send: pushes.send,
      now: () => clock,
      everyMinutes: 5,
    });
    const outcomes = [];
    for (let k = 0; k < 5; k++, clock += 5 * MIN) outcomes.push(...(await w.round()));
    expect(outcomes.map((o) => o.alerts)).toEqual([0, 0, 1, 0, 1]);
    const state = await getResult(s.watchId, "ip", deps);
    if (!state.ok) throw new Error("missing");
    expect(WatchState.parse(state.value)).toEqual(state.value);
    expect(state.value.alerts.map((a) => a.kind)).toEqual(["wallet_emptied", "token_left"]);
    expect(state.value.alerts.map((a) => a.text)).toEqual([
      "This wallet is now empty: it holds under $1 on screen. The check before it emptied found about $50.00 across 1 token.",
      "TST1 left this wallet. The last check that saw it found 1.5K TST1, about $1,520 on screen; now there is none.",
    ]);
    const shown = pushes.service.delivered.map((d) => WatchPushPayload.parse(decrypt(d.body, dev.ua, dev.auth)));
    expect(shown).toEqual(
      [...state.value.alerts].reverse().map((a) => ({ title: "Lowtide", body: a.text, url: "/watch", tag: a.id })),
    );
  });

  it("in quiet hours the alert is listed but not pushed", async () => {
    clock = Date.parse("2026-12-03T23:00:00.000Z");
    const s = await created(browser(), TEST_WALLET, {
      ...RULES,
      quietHours: { from: "22:00", to: "07:00", timeZone: "UTC" },
    });
    const w = new Watcher({
      store: deps.store,
      view: scripted([sells(640), sells(null), sells(null)]).view,
      send: pushes.send,
      now: () => clock,
      everyMinutes: 5,
    });
    for (let k = 0; k < 3; k++, clock += 5 * MIN) await w.round();
    const state = await getResult(s.watchId, "ip", deps);
    expect(state.ok && state.value.alerts.map((x) => x.kind)).toEqual(["no_buyers"]);
    expect(pushes.service.delivered).toHaveLength(0);
  });

  it("a subscription gone at the push service deletes the watch", async () => {
    const s = await created();
    const w = new Watcher({
      store: deps.store,
      view: scripted([sells(640), sells(null), sells(null)]).view,
      send: pushes.send,
      now: () => clock,
      everyMinutes: 5,
    });
    pushes.service.status = 404;
    for (let k = 0; k < 3; k++, clock += 5 * MIN) await w.round();
    expect(deps.store.get(s.watchId)).toBeNull();
    expect(w.due()).toEqual([]);
  });

  it("skips paused watches; a failed check waits 1, 2, 4 minutes and does not move lastCheckedAt", async () => {
    const live = await created();
    const paused = await created(browser(2), OTHER_WALLET);
    await updateResult(paused.watchId, { enabled: false }, "ip", deps);
    const script = scripted(["down", "down", sells(640)]);
    const w = new Watcher({
      store: deps.store,
      view: script.view,
      send: pushes.send,
      now: () => clock,
      everyMinutes: 5,
    });
    expect(await w.round()).toEqual([expect.objectContaining({ ok: false })]);
    expect(w.due()).toEqual([]);
    clock += 1 * MIN;
    expect(w.due()).toEqual([TEST_WALLET]);
    await w.round();
    clock += 1 * MIN;
    expect(w.due()).toEqual([]); // now 2 minutes
    clock += 1 * MIN;
    expect(await w.round()).toEqual([expect.objectContaining({ ok: true })]);
    expect(script.asked).toEqual([TEST_WALLET, TEST_WALLET, TEST_WALLET]);
    expect(deps.store.get(live.watchId)?.lastCheckedAt).toBe(new Date(clock).toISOString());
    expect(deps.store.get(paused.watchId)?.lastCheckedAt).toBeNull();
  });

  it("a check that throws counts as a failed check (it waits, the loop goes on)", async () => {
    await created();
    const w = new Watcher({
      store: deps.store,
      view: async () => Promise.reject(new Error("boom")),
      send: pushes.send,
      now: () => clock,
      everyMinutes: 5,
    });
    expect(await w.round()).toEqual([expect.objectContaining({ ok: false })]);
    expect(w.due()).toEqual([]);
  });

  it("switching a watch back on starts it over", async () => {
    const s = await created();
    const w = new Watcher({
      store: deps.store,
      view: scripted([sells(640)]).view,
      send: pushes.send,
      now: () => clock,
      everyMinutes: 5,
    });
    await w.round();
    expect(Object.keys(deps.store.get(s.watchId)!.memory.tokens)).toHaveLength(2);
    await updateResult(s.watchId, { enabled: false }, "ip", deps);
    await updateResult(s.watchId, { enabled: true }, "ip", deps);
    expect(deps.store.get(s.watchId)!.memory.tokens).toEqual({});
  });
});

describe("leases: Watch frees up on its own", () => {
  const DAY = 24 * 60 * MIN;

  it("capacity frees once a lease ends; a device that keeps asking keeps its watch", async () => {
    const kept = await created(browser(1), TEST_WALLET, RULES, "ip-a");
    const idle = await created(browser(2), OTHER_WALLET, RULES, "ip-b");
    const third = testMint(98);
    const ask = () => createResult({ address: third, rules: RULES, push: browser(3).push }, "ip-c", deps);
    expect(await ask()).toMatchObject({ status: 503, error: { code: "service_unavailable", feature: "watch" } });
    clock += 20 * DAY;
    expect((await getResult(kept.watchId, "ip-a", deps)).ok).toBe(true); // opening Watch renews the lease
    clock += WATCH_LEASE_DAYS * DAY - 20 * DAY + MIN;
    expect(await getResult(idle.watchId, "ip-b", deps)).toMatchObject({ status: 404 });
    expect((await getResult(kept.watchId, "ip-a", deps)).ok).toBe(true);
    expect(await ask()).toMatchObject({ ok: true, status: 201 });
  });

  it("a renewal is saved at most once an hour; a watch saved before leases runs from its creation", async () => {
    const s = await created();
    const saved = () => deps.store.get(s.watchId)!.lastSeenAt;
    clock += 30 * MIN;
    await getResult(s.watchId, "ip", deps);
    expect(saved()).toBe(new Date(START).toISOString());
    clock += 30 * MIN;
    await getResult(s.watchId, "ip", deps);
    expect(saved()).toBe(new Date(clock).toISOString());
    await deps.store.put({ ...deps.store.get(s.watchId)!, lastSeenAt: null });
    clock = START + WATCH_LEASE_DAYS * DAY + MIN;
    expect(await getResult(s.watchId, "ip", deps)).toMatchObject({ status: 404 });
  });

  it("a wallet that reads empty on every complete check for a day ends its watch; one with money resets the count", async () => {
    const s = await created();
    const n = emptyChecksToEnd(5);
    expect(n).toBe(288);
    const script = scripted([
      testReport([]),
      sells(640),
      ...Array.from({ length: n }, () => testReport([])),
      "down",
      testReport([]),
    ]);
    const w = new Watcher({
      store: deps.store,
      view: script.view,
      send: pushes.send,
      now: () => clock,
      everyMinutes: 5,
    });
    await w.round();
    expect(deps.store.get(s.watchId)!.emptyChecks).toBe(1);
    clock += 5 * MIN;
    await w.round();
    expect(deps.store.get(s.watchId)!.emptyChecks).toBe(0);
    // The rules take an emptied wallet as empty from its second empty check (WATCH_CONFIRM_CHECKS).
    for (let k = 0; k < n; k++) {
      clock += 5 * MIN;
      await w.round();
    }
    expect(deps.store.get(s.watchId)!.emptyChecks).toBe(n - 1);
    clock += 5 * MIN;
    await w.round(); // a failed check counts for nothing
    expect(deps.store.get(s.watchId)!.emptyChecks).toBe(n - 1);
    clock += 5 * MIN;
    await w.round();
    expect(deps.store.get(s.watchId)!.emptyChecks).toBe(n);
    clock += 5 * MIN;
    expect(await w.round()).toEqual([]);
    expect(deps.store.get(s.watchId)).toBeNull();
    expect(await getResult(s.watchId, "ip", deps)).toMatchObject({ status: 404 });
  });

  it("one network holds at most WATCH_MAX_PER_NETWORK watches; stopping one makes room", async () => {
    deps = { ...deps, maxAddresses: 100 };
    const mine = [];
    for (let k = 0; k < WATCH_MAX_PER_NETWORK; k++) mine.push(await created(browser(k), testMint(k), RULES, "ip-home"));
    clock += 10 * MIN; // the create bucket has refilled
    const one = () => createResult({ address: testMint(50), rules: RULES, push: browser(50).push }, "ip-home", deps);
    expect(await one()).toMatchObject({
      status: 503,
      error: {
        code: "service_unavailable",
        feature: "watch",
        message: `This connection already has ${WATCH_MAX_PER_NETWORK} watches. Stop one to start another.`,
      },
    });
    // Another network is not affected, and the store keeps only a keyed hash of the network.
    expect(
      (await createResult({ address: testMint(51), rules: RULES, push: browser(51).push }, "ip-away", deps)).ok,
    ).toBe(true);
    const creators = new Set(deps.store.all().map((w) => w.creator));
    expect(creators.size).toBe(2);
    for (const c of creators) expect(c).toMatch(/^[A-Za-z0-9_-]{22}$/);
    await deleteResult(mine[0]!.watchId, "ip-home", deps);
    expect(await one()).toMatchObject({ ok: true, status: 201 });
  });
});

describe("watcher capacity (public endpoints, 15% share)", () => {
  it("is the RPC wallet reads or the quotes, whichever runs out first, with 20% to spare", () => {
    expect(watchCapacity(5, true)).toBe(12);
    expect(watchCapacity(10, true)).toBe(24);
    expect(watchCapacity(5, false)).toBe(18);
  });
});
