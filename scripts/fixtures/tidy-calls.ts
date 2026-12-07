/**
 * What the engine recorders keep of a live run's calls (record-engine.ts, record-example-messy.ts), with two changes,
 * both listed in the manifest:
 *  - the address scrub rule (scrub.ts): an address under a field that could name a person becomes "[address removed]";
 *  - the coin list and the market pages are cut to the coins the run's lookalike check can touch (same mint, symbol or
 *    name as one of `tokens`). Numbers are never changed.
 */
import { normaliseWord } from "../../src/engine/sources/coingecko";
import type { Exchange } from "../../src/engine/transport";
import { describeCall, scrubBody, type Removed } from "./scrub";

export type RawCall = Exchange & { url: string; requestBody: string | null };
type Coin = { id: string; symbol: string; name: string; platforms?: Record<string, string | null> | null };

export function tidyCalls(
  raw: RawCall[],
  tokens: { mint: string; symbol: string; name: string }[],
  listed: Record<string, string>,
): { exchanges: Exchange[]; filtered: string[]; removed: Removed[] } {
  const words = new Set<string>();
  const mints = new Set<string>();
  for (const t of tokens) {
    mints.add(t.mint);
    words.add(normaliseWord(t.symbol));
    words.add(normaliseWord(t.name));
  }
  const relevant = (c: Coin) =>
    mints.has(c.platforms?.solana ?? "") || words.has(normaliseWord(c.symbol)) || words.has(normaliseWord(c.name));
  const keptIds = new Set<string>();
  const filtered: string[] = [];
  const removed: Removed[] = [];

  const exchanges: Exchange[] = [];
  for (const e of raw) {
    let body = e.body;
    if (e.url.includes("/coins/list") && Array.isArray(body)) {
      const before = body.length;
      body = (body as Coin[]).filter(relevant);
      for (const c of body as Coin[]) keptIds.add(c.id);
      filtered.push(
        `coins/list: kept ${(body as Coin[]).length} of ${before} coins (same mint, symbol or name as a recorded token)`,
      );
    }
    exchanges.push({
      key: e.key,
      source: e.source,
      what: describeCall(e.url, e.requestBody, listed),
      status: e.status,
      headers: e.headers,
      body,
    });
  }
  for (const x of exchanges) {
    if (x.what.includes("/coins/markets") && Array.isArray(x.body)) {
      const before = x.body.length;
      x.body = (x.body as Coin[]).filter((c) => keptIds.has(c.id));
      filtered.push(
        `coins/markets page: kept ${(x.body as Coin[]).length} of ${before} coins (the ones kept from the coin list)`,
      );
    }
    x.body = scrubBody(x.body, ["body"], x.key, listed, removed);
  }
  return { exchanges, filtered, removed };
}
