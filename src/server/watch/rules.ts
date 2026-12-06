/**
 * The Watch rules, as pure functions: what one check of a wallet means for one watch, given what the watch remembers
 * from earlier checks. No I/O, no clock of its own: the watcher passes `now`. The rules (numbers in
 * src/contracts/rules.ts, WATCH_*; plain English in WATCH_RULE_TEXT):
 *
 *  no_buyers / buyers_returned  a full sale of a token's bag stops finding a route, or finds one again, and stays that
 *                               way for WATCH_CONFIRM_CHECKS checks in a row (one odd answer is not news).
 *  pool_down / pool_emptied     the money in the token's pools (CoinGecko's total reserve) falls by WATCH_POOL_DROP_PCT
 *                               or more from its high within the last WATCH_POOL_WINDOW_MINUTES. It is pool_emptied
 *                               when it ends under WATCH_POOL_EMPTY_USD. Pools that held less than that are not
 *                               watched for drops.
 *  pct_real_below               the wallet's % real goes from at or above the person's line to below it, in a complete
 *                               check where the rows we could not quote hold under WATCH_PCT_MAX_UNCHECKED_PCT of the
 *                               screen value. A new line starts over.
 *  token_left                   a token the last check that had it as a row showed with a bag of at least
 *                               WATCH_MIN_BAG_USD on screen is no longer held at all (balance 0 or its account gone,
 *                               by the balances read, not by the rows shown), in WATCH_CONFIRM_CHECKS complete checks in
 *                               a row. A partial decrease is not this alert. Native SOL counts when it was a row.
 *  wallet_emptied               the wallet's screen value (every token held, at the CoinGecko price) goes from at least
 *                               WATCH_EMPTIED_FROM_USD at the check before to under WATCH_MIN_BAG_USD, confirmed the same
 *                               way. It replaces the token_left alerts of the same check. Judged only on complete checks
 *                               where every token held that was worth WATCH_MIN_BAG_USD or more has a price.
 *
 * Common: token alerts only for bags worth at least WATCH_MIN_BAG_USD on screen. The first check only sets the starting
 * point. An alert is kept (and pushed) only when the same kind for the same token (or the wallet) was not alerted in
 * the last WATCH_COOL_DOWN_MINUTES; a change held back by the cool-down alerts once it is over, if it still holds.
 * Every number in an alert is a value read in a check, with its source and time. Quiet hours (UTC) only stop the push.
 */
import { z } from "zod";
import {
  Decimals,
  IsoUtc,
  RawAmount,
  SourceId,
  TokenRef as TokenRefSchema,
  WATCH_ALERTS_MAX,
  WATCH_CONFIRM_CHECKS,
  WATCH_COOL_DOWN_MINUTES,
  WATCH_EMPTIED_FROM_USD,
  WATCH_MIN_BAG_USD,
  WATCH_PCT_MAX_UNCHECKED_PCT,
  WATCH_POOL_DROP_PCT,
  WATCH_POOL_EMPTY_USD,
  WATCH_POOL_WINDOW_MINUTES,
  type TokenRef,
  type WalletReport,
  type WatchAlert,
  type WatchRules,
} from "@/contracts";
import { pctWords, usdWords } from "@/engine/words";
import { formatTokenAmountShort } from "@/lib/format";

const MINUTE = 60_000;

// ---------------------------------------------------------------- what a check saw

/** A value read in a check, with its source and time (the contract's Known shape, numbers only). */
const Seen = z.object({
  value: z.number().nonnegative(),
  source: SourceId,
  at: IsoUtc,
  from: z.array(SourceId).optional(),
});
export type Seen = z.infer<typeof Seen>;

/** A balance as read: the raw amount (a u64 string) and the mint's decimals. */
const Amount = z.object({ raw: RawAmount, decimals: Decimals });
export type Amount = z.infer<typeof Amount>;

