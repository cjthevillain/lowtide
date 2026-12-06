/**
 * Runs the Watch loop against live sources for a few checks per wallet at a short interval, with the push service mocked: the
 * real web-push encryption runs, but every push goes to an in-memory fake and is printed instead of sent. Watches live
 * in memory only. For checking the watcher by hand; CI never runs it.
 *
 *   COINGECKO_PRO_API_KEY=... npx tsx scripts/watch-live-run.ts [--rounds 3] [--every 2] [--addresses-file f.json] [address ...]
 *
 * Addresses: the example basket, plus any given (a JSON array or object of addresses in --addresses-file keeps them
 * out of the shell history). Output shows addresses shortened. The VAPID pair and the browser keys are made in memory.
 */
import { createECDH, randomBytes } from "node:crypto";
import fs from "node:fs";
import webpush from "web-push";
import { WatchPushPayload } from "../src/contracts";
import { createBudget, DEFAULT_JUPITER_BASE, PUBLIC_RPC_URL } from "../src/engine/context";
import { createEngine } from "../src/engine/engine";
import { createPushSender, type PushSender } from "../src/server/watch/push";
import { emptyMemory } from "../src/server/watch/rules";
import { WATCH_SHARE_PCT } from "../src/server/watch/service";
import { newWatchId, WatchStore } from "../src/server/watch/store";
import { Watcher } from "../src/server/watch/watcher";

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1]! : fallback;
};
const rounds = Number(arg("--rounds", "3"));
const every = Number(arg("--every", "2"));
const file = process.argv.includes("--addresses-file") ? arg("--addresses-file", "") : null;
const given = process.argv.slice(2).filter((a, i, all) => !a.startsWith("--") && !all[i - 1]?.startsWith("--"));
const fromFile: string[] = file
  ? Object.values(JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, string> | string[])
  : [];
const addresses = ["example-basket", ...fromFile, ...given];
const short = (a: string) => (a === "example-basket" ? a : `${a.slice(0, 4)}…`);

const key = process.env.COINGECKO_PRO_API_KEY;
if (!key) {
  console.error("COINGECKO_PRO_API_KEY is not set for this command.");
  process.exit(2);
}

// Upstream calls by host, to show the load.
const calls = new Map<string, number>();
const engine = createEngine({
  fetch: (url, init) => {
    const host = new URL(url).hostname;
    calls.set(host, (calls.get(host) ?? 0) + 1);
    return fetch(url, init);
  },
  config: { coingeckoKey: key, offline: false, rpcUrl: PUBLIC_RPC_URL, jupiterBase: DEFAULT_JUPITER_BASE },
});
const budget = createBudget("watch", WATCH_SHARE_PCT, engine.ctx.clock, { publicRpc: true });

// The push side: a VAPID pair and a browser made here, a fake push service that keeps what it gets.
const vapid = { ...webpush.generateVAPIDKeys(), subject: "https://lowtide.test/watch" };
const delivered: { url: string; bytes: number }[] = [];
const real = createPushSender(vapid, async (url, init) => {
  delivered.push({ url, bytes: init.body.byteLength });
  return { status: 201 };
});
const shown: WatchPushPayload[] = [];
const send: PushSender = async (sub, payload, opts) => {
  shown.push(WatchPushPayload.parse(payload));
  return real(sub, payload, opts);
};

const store = new WatchStore(null);
for (const address of addresses) {
  const ua = createECDH("prime256v1");
  ua.generateKeys();
  await store.put({
    v: 1,
    watchId: newWatchId(),
    address,
    rules: { noBuyers: true, poolDropsByHalf: true, tokensLeave: true, pctRealBelow: 60, quietHours: null },
    enabled: true,
    push: {
      endpoint: "https://fcm.googleapis.com/fcm/send/mock-device",
      keys: { p256dh: ua.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") },
    },
    createdAt: new Date().toISOString(),
    lastCheckedAt: null,
    alerts: [],
    memory: emptyMemory(),
    lastSeenAt: new Date().toISOString(),
    emptyChecks: 0,
    creator: null,
  });
}

const watcher = new Watcher({
  store,
  view: (a) => engine.watchView(a, budget),
  send,
  now: Date.now,
  everyMinutes: every,
});
console.log(
  `Watching ${addresses.length} wallet(s), ${rounds} checks each, every ${every} min, at ${WATCH_SHARE_PCT}% of the measured limits. Push is mocked.`,
);
const done = new Map<string, number>();
const left = () => addresses.filter((a) => (done.get(a) ?? 0) < rounds);
while (left().length) {
  // Wait for the next wallet to fall due (an interval counts from when the last check read the wallet).
  const due = () => watcher.due().filter((a) => left().includes(a));
  for (let waited = 0; !due().length && waited < every * 60_000 + 60_000; waited += 5_000)
    await new Promise((res) => setTimeout(res, 5_000));
  for (const address of due()) {
    const s = Date.now();
    const before = [...calls.values()].reduce((a, b) => a + b, 0);
    const o = await watcher.checkAddress(address);
    done.set(address, (done.get(address) ?? 0) + 1);
    const w = store.all().find((x) => x.address === address);
    const rows = Object.keys(w?.memory.tokens ?? {}).length;
    const used = [...calls.values()].reduce((a, b) => a + b, 0) - before;
    console.log(
      `  check ${done.get(address)} ${short(address)} at ${new Date(s).toISOString().slice(11, 19)}Z: ${o.ok ? "ok" : "failed"}${o.reused ? " (reused a visitor snapshot)" : ""}, ` +
        `${rows} rows, ${used} calls, ${((Date.now() - s) / 1000).toFixed(1)} s, alerts ${o.alerts}, pushed ${o.pushed}`,
    );
    const pct = w?.memory.pct;
    if (pct) console.log(`    % real ${pct.seen.value.toFixed(2)} (line 60: ${pct.below ? "below" : "at or above"})`);
    for (const a of w?.alerts.filter((x) => Date.parse(x.at) >= s) ?? []) console.log(`    ALERT ${a.kind}: ${a.text}`);
  }
}
console.log(`Calls by host: ${[...calls].map(([h, n]) => `${h} ${n}`).join(", ")}`);
console.log(
  `Pushes to the mock service: ${delivered.length} (${delivered.map((d) => `${d.bytes} bytes`).join(", ") || "none"})`,
);
for (const p of shown) console.log(`  push: ${JSON.stringify(p)}`);
