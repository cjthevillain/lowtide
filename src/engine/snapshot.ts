/**
 * One wallet snapshot: ONE reading of balances, mint facts and prices, plus the sell quotes for its rows as they
 * arrive. Every report served for the snapshot (the first answer and every poll) carries the same snapshot id, the
 * same amounts and the same prices; only quotes fill in.
 *
 * Order of work:
 *  1. Balances: SOL, and token accounts under SPL Token and Token-2022 (or an example basket's fixed amounts), and
 *     whether the address is a token mint or a token account (then WalletUnreadable, not_a_wallet).
 *  2. Mint facts (RPC), prices and token data (CoinGecko), the lookalike index, the epoch and the network fee, in
 *     parallel.
 *  3. Rows: priced tokens. Tokens CoinGecko does not price are only counted (unpricedAccounts), unless their name
 *     makes them a lookalike. Rows under the dust line and frozen rows are not quoted. A wallet with more rows than
 *     one report carries (WALLET_HOLDINGS_MAX) stops here: WalletUnreadable, too_many_accounts.
 *  4. Quotes, biggest on-screen value first: the whole amount, plus the cross-check probe (CROSS_CHECK_PROBE_USD at
 *     the CoinGecko price) for rows worth more than that; for smaller rows the full sale is the probe. When a row's
 *     sale has a route, its route's pools are looked up for listed pool fees. When it has none and the token's one
 *     named top pool looks empty, the token's pool list is read for the Dead rule. Then the row is done.
 *
 * An example basket's amounts are fixed, so it does not need the RPC for balances. When the RPC cannot give the simple
 * basket's mint facts either, it uses the fixed facts in example-basket.ts (facts that cannot change once set); only
 * the network fee is then unknown.
 *
 * Watch mode (`budget` set, used by the watcher only): every call passes the watcher's share limiters first, at a
 * priority below every visitor's; only the full sale is quoted (no probe: the watcher needs no cross-check); no network
 * fee and no pool fees are read; quotes may start up to WATCH_QUOTE_DEADLINE_MS after the snapshot began. A watch
 * snapshot is never served to a visitor.
 */
import { WALLET_HOLDINGS_MAX } from "@/contracts/client";
import { EXAMPLE_ADDRESS, USDC_MINT, WSOL_MINT, isExampleAddress } from "@/contracts/constants";
import { exampleHoldings, holdingsOf, type Cleanup, type Holdings } from "./balances";
import { bestPool, noRouteStatus } from "./classify";
import type { Budget, EngineContext } from "./context";
import { EXAMPLE_FACTS_CHECKED_AT, exampleFacts } from "./example-basket";
import { rowsOf, type Row, type RowSources } from "./rows";
import { poolFeeEstimate } from "./sale-fees";
import type { CoinGecko, CoinIndex } from "./sources/coingecko";
import type { Jupiter } from "./sources/jupiter";
import { SPL_TOKEN_PROGRAM, TOKEN_2022_PROGRAM, type NetworkFee, type SolanaRpc } from "./sources/rpc";
import type { CallOk, CallResult } from "./upstream";

export const USDC_DECIMALS = 6;
export const WSOL_DECIMALS = 9;
/** What a sale is quoted into: USDC, or wSOL for USDC itself. */
const QUOTE_CURRENCIES = [
  [USDC_MINT, USDC_DECIMALS],
  [WSOL_MINT, WSOL_DECIMALS],
] as const;

/** Quotes not started within this long after the snapshot began are dropped (they would be too old to sit beside it). */
export const QUOTE_DEADLINE_MS = 60_000;
/** The same for a watch snapshot, whose quotes go at the watcher's slower share of the quote budget. */
export const WATCH_QUOTE_DEADLINE_MS = 150_000;

export type SnapshotOptions = {
  /** Watch mode: the watcher's share limiters (see the header). Null or absent for every visitor's snapshot. */
  budget?: Budget | null;
};

/** A source could not give the basics (balances, mint facts or prices): the report cannot be built (a 503). */
export class SourceDown extends Error {
  constructor(
    readonly source: "solana_rpc" | "coingecko",
    readonly retryAfterSec: number | null,
    message: string,
  ) {
    super(message);
    this.name = "SourceDown";
  }
}

/**
 * The address cannot be answered with a wallet report, and asking again will not change that (not an outage):
 *  - not_a_wallet       the address is a token mint (`isMint`) or a token account: its account belongs to a token
 *                       program, and a wallet's does not
 *  - too_many_accounts  the wallet holds more rows than one report carries (`found`, against WALLET_HOLDINGS_MAX)
 */
export class WalletUnreadable extends Error {
  constructor(
    readonly kind: "not_a_wallet" | "too_many_accounts",
    readonly found = 0,
    readonly isMint = false,
  ) {
    super(kind);
    this.name = "WalletUnreadable";
  }
}

type Sources = { rpc: SolanaRpc; cg: CoinGecko; jup: Jupiter };

