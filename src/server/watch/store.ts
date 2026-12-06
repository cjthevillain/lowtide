import "@tanstack/react-start/server-only";
/**
 * The watch store: one JSON file per watch under <LOWTIDE_DATA_DIR>/watches/<watchId>.json (default .data/, which
 * git and Docker ignore), plus an in-memory copy of every watch. A few hundred small records need no database: each
 * write goes to a temporary file that is flushed and then renamed over the old one (atomic on the same disk), one
 * write at a time per watch. Folders are 0700, files 0600. Nothing is
 * created on disk until the first watch is saved.
 *
 * A record holds only what the spec allows: the id, the address, the rules, enabled, the push subscription (endpoint
 * and keys), createdAt, lastCheckedAt, the last 20 alerts and what the rules remember between checks, plus its lease
 * (lease.ts): when the device last asked, the empty checks in a row and a keyed hash of the creating network.
 * Deleting a watch deletes its file.
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { IsoUtc, WATCH_ALERTS_MAX, WalletAddress, WatchAlert, WatchId, WatchPush, WatchRules } from "@/contracts";
import { WatchMemory } from "./rules";

export const StoredWatch = z.object({
  v: z.literal(1),
  watchId: WatchId,
  address: WalletAddress,
  rules: WatchRules,
  enabled: z.boolean(),
  push: WatchPush,
  createdAt: IsoUtc,
  lastCheckedAt: IsoUtc.nullable(),
  alerts: z.array(WatchAlert).max(WATCH_ALERTS_MAX),
  memory: WatchMemory,
  /** When the device last asked about the watch; null on a record saved before leases (createdAt stands in). */
  lastSeenAt: IsoUtc.nullable().default(null),
  /** Complete checks in a row that found the wallet empty. */
  emptyChecks: z.number().int().nonnegative().default(0),
  /** A keyed hash of the network that created the watch (lease.ts creatorOf); null on a record saved before. */
  creator: z.string().max(64).nullable().default(null),
});
export type StoredWatch = z.infer<typeof StoredWatch>;

/** <LOWTIDE_DATA_DIR>/watches, default ./.data/watches. */
export function watchDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(path.resolve(env.LOWTIDE_DATA_DIR?.trim() || ".data"), "watches");
}

/** A new watch id: 18 random bytes as base64url (24 characters, 144 bits). */
export const newWatchId = () => randomBytes(18).toString("base64url");

export class WatchStore {
  private readonly byId = new Map<string, StoredWatch>();
  private loaded: Promise<void> | null = null;
  private writes = new Map<string, Promise<void>>();
  private dirMade = false;

  /** `dir` null keeps everything in memory (tests). */
  constructor(readonly dir: string | null) {}

  /** Reads every saved watch once. A file that does not parse is left alone and skipped (counted in the log). */
  load(): Promise<void> {
    this.loaded ??= (async () => {
      if (!this.dir) return;
      let names: string[];
      try {
        names = await fs.readdir(this.dir);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") return;
        throw e;
      }
      let bad = 0;
      for (const name of names) {
        if (!/^[A-Za-z0-9_-]{22,64}\.json$/.test(name)) continue;
        try {
          const w = StoredWatch.parse(JSON.parse(await fs.readFile(path.join(this.dir, name), "utf8")));
          if (`${w.watchId}.json` === name) this.byId.set(w.watchId, w);
          else bad++;
        } catch {
          bad++;
        }
      }
      // Counts only: a record holds an address and a push endpoint, which never go to the log.
      if (bad) console.warn(`[watch] skipped ${bad} unreadable watch file(s)`);
    })();
    return this.loaded;
  }

  get size(): number {
    return this.byId.size;
  }

  all(): StoredWatch[] {
    return [...this.byId.values()];
  }

  get(id: string): StoredWatch | null {
    return this.byId.get(id) ?? null;
  }

  /** The number of different wallets watched (the watcher checks each once per round). */
  addresses(): number {
    return new Set(this.all().map((w) => w.address)).size;
  }

  /** Saves a watch (new or changed). The memory copy changes at once; the file follows, one write at a time. */
  async put(w: StoredWatch): Promise<void> {
    const parsed = StoredWatch.parse(w);
    this.byId.set(parsed.watchId, parsed);
    await this.queue(parsed.watchId, () => this.write(parsed));
  }

  async remove(id: string): Promise<boolean> {
    const had = this.byId.delete(id);
    await this.queue(id, async () => {
      if (!this.dir) return;
      await fs.rm(path.join(this.dir, `${id}.json`), { force: true });
    });
    return had;
  }

  /** Resolves when every write so far is on disk. */
  async flush(): Promise<void> {
    await Promise.all(this.writes.values());
  }

  private queue(id: string, job: () => Promise<void>): Promise<void> {
    const next = (this.writes.get(id) ?? Promise.resolve()).then(job, job);
    const tracked = next.finally(() => {
      if (this.writes.get(id) === tracked) this.writes.delete(id);
    });
    this.writes.set(id, tracked);
    return next;
  }

  private async write(w: StoredWatch): Promise<void> {
    if (!this.dir) return;
    // A later delete wins over a queued write.
    if (!this.byId.has(w.watchId)) return;
    if (!this.dirMade) {
      await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
      this.dirMade = true;
    }
    const file = path.join(this.dir, `${w.watchId}.json`);
    const tmp = `${file}.${randomBytes(6).toString("hex")}.tmp`;
    const fh = await fs.open(tmp, "w", 0o600);
    try {
      await fh.writeFile(JSON.stringify(this.byId.get(w.watchId) ?? w));
      await fh.sync();
    } finally {
      await fh.close();
    }
    try {
      await fs.rename(tmp, file);
    } catch (e) {
      await fs.rm(tmp, { force: true });
      throw e;
    }
  }
}