export type TokenSeen = {
  mint: string;
  token: TokenRef;
  /** The balance this check read (null when unknown). */
  amount: Amount | null;
  /** The bag at the CoinGecko price (null when there was no price). */
  screen: Seen | null;
  /** The full sale: a route and what it gets, no route (gets 0, Jupiter said so), or null when we could not tell. */
  sale: { kind: "route" | "no_route"; gets: Seen } | null;
  /** The money in all the token's pools (CoinGecko total reserve), null when unknown. */
  pools: { usd: number; at: number } | null;
};

export type WalletSeen = {
  at: number;
  /** Whether every row's quote came back (the report is complete). Tokens leaving are judged on complete checks only. */
  complete: boolean;
  /**
   * Every mint the wallet holds any of, as this check read the balances: rows the report could not price or name are
   * in here too, so a row missing from `tokens` is not taken for a token that left. Null when not known (then nothing
   * is judged gone).
   */
  held: string[] | null;
  tokens: TokenSeen[];
  /** % real of the wallet, when this check can be judged on it (see the header); else null. */
  pctReal: Seen | null;
  screenUsd: number | null;
  sellUsd: number | null;
};

const known = (v: { value: number | null; source?: string; at?: string; from?: string[] }): Seen | null =>
  v.value === null || v.source === undefined || v.at === undefined
    ? null
    : Seen.parse({ value: v.value, source: v.source, at: v.at, ...(v.from ? { from: v.from } : {}) });

/** What one finished report says, in the terms the rules use. `held`: every mint the balances showed (Engine.watchView). */
export function seenIn(
  report: WalletReport,
  pools: Map<string, { usd: number; at: number }>,
  now: number,
  held: ReadonlySet<string> | null = null,
): WalletSeen {
  const tokens: TokenSeen[] = report.holdings.map((h) => ({
    mint: h.token.mint,
    token: h.token,
    amount: { raw: h.amount.raw, decimals: h.amount.decimals },
    screen: known(h.onScreenUsd),
    sale:
      h.quote.kind === "quoted" || h.quote.kind === "no_route"
        ? (() => {
            const gets = known(h.sellNowUsd);
            return gets ? { kind: h.quote.kind === "quoted" ? ("route" as const) : ("no_route" as const), gets } : null;
          })()
        : null,
    pools: pools.get(h.token.mint) ?? null,
  }));
  // % real is judged only on a complete check where the rows we could not quote are a small part of the screen value.
  const priced = report.holdings.filter(
    (h) => h.onScreenUsd.value !== null && (h.inTotals || h.notInTotalsReason === "quote_failed"),
  );
  const screenAll = priced.reduce((s, h) => s + h.onScreenUsd.value!, 0);
  const unchecked = priced.filter((h) => !h.inTotals).reduce((s, h) => s + h.onScreenUsd.value!, 0);
  const judged =
    report.progress.complete && screenAll > 0 && (unchecked / screenAll) * 100 < WATCH_PCT_MAX_UNCHECKED_PCT;
  const pct = report.totals.pctReal;
  return {
    at: now,
    complete: report.progress.complete,
    held: held ? [...new Set([...held, ...tokens.map((t) => t.mint)])] : null,
    tokens,
    pctReal: judged && pct.value !== null ? known(pct) : null,
    screenUsd: report.totals.onScreenUsd.value,
    sellUsd: report.totals.ifSoldNowUsd.value,
  };
}

// ---------------------------------------------------------------- what a watch remembers

const SaleState = z.enum(["route", "no_route"]);
const TokenMemory = z.object({
  /** Route or no route, as last alerted (or as first seen). */
  sale: SaleState.nullable(),
  /** A different state seen on the latest checks in a row, and how many. */
  pending: z.object({ sale: SaleState, count: z.number().int().positive() }).nullable(),
  /** The latest full sale with a route: the "before" of a no_buyers alert. */
  lastRoute: Seen.nullable(),
  /** The latest full sale with no route: the "before" of a buyers_returned alert. */
  lastNoRoute: Seen.nullable(),
  /** Pool totals in the window, oldest first. */
  pools: z.array(z.object({ usd: z.number().nonnegative(), at: z.number() })).max(256),
  /** The bag on screen when last seen with a price (USD). */
  screenUsd: z.number().nonnegative().nullable(),
  /**
   * The last check that had this token as a row: the token, the balance and the bag on screen (the "before" of
   * token_left). Added on 3 Dec: a watch saved before reads as null until its next check.
   */
  last: z
    .object({ token: TokenRefSchema, amount: Amount.nullable(), screen: Seen.nullable() })
    .nullable()
    .default(null),
  /** Complete checks in a row whose balances showed none of it (token_left at WATCH_CONFIRM_CHECKS). */
  gone: z.number().int().nonnegative().default(0),
});
export type TokenMemory = z.infer<typeof TokenMemory>;

