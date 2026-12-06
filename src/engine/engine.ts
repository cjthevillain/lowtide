/**
 * The engine: fills the contracts with live data. One instance per server process (getEngine), holding the caches,
 * the limiters, the source health and the wallet snapshots.
 *
 *   wallet(address, { snapshotId })  -> WalletReport   (example-basket works like any address)
 *   token(mint, address)             -> TokenDetail
 *   check(mint, usd)                 -> RoundTripCheck
 *   tokenInfo(mint)                  -> TokenInfo        (name, price and pools for "Check before you buy")
 *   marketLists()                    -> MarketLists      (Check's trending and new lists, cached 60 s)
 *   watchView(address, budget)       -> WatchView        (the watcher's complete report, see below)
 *   health()                         -> SourceHealth[]
 *
 * Every payload is parsed against its zod contract before it leaves: a payload that breaks a rule is a 500
 * `internal`, never a wrong number. A source that cannot give the basics (balances, prices) is a 503
 * `upstream_unavailable`; a token mint or token account asked for as a wallet is a 422 `not_a_wallet`, and a wallet with more rows than
 * one report carries a 422 `too_many_accounts`. "No buyers" is never an error.
 */
import {
  KEY_PROBLEM_WORDS,
  MarketLists,
  RoundTripCheck,
  TokenDetail,
  TokenInfo,
  WALLET_HOLDINGS_MAX,
  WalletReport,
  tooManyAccountsWords,
  type ApiError,
  type CoinGeckoKeyStatus,
  type SourceHealth,
} from "@/contracts";
import { TtlCache } from "./cache";
import { roundTripOf } from "./check";
import { bestPool, noRouteStatus } from "./classify";
import {
  coingeckoPlanOf,
  createContext,
  type Budget,
  type CoinGeckoPlan,
  type ContextOverrides,
  type EngineContext,
} from "./context";
import { healthList } from "./health";
import { walletReportOf } from "./report";
import { CoinGecko } from "./sources/coingecko";
import { Jupiter } from "./sources/jupiter";
import { activeTransferFee, SolanaRpc, WSOL_MINT } from "./sources/rpc";
import { BaseError, USDC_MINT, WalletSnapshot, WalletUnreadable, WATCH_QUOTE_DEADLINE_MS } from "./snapshot";
import { findLookalike } from "./lookalike";
import { marketListsOf } from "./market-lists";
import { hasCurve, TOKEN_PAGE_PRIORITY, tokenDetailOf } from "./token";
import { tokenInfoOf } from "./token-info";
import { cleanLabel } from "./words";

export type EngineResult<T> = { ok: true; value: T } | { ok: false; error: ApiError };

/**
 * What the watcher reads for one wallet: the finished report, each row's pool total (CoinGecko's total reserve, which
 * the report itself does not carry), every mint the wallet holds any of (rows the report could not price or name
 * included), and whether a visitor's snapshot was reused (no new upstream calls).
 */
export type WatchView = {
  report: WalletReport;
  reserves: Map<string, { usd: number; at: number }>;
  held: ReadonlySet<string>;
  reused: boolean;
};

/** The watcher waits this long at most for a report to finish (its quotes start within WATCH_QUOTE_DEADLINE_MS). */
export const WATCH_SETTLE_MS = WATCH_QUOTE_DEADLINE_MS + 30_000;

/** A new request within this long of a snapshot gets the same snapshot (same id, same numbers). */
export const REPORT_TTL_MS = 30_000;
/** Snapshots stay available for polls this long. */
const SNAPSHOT_KEEP_MS = 10 * 60_000;
const SNAPSHOT_MAX = 300;
/**
 * The first answer goes out about this long after the request, with whatever is ready: balances and prices always,
 * the rows whose quotes are still on their way say Checking and polls fill them in (since 3 Dec: a
 * 181-token wallet waited 8.2 s for its first answer with the old 8 s wait)...
 */
export const FIRST_WAIT_MS = 2_000;
/** ...but it waits for the balances and prices, and then gives the quotes at least this long. */
export const MIN_QUOTE_WAIT_MS = 500;
/** How long a poll waits for the next row before answering. */
export const POLL_WAIT_MS = 2_500;
const CHECK_TTL_MS = 20_000;
/** A token's info (name, price, pools) is reused for this long: the CoinGecko price refresh target. */
const TOKEN_INFO_TTL_MS = 60_000;

