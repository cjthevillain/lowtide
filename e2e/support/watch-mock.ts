/**
 * A fake Watch API on page.route, and a fake push stack in the page (Notification, the service worker's push manager).
 * Every answer and every request body is checked against the contracts (src/contracts/watch.ts and api.ts), so the
 * screen is tested against the shapes the server sends. The real server is driven in watch/real-api.spec.ts.
 * TEST DATA only; nothing is sent anywhere.
 */
import { expect, type Page, type Route } from "@playwright/test";
import { ApiErrorBody, WatchConfig, WatchCreateRequest, WatchState, WatchUpdateRequest } from "../../src/contracts";
import { TEST_WATCH_ID } from "./app-data";

type Err = { status: number; body: unknown };
type Calls = { method: string; path: string; body: unknown }[];

const issues = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  r.success ? [] : r.error!.issues.map((i) => `${i.path.join(".")}: ${i.message}`);

/** Check a payload against a contract schema; a mock that breaks the contract fails the test. */
function checked<T>(schema: { safeParse: (v: unknown) => { success: boolean } }, v: T, what: string): T {
  expect(issues(schema.safeParse(v) as never), `${what} matches the contract`).toEqual([]);
  return v;
}

const json = (route: Route, status: number, body?: unknown) =>
  body === undefined
    ? route.fulfill({ status })
    : route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
/** An error answer: the body must be a contract ApiError. */
const error = (route: Route, e: Err) => json(route, e.status, checked(ApiErrorBody, e.body, "ApiError"));
const NOT_FOUND: Err = {
  status: 404,
  body: {
    error: {
      code: "not_found",
      message: "There is no watch with this id. It may have been deleted, or its notifications were switched off.",
    },
  },
};

/**
 * Serve /api/watch/*. `config` answers GET /api/watch/config; `watches` are the watches the server knows (by id).
 * `create` builds the 201 answer from the request; `fail` makes the next call of a kind answer with an error.
 * Returns every call made (method, path, parsed body).
 */
export async function mockWatchApi(
  page: Page,
  opts: {
    config: WatchConfig | Err;
    watches?: WatchState[];
    create?: (req: WatchCreateRequest) => WatchState;
    fail?: Partial<Record<"create" | "get" | "update" | "remove" | "test", Err>>;
    /** Answer the second test alert within a minute with 429, as the server does. */
    testLimit?: boolean;
    /** The push service says the subscription is gone on the test push: the server deletes the watch and answers 404. */
    goneOnTest?: boolean;
  },
): Promise<{ calls: Calls; watches: Map<string, WatchState> }> {
  const calls: Calls = [];
  const watches = new Map((opts.watches ?? []).map((w) => [w.watchId, checked(WatchState, w, "WatchState")]));
  const fail = { ...opts.fail };
  let tests = 0;
  await page.route(/\/api\/watch(\/.*)?$/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const body = req.postData() ? JSON.parse(req.postData()!) : undefined;
    calls.push({ method: req.method(), path: url.pathname, body });
    const [, , , id, extra] = url.pathname.split("/");
    if (url.pathname === "/api/watch/config") {
      const c = opts.config;
      return "status" in c ? error(route, c) : json(route, 200, checked(WatchConfig, c, "WatchConfig"));
    }
    if (req.method() === "POST" && !id) {
      checked(WatchCreateRequest, body, "WatchCreateRequest");
      if (fail.create) return error(route, fail.create);
      const made = checked(WatchState, opts.create!(body as WatchCreateRequest), "WatchState");
      watches.set(made.watchId, made);
      return json(route, 201, made);
    }
    const w = id ? watches.get(id) : undefined;
    if (req.method() === "POST" && extra === "test") {
      if (fail.test) return error(route, fail.test);
      if (!w) return error(route, NOT_FOUND);
      if (opts.goneOnTest) {
        watches.delete(w.watchId);
        return error(route, NOT_FOUND);
      }
      tests += 1;
      if (opts.testLimit && tests > 1)
        return error(route, {
          status: 429,
          body: {
            error: { code: "rate_limited", message: "One test alert a minute. Try again soon.", retryAfterSec: 60 },
          },
        });
      // 202 with the watch as it is.
      return json(route, 202, checked(WatchState, w, "WatchState"));
    }
    if (req.method() === "GET") {
      if (fail.get) return error(route, fail.get);
      return w ? json(route, 200, w) : error(route, NOT_FOUND);
    }
    if (req.method() === "PATCH") {
      checked(WatchUpdateRequest, body, "WatchUpdateRequest");
      if (fail.update) return error(route, fail.update);
      if (!w) return error(route, NOT_FOUND);
      const u = body as WatchUpdateRequest;
      const next = checked(
        WatchState,
        {
          ...w,
          subscription: {
            ...w.subscription,
            enabled: u.enabled ?? w.subscription.enabled,
            rules: u.rules ?? w.subscription.rules,
          },
        },
        "WatchState",
      );
      watches.set(next.watchId, next);
      return json(route, 200, next);
    }
    if (req.method() === "DELETE") {
      if (fail.remove) return error(route, fail.remove);
      if (!w) return error(route, NOT_FOUND);
      watches.delete(id!);
      return json(route, 204);
    }
    return error(route, {
      status: 405,
      body: { error: { code: "method_not_allowed", message: "Not a Watch API method.", allow: ["GET", "HEAD"] } },
    });
  });
  return { calls, watches };
}

