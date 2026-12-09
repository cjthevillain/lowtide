/**
 * How a Watch alert reads and when it goes out: the words of each kind, the cool-down that keeps one kind for one token
 * (or the wallet) from alerting twice within WATCH_COOL_DOWN_MINUTES, and the quiet hours that only stop the push.
 */
import {
  WATCH_COOL_DOWN_MINUTES,
  WATCH_MIN_BAG_USD,
  type TokenRef,
  type WatchAlert,
  type WatchRules,
} from "@/contracts";
import { formatTokenAmountShort, usdWords } from "@/contracts/format";
import { pctWords } from "@/engine/words";
import type { Amount, Seen, WalletReading, WatchMemory } from "./seen";

export const MINUTE = 60_000;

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
    `${label(t)}: no buyers right now. A sale of your whole bag finds no buyer${screen ? `; on screen it shows ${usdWords(screen.value)}` : ""}.`,
  buyers_returned: (t: TokenRef, gets: Seen) =>
    `${label(t)}: buyers are back. A sale of your whole bag gets about ${usdWords(gets.value)} right now.`,
  pool_down: (t: TokenRef, from: number, to: number, min: number) =>
    `${label(t)}: the money in its pools fell ${pctWords((1 - to / from) * 100)}, from ${usdWords(from)} to ${usdWords(to)} in ${minutesWords(min)}.`,
  pool_emptied: (t: TokenRef, from: number, to: number, min: number) =>
    `${label(t)}: its pools are almost empty, from ${usdWords(from)} to ${usdWords(to)} in ${minutesWords(min)}.`,
  // A plain floor, without pctRealWhole's nudge for float noise: the number must read under the line it fell below.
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

/** An alert as a rule writes it; the cool-down adds its id, wallet and time. */
export type AlertBody = Omit<WatchAlert, "id" | "example" | "address" | "at">;

/**
 * The alerts of one check behind the cool-down: `cooled(key)` is whether that kind for that token (or the wallet) is
 * free to alert again, and `add` keeps an alert and starts its cool-down. `sent` is what the watch remembers next.
 */
export type Alerts = {
  now: number;
  sent: Record<string, number>;
  list: WatchAlert[];
  cooled: (key: string) => boolean;
  add: (key: string, alert: AlertBody) => void;
};

export function alertsBehindCoolDown(address: string, memory: WatchMemory, now: number, newId: () => string): Alerts {
  const sent = Object.fromEntries(
    Object.entries(memory.sent).filter(([, at]) => now - at < WATCH_COOL_DOWN_MINUTES * MINUTE),
  );
  const list: WatchAlert[] = [];
  return {
    now,
    sent,
    list,
    cooled: (key) => sent[key] === undefined,
    add: (key, a) => {
      sent[key] = now;
      list.push({ id: newId(), example: false, address, at: iso(now), ...a } as WatchAlert);
    },
  };
}

export const iso = (ms: number) => new Date(ms).toISOString();
export const minutesBetween = (a: number, b: number) => Math.max(1, Math.round(Math.abs(b - a) / MINUTE));
export const atMs = (s: Seen) => Date.parse(s.at);
export const knownOf = (s: Seen) =>
  ({
    value: s.value,
    source: s.source,
    at: s.at,
    ...(s.from ? { from: s.from.filter((f) => f !== "lowtide") } : {}),
  }) as WatchAlert["from"];