/**
 * An address that is not a wallet: a token mint (the app sends the visitor to Check with it instead), or another token
 * program account such as a token account. The messages are the Blink's words.
 */
const NOT_A_WALLET = {
  mint: {
    code: "not_a_wallet",
    message: "That's a token address, not a wallet. Paste a wallet address to see how real it is.",
    isMint: true,
  },
  other: { code: "not_a_wallet", message: "That's not a wallet address. Check it and paste again.", isMint: false },
} as const satisfies Record<string, ApiError>;

const SOURCE_DOWN: Record<"solana_rpc" | "coingecko" | "jupiter", string> = {
  solana_rpc: "We could not read the balances just now. Try again in a minute.",
  coingecko: "Prices are not available just now. Try again in a minute.",
  jupiter: "Sell quotes are not available just now. Try again in a minute.",
};

export class Engine {
  readonly rpc: SolanaRpc;
  readonly cg: CoinGecko;
  readonly jup: Jupiter;
  private readonly byAddress = new Map<string, WalletSnapshot>();
  private readonly byId = new Map<string, WalletSnapshot>();
  private readonly checks: TtlCache<EngineResult<RoundTripCheck>>;
  private readonly infos: TtlCache<EngineResult<TokenInfo>>;

  constructor(readonly ctx: EngineContext) {
    this.rpc = new SolanaRpc(ctx);
    this.cg = new CoinGecko(ctx);
    this.jup = new Jupiter(ctx);
    this.checks = new TtlCache(CHECK_TTL_MS, ctx.now, 500);
    this.infos = new TtlCache(TOKEN_INFO_TTL_MS, ctx.now, 2_000);
  }

  health(): SourceHealth[] {
    return healthList(this.ctx.health);
  }

  /** The CoinGecko plan in use ("pro", "demo", or "none" without a key), for /api/health. Never the key. */
  coingeckoPlan(): CoinGeckoPlan | "none" {
    return coingeckoPlanOf(this.ctx.config);
  }

  /** Whether the CoinGecko key is missing, rejected or ok (undefined until a call says), for /api/health. Never the key. */
  coingeckoKey(): CoinGeckoKeyStatus | undefined {
    return this.ctx.health.coingecko.keyStatus();
  }

  private upstream(source: "solana_rpc" | "coingecko" | "jupiter", retryAfterSec: number | null): EngineResult<never> {
    const retry = retryAfterSec && retryAfterSec > 0 ? retryAfterSec : null;
    // Prices that fail because of the server's key say so: a missing or rejected key, not an outage.
    const key = source === "coingecko" && !this.ctx.offline ? this.coingeckoKey() : undefined;
    if (key === "missing" || key === "rejected")
      return {
        ok: false,
        error: {
          code: "upstream_unavailable",
          message: KEY_PROBLEM_WORDS[key],
          source,
          retryAfterSec: null,
          keyStatus: key,
        },
      };
    return {
      ok: false,
      error: { code: "upstream_unavailable", message: SOURCE_DOWN[source], source, retryAfterSec: retry },
    };
  }

  /**
   * A snapshot that could not be read: a source that could not give the basics is a 503; an address no report can
   * answer is its own error. Anything else is a bug and is thrown on.
   */
  private failed(e: unknown): EngineResult<never> {
    if (e instanceof BaseError) return this.upstream(e.source, e.retryAfterSec);
    if (e instanceof WalletUnreadable) {
      if (e.kind === "not_a_wallet") return { ok: false, error: e.isMint ? NOT_A_WALLET.mint : NOT_A_WALLET.other };
      return {
        ok: false,
        error: {
          code: "too_many_accounts",
          message: tooManyAccountsWords(e.found, WALLET_HOLDINGS_MAX),
          limit: WALLET_HOLDINGS_MAX,
          found: e.found,
        },
      };
    }
    throw e;
  }

  private internal(what: string, issues: { path: PropertyKey[]; message: string }[]): EngineResult<never> {
    const requestId = `req_${this.ctx.now().toString(36)}${Math.floor(this.ctx.random() * 1e6).toString(36)}`;
    // Server log only: paths and rule messages, never keys or addresses.
    console.error(
      `[engine] ${what} broke the contract (${requestId}):`,
      issues
        .slice(0, 5)
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join(" | "),
    );
    return {
      ok: false,
      error: { code: "internal", message: "Something went wrong on our side. Try again.", requestId },
    };
  }