/** The 201 answer for a new watch: the rules and address it was sent, no alerts yet, not checked yet. */
export const createdFrom =
  (watchId = TEST_WATCH_ID) =>
  (req: WatchCreateRequest): WatchState => ({
    watchId,
    subscription: { address: req.address, enabled: true, rules: req.rules, push: "on" },
    alerts: [],
    lastCheckedAt: null,
    checkEveryMinutes: 5,
  });

/** Store watchIds on the device before the page loads (as a device that created them would have). */
export async function storeWatchIds(page: Page, ids: string[]) {
  await page.addInitScript((v) => {
    if (!sessionStorage.getItem("e2e-stored")) {
      localStorage.setItem("lowtide.watches", v);
      sessionStorage.setItem("e2e-stored", "1");
    }
  }, JSON.stringify(ids));
}

export const storedWatchIds = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("lowtide.watches") ?? "[]") as string[]);

/**
 * A fake push stack: Notification with a given permission (and the answer to the prompt), a service worker
 * registration whose push manager hands out a test subscription, and optionally an installed web app (iOS needs
 * that) or no push at all. Counts in `window.__push`.
 */
export async function fakePush(
  page: Page,
  opts: {
    permission?: NotificationPermission;
    answer?: NotificationPermission;
    installed?: boolean;
    noPush?: boolean;
  } = {},
) {
  await page.addInitScript(
    ({ permission, answer, installed, noPush }) => {
      const w = window as unknown as Record<string, unknown>;
      const counts = { asked: 0, subscribed: 0, unsubscribed: 0 };
      w.__push = counts;
      if (installed) Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
      if (noPush) {
        delete w.PushManager;
        return;
      }
      let perm = permission;
      let current: unknown = null;
      const sub = {
        endpoint: "https://push.example.test/send/e2e-device",
        options: { applicationServerKey: null as ArrayBuffer | null },
        // Key-sized test values (65 and 16 bytes, base64url), not real keys: this API is a fake and encrypts nothing.
        toJSON: () => ({
          endpoint: sub.endpoint,
          keys: { p256dh: `B${"E2eTestKey".repeat(8)}AAAAAA`, auth: "E2eTestAuth00000000000" },
        }),
        unsubscribe: async () => {
          counts.unsubscribed += 1;
          current = null;
          return true;
        },
      };
      const reg = {
        pushManager: {
          getSubscription: async () => current,
          subscribe: async (o: { applicationServerKey: Uint8Array }) => {
            counts.subscribed += 1;
            sub.options.applicationServerKey = o.applicationServerKey.slice().buffer;
            current = sub;
            return sub;
          },
        },
      };
      class FakeNotification {
        static get permission() {
          return perm;
        }
        static async requestPermission() {
          counts.asked += 1;
          perm = answer;
          return perm;
        }
      }
      Object.defineProperty(window, "Notification", { value: FakeNotification, configurable: true, writable: true });
      if (!("PushManager" in window)) w.PushManager = function PushManager() {};
      const sw = navigator.serviceWorker;
      Object.defineProperty(sw, "register", { value: async () => reg, configurable: true });
      Object.defineProperty(sw, "getRegistration", { value: async () => reg, configurable: true });
      Object.defineProperty(sw, "ready", { get: () => Promise.resolve(reg), configurable: true });
    },
    {
      permission: opts.permission ?? "default",
      answer: opts.answer ?? "granted",
      installed: opts.installed ?? false,
      noPush: opts.noPush ?? false,
    },
  );
}

export const pushCounts = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __push: { asked: number; subscribed: number; unsubscribed: number } }).__push,
  );