let counter = 0;
export function newSnapshotId(now: number, random: () => number): string {
  counter = (counter + 1) % 1296;
  const rand = Math.floor(random() * 36 ** 6)
    .toString(36)
    .padStart(6, "0");
  return `snap_${now.toString(36)}${counter.toString(36).padStart(2, "0")}${rand}`;
}

export class WalletSnapshot {
  readonly id: string;
  readonly createdAt: number;
  readonly example: boolean;
  rows: Row[] = [];
  unpricedAccounts = 0;
  cleanup: Cleanup = null;
  networkFee: { value: NetworkFee; at: number } | null = null;
  /** CoinGecko prices of the sale currencies (USDC, wSOL), used to turn quote outputs into USD. */
  quoteCurrency = new Map<string, { usd: number; at: number; decimals: number }>();
  /** CoinGecko's coin list as read for this snapshot (lookalikes, and symbols for route steps); null when it failed. */
  coinIndex: CoinIndex | null = null;
  holdingsAt = 0;
  /**
   * Every mint the wallet holds any of (a balance above 0, frozen included, native SOL as wSOL), as read: rows that
   * could not be priced or named are in here too. The watcher tells a token that left from a row it could not show.
   */
  held: ReadonlySet<string> = new Set();
  /** Whether rows get the cross-check probe (false in watch mode). */
  readonly probes: boolean;
  readonly budget: Budget | null;
  readonly ready: Promise<void>;
  private listeners = new Set<() => void>();
  private allDone: Promise<void> = Promise.resolve();

  constructor(
    private readonly ctx: EngineContext,
    private readonly src: Sources,
    readonly address: string,
    opts: SnapshotOptions = {},
  ) {
    this.createdAt = ctx.now();
    this.id = newSnapshotId(this.createdAt, ctx.random);
    this.example = isExampleAddress(address);
    this.budget = opts.budget ?? null;
    this.probes = !this.budget;
    this.ready = this.load();
    // A failed load is reported to whoever asks; keep it from surfacing as an unhandled rejection meanwhile.
    this.ready.catch(() => {});
  }

  get complete(): boolean {
    return this.rows.every((r) => r.plan !== "quote" || r.done);
  }

  /** Resolves when every row is done, or after `ms`. */
  async settle(ms: number): Promise<void> {
    await this.ready;
    if (this.complete) return;
    await Promise.race([this.allDone, this.ctx.sleep(ms)]);
  }

  /** Resolves on the next row that completes, or after `ms`. */
  async nextChange(ms: number): Promise<void> {
    await this.ready;
    if (this.complete) return;
    await new Promise<void>((resolve) => {
      const done = () => {
        this.listeners.delete(done);
        resolve();
      };
      this.listeners.add(done);
      this.ctx.sleep(ms).then(done);
    });
  }

  private changed() {
    for (const l of [...this.listeners]) l();
  }

  rowFor(mint: string): Row | undefined {
    return this.rows.find((r) => r.mint === mint);
  }

  /** Unit price and decimals for a mint seen in this snapshot (for valuing route legs). */
  priceOf(mint: string): { usd: number; decimals: number } | null {
    const q = this.quoteCurrency.get(mint);
    if (q) return { usd: q.usd, decimals: q.decimals };
    const r = this.rowFor(mint);
    return r && r.price.usd !== null ? { usd: r.price.usd, decimals: r.facts.decimals } : null;
  }

  private async load(): Promise<void> {
    const deadline = this.createdAt + 25_000;
    const holdings = await this.readBalances(deadline);
    this.held = new Set(holdings.balances.keys());
    const read = await this.readFacts([...holdings.balances.keys()], deadline);
    const setting = { example: this.example, holdingsAt: this.holdingsAt, probes: this.probes, now: this.ctx.now };
    const { rows, unpricedAccounts } = rowsOf(holdings, read, setting);
    this.unpricedAccounts = unpricedAccounts;
    // More rows than one report carries: say so before any quote is asked.
    if (rows.length > WALLET_HOLDINGS_MAX) throw new WalletUnreadable("too_many_accounts", rows.length);
    this.rows = rows;
    this.startQuotes(rows);
  }

  /** Step 1: what the wallet holds, and the empty accounts it could close. */
  private async readBalances(deadline: number): Promise<Holdings> {
    if (isExampleAddress(this.address)) {
      this.holdingsAt = this.createdAt;
      return exampleHoldings(this.address);
    }
    const { rpc } = this.src;
    const [bal, spl, t22, kind] = await Promise.all([
      rpc.balance(this.address, deadline, this.budget),
      rpc.tokenAccounts(this.address, SPL_TOKEN_PROGRAM, deadline, this.budget),
      rpc.tokenAccounts(this.address, TOKEN_2022_PROGRAM, deadline, this.budget),
      rpc.accountKind(this.address, deadline, this.budget),
    ]);
    // A token mint or a token account pasted as a wallet. When its kind could not be read, it is read as a wallet.
    if (kind.ok && kind.value !== "other") throw new WalletUnreadable("not_a_wallet", 0, kind.value === "mint");
    assertRead(bal);
    assertRead(spl);
    assertRead(t22);
    this.holdingsAt = Math.max(bal.at, spl.at, t22.at);
    const { holdings, cleanup } = holdingsOf(spl.value, t22.value, bal.value, this.holdingsAt);
    this.cleanup = cleanup;
    return holdings;
  }