  /** A snapshot that a request would reuse (by id for polls, else the address's fresh one), without making one. */
  private existing(address: string, snapshotId?: string | null): WalletSnapshot | null {
    if (snapshotId) {
      const s = this.byId.get(snapshotId);
      if (s && s.address === address && this.ctx.now() - s.createdAt <= SNAPSHOT_KEEP_MS) return s;
    }
    const current = this.byAddress.get(address);
    return current && this.ctx.now() - current.createdAt < REPORT_TTL_MS ? current : null;
  }

  /** Whether answering would start new upstream calls (for the per-IP work limit). Polls and cache hits do not. */
  startsWork(
    req:
      | { kind: "wallet"; address: string; snapshotId?: string | null }
      | { kind: "token"; address: string; mint: string; snapshotId?: string | null }
      | { kind: "check"; mint: string; usd: number }
      | { kind: "token_info"; mint: string }
      | { kind: "market_lists" },
  ): boolean {
    if (this.ctx.offline) return false; // nothing goes out
    if (req.kind === "market_lists") return !this.cg.hasMarketLists();
    if (req.kind === "check") return !this.checks.fresh(`${req.mint}:${req.usd}`);
    if (req.kind === "token_info") return !this.infos.fresh(req.mint);
    const s = this.existing(req.address, req.snapshotId);
    if (!s) return true;
    if (req.kind === "wallet") return false;
    const row = s.rowFor(req.mint);
    return !!row && row.plan === "quote" && !hasCurve(row);
  }

  /**
   * A light live check of each source for GET /api/health?probe=1: the epoch (RPC), the USDC price (CoinGecko) and a
   * 0.1 SOL sell quote (Jupiter). Each is cached like any other call, so probing often costs little.
   */
  async probe(): Promise<SourceHealth[]> {
    const deadline = this.ctx.now() + 8_000;
    await Promise.allSettled([
      this.rpc.epoch(deadline),
      this.cg.tokenPrices([USDC_MINT], deadline),
      this.jup.quote(WSOL_MINT, USDC_MINT, 100_000_000n, { priority: 1, deadline, tag: "probe" }),
    ]);
    return this.health();
  }

  /** The snapshot for an address: the one asked for by id, else a fresh-enough one, else a new one. */
  snapshotFor(address: string, snapshotId?: string | null): WalletSnapshot {
    const now = this.ctx.now();
    for (const [id, s] of this.byId) {
      if (now - s.createdAt > SNAPSHOT_KEEP_MS || this.byId.size > SNAPSHOT_MAX) this.byId.delete(id);
      else break;
    }
    const reuse = this.existing(address, snapshotId);
    if (reuse) return reuse;
    const s = new WalletSnapshot(this.ctx, { rpc: this.rpc, cg: this.cg, jup: this.jup }, address);
    this.byAddress.set(address, s);
    this.byId.set(s.id, s);
    s.ready.catch(() => {
      // A failed snapshot is forgotten at once, so the next request tries again.
      if (this.byAddress.get(address) === s) this.byAddress.delete(address);
      this.byId.delete(s.id);
    });
    if (this.byAddress.size > SNAPSHOT_MAX) {
      const oldest = this.byAddress.keys().next().value;
      if (oldest !== undefined) this.byAddress.delete(oldest);
    }
    return s;
  }

  /** The wallet report for an address. A token mint or a token account is `not_a_wallet`. */
  async wallet(
    address: string,
    opts: { snapshotId?: string | null; waitMs?: number } = {},
  ): Promise<EngineResult<WalletReport>> {
    const start = this.ctx.now();
    const s = this.snapshotFor(address, opts.snapshotId);
    try {
      if (opts.snapshotId && s.id === opts.snapshotId) await s.nextChange(opts.waitMs ?? POLL_WAIT_MS);
      else {
        await s.ready;
        const left = start + (opts.waitMs ?? FIRST_WAIT_MS) - this.ctx.now();
        await s.settle(opts.waitMs === undefined ? Math.max(MIN_QUOTE_WAIT_MS, left) : Math.max(0, left));
      }
    } catch (e) {
      return this.failed(e);
    }
    const report = walletReportOf(s, this.health(), this.ctx.now());
    const parsed = WalletReport.safeParse(report);
    return parsed.success ? { ok: true, value: parsed.data } : this.internal("wallet report", parsed.error.issues);
  }

