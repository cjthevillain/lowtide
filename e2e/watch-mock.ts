/**
 * A fake Watch API (watch-api-spec.md) on page.route, and a fake push stack in the page (Notification, the service
 * worker's push manager). Every answer and every request body is checked against the local mirror of the spec
 * (src/components/app/watch/watch-contract.ts), so the screen is tested against the shape the server will send.
 * TEST DATA only; nothing is sent anywhere.
 */
import { expect, type Page, type Route } from '@playwright/test';
import { WatchConfig, WatchCreateRequest, WatchState, WatchUpdateRequest } from '../src/components/app/watch/watch-contract';
import { TEST_WATCH_ID } from './app-data';

type Err = { status: number; body: unknown };
type Calls = { method: string; path: string; body: unknown }[];

const issues = (r: { success: boolean; error?: { issues: { path: PropertyKey[]; message: string }[] } }) =>
  r.success ? [] : r.error!.issues.map((i) => `${i.path.join('.')}: ${i.message}`);

/** Check a payload against a mirror schema; a mock that breaks the spec fails the test. */
function checked<T>(schema: { safeParse: (v: unknown) => { success: boolean } }, v: T, what: string): T {
  expect(issues(schema.safeParse(v) as never), `${what} matches watch-api-spec.md`).toEqual([]);
  return v;
}

const json = (route: Route, status: number, body?: unknown) =>
  body === undefined ? route.fulfill({ status }) : route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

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
    fail?: Partial<Record<'create' | 'get' | 'update' | 'remove' | 'test', Err>>;
    /** Answer the second test alert within a minute with 429, as the server does. */
    testLimit?: boolean;
  },
): Promise<{ calls: Calls; watches: Map<string, WatchState> }> {
  const calls: Calls = [];
  const watches = new Map((opts.watches ?? []).map((w) => [w.watchId, checked(WatchState, w, 'WatchState')]));
  const fail = { ...opts.fail };
  let tests = 0;
  await page.route(/\/api\/watch(\/.*)?$/, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const body = req.postData() ? JSON.parse(req.postData()!) : undefined;
    calls.push({ method: req.method(), path: url.pathname, body });
    const [, , , id, extra] = url.pathname.split('/');
    if (url.pathname === '/api/watch/config') {
      const c = opts.config;
      return 'status' in c ? json(route, c.status, c.body) : json(route, 200, checked(WatchConfig, c, 'WatchConfig'));
    }
    if (req.method() === 'POST' && !id) {
      checked(WatchCreateRequest, body, 'WatchCreateRequest');
      if (fail.create) return json(route, fail.create.status, fail.create.body);
      const made = checked(WatchState, opts.create!(body as WatchCreateRequest), 'WatchState');
      watches.set(made.watchId, made);
      return json(route, 201, made);
    }
    const w = id ? watches.get(id) : undefined;
    if (req.method() === 'POST' && extra === 'test') {
      if (fail.test) return json(route, fail.test.status, fail.test.body);
      if (!w) return json(route, 404, { error: { code: 'not_found', message: 'No such watch.' } });
      tests += 1;
      if (opts.testLimit && tests > 1) return json(route, 429, { error: { code: 'rate_limited', message: 'One test a minute.', retryAfterSec: 60 } });
      return json(route, 202);
    }
    if (req.method() === 'GET') {
      if (fail.get) return json(route, fail.get.status, fail.get.body);
      return w ? json(route, 200, w) : json(route, 404, { error: { code: 'not_found', message: 'No such watch.' } });
    }
    if (req.method() === 'PATCH') {
      checked(WatchUpdateRequest, body, 'WatchUpdateRequest');
      if (fail.update) return json(route, fail.update.status, fail.update.body);
      if (!w) return json(route, 404, { error: { code: 'not_found', message: 'No such watch.' } });
      const u = body as WatchUpdateRequest;
      const next = checked(
        WatchState,
        { ...w, subscription: { ...w.subscription, enabled: u.enabled ?? w.subscription.enabled, rules: u.rules ?? w.subscription.rules } },
        'WatchState',
      );
      watches.set(next.watchId, next);
      return json(route, 200, next);
    }
    if (req.method() === 'DELETE') {
      if (fail.remove) return json(route, fail.remove.status, fail.remove.body);
      watches.delete(id!);
      return json(route, 204);
    }
    return json(route, 405, { error: { code: 'invalid_request', message: 'Not in the spec.', issues: [] } });
  });
  return { calls, watches };
}

/** The 201 answer for a new watch: the rules and address it was sent, no alerts yet, not checked yet. */
export const createdFrom =
  (watchId = TEST_WATCH_ID) =>
  (req: WatchCreateRequest): WatchState => ({
    watchId,
    subscription: { address: req.address, enabled: true, rules: req.rules, push: 'on' },
    alerts: [],
    lastCheckedAt: null,
    checkEveryMinutes: 5,
  });

/** Store watchIds on the device before the page loads (as a device that created them would have). */
export async function storeWatchIds(page: Page, ids: string[]) {
  await page.addInitScript((v) => {
    if (!sessionStorage.getItem('e2e-stored')) {
      localStorage.setItem('lowtide.watches', v);
      sessionStorage.setItem('e2e-stored', '1');
    }
  }, JSON.stringify(ids));
}

export const storedWatchIds = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('lowtide.watches') ?? '[]') as string[]);

/**
 * A fake push stack: Notification with a given permission (and the answer to the prompt), a service worker
 * registration whose push manager hands out a test subscription, and optionally an installed web app (iOS needs
 * that) or no push at all. Counts in `window.__push`.
 */
export async function fakePush(
  page: Page,
  opts: { permission?: NotificationPermission; answer?: NotificationPermission; installed?: boolean; noPush?: boolean } = {},
) {
  await page.addInitScript(
    ({ permission, answer, installed, noPush }) => {
      const w = window as unknown as Record<string, unknown>;
      const counts = { asked: 0, subscribed: 0, unsubscribed: 0 };
      w.__push = counts;
      if (installed) Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
      if (noPush) {
        delete w.PushManager;
        return;
      }
      let perm = permission;
      let current: unknown = null;
      const sub = {
        endpoint: 'https://push.example.test/send/e2e-device',
        options: { applicationServerKey: null as ArrayBuffer | null },
        toJSON: () => ({ endpoint: sub.endpoint, keys: { p256dh: 'BE2eTestP256dhKeyNotReal', auth: 'e2eAuthNotReal' } }),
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
      Object.defineProperty(window, 'Notification', { value: FakeNotification, configurable: true, writable: true });
      if (!('PushManager' in window)) w.PushManager = function PushManager() {};
      const sw = navigator.serviceWorker;
      Object.defineProperty(sw, 'register', { value: async () => reg, configurable: true });
      Object.defineProperty(sw, 'getRegistration', { value: async () => reg, configurable: true });
      Object.defineProperty(sw, 'ready', { get: () => Promise.resolve(reg), configurable: true });
    },
    { permission: opts.permission ?? 'default', answer: opts.answer ?? 'granted', installed: opts.installed ?? false, noPush: opts.noPush ?? false },
  );
}

export const pushCounts = (page: Page) => page.evaluate(() => (window as unknown as { __push: { asked: number; subscribed: number; unsubscribed: number } }).__push);