  /** Step 2: facts, prices, names, the lookalike index, the epoch and the network fee, in parallel. */
  private async readFacts(mints: string[], deadline: number): Promise<RowSources> {
    const { src, budget } = this;
    const [factsRead, prices, tokens, index, epoch, fee] = await Promise.all([
      src.rpc.mintFacts(mints, deadline, budget),
      src.cg.tokenPrices([...mints, USDC_MINT, WSOL_MINT], deadline, budget),
      src.cg.tokenData(mints, deadline, budget),
      src.cg.coinIndex(deadline, budget),
      src.rpc.epoch(deadline, budget),
      budget ? Promise.resolve(null) : src.rpc.networkFee(deadline),
    ]);
    // The simple example basket falls back on its fixed facts when the RPC cannot give them (example-basket.ts).
    const facts =
      !factsRead.ok && this.address === EXAMPLE_ADDRESS
        ? { ok: true as const, value: exampleFacts(), at: Date.parse(EXAMPLE_FACTS_CHECKED_AT) }
        : factsRead;
    if (!facts.ok) throw new SourceDown("solana_rpc", secondsOf(facts.retryAfterMs), facts.message);
    const priceErrors = [...prices.values()].filter((p) => p.kind === "error");
    if (mints.length && priceErrors.length === prices.size) {
      const e = priceErrors[0];
      const retryAfterMs = e?.kind === "error" ? e.error.retryAfterMs : null;
      throw new SourceDown("coingecko", secondsOf(retryAfterMs), "CoinGecko prices could not be read.");
    }
    if (fee?.ok) this.networkFee = { value: fee.value, at: fee.at };
    for (const [mint, decimals] of QUOTE_CURRENCIES) {
      const p = prices.get(mint);
      if (p?.kind === "ok" && p.value.priceUsd !== null)
        this.quoteCurrency.set(mint, { usd: p.value.priceUsd, at: p.value.at, decimals });
    }
    this.coinIndex = index.ok ? index.value : null;
    return { facts: facts.value, factsAt: facts.at, prices, tokens, coinIndex: this.coinIndex, epoch };
  }

  /** Step 4: quotes, biggest first. Not awaited: the report can be served while they arrive. */
  private startQuotes(rows: Row[]): void {
    const deadline = this.createdAt + (this.budget ? WATCH_QUOTE_DEADLINE_MS : QUOTE_DEADLINE_MS);
    const quoted = rows.filter((r) => r.plan === "quote").map((r) => this.quoteRow(r, deadline));
    this.allDone = Promise.all(quoted).then(() => {});
  }

  private async quoteRow(r: Row, deadline: number): Promise<void> {
    const { jup, cg } = this.src;
    const { budget } = this;
    const opts = { priority: r.onScreenCg ?? 0, deadline, tag: r.mint, budget };
    try {
      const [full, small] = await Promise.all([
        jup.quote(r.mint, r.outMint, r.amountRaw, opts),
        r.smallRaw !== null ? jup.quote(r.mint, r.outMint, r.smallRaw, opts) : Promise.resolve(null),
      ]);
      r.full = full;
      r.small = small;
      if (full.kind === "route" && !budget) {
        const keys = [...new Set(full.legs.map((l) => l.ammKey))];
        const pools = await cg.poolDataSoon(keys, deadline);
        r.poolFees = poolFeeEstimate(full.legs, pools, (m) => this.priceOf(m), this.ctx.now());
      }
      if (full.kind === "no_route" && noRouteStatus(bestPool(r.topPools)) === "dead") {
        // tokens/multi names one top pool; before calling the token Dead, look at every pool CoinGecko lists for it.
        const list = await cg.tokenPools(r.mint, deadline, budget);
        if (list.ok) r.poolList = list.value ?? [];
      }
    } catch {
      // Quote clients never throw; this guards against a bug turning into a row stuck on "Checking".
      r.full ??= {
        kind: "error",
        at: this.ctx.now(),
        error: "bad_response",
        message: "Something went wrong while asking for a quote.",
        retryAfterMs: null,
      };
    } finally {
      r.done = true;
      this.changed();
    }
  }
}

/** A balance read that failed leaves nothing to report: the RPC is down for this wallet (a 503). */
function assertRead<T>(r: CallResult<T>): asserts r is CallOk<T> {
  if (!r.ok)
    throw new SourceDown(
      "solana_rpc",
      r.retryAfterMs ? Math.max(1, Math.ceil(r.retryAfterMs / 1000)) : null,
      r.message,
    );
}

const secondsOf = (ms: number | null) => (ms ? Math.ceil(ms / 1000) : null);