  /**
   * The watcher's report for an address. A visitor's fresh snapshot of the same address is reused when there is one
   * (it costs nothing more); otherwise a private watch snapshot runs every call through `budget`, below every
   * visitor's priority, and is never served to a visitor. Waits for every row (or WATCH_SETTLE_MS).
   */
  async watchView(address: string, budget: Budget): Promise<EngineResult<WatchView>> {
    const visitor = this.existing(address);
    const s =
      visitor ?? new WalletSnapshot(this.ctx, { rpc: this.rpc, cg: this.cg, jup: this.jup }, address, { budget });
    try {
      await s.ready;
      await s.settle(WATCH_SETTLE_MS);
    } catch (e) {
      return this.failed(e);
    }
    const parsed = WalletReport.safeParse(walletReportOf(s, this.health(), this.ctx.now()));
    if (!parsed.success) return this.internal("watch report", parsed.error.issues);
    const reserves = new Map(s.rows.flatMap((r) => (r.totalReserve ? [[r.mint, r.totalReserve] as const] : [])));
    return { ok: true, value: { report: parsed.data, reserves, held: s.held, reused: visitor !== null } };
  }

  /**
   * TokenDetail for one row. With `snapshotId` (the report the person came from) the page is served from that same
   * snapshot while it is kept (same balances, prices and quotes); otherwise from the address's fresh one, or a new one.
   */
  async token(
    mint: string,
    address: string,
    opts: { waitMs?: number; snapshotId?: string | null } = {},
  ): Promise<EngineResult<TokenDetail>> {
    const s = this.snapshotFor(address, opts.snapshotId);
    try {
      await s.ready;
    } catch (e) {
      return this.failed(e);
    }
    const row = s.rowFor(mint);
    if (!row)
      return {
        ok: false,
        error: {
          code: "not_found",
          message: s.example
            ? "This token is not in the example basket."
            : "This wallet does not hold this token right now, or it has no price.",
        },
      };
    if (row.plan === "quote" && !row.done) {
      this.jup.bump(row.mint, TOKEN_PAGE_PRIORITY);
      const until = this.ctx.now() + (opts.waitMs ?? 20_000);
      while (!row.done && this.ctx.now() < until) await s.nextChange(Math.min(1000, until - this.ctx.now()));
    }
    const detail = await tokenDetailOf(s, row, {
      jup: this.jup,
      cg: this.cg,
      now: this.ctx.now,
      sourceHealth: () => this.health(),
    });
    const parsed = TokenDetail.safeParse(detail);
    return parsed.success ? { ok: true, value: parsed.data } : this.internal("token detail", parsed.error.issues);
  }

  async check(mint: string, usd: number): Promise<EngineResult<RoundTripCheck>> {
    const key = `${mint}:${usd}`;
    const hit = this.checks.fresh(key);
    if (hit) return hit.value;
    return this.checks.coalesce(key, async () => {
      const r = await this.checkNow(mint, usd);
      if (r.ok) this.checks.set(key, r);
      return r;
    });
  }

