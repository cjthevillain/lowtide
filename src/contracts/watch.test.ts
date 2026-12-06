import { createECDH, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  API_ERROR_STATUS,
  ApiErrorBody,
  WATCH_ALERTS_MAX,
  WATCH_ID_PATTERN,
  WATCH_RULE_TEXT,
  WATCH_TEST_TEXT,
  WatchAlert,
  WatchConfig,
  WatchCreateRequest,
  WatchId,
  WatchPushPayload,
  WatchState,
  WatchUpdateRequest,
  type WatchRules,
} from "./index";
import { T0, T1, TEST_WALLET, testToken } from "./test-factory";

const issues = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  r.success ? [] : r.error!.issues.map((i) => `${i.path.join(".")}: ${i.message}`);

const rules: WatchRules = {
  noBuyers: true,
  poolDropsByHalf: true,
  tokensLeave: true,
  pctRealBelow: 60,
  quietHours: { from: "22:00", to: "07:00", timeZone: "UTC" },
};
// Keys made here, in memory, the way a browser makes them (P-256 public key, 16-byte auth secret).
const push = {
  endpoint: "https://fcm.googleapis.com/fcm/send/test-endpoint",
  keys: {
    p256dh: createECDH("prime256v1").generateKeys().toString("base64url"),
    auth: randomBytes(16).toString("base64url"),
  },
};
const id = randomBytes(18).toString("base64url");

function alert(n: number, at: string): WatchAlert {
  return {
    id: `al_test_${n}`,
    kind: "pool_down",
    example: false,
    address: TEST_WALLET,
    token: testToken(4),
    from: { value: 18078, source: "coingecko", at: T0 },
    to: { value: 2136, source: "coingecko", at },
    changePct: -88.2,
    windowMinutes: 30,
    at,
    text: "TST4: the money in its pools fell 88%, from $18,078 to $2,136 in 30 minutes.",
    source: "coingecko",
  };
}

