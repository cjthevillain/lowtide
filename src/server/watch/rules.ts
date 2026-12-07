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
import {
  WATCH_ALERTS_MAX,
  WATCH_CONFIRM_CHECKS,
  WATCH_EMPTIED_FROM_USD,
  WATCH_MIN_BAG_USD,
  WATCH_POOL_DROP_PCT,
  WATCH_POOL_EMPTY_USD,
  WATCH_POOL_WINDOW_MINUTES,
  type WatchAlert,
  type WatchRules,
} from "@/contracts";
import {
  ALERT_TEXT,
  MINUTE,
  alertsBehindCoolDown,
  atMs,
  iso,
  knownOf,
  minutesBetween,
  type AlertBody,
  type Alerts,
} from "./alerts";
import type { TokenMemory, TokenSeen, WalletReading, WalletSeen, WatchMemory } from "./seen";

export { ALERT_TEXT, inQuietHours, minutesWords } from "./alerts";
export {
  WatchMemory,
  emptyMemory,
  seenIn,
  type Amount,
  type Seen,
  type TokenMemory,
  type TokenSeen,
  type WalletSeen,
} from "./seen";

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

/** A row's memory after this check: its last bag on screen, and the row itself as the "before" if the token leaves. */
function rowMemory(t: TokenSeen, before: TokenMemory | undefined): TokenMemory {
  const m: TokenMemory = structuredClone(before) ?? {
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
  m.last = { token: t.token, amount: t.amount, screen: t.screen };
  m.gone = 0;
  return m;
}

/** No buyers / buyers back: a full sale's route state that changed and held for WATCH_CONFIRM_CHECKS checks. */
function saleRule(t: TokenSeen, m: TokenMemory, rules: WatchRules, alerts: Alerts): void {
  if (!t.sale) return;
  const s = t.sale.kind;
  const before = s === "no_route" ? m.lastRoute : m.lastNoRoute;
  if (s === "route") m.lastRoute = t.sale.gets;
  else m.lastNoRoute = t.sale.gets;
  if (m.sale === null || m.sale === s) {
    m.sale = s;
    m.pending = null;
    return;
  }
  m.pending = { sale: s, count: m.pending?.sale === s ? m.pending.count + 1 : 1 };
  if (m.pending.count < WATCH_CONFIRM_CHECKS) return;
  const kind = s === "no_route" ? "no_buyers" : "buyers_returned";
  const key = `${kind}:${t.mint}`;
  const bigEnough = (m.screenUsd ?? 0) >= WATCH_MIN_BAG_USD;
  if (rules.noBuyers && bigEnough && before) {
    // Held back by the cool-down: the change stays pending and alerts once that is over, if it still holds.
    if (!alerts.cooled(key)) return;
    alerts.add(key, {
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
  }
  m.sale = s;
  m.pending = null;
}

/** Pools fall by WATCH_POOL_DROP_PCT (or empty) from their high within the window. */
function poolRule(t: TokenSeen, m: TokenMemory, rules: WatchRules, alerts: Alerts): void {
  if (!t.pools) return;
  const { now } = alerts;
  const cur = t.pools;
  const last = m.pools.at(-1);
  const window = m.pools.filter((p) => now - p.at <= WATCH_POOL_WINDOW_MINUTES * MINUTE && p.at < cur.at);
  if (last && cur.at <= last.at) {
    m.pools = [...window, ...(now - last.at <= WATCH_POOL_WINDOW_MINUTES * MINUTE ? [last] : [])];
    return;
  }
  const high = window.reduce<{ usd: number; at: number } | null>((h, p) => (!h || p.usd > h.usd ? p : h), null);
  const dropped =
    rules.poolDropsByHalf &&
    (m.screenUsd ?? 0) >= WATCH_MIN_BAG_USD &&
    high &&
    high.usd >= WATCH_POOL_EMPTY_USD &&
    cur.usd <= high.usd * (1 - WATCH_POOL_DROP_PCT / 100);
  const kind = cur.usd < WATCH_POOL_EMPTY_USD ? "pool_emptied" : "pool_down";
  const key = `${kind}:${t.mint}`;
  if (!dropped || !high || !alerts.cooled(key)) {
    m.pools = [...window, cur].slice(-256);
    return;
  }
  const min = minutesBetween(high.at, cur.at);
  alerts.add(key, {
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
  m.pools = [cur];
}

/**
 * Tokens that are no longer rows: held still (a row we could not show), or gone from the wallet. Fills `tokens` with
 * what is remembered of each, and returns the token_left alerts due (kept unless the wallet emptied in this check).
 */
function leftRule(
  { memory, seen, rules }: EvaluateInput,
  held: ReadonlySet<string> | null,
  tokens: Record<string, TokenMemory>,
  alerts: Alerts,
): { key: string; alert: AlertBody }[] {
  const left: { key: string; alert: AlertBody }[] = [];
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
    if (!alerts.cooled(key)) {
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
        to: { value: 0, source: "solana_rpc", at: iso(alerts.now) },
        changePct: null,
        windowMinutes: minutesBetween(atMs(last.screen), alerts.now),
        text: ALERT_TEXT.token_left(last.token, last.amount, last.screen.value),
        source: "solana_rpc",
      },
    });
  }
  return left;
}

/** The whole wallet's screen value, on a complete check where every token held worth $1 or more has a price now. */
function walletReading({ memory, seen }: EvaluateInput, held: ReadonlySet<string> | null): WalletReading | null {
  if (!held || !seen.complete) return null;
  const priced = new Map(seen.tokens.flatMap((t) => (t.screen ? [[t.mint, t.screen.value] as const] : [])));
  for (const mint of held) {
    if (!priced.has(mint) && (memory.tokens[mint]?.screenUsd ?? 0) >= WATCH_MIN_BAG_USD) return null;
  }
  return { usd: [...priced.values()].reduce((a, b) => a + b, 0), tokens: priced.size, at: seen.at };
}

/**
 * The wallet emptied (confirmed, the rule on, from at least WATCH_EMPTIED_FROM_USD). `emptied` is true when it is
 * alerted now or held by the cool-down: either way this check's token_left alerts give way to it.
 */
function emptiedRule(
  { memory, rules }: EvaluateInput,
  reading: WalletReading | null,
  alerts: Alerts,
): { wallet: WatchMemory["wallet"]; emptied: boolean } {
  const wallet = memory.wallet;
  if (!reading) return { wallet, emptied: false };
  if (reading.usd >= WATCH_MIN_BAG_USD) return { wallet: { before: reading, under: 0, empty: false }, emptied: false };
  if (!wallet) return { wallet: { before: null, under: 0, empty: true }, emptied: false };
  if (wallet.empty) return { wallet, emptied: false };
  const under = wallet.under + 1;
  const key = "wallet_emptied:wallet";
  const before = wallet.before;
  if (under < WATCH_CONFIRM_CHECKS) return { wallet: { ...wallet, under }, emptied: false };
  if (!rules.tokensLeave || !before || before.usd < WATCH_EMPTIED_FROM_USD) {
    return { wallet: { before: null, under: 0, empty: true }, emptied: false };
  }
  // The wallet alert comes once the cool-down is over, if it is still empty; not one alert per token meanwhile.
  if (!alerts.cooled(key)) return { wallet: { ...wallet, under }, emptied: true };
  alerts.add(key, {
    kind: "wallet_emptied",
    token: null,
    from: { value: before.usd, source: "lowtide", from: ["solana_rpc", "coingecko"], at: iso(before.at) },
    to: { value: reading.usd, source: "lowtide", from: ["solana_rpc", "coingecko"], at: iso(alerts.now) },
    changePct: null,
    windowMinutes: minutesBetween(before.at, alerts.now),
    text: ALERT_TEXT.wallet_emptied(before),
    source: "lowtide",
  });
  return { wallet: { before: null, under: 0, empty: true }, emptied: true };
}

/** % real goes under the person's line. A new line starts over. */
function pctRule({ memory, rules, seen }: EvaluateInput, alerts: Alerts): WatchMemory["pct"] {
  const pct = memory.pct;
  const line = rules.pctRealBelow;
  if (line === null) return null;
  const cur = seen.pctReal;
  if (!cur) return pct;
  const below = cur.value < line;
  if (!pct || pct.line !== line || !below || pct.below) return { line, below, seen: cur };
  const key = "pct_real_below:wallet";
  // Held back by the cool-down: still judged against the reading from before it went under.
  if (!alerts.cooled(key)) return { line, below: false, seen: pct.seen };
  alerts.add(key, {
    kind: "pct_real_below",
    token: null,
    from: knownOf(pct.seen),
    to: knownOf(cur),
    changePct: null,
    windowMinutes: minutesBetween(atMs(pct.seen), atMs(cur)),
    text: ALERT_TEXT.pct_real_below(cur.value, line, seen.sellUsd, seen.screenUsd),
    source: "lowtide",
  });
  return { line, below: true, seen: cur };
}

/** One check for one watch: the alerts it makes (newest last) and what the watch remembers next. */
export function evaluate(input: EvaluateInput): Evaluation {
  const { memory, seen, rules } = input;
  const alerts = alertsBehindCoolDown(input.address, memory, seen.at, input.newId);

  const tokens: Record<string, TokenMemory> = {};
  for (const t of seen.tokens) {
    const m = rowMemory(t, memory.tokens[t.mint]);
    saleRule(t, m, rules, alerts);
    poolRule(t, m, rules, alerts);
    tokens[t.mint] = m;
  }

  const held = seen.held ? new Set([...seen.held, ...seen.tokens.map((t) => t.mint)]) : null;
  const left = leftRule(input, held, tokens, alerts);
  const { wallet, emptied } = emptiedRule(input, walletReading(input, held), alerts);
  // One alert for an emptied wallet, not one per token: the token_left alerts of this check are dropped (their tokens
  // are forgotten with them).
  if (!emptied) for (const l of left) alerts.add(l.key, l.alert);
  const pct = pctRule(input, alerts);

  return { memory: { tokens, pct, sent: alerts.sent, wallet }, alerts: alerts.list };
}

/** A watch's alert list after a check: the new ones first (newest first), at most WATCH_ALERTS_MAX. */
export function withNewAlerts(list: WatchAlert[], fresh: WatchAlert[]): WatchAlert[] {
  return [...[...fresh].reverse(), ...list].slice(0, WATCH_ALERTS_MAX);
}