  private async checkNow(mint: string, usd: number): Promise<EngineResult<RoundTripCheck>> {
    const deadline = this.ctx.now() + 15_000;
    const [facts, prices, tokens, epoch] = await Promise.all([
      this.rpc.mintFacts([mint], deadline),
      this.cg.tokenPrices([mint, USDC_MINT], deadline),
      this.cg.tokenData([mint], deadline),
      this.rpc.epoch(deadline),
    ]);
    if (!facts.ok) return this.upstream("solana_rpc", facts.retryAfterMs ? Math.ceil(facts.retryAfterMs / 1000) : null);
    const f = facts.value.get(mint);
    if (!f) return { ok: false, error: { code: "not_found", message: "That address is not a token." } };
    const p = prices.get(mint);
    const usdc = prices.get(USDC_MINT);
    if (p?.kind === "error" || usdc?.kind === "error" || usdc?.kind !== "ok" || usdc.value.priceUsd === null)
      return this.upstream("coingecko", null);
    const t = tokens.get(mint);
    const meta = t?.kind === "ok" ? t.value : null;
    const symbol = cleanLabel(meta?.symbol ?? f.metadata?.symbol, 40) ?? cleanLabel(meta?.name ?? f.metadata?.name, 40);
    const name = cleanLabel(meta?.name ?? f.metadata?.name) ?? symbol;
    if (p?.kind !== "ok" || p.value.priceUsd === null || !symbol || !name) {
      return { ok: false, error: { code: "not_found", message: "We could not find a price for this token." } };
    }
    const transfer = !f.transferFeeReadable
      ? null
      : f.transferFee === null
        ? 0
        : epoch.ok
          ? activeTransferFee(f.transferFee, epoch.value).bps
          : null;
    const check = await roundTripOf(
      this.jup,
      mint,
      usd,
      {
        token: { mint, symbol, name, logoUrl: meta?.logoUrl ?? null, tokenProgram: f.program },
        decimals: f.decimals,
        tokenPriceUsd: p.value.priceUsd,
        usdcPriceUsd: usdc.value.priceUsd,
        transferBps: transfer,
        factsAt: facts.at,
      },
      { now: this.ctx.now, random: this.ctx.random, sourceHealth: () => this.health() },
    );
    // No route for the amount asked: Dead or No buyers by the wallet rows' rule. tokens/multi names one top pool;
    // before calling the token Dead, look at every pool CoinGecko lists for it (as a wallet row does, snapshot.ts).
    const sel = check.rows.find((r) => r.putInUsd === check.selectedUsd);
    if (sel && (sel.buy.kind === "no_route" || sel.sell.kind === "no_route")) {
      const top = t?.kind === "ok" ? t.value.topPools : null;
      let status = top ? noRouteStatus(bestPool(top)) : null;
      if (status !== "no_buyers") {
        const list = await this.cg.tokenPools(mint, this.ctx.now() + 5_000);
        if (list.ok) status = noRouteStatus(bestPool([...(top ?? []), ...(list.value ?? [])]));
      }
      if (status) check.noRouteStatus = status;
    }
    const parsed = RoundTripCheck.safeParse(check);
    return parsed.success ? { ok: true, value: parsed.data } : this.internal("round trip", parsed.error.issues);
  }

  /**
   * TokenInfo for "Check before you buy": name, symbol, logo, CoinGecko price, a short pool summary, the lookalike
   * and transfer-fee lines. No quotes. Reused for TOKEN_INFO_TTL_MS; asks at the same time share one answer.
   */
  async tokenInfo(mint: string): Promise<EngineResult<TokenInfo>> {
    const hit = this.infos.fresh(mint);
    if (hit) return hit.value;
    return this.infos.coalesce(mint, async () => {
      const r = await this.tokenInfoNow(mint);
      if (r.ok) this.infos.set(mint, r);
      return r;
    });
  }

  private async tokenInfoNow(mint: string): Promise<EngineResult<TokenInfo>> {
    const deadline = this.ctx.now() + 12_000;
    const [facts, prices, tokens, pools, index, epoch] = await Promise.all([
      this.rpc.mintFacts([mint], deadline),
      this.cg.tokenPrices([mint], deadline),
      this.cg.tokenData([mint], deadline),
      this.cg.tokenPools(mint, deadline),
      this.cg.coinIndex(deadline),
      this.rpc.epoch(deadline),
    ]);
    if (!facts.ok) return this.upstream("solana_rpc", facts.retryAfterMs ? Math.ceil(facts.retryAfterMs / 1000) : null);
    const f = facts.value.get(mint);
    if (!f) return { ok: false, error: { code: "not_found", message: "That address is not a token." } };
    const price = prices.get(mint);
    const data = tokens.get(mint);
    if (price?.kind === "error" && data?.kind === "error") {
      return this.upstream("coingecko", price.error.retryAfterMs ? Math.ceil(price.error.retryAfterMs / 1000) : null);
    }
    const meta = data?.kind === "ok" ? data.value : null;
    const symbol = cleanLabel(meta?.symbol ?? f.metadata?.symbol, 40) ?? cleanLabel(meta?.name ?? f.metadata?.name, 40);
    const name = cleanLabel(meta?.name ?? f.metadata?.name) ?? symbol;
    if (!symbol || !name)
      return {
        ok: false,
        error: { code: "not_found", message: "We could not find a name for this token on CoinGecko or on chain." },
      };
    const transferBps = !f.transferFeeReadable
      ? null
      : f.transferFee === null
        ? 0
        : epoch.ok
          ? activeTransferFee(f.transferFee, epoch.value).bps
          : null;
    const info = tokenInfoOf(
      {
        token: { mint, symbol, name, logoUrl: meta?.logoUrl ?? null, tokenProgram: f.program },
        facts: f,
        factsAt: facts.at,
        price,
        data,
        pools,
        lookalike: index.ok ? findLookalike(index.value, mint, symbol, name) : null,
        transferBps,
      },
      this.health(),
      this.ctx.now(),
    );
    const parsed = TokenInfo.safeParse(info);
    return parsed.success ? { ok: true, value: parsed.data } : this.internal("token info", parsed.error.issues);
  }
}