describe("Watch API contracts", () => {
  it("a watch id is 22 to 64 URL-safe characters", () => {
    expect(id).toHaveLength(24);
    expect(WatchId.safeParse(id).success).toBe(true);
    for (const bad of [
      "short",
      "x".repeat(65),
      "a".repeat(21),
      "abc/def+ghi=jklmnopqrstuv",
      "../../etc/passwd/xxxxxxxxxx",
    ]) {
      expect(WatchId.safeParse(bad).success, bad).toBe(false);
      // The browser checks the ids it keeps with the same pattern (no zod there).
      expect(WATCH_ID_PATTERN.test(bad), bad).toBe(false);
    }
    expect(WATCH_ID_PATTERN.test(id)).toBe(true);
  });

  it("a create request carries the address, the rules and the browser push subscription", () => {
    expect(issues(WatchCreateRequest.safeParse({ address: TEST_WALLET, rules, push }))).toEqual([]);
    expect(
      WatchCreateRequest.safeParse({
        address: "example-basket",
        rules: { ...rules, quietHours: null, pctRealBelow: null },
        push,
      }).success,
    ).toBe(true);
    // Push keys must be real key sizes; the endpoint must be https.
    const bad = (p: object) =>
      issues(WatchCreateRequest.safeParse({ address: TEST_WALLET, rules, push: { ...push, ...p } })).join("\n");
    expect(bad({ endpoint: "http://fcm.googleapis.com/fcm/send/x" })).toMatch(/https/);
    expect(bad({ keys: { ...push.keys, p256dh: randomBytes(32).toString("base64url") } })).toMatch(/65-byte/);
    expect(bad({ keys: { ...push.keys, auth: randomBytes(15).toString("base64url") } })).toMatch(/16-byte/);
    expect(bad({ keys: { ...push.keys, auth: "not base64!" } })).toMatch(/base64url/);
    // Rules: % real line 1..99, quiet hours HH:MM in UTC.
    expect(
      WatchCreateRequest.safeParse({ address: TEST_WALLET, rules: { ...rules, pctRealBelow: 100 }, push }).success,
    ).toBe(false);
    expect(
      WatchCreateRequest.safeParse({
        address: TEST_WALLET,
        rules: { ...rules, quietHours: { from: "24:00", to: "07:00", timeZone: "UTC" } },
        push,
      }).success,
    ).toBe(false);
    expect(WatchCreateRequest.safeParse({ address: "not-a-wallet", rules, push }).success).toBe(false);
  });

  it("an update changes enabled, rules or both, never nothing", () => {
    expect(WatchUpdateRequest.safeParse({ enabled: false }).success).toBe(true);
    expect(WatchUpdateRequest.safeParse({ rules }).success).toBe(true);
    expect(WatchUpdateRequest.safeParse({ enabled: true, rules }).success).toBe(true);
    expect(issues(WatchUpdateRequest.safeParse({})).join()).toMatch(/enabled, rules or both/);
  });

  it("the config has a VAPID key exactly when push is ready", () => {
    expect(WatchConfig.safeParse({ push: "not_configured", vapidPublicKey: null, checkEveryMinutes: 5 }).success).toBe(
      true,
    );
    expect(
      WatchConfig.safeParse({ push: "ready", vapidPublicKey: push.keys.p256dh, checkEveryMinutes: 5 }).success,
    ).toBe(true);
    expect(WatchConfig.safeParse({ push: "ready", vapidPublicKey: null, checkEveryMinutes: 5 }).success).toBe(false);
    expect(
      WatchConfig.safeParse({ push: "not_configured", vapidPublicKey: push.keys.p256dh, checkEveryMinutes: 5 }).success,
    ).toBe(false);
    expect(
      WatchConfig.safeParse({ push: "ready", vapidPublicKey: push.keys.p256dh, checkEveryMinutes: 0 }).success,
    ).toBe(false);
  });

  it("a watch state lists its own alerts, newest first, never examples, at most 20", () => {
    const state = {
      watchId: id,
      subscription: { address: TEST_WALLET, enabled: true, rules, push: "on" },
      alerts: [alert(2, T1), alert(1, T0)],
      lastCheckedAt: T1,
      checkEveryMinutes: 5,
    } as const;
    expect(issues(WatchState.safeParse(state))).toEqual([]);
    expect(WatchState.safeParse({ ...state, alerts: [], lastCheckedAt: null }).success).toBe(true);
    expect(issues(WatchState.safeParse({ ...state, alerts: [alert(1, T0), alert(2, T1)] })).join()).toMatch(
      /newest first/,
    );
    expect(issues(WatchState.safeParse({ ...state, alerts: [{ ...alert(1, T0), example: true }] })).join()).toMatch(
      /never lists example/,
    );
    expect(
      issues(WatchState.safeParse({ ...state, alerts: [{ ...alert(1, T0), address: "example-basket" }] })).join(),
    ).toMatch(/watch's wallet/);
    const many = Array.from({ length: WATCH_ALERTS_MAX + 1 }, (_, i) => alert(i, T0));
    expect(WatchState.safeParse({ ...state, alerts: many }).success).toBe(false);
  });

  it("tokens leaving: token_left names its token, wallet_emptied is about the whole wallet", () => {
    const left: WatchAlert = {
      ...alert(1, T1),
      kind: "token_left",
      from: { value: 1520, source: "coingecko", at: T0 },
      to: { value: 0, source: "solana_rpc", at: T1 },
      changePct: null,
      text: "TST4 left this wallet. The last check that saw it found 13M TST4, about $1,520 on screen; now there is none.",
      source: "solana_rpc",
    };
    expect(issues(WatchAlert.safeParse(left))).toEqual([]);
    expect(issues(WatchAlert.safeParse({ ...left, token: null })).join()).toMatch(
      /only wallet-wide alerts have no token/,
    );
    const empty: WatchAlert = {
      ...left,
      kind: "wallet_emptied",
      token: null,
      from: { value: 2286, source: "lowtide", from: ["solana_rpc", "coingecko"], at: T0 },
      to: { value: 0.2, source: "lowtide", from: ["solana_rpc", "coingecko"], at: T1 },
      text: "This wallet is now empty: it holds under $1 on screen. The check before it emptied found about $2,286 across 6 tokens.",
      source: "lowtide",
    };
    expect(issues(WatchAlert.safeParse(empty))).toEqual([]);
    expect(issues(WatchAlert.safeParse({ ...empty, token: testToken(4) })).join()).toMatch(
      /only wallet-wide alerts have no token/,
    );
  });

  it("the tokens-leave rule is on unless switched off; requests from before it existed read as on", () => {
    const older: Partial<WatchRules> = { ...rules };
    delete older.tokensLeave;
    expect(WatchCreateRequest.parse({ address: TEST_WALLET, rules: older, push }).rules.tokensLeave).toBe(true);
    expect(WatchUpdateRequest.parse({ rules: older }).rules?.tokensLeave).toBe(true);
    expect(WatchUpdateRequest.parse({ rules: { ...rules, tokensLeave: false } }).rules?.tokensLeave).toBe(false);
    expect(
      WatchCreateRequest.safeParse({ address: TEST_WALLET, rules: { ...rules, tokensLeave: "yes" }, push }).success,
    ).toBe(false);
  });

  it("the push payload is titled Lowtide and opens a same-site path", () => {
    const p = { title: "Lowtide", body: WATCH_TEST_TEXT, url: "/watch", tag: "al_test_1" };
    expect(WatchPushPayload.safeParse(p).success).toBe(true);
    for (const url of [
      "https://evil.example/watch",
      "//evil.example",
      "/\\evil.example",
      "watch",
      "javascript:alert(1)",
    ])
      expect(WatchPushPayload.safeParse({ ...p, url }).success, url).toBe(false);
    expect(WatchPushPayload.safeParse({ ...p, title: "Other" }).success).toBe(false);
  });

  it("a feature that cannot serve right now is a 503 service_unavailable", () => {
    const e = {
      code: "service_unavailable",
      message: "Alerts are not switched on yet.",
      feature: "push",
      retryAfterSec: null,
    } as const;
    expect(ApiErrorBody.safeParse({ error: e }).success).toBe(true);
    expect(ApiErrorBody.safeParse({ error: { ...e, feature: "wallet" } }).success).toBe(false);
    expect(API_ERROR_STATUS.service_unavailable).toBe(503);
  });

  it("the rule texts are plain, without advice words", () => {
    for (const s of Object.values(WATCH_RULE_TEXT)) {
      expect(s.trim().length).toBeGreaterThan(0);
      expect(s).not.toMatch(/\bsafe|\bbuy now\b|\byou should\b|\bguarantee/i);
    }
  });
});
