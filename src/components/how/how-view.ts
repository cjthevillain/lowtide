/**
 * What the worked example on How we calculate says, worked out from the example-basket snapshot (the landing's read,
 * live.tsx). Pure functions, so they are unit-tested. Unknown stays null, and the page prints "Not available".
 */
import { type WalletReport } from "@/contracts/client";
import { listRows } from "@/components/app/data/report";
import { barWeights } from "@/components/landing/sea-view";
import { wholePct } from "@/components/landing/pct";

/** "Delia", "Delia and FORTNITE INFINITE", "A, B and C". */
export function nameList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const SLIPS_TAIL = "selling a whole bag moves the price. Swap fees are already inside each quote.";

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The tokens behind "Price slips as you sell", biggest first: quoted rows whose sale pays less than the screen. */
export function slipTokens(r: WalletReport): string[] {
  return listRows(r)
    .filter((h) => h.quote.kind === "quoted" && h.onScreenUsd.value !== null && h.sellNowUsd.value !== null)
    .map((h) => ({ name: h.token.name || h.token.symbol, slip: h.onScreenUsd.value! - h.sellNowUsd.value! }))
    .filter((x) => x.slip >= 0.005)
    .sort((a, b) => b.slip - a.slip)
    .map((x) => x.name);
}

/**
 * The note under "Price slips as you sell": "Mostly Delia and FORTNITE INFINITE: selling a whole bag moves the
 * price. …". The two biggest, "Mostly" when there are more; the plain sentence when no sale slips (or while it loads).
 */
export function slipsNote(r: WalletReport | null): string {
  const names = r ? slipTokens(r) : [];
  if (!names.length) return capital(SLIPS_TAIL);
  const top = names.slice(0, 2);
  return `${names.length > top.length ? "Mostly " : ""}${nameList(top)}: ${SLIPS_TAIL}`;
}

/**
 * The note under "No buyers right now": "Ted Crypto: no sell route came back, and it is Dead." One token says its
 * status; several are named together.
 */
export function noBuyersNote(r: WalletReport | null): string {
  const rows = r ? listRows(r).filter((h) => h.quote.kind === "no_route") : [];
  if (!r) return "No sell route came back for these tokens.";
  if (!rows.length) return "Every token got a sell route back.";
  const names = rows.map((h) => h.token.name || h.token.symbol);
  if (rows.length === 1) {
    const only = rows[0]!;
    return only.status === "dead"
      ? `${names[0]}: no sell route came back, and it is Dead.`
      : `${names[0]}: no sell route came back, but a pool still holds money.`;
  }
  return `${nameList(names.length > 3 ? [...names.slice(0, 2), `${names.length - 2} more`] : names)}: no sell route came back.`;
}

/**
 * The legend under the bar, in whole percents of the screen value: kept is the gauge's own number (rounded down, "≈"
 * when a sale beat the screen price); price slips and no buyers share the rest by largest remainder, so the three add up
 * to 100.
 */
export function legendPcts(r: WalletReport | null): { kept: string; slips: number; noBuyers: number } | null {
  const w = r ? barWeights(r) : null;
  const p = r?.totals.pctReal;
  if (!w || !p || p.value === null) return null;
  const kept = wholePct(p.value);
  const about = "priceLag" in p ? p.priceLag : false;
  const lost = w.slips + w.noBuyers;
  const rest = Math.max(0, 100 - kept);
  if (!(lost > 0)) return { kept: `${about ? "≈" : ""}${kept}`, slips: 0, noBuyers: 0 };
  const exact = [(w.slips / lost) * rest, (w.noBuyers / lost) * rest];
  const floors = exact.map(Math.floor);
  let left = rest - floors[0]! - floors[1]!;
  const order = [0, 1].sort((a, b) => exact[b]! - floors[b]! - (exact[a]! - floors[a]!));
  for (const i of order) {
    if (left <= 0) break;
    floors[i]! += 1;
    left -= 1;
  }
  return { kept: `${about ? "≈" : ""}${kept}`, slips: floors[0]!, noBuyers: floors[1]! };
}

/** "60 seconds", "an hour", "a day", "2 hours": how long a cache keeps a fact, from its seconds. */
export function durationWords(sec: number): string {
  const units: [number, string, string][] = [
    [86_400, "a day", "days"],
    [3_600, "an hour", "hours"],
    [60, "a minute", "minutes"],
  ];
  for (const [size, one, many] of units) {
    if (sec >= size && sec % size === 0) return sec === size ? one : `${sec / size} ${many}`;
  }
  return `${sec} seconds`;
}
