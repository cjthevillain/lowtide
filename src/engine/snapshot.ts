/**
 * One wallet snapshot: ONE reading of balances, mint facts and prices, plus the sell quotes for its rows as they
 * arrive. Every report served for the snapshot (the first answer and every poll) carries the same snapshot id, the
 * same amounts and the same prices; only quotes fill in.
 *
 * Order of work:
 *  1. Balances: SOL, and token accounts under SPL Token and Token-2022 (or the example basket's fixed amounts), and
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
 * The example basket's amounts are fixed, so it does not need the RPC for balances; when the RPC cannot give its mint
 * facts either, it uses the fixed facts in example-basket.ts (facts that cannot change once set). Only the network
 * fee is then unknown.
 *
 * Watch mode (`budget` set, used by the watcher only): every call passes the watcher's share limiters first, at a
 * priority below every visitor's; only the full sale is quoted (no probe: the watcher needs no cross-check); no network
 * fee and no pool fees are read; quotes may start up to WATCH_QUOTE_DEADLINE_MS after the snapshot began. A watch
 * snapshot is never served to a visitor.
 */
import { WALLET_HOLDINGS_MAX, type ExitDoor, type TokenRef } from "@/contracts/client";
import { usdOf } from "./amounts";
import { bestPool, isDust, noRouteStatus, probeRaw } from "./classify";
import type { Budget, EngineContext } from "./context";
import { EXAMPLE_BASKET, EXAMPLE_FACTS_CHECKED_AT, exampleFacts } from "./example-basket";
import { findLookalike, type LookalikeHit } from "./lookalike";
import type { CgPoolMeta, CoinGecko, CoinIndex } from "./sources/coingecko";
import type { Jupiter, QuoteResult } from "./sources/jupiter";
import {
  activeTransferFee,
  SPL_TOKEN_PROGRAM,
  TOKEN_2022_PROGRAM,
  WSOL_MINT,
  type MintFacts,
  type NetworkFee,
  type SolanaRpc,
} from "./sources/rpc";
import { cleanLabel } from "./words";

export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const USDC_DECIMALS = 6;
export const WSOL_DECIMALS = 9;

/** Quotes not started within this long after the snapshot began are dropped (they would be too old to sit beside it). */
export const QUOTE_DEADLINE_MS = 60_000;
/** The same for a watch snapshot, whose quotes go at the watcher's slower share of the quote budget. */
export const WATCH_QUOTE_DEADLINE_MS = 150_000;

export type SnapshotOptions = {
  /** Watch mode: the watcher's share limiters (see the header). Null or absent for every visitor's snapshot. */
  budget?: Budget | null;
};

export type Plan = "quote" | "dust" | "frozen" | "unpriced";

export type PoolFeeEstimate = { usd: number | null; withFee: number; total: number; at: number };

export type Row = {
  mint: string;
  token: TokenRef;
  facts: MintFacts;
  amountRaw: bigint;
  amountSource: "solana_rpc" | "example";
  amountAt: number;
  frozen: boolean;
  /** Part of the balance in frozen accounts when other accounts of the same mint are not frozen (not counted). */
  frozenPartRaw: bigint;
  /** Token-2022 transfer fee in force; null when the epoch could not be read. */
  transfer: { bps: number; maxFee: bigint } | null;
  factsAt: number;
  price: { usd: number | null; change24hPct: number | null; at: number; status: "ok" | "not_listed" | "error" };
  topPools: CgPoolMeta[];
  /** CoinGecko's total reserve across the token's pools (tokens/multi total_reserve_in_usd); null when unknown. */
  totalReserve: { usd: number; at: number } | null;
  /**
   * The token's pool list (tokens/{mint}/pools, first page), read only for a row whose full sale found no route while
   * its one named top pool looks empty: the Dead rule then looks at every listed pool, not only that one.
   */
  poolList: CgPoolMeta[] | null;
  lookalike: LookalikeHit | null;
  onScreenCg: number | null;
  plan: Plan;
  outMint: string;
  /** The cross-check probe's size when it is a sale of its own; null when the full sale is the probe (small bags). */
  smallRaw: bigint | null;
  full: QuoteResult | null;
  small: QuoteResult | null;
  poolFees: PoolFeeEstimate | null;
  done: boolean;
  /** Set by the token page once its curve is measured: the door from about 16 sizes. */
  curveDoor: ExitDoor | null;
};