/**
 * Check's market lists: CoinGecko's Solana trending and new pools, each cached 60 s and shared by every visitor, with
 * the Lookalike check from the coin list the engine already keeps and each listed mint's transfer fee from the mint
 * reads (one batched getMultipleAccounts for the mints not read in the last hour, plus the cached epoch). The answer
 * is built once per pair of lists: asks in between share it, so a list refresh costs one mint call at most.
 */
export async function marketListsFor(engine: Engine): Promise<EngineResult<MarketLists>> {
  const now = engine.ctx.now;
  const deadline = now() + 10_000;
  const [trending, fresh, index] = await Promise.all([
    engine.cg.marketList("trending", deadline),
    engine.cg.marketList("new", deadline),
    engine.cg.coinIndex(deadline),
  ]);
  const build = async (): Promise<EngineResult<MarketLists>> => {
    const idx = index.ok ? index.value : null;
    const draft = marketListsOf(trending, fresh, engine.health(), now(), idx);
    const mints = [
      ...new Set([draft.trending, draft.new].flatMap((l) => ("rows" in l ? l.rows.map((r) => r.token.mint) : []))),
    ];
    let feeOf: (mint: string) => number | null = () => null;
    if (mints.length) {
      const [facts, epoch] = await Promise.all([engine.rpc.mintFacts(mints, deadline), engine.rpc.epoch(deadline)]);
      if (facts.ok) {
        feeOf = (mint) => {
          const f = facts.value.get(mint);
          if (!f || !f.transferFeeReadable) return null;
          if (f.transferFee === null) return 0;
          return epoch.ok ? activeTransferFee(f.transferFee, epoch.value).bps : null;
        };
      }
    }
    const parsed = MarketLists.safeParse(marketListsOf(trending, fresh, engine.health(), now(), idx, feeOf));
    if (parsed.success) return { ok: true, value: parsed.data };
    console.error(
      "[engine] market lists broke the contract:",
      parsed.error.issues
        .slice(0, 5)
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join(" | "),
    );
    return {
      ok: false,
      error: { code: "internal", message: "Something went wrong on our side. Try again.", requestId: null },
    };
  };
  // Only a pair of lists that both came back is shared; while one is down, each ask builds its own answer (the mints
  // already read stay cached for an hour, so that costs no new call).
  if (!trending.ok || !fresh.ok) return build();
  const key = `${trending.value.at}|${fresh.value.at}|${index.ok ? "i" : "-"}`;
  const memo = marketMemo.get(engine);
  if (memo?.key === key) return memo.value;
  const value = build();
  marketMemo.set(engine, { key, value });
  void value.then((r) => {
    if (!r.ok && marketMemo.get(engine)?.key === key) marketMemo.delete(engine);
  });
  return value;
}
const marketMemo = new WeakMap<Engine, { key: string; value: Promise<EngineResult<MarketLists>> }>();

// One engine per process, even when the server bundle loads this module twice (the routes and the watcher plugin are
// separate entry points): the caches, the limiters and the snapshots must be shared to keep the budgets.
const ENGINE = Symbol.for("lowtide.engine");
const holder = globalThis as { [ENGINE]?: Engine };

/** The process-wide engine (server only). */
export function getEngine(): Engine {
  holder[ENGINE] ??= new Engine(createContext());
  return holder[ENGINE];
}

/** A separate engine with swapped parts (tests, the canary script). */
export function createEngine(overrides: ContextOverrides = {}): Engine {
  return new Engine(createContext(overrides));
}