/** One reading of the whole wallet: the screen value of every token held (USD), how many tokens, when (ms). */
const WalletReading = z.object({
  usd: z.number().nonnegative(),
  tokens: z.number().int().nonnegative(),
  at: z.number(),
});
type WalletReading = z.infer<typeof WalletReading>;

export const WatchMemory = z.object({
  tokens: z.record(z.string(), TokenMemory),
  /** The % real line state: the line it was judged against, whether it was below, and the reading. */
  pct: z.object({ line: z.number().int(), below: z.boolean(), seen: Seen }).nullable(),
  /** Cool-down: alert key (kind:mint or kind:wallet) -> when it was last alerted (ms). */
  sent: z.record(z.string(), z.number()),
  /**
   * The wallet_emptied state: the last judged reading at or above WATCH_MIN_BAG_USD (the "before"), the judged checks
   * in a row under it since, and whether the wallet is empty as last alerted (or as first seen). Added on 3 Dec.
   */
  wallet: z
    .object({ before: WalletReading.nullable(), under: z.number().int().nonnegative(), empty: z.boolean() })
    .nullable()
    .default(null),
});
export type WatchMemory = z.infer<typeof WatchMemory>;

export const emptyMemory = (): WatchMemory => ({ tokens: {}, pct: null, sent: {}, wallet: null });

// ---------------------------------------------------------------- quiet hours

const minutesOf = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Whether `now` falls in the quiet hours (UTC, from inclusive, to exclusive; 22:00 to 07:00 wraps midnight; from = to is none). */
export function inQuietHours(q: WatchRules["quietHours"], now: number): boolean {
  if (!q) return false;
  const from = minutesOf(q.from);
  const to = minutesOf(q.to);
  const d = new Date(now);
  const m = d.getUTCHours() * 60 + d.getUTCMinutes();
  if (from === to) return false;
  return from < to ? m >= from && m < to : m >= from || m < to;
}

// ---------------------------------------------------------------- words

/** "1 minute", "50 minutes", "one hour", "3 hours", "2 days". */
export function minutesWords(min: number): string {
  if (min < 60) return `${min} minute${min === 1 ? "" : "s"}`;
  if (min === 60) return "one hour";
  const h = Math.round(min / 60);
  if (h < 48) return `${h} hours`;
  return `${Math.round(h / 24)} days`;
}

const label = (t: TokenRef) => t.symbol;