export type EmptyAccount = {
  account: string;
  mint: string;
  program: "spl_token" | "token_2022";
  lamports: bigint;
  withheld: boolean;
};
export type Cleanup = {
  emptyAccounts: number;
  frozenSkipped: number;
  reclaimableLamports: bigint;
  accounts: EmptyAccount[];
  at: number;
} | null;

export class BaseError extends Error {
  constructor(
    readonly source: "solana_rpc" | "coingecko",
    readonly retryAfterSec: number | null,
    message: string,
  ) {
    super(message);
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
    this.example = address === "example-basket";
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
    const { ctx, src, budget } = this;
    const deadline = this.createdAt + 25_000;

    // 1. What the wallet holds.
    type Entry = { raw: bigint; frozenRaw: bigint };
    const entries = new Map<string, Entry>();
    const entry = (m: string) => {
      let e = entries.get(m);
      if (!e) entries.set(m, (e = { raw: 0n, frozenRaw: 0n }));
      return e;
    };
    // Native SOL (the wallet's own lamports) shares the wSOL row with any wrapped SOL token accounts.
    let nativeRaw = 0n;
    if (this.example) {
      for (const t of EXAMPLE_BASKET) entry(t.mint).raw += BigInt(t.raw);
      // The example's SOL stands for native SOL.
      nativeRaw = entries.get(WSOL_MINT)?.raw ?? 0n;
      this.holdingsAt = this.createdAt;
    } else {
      const [bal, spl, t22, kind] = await Promise.all([
        src.rpc.balance(this.address, deadline, budget),
        src.rpc.tokenAccounts(this.address, SPL_TOKEN_PROGRAM, deadline, budget),
        src.rpc.tokenAccounts(this.address, TOKEN_2022_PROGRAM, deadline, budget),
        src.rpc.accountKind(this.address, deadline, budget),
      ]);
      // A token mint or a token account pasted as a wallet. When its kind could not be read, it is read as a wallet,
      // as before.
      if (kind.ok && kind.value !== "other") throw new WalletUnreadable("not_a_wallet", 0, kind.value === "mint");
      for (const r of [bal, spl, t22]) {
        if (!r.ok)
          throw new BaseError(
            "solana_rpc",
            r.retryAfterMs ? Math.max(1, Math.ceil(r.retryAfterMs / 1000)) : null,
            r.message,
          );
      }
      if (!bal.ok || !spl.ok || !t22.ok) throw new Error("unreachable");
      this.holdingsAt = Math.max(bal.at, spl.at, t22.at);
      let empties = 0;
      let frozenEmpties = 0;
      let reclaim = 0n;
      const emptyAccounts: EmptyAccount[] = [];
      const tagged = [
        ...spl.value.map((a) => [a, "spl_token"] as const),
        ...t22.value.map((a) => [a, "token_2022"] as const),
      ];
      for (const [a, program] of tagged) {
        const info = a.account.data.parsed.info;
        const amount = BigInt(info.tokenAmount.amount);
        const frozen = info.state === "frozen";
        if (amount === 0n) {
          if (frozen) frozenEmpties++;
          else {
            empties++;
            reclaim += BigInt(a.account.lamports);
            emptyAccounts.push({
              account: a.pubkey,
              mint: info.mint,
              program,
              lamports: BigInt(a.account.lamports),
              withheld: program === "token_2022" && hasWithheldFees(info.extensions),
            });
          }
          continue;
        }
        const e = entry(info.mint);
        if (frozen) e.frozenRaw += amount;
        else e.raw += amount;
      }
      emptyAccounts.sort((x, y) =>
        y.lamports > x.lamports ? 1 : y.lamports < x.lamports ? -1 : x.account < y.account ? -1 : 1,
      );
      this.cleanup = {
        emptyAccounts: empties,
        frozenSkipped: frozenEmpties,
        reclaimableLamports: reclaim,
        accounts: emptyAccounts,
        at: this.holdingsAt,
      };
      if (bal.value > 0) {
        nativeRaw = BigInt(bal.value);
        entry(WSOL_MINT).raw += nativeRaw;
      }
    }

    this.held = new Set(entries.keys());

    // 2. Facts, prices, names, the lookalike index, the epoch and the network fee.
    const mints = [...entries.keys()];
    const [factsRead, prices, tokens, index, epoch, fee] = await Promise.all([
      src.rpc.mintFacts(mints, deadline, budget),
      src.cg.tokenPrices([...mints, USDC_MINT, WSOL_MINT], deadline, budget),
      src.cg.tokenData(mints, deadline, budget),
      src.cg.coinIndex(deadline, budget),
      src.rpc.epoch(deadline, budget),
      budget ? Promise.resolve(null) : src.rpc.networkFee(deadline),
    ]);
    // The example basket falls back on its fixed facts when the RPC cannot give them (example-basket.ts).
    const facts =
      !factsRead.ok && this.example
        ? { ok: true as const, value: exampleFacts(), at: Date.parse(EXAMPLE_FACTS_CHECKED_AT) }
        : factsRead;
    if (!facts.ok)
      throw new BaseError(
        "solana_rpc",
        facts.retryAfterMs ? Math.ceil(facts.retryAfterMs / 1000) : null,
        facts.message,
      );
    const priceErrors = [...prices.values()].filter((p) => p.kind === "error");
    if (mints.length && priceErrors.length === prices.size) {
      const e = priceErrors[0];
      throw new BaseError(
        "coingecko",
        e?.kind === "error" && e.error.retryAfterMs ? Math.ceil(e.error.retryAfterMs / 1000) : null,
        "CoinGecko prices could not be read.",
      );
    }
    if (fee?.ok) this.networkFee = { value: fee.value, at: fee.at };
    for (const [mint, decimals] of [
      [USDC_MINT, USDC_DECIMALS],
      [WSOL_MINT, WSOL_DECIMALS],
    ] as const) {
      const p = prices.get(mint);
      if (p?.kind === "ok" && p.value.priceUsd !== null)
        this.quoteCurrency.set(mint, { usd: p.value.priceUsd, at: p.value.at, decimals });
    }
    const coinIndex: CoinIndex | null = index.ok ? index.value : null;
    this.coinIndex = coinIndex;

    // 3. Rows.
    const rows: Row[] = [];
    for (const [mint, e] of entries) {
      const f = facts.value.get(mint) ?? null;
      if (!f) {
        this.unpricedAccounts++;
        continue;
      }
      const t = tokens.get(mint);
      const meta = t?.kind === "ok" ? t.value : null;
      // The SOL row is mostly native SOL: it reads Solana, not CoinGecko's "Wrapped SOL" (kept when wrapped SOL is most of it).
      const native = mint === WSOL_MINT && nativeRaw > 0n && nativeRaw * 2n >= e.raw;
      const symbol = native
        ? "SOL"
        : (cleanLabel(meta?.symbol ?? f.metadata?.symbol, 40) ?? cleanLabel(meta?.name ?? f.metadata?.name, 40));
      const name = native ? "Solana" : (cleanLabel(meta?.name ?? f.metadata?.name) ?? symbol);
      const p = prices.get(mint);
      const priceUsd = p?.kind === "ok" ? p.value.priceUsd : null;
      const lookalike = coinIndex ? findLookalike(coinIndex, mint, symbol, name) : null;
      const frozen = e.raw === 0n && e.frozenRaw > 0n;
      const amountRaw = frozen ? e.frozenRaw : e.raw;
      if (!symbol || !name || (priceUsd === null && !lookalike)) {
        this.unpricedAccounts++;
        continue;
      }
      const onScreenCg = priceUsd !== null ? usdOf(amountRaw, f.decimals, priceUsd) : null;
      const plan: Plan = frozen ? "frozen" : priceUsd === null ? "unpriced" : isDust(onScreenCg!) ? "dust" : "quote";
      const small = plan === "quote" && this.probes ? probeRaw(amountRaw, f.decimals, priceUsd!) : null;
      rows.push({
        mint,
        token: { mint, symbol, name, logoUrl: meta?.logoUrl ?? null, tokenProgram: f.program },
        facts: f,
        amountRaw,
        amountSource: this.example ? "example" : "solana_rpc",
        amountAt: this.holdingsAt,
        frozen,
        frozenPartRaw: frozen ? 0n : e.frozenRaw,
        transfer: !f.transferFeeReadable
          ? null
          : f.transferFee === null
            ? { bps: 0, maxFee: 0n }
            : epoch.ok
              ? activeTransferFee(f.transferFee, epoch.value)
              : null,
        factsAt: facts.at,
        price: {
          usd: priceUsd,
          change24hPct: p?.kind === "ok" ? p.value.change24hPct : null,
          at: p?.kind === "ok" ? p.value.at : p?.kind === "not_listed" ? p.at : ctx.now(),
          status: p?.kind === "ok" ? "ok" : p?.kind === "not_listed" ? "not_listed" : "error",
        },
        topPools: meta?.topPools ?? [],
        totalReserve: meta && meta.totalReserveUsd !== null ? { usd: meta.totalReserveUsd, at: meta.at } : null,
        poolList: null,
        lookalike,
        onScreenCg,
        plan,
        outMint: mint === USDC_MINT ? WSOL_MINT : USDC_MINT,
        smallRaw: small !== null && small < amountRaw ? small : null,
        full: null,
        small: null,
        poolFees: null,
        done: plan !== "quote",
        curveDoor: null,
      });
    }
    rows.sort((a, b) => (b.onScreenCg ?? -1) - (a.onScreenCg ?? -1));
    // More rows than one report carries: say so before any quote is asked.
    if (rows.length > WALLET_HOLDINGS_MAX) throw new WalletUnreadable("too_many_accounts", rows.length);
    this.rows = rows;

    // 4. Quotes, biggest first. Not awaited: the report can be served while they arrive.
    const quoteDeadline = this.createdAt + (budget ? WATCH_QUOTE_DEADLINE_MS : QUOTE_DEADLINE_MS);
    this.allDone = Promise.all(rows.filter((r) => r.plan === "quote").map((r) => this.quoteRow(r, quoteDeadline))).then(
      () => {},
    );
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

/**
 * Pool fees inside a quote: for each route leg whose pool lists pool_fee_percentage on CoinGecko, the leg's input
 * (or, failing that, its output) valued at the CoinGecko price, times the fee. Legs without a listed fee are left out;
 * `withFee` says how many legs the estimate covers.
 */
export function poolFeeEstimate(
  legs: { ammKey: string; inputMint: string; outputMint: string; inAmount: bigint; outAmount: bigint }[],
  pools: Map<string, { kind: string; value?: CgPoolMeta }>,
  priceOf: (mint: string) => { usd: number; decimals: number } | null,
  at: number,
): PoolFeeEstimate {
  let usd = 0;
  let withFee = 0;
  for (const leg of legs) {
    const p = pools.get(leg.ammKey);
    const fee = p?.kind === "ok" ? p.value!.feePct : null;
    if (fee === null || fee === undefined) continue;
    const pin = priceOf(leg.inputMint);
    const pout = priceOf(leg.outputMint);
    const value = pin
      ? usdOf(leg.inAmount, pin.decimals, pin.usd)
      : pout
        ? usdOf(leg.outAmount, pout.decimals, pout.usd)
        : null;
    if (value === null) continue;
    usd += (value * fee) / 100;
    withFee++;
  }
  return { usd: withFee ? usd : null, withFee, total: legs.length, at };
}

/**
 * Whether a Token-2022 account still holds withheld transfer fees (the `transferFeeAmount` extension). Such an
 * account cannot be closed until they are harvested to the mint. An extension we cannot read counts as holding some.
 */
export function hasWithheldFees(extensions: { extension: string; state?: unknown }[] | undefined): boolean {
  const ext = extensions?.find((e) => e.extension === "transferFeeAmount");
  if (!ext) return false;
  const w = (ext.state as { withheldAmount?: unknown } | undefined)?.withheldAmount;
  if (typeof w === "number") return w > 0;
  if (typeof w === "string" && /^\d+$/.test(w)) return BigInt(w) > 0n;
  return true;
}
