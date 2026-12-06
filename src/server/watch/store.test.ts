/** The watch store on a temporary folder. TEST DATA: synthetic wallet, keys made here. */
import { createECDH, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { TEST_WALLET } from "@/contracts/test-factory";
import { emptyMemory } from "./rules";
import { newWatchId, watchDir, WatchStore, type StoredWatch } from "./store";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});
function tempDir(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "lowtide-watch-"));
  dirs.push(d);
  return path.join(d, "watches");
}

const watch = (over: Partial<StoredWatch> = {}): StoredWatch => ({
  v: 1,
  watchId: newWatchId(),
  address: TEST_WALLET,
  rules: { noBuyers: true, poolDropsByHalf: true, tokensLeave: true, pctRealBelow: null, quietHours: null },
  enabled: true,
  push: {
    endpoint: "https://fcm.googleapis.com/fcm/send/store-test",
    keys: {
      p256dh: createECDH("prime256v1").generateKeys().toString("base64url"),
      auth: randomBytes(16).toString("base64url"),
    },
  },
  createdAt: "2026-12-03T12:00:00.000Z",
  lastCheckedAt: null,
  alerts: [],
  memory: emptyMemory(),
  lastSeenAt: "2026-12-03T12:00:00.000Z",
  emptyChecks: 0,
  creator: null,
  ...over,
});

describe("WatchStore", () => {
  it("lives under LOWTIDE_DATA_DIR/watches, default .data/watches", () => {
    expect(watchDir({ LOWTIDE_DATA_DIR: "/srv/lowtide-data" } as NodeJS.ProcessEnv)).toBe("/srv/lowtide-data/watches");
    expect(watchDir({} as NodeJS.ProcessEnv)).toBe(path.resolve(".data/watches"));
  });

  it("creates nothing until the first save; then one private file per watch, written whole", async () => {
    const dir = tempDir();
    const store = new WatchStore(dir);
    await store.load();
    expect(fs.existsSync(dir)).toBe(false);
    const w = watch();
    await store.put(w);
    expect(fs.statSync(dir).mode & 0o777).toBe(0o700);
    const file = path.join(dir, `${w.watchId}.json`);
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    expect(fs.readdirSync(dir)).toEqual([`${w.watchId}.json`]); // no temporary file left behind
    expect(JSON.parse(fs.readFileSync(file, "utf8"))).toEqual(w);
  });

  it("a new process reads every watch back; a broken or misnamed file is skipped", async () => {
    const dir = tempDir();
    const a = new WatchStore(dir);
    const w1 = watch();
    const w2 = watch({ enabled: false });
    await Promise.all([a.put(w1), a.put(w2)]);
    fs.writeFileSync(path.join(dir, `${newWatchId()}.json`), '{"v":1,"broken":');
    fs.writeFileSync(path.join(dir, `${newWatchId()}.json`), JSON.stringify({ ...w1 })); // w1's content under another name
    fs.writeFileSync(path.join(dir, "notes.txt"), "not a watch");
    const b = new WatchStore(dir);
    await b.load();
    expect(
      b
        .all()
        .map((w) => w.watchId)
        .sort(),
    ).toEqual([w1.watchId, w2.watchId].sort());
    expect(b.get(w2.watchId)?.enabled).toBe(false);
    expect(b.addresses()).toBe(1);
  });

  it("writes one at a time per watch and the last one wins; delete removes the file and beats a queued write", async () => {
    const dir = tempDir();
    const store = new WatchStore(dir);
    const w = watch();
    await Promise.all([1, 2, 3, 4, 5].map((k) => store.put({ ...w, lastCheckedAt: `2026-12-03T12:0${k}:00.000Z` })));
    expect(JSON.parse(fs.readFileSync(path.join(dir, `${w.watchId}.json`), "utf8")).lastCheckedAt).toBe(
      "2026-12-03T12:05:00.000Z",
    );
    const late = store.put({ ...w, enabled: false });
    const gone = store.remove(w.watchId);
    await Promise.all([late, gone]);
    expect(fs.readdirSync(dir)).toEqual([]);
    expect(store.get(w.watchId)).toBeNull();
    expect(await store.remove(w.watchId)).toBe(false);
  });

  it("a file saved before the tokens-leave rule and leases (no tokensLeave, no wallet state, older token memory) reads with the rule on and a fresh lease", async () => {
    const dir = tempDir();
    const w = watch();
    const oldRules: Partial<StoredWatch["rules"]> = { ...w.rules };
    delete oldRules.tokensLeave;
    const oldMemory: Partial<StoredWatch["memory"]> = { ...w.memory };
    delete oldMemory.wallet;
    const tokenMemory = {
      sale: "route",
      pending: null,
      lastRoute: null,
      lastNoRoute: null,
      pools: [],
      screenUsd: 1520,
    };
    const old: Record<string, unknown> = {
      ...w,
      rules: oldRules,
      memory: { ...oldMemory, tokens: { [TEST_WALLET]: tokenMemory } },
    };
    for (const leaseField of ["lastSeenAt", "emptyChecks", "creator"]) delete old[leaseField];
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${w.watchId}.json`), JSON.stringify(old));
    const store = new WatchStore(dir);
    await store.load();
    const got = store.get(w.watchId);
    expect(got?.rules).toEqual({ ...oldRules, tokensLeave: true });
    expect(got?.memory.wallet).toBeNull();
    expect(got?.memory.tokens[TEST_WALLET]).toEqual({ ...tokenMemory, last: null, gone: 0 });
    expect(got).toMatchObject({ lastSeenAt: null, emptyChecks: 0, creator: null });
    // The next save writes the new fields.
    await store.put(got!);
    expect(JSON.parse(fs.readFileSync(path.join(dir, `${w.watchId}.json`), "utf8")).rules.tokensLeave).toBe(true);
  });

  it("refuses a record that breaks the contract", async () => {
    const store = new WatchStore(null);
    await expect(store.put(watch({ address: "not-a-wallet" }))).rejects.toThrow();
    expect(store.size).toBe(0);
  });
});