export const ALERT_TEXT = {
  no_buyers: (t: TokenRef, screen: Seen | null) =>
    `${label(t)}: no buyers right now. A sale of your whole bag finds no route${screen ? `; on screen it shows ${usdWords(screen.value)}` : ""}.`,
  buyers_returned: (t: TokenRef, gets: Seen) =>
    `${label(t)}: buyers are back. A sale of your whole bag gets about ${usdWords(gets.value)} right now.`,
  pool_down: (t: TokenRef, from: number, to: number, min: number) =>
    `${label(t)}: the money in its pools fell ${pctWords((1 - to / from) * 100)}, from ${usdWords(from)} to ${usdWords(to)} in ${minutesWords(min)}.`,
  pool_emptied: (t: TokenRef, from: number, to: number, min: number) =>
    `${label(t)}: its pools are almost empty, from ${usdWords(from)} to ${usdWords(to)} in ${minutesWords(min)}.`,
  pct_real_below: (pct: number, line: number, sell: number | null, screen: number | null) =>
    `Your wallet is now ${Math.floor(pct)}% real, under your ${line}% line` +
    (sell !== null && screen !== null
      ? `: selling everything now gets about ${usdWords(sell)} of the ${usdWords(screen)} on screen.`
      : "."),
  token_left: (t: TokenRef, amount: Amount | null, screen: number) =>
    `${label(t)} left this wallet. The last check that saw it found ` +
    (amount
      ? `${formatTokenAmountShort(amount.raw, amount.decimals)} ${label(t)}, about ${usdWords(screen)} on screen`
      : `about ${usdWords(screen)} of it on screen`) +
    "; now there is none.",
  wallet_emptied: (before: WalletReading) =>
    `This wallet is now empty: it holds under $${WATCH_MIN_BAG_USD} on screen. The check before it emptied found about ${usdWords(before.usd)} ` +
    `across ${before.tokens} token${before.tokens === 1 ? "" : "s"}.`,
};

// ---------------------------------------------------------------- one check

export type Evaluation = { memory: WatchMemory; alerts: WatchAlert[] };

export type EvaluateInput = {
  address: string;
  rules: WatchRules;
  memory: WatchMemory;
  seen: WalletSeen;
  /** Makes an alert id (al_<random>). */
  newId: () => string;
};

const iso = (ms: number) => new Date(ms).toISOString();
const minutesBetween = (a: number, b: number) => Math.max(1, Math.round(Math.abs(b - a) / MINUTE));
const atMs = (s: Seen) => Date.parse(s.at);
const knownOf = (s: Seen) =>
  ({
    value: s.value,
    source: s.source,
    at: s.at,
    ...(s.from ? { from: s.from.filter((f) => f !== "lowtide") } : {}),
  }) as WatchAlert["from"];

/** One check for one watch: the alerts it makes (newest last) and what the watch remembers next. */
export function evaluate({ address, rules, memory, seen, newId }: EvaluateInput): Evaluation {
  const now = seen.at;
  const sent = Object.fromEntries(
    Object.entries(memory.sent).filter(([, at]) => now - at < WATCH_COOL_DOWN_MINUTES * MINUTE),
  );
  const cooled = (key: string) => sent[key] === undefined;
  const alerts: WatchAlert[] = [];
  const add = (key: string, a: Omit<WatchAlert, "id" | "example" | "address" | "at">) => {
    sent[key] = now;
    alerts.push({ id: newId(), example: false, address, at: iso(now), ...a } as WatchAlert);
  };

  const tokens: Record<string, TokenMemory> = {};
  for (const t of seen.tokens) {
    const m: TokenMemory = structuredClone(memory.tokens[t.mint]) ?? {
      sale: null,
      pending: null,
      lastRoute: null,
      lastNoRoute: null,
      pools: [],
      screenUsd: null,
      last: null,
      gone: 0,
    };
    if (t.screen) m.screenUsd = t.screen.value;
    // Seen as a row: it is held. This is the "before" if it leaves.
    m.last = { token: t.token, amount: t.amount, screen: t.screen };
    m.gone = 0;
    const bigEnough = (m.screenUsd ?? 0) >= WATCH_MIN_BAG_USD;

    // No buyers / buyers back.
    if (t.sale) {
      const s = t.sale.kind;
      const before = s === "no_route" ? m.lastRoute : m.lastNoRoute;
      if (s === "route") m.lastRoute = t.sale.gets;
      else m.lastNoRoute = t.sale.gets;
      if (m.sale === null || m.sale === s) {
        m.sale = s;
        m.pending = null;
      } else {
        m.pending = { sale: s, count: m.pending?.sale === s ? m.pending.count + 1 : 1 };
        if (m.pending.count >= WATCH_CONFIRM_CHECKS) {
          const kind = s === "no_route" ? "no_buyers" : "buyers_returned";
          const key = `${kind}:${t.mint}`;
          if (!rules.noBuyers || !bigEnough || !before) {
            m.sale = s;
            m.pending = null;
          } else if (cooled(key)) {
            add(key, {
              kind,
              token: t.token,
              from: knownOf(before),
              to: knownOf(t.sale.gets),
              changePct: null,
              windowMinutes: minutesBetween(atMs(before), atMs(t.sale.gets)),
              text:
                kind === "no_buyers"
                  ? ALERT_TEXT.no_buyers(t.token, t.screen)
                  : ALERT_TEXT.buyers_returned(t.token, t.sale.gets),
              source: "jupiter",
            });
            m.sale = s;
            m.pending = null;
          }
        }
      }
    }

    // Pools fall by half (or empty) within the window.
    if (t.pools) {
      const last = m.pools.at(-1);
      const window = m.pools.filter((p) => now - p.at <= WATCH_POOL_WINDOW_MINUTES * MINUTE && p.at < t.pools!.at);
      if (!last || t.pools.at > last.at) {
        const high = window.reduce<{ usd: number; at: number } | null>((h, p) => (!h || p.usd > h.usd ? p : h), null);
        const cur = t.pools;
        let restart = false;
        if (
          rules.poolDropsByHalf &&
          bigEnough &&
          high &&
          high.usd >= WATCH_POOL_EMPTY_USD &&
          cur.usd <= high.usd * (1 - WATCH_POOL_DROP_PCT / 100)
        ) {
          const kind = cur.usd < WATCH_POOL_EMPTY_USD ? "pool_emptied" : "pool_down";
          const key = `${kind}:${t.mint}`;
          if (cooled(key)) {
            const min = minutesBetween(high.at, cur.at);
            add(key, {
              kind,
              token: t.token,
              from: { value: high.usd, source: "coingecko", at: iso(high.at) },
              to: { value: cur.usd, source: "coingecko", at: iso(cur.at) },
              changePct: (cur.usd / high.usd - 1) * 100,
              windowMinutes: min,
              text:
                kind === "pool_emptied"
                  ? ALERT_TEXT.pool_emptied(t.token, high.usd, cur.usd, min)
                  : ALERT_TEXT.pool_down(t.token, high.usd, cur.usd, min),
              source: "coingecko",
            });
            // The next drop is measured from here.
            restart = true;
          }
        }
        m.pools = restart ? [cur] : [...window, cur].slice(-256);
      } else {
        m.pools = [...window, ...(last && now - last.at <= WATCH_POOL_WINDOW_MINUTES * MINUTE ? [last] : [])];
      }
    }
    tokens[t.mint] = m;
  }

  // Tokens that are no longer rows: held still (a row we could not show), or gone from the wallet.
  const held = seen.held ? new Set([...seen.held, ...seen.tokens.map((t) => t.mint)]) : null;
  const left: { key: string; alert: Omit<WatchAlert, "id" | "example" | "address" | "at"> }[] = [];
  for (const [mint, before] of Object.entries(memory.tokens)) {
    if (tokens[mint]) continue;
    const m: TokenMemory = structuredClone(before);
    // Unknown balances, a row the report could not show, or a check that did not finish: nothing changes.
    if (!held || !seen.complete) {
      tokens[mint] = m;
      continue;
    }
    if (held.has(mint)) {
      m.gone = 0;
      tokens[mint] = m;
      continue;
    }
    m.gone += 1;
    if (m.gone < WATCH_CONFIRM_CHECKS) {
      tokens[mint] = m;
      continue;
    }
    const last = m.last;
    const key = `token_left:${mint}`;
    // A bag under $1 at its last check, a token seen before this rule existed, or the rule off: it is forgotten.
    if (!rules.tokensLeave || !last?.screen || last.screen.value < WATCH_MIN_BAG_USD) continue;
    if (!cooled(key)) {
      // Held back by the cool-down: it alerts once that is over, if the token is still gone.
      tokens[mint] = m;
      continue;
    }
    left.push({
      key,
      alert: {
        kind: "token_left",
        token: last.token,
        from: knownOf(last.screen),
        to: { value: 0, source: "solana_rpc", at: iso(now) },
        changePct: null,
        windowMinutes: minutesBetween(atMs(last.screen), now),
        text: ALERT_TEXT.token_left(last.token, last.amount, last.screen.value),
        source: "solana_rpc",
      },
    });
  }

  // The whole wallet: judged on a complete check where every token held that was worth $1 or more has a price now.
  let wallet = memory.wallet;
  const reading = ((): WalletReading | null => {
    if (!held || !seen.complete) return null;
    const priced = new Map(seen.tokens.flatMap((t) => (t.screen ? [[t.mint, t.screen.value] as const] : [])));
    for (const mint of held) {
      if (!priced.has(mint) && (memory.tokens[mint]?.screenUsd ?? 0) >= WATCH_MIN_BAG_USD) return null;
    }
    return { usd: [...priced.values()].reduce((a, b) => a + b, 0), tokens: priced.size, at: now };
  })();
  // Emptied (confirmed, the rule on, from at least WATCH_EMPTIED_FROM_USD): alerted now, or held by the cool-down.
  let emptied = false;
  if (reading) {
    if (reading.usd >= WATCH_MIN_BAG_USD) wallet = { before: reading, under: 0, empty: false };
    else if (!wallet) wallet = { before: null, under: 0, empty: true };
    else if (!wallet.empty) {
      const under = wallet.under + 1;
      const key = "wallet_emptied:wallet";
      const before = wallet.before;
      if (under < WATCH_CONFIRM_CHECKS) wallet = { ...wallet, under };
      else if (!rules.tokensLeave || !before || before.usd < WATCH_EMPTIED_FROM_USD)
        wallet = { before: null, under: 0, empty: true };
      else if (!cooled(key)) {
        // The wallet alert comes once the cool-down is over, if it is still empty; not one alert per token meanwhile.
        wallet = { ...wallet, under };
        emptied = true;
      } else {
        add(key, {
          kind: "wallet_emptied",
          token: null,
          from: { value: before.usd, source: "lowtide", from: ["solana_rpc", "coingecko"], at: iso(before.at) },
          to: { value: reading.usd, source: "lowtide", from: ["solana_rpc", "coingecko"], at: iso(now) },
          changePct: null,
          windowMinutes: minutesBetween(before.at, now),
          text: ALERT_TEXT.wallet_emptied(before),
          source: "lowtide",
        });
        wallet = { before: null, under: 0, empty: true };
        emptied = true;
      }
    }
  }
  // One alert for an emptied wallet, not one per token: the token_left alerts of this check are dropped (their tokens
  // are forgotten with them).
  if (!emptied) for (const l of left) add(l.key, l.alert);

  // % real under the person's line.
  let pct = memory.pct;
  const line = rules.pctRealBelow;
  if (line === null) pct = null;
  else if (seen.pctReal) {
    const cur = seen.pctReal;
    const below = cur.value < line;
    if (!pct || pct.line !== line) pct = { line, below, seen: cur };
    else if (below && !pct.below) {
      const key = "pct_real_below:wallet";
      if (cooled(key)) {
        add(key, {
          kind: "pct_real_below",
          token: null,
          from: knownOf(pct.seen),
          to: knownOf(cur),
          changePct: null,
          windowMinutes: minutesBetween(atMs(pct.seen), atMs(cur)),
          text: ALERT_TEXT.pct_real_below(cur.value, line, seen.sellUsd, seen.screenUsd),
          source: "lowtide",
        });
        pct = { line, below: true, seen: cur };
      } else pct = { line, below: false, seen: pct.seen };
    } else pct = { line, below, seen: cur };
  }

  return { memory: { tokens, pct, sent, wallet }, alerts };
}

/** A watch's alert list after a check: the new ones first (newest first), at most WATCH_ALERTS_MAX. */
export function withNewAlerts(list: WatchAlert[], fresh: WatchAlert[]): WatchAlert[] {
  return [...[...fresh].reverse(), ...list].slice(0, WATCH_ALERTS_MAX);
}
