/**
 * Check before you buy: the round-trip result (buy, then sell straight back, both quoted now, if the price stays
 * the same).
 */
import {
  NOT_AVAILABLE,
  NOT_TRADABLE_WORDS,
  ROUND_TRIP_ASSUMPTION_TEXT,
  SAME_AS_BASE_LINE,
  SELLS_IN_FULL_LINE,
  roundTripNothingToCheck,
  type Reason,
  type RoundTripCheck,
  type RoundTripRow,
} from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { formatComesBackPct, formatLoss, formatUsd, formatUsdWhole } from "@/lib/format";
import { HeroValue } from "../ui/HeroValue";
import { REASON_DOT } from "./TokenInfoCard";

/** The colour of what comes back: the same mapping wherever a check result is shown (result, Recently checked). */
export const backToneOf = (p: number | null) =>
  p === null ? "text-fg-2" : p >= SELLS_IN_FULL_LINE ? "text-up" : p > 0 ? "text-warn" : "text-down";
const backTone = (row: RoundTripRow) => backToneOf(row.comesBackPct.value);
const pctText = (v: number | null) => (v === null ? NOT_AVAILABLE : formatComesBackPct(v));

export function RoundTripResult({ check }: { check: RoundTripCheck }) {
  const row = check.rows.find((r) => r.putInUsd === check.selectedUsd) ?? check.rows[0]!;
  const back = row.backOutUsd.value;
  const lost = row.lossUsd.value;
  const pct = row.comesBackPct.value;
  // Nothing was quoted, so there is no figure, no table and no failure to show: one plain line says why.
  if (roundTripNothingToCheck(check))
    return (
      <div className="flex flex-col gap-6" data-testid="round-trip">
        <SameAsBase />
      </div>
    );
  return (
    <div className="flex flex-col gap-6" data-testid="round-trip">
      <section aria-labelledby="rt-h" className="flex flex-col gap-2 px-2 lg:px-0">
        <h2 id="rt-h" className="text-callout text-fg-2">
          Put in {formatUsdWhole(row.putInUsd)} → you could get back out right now
        </h2>
        {/* Below 1024 px the delta sits under the number, never across the row from it. */}
        <div className="flex flex-col items-start gap-1 lg:flex-row lg:flex-wrap lg:items-end lg:justify-between lg:gap-x-6 lg:gap-y-2">
          <HeroValue value={back} countKey={`check:${check.token.mint}:${row.putInUsd}`} />
          {/* With no figure the headline already says Not available, so this line says nothing rather than repeat it. */}
          {lost !== null || pct !== null ? (
            <p className="text-callout text-fg-2 lg:text-right" data-testid="comes-back">
              {lost !== null ? (
                <span className={`font-regular ${lost >= 0 ? "text-down" : "text-up"}`}>{formatLoss(lost)}</span>
              ) : null}
              {lost !== null && pct !== null ? " · " : null}
              {pct !== null ? `${formatComesBackPct(pct)} comes back` : null}
            </p>
          ) : null}
        </div>
        <p className="text-footnote text-fg-2">Buy, then sell straight back, {ROUND_TRIP_ASSUMPTION_TEXT}.</p>
        <RowNote row={row} />
      </section>
      {/* With no figure in any row the table would only repeat Not available; the headline and its note say it. */}
      {check.rows.some((r) => r.backOutUsd.value !== null || r.comesBackPct.value !== null) ? (
        <table
          className="w-full rounded-card bg-surface-1 text-callout lg:bg-transparent"
          data-testid="round-trip-table"
        >
          <caption className="sr-only">Round trip by amount, {ROUND_TRIP_ASSUMPTION_TEXT}</caption>
          <thead>
            <tr className="h-14 text-left text-callout text-fg-2 lg:h-10 lg:border-b lg:border-hairline lg:text-footnote">
              <th scope="col" className="pl-6 font-regular lg:pl-3">
                Put in
              </th>
              <th scope="col" className="text-right font-regular">
                Back out now
              </th>
              <th scope="col" className="pr-6 text-right font-regular lg:pr-3">
                Comes back
              </th>
            </tr>
          </thead>
          <tbody>
            {check.rows.map((r) => {
              const on = r === row;
              return (
                <tr
                  key={r.putInUsd}
                  className={`h-14 lg:h-11 lg:border-b lg:border-hairline lg:last:border-b-0 ${on ? "bg-surface-2" : ""}`}
                  aria-current={on ? "true" : undefined}
                >
                  <th
                    scope="row"
                    className={`rounded-l-tile pl-6 text-left lg:pl-3 ${on ? "font-semibold text-fg-1" : "font-regular text-fg-2"}`}
                  >
                    {formatUsdWhole(r.putInUsd)}
                  </th>
                  <td className="text-right font-semibold text-fg-1">
                    {r.backOutUsd.value === null ? NOT_AVAILABLE : formatUsd(r.backOutUsd.value)}
                  </td>
                  <td className={`rounded-r-tile pr-6 text-right lg:pr-3 ${backTone(r)} ${on ? "font-semibold" : ""}`}>
                    {pctText(r.comesBackPct.value)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
      <Reasons reasons={check.reasons} />
    </div>
  );
}

/** Why a row has no number: no route to buy, no route back, or a failed quote (never shown as 0). */
function RowNote({ row }: { row: RoundTripRow }) {
  let text: string | null = null;
  const notTradable = (q: RoundTripRow["buy"]) => q.kind === "no_route" && q.noRouteReason === "not_tradable";
  if (notTradable(row.buy) || notTradable(row.sell)) text = NOT_TRADABLE_WORDS.row;
  else if (row.buy.kind === "no_route") text = "No way to buy this token right now.";
  else if (row.sell.kind === "no_route") text = "You could buy it, but no buyer takes it back right now.";
  else if (row.buy.kind === "error" || row.sell.kind === "error")
    text = "A quote failed just now, so this is not known. This is not the same as no buyers.";
  if (!text) return null;
  return (
    <p className="flex items-start gap-2 text-callout text-fg-2" data-testid="row-note">
      <Icon name="info" size={18} className="mt-px shrink-0" />
      {text}
    </p>
  );
}

/**
 * The selected size's other lines (no route, a transfer fee), under the table with no heading of their own: the verdict
 * is the page's one "What we see". The round trip's own line is left out, because it repeats the headline word for word.
 */
function Reasons({ reasons }: { reasons: Reason[] }) {
  const lines = reasons.filter((r) => r.code !== "round_trip");
  if (!lines.length) return null;
  return (
    <ul className="rounded-card bg-surface-1 px-4 lg:bg-transparent lg:px-0" data-testid="round-trip-lines">
      {lines.map((r, i) => (
        <li
          key={`${r.code}-${i}`}
          className={`flex min-h-14 items-center gap-4 py-3 text-callout text-fg-1 lg:min-h-11 ${i ? "border-t border-hairline" : ""}`}
        >
          <span aria-hidden className={`size-2 shrink-0 rounded-pill ${REASON_DOT[r.tone]}`} />
          {r.text}
        </li>
      ))}
    </ul>
  );
}

/** USDC's one line, in place of a result: its round trip would trade USDC for USDC, so there is nothing to check. */
export function SameAsBase({ className = "" }: { className?: string }) {
  return (
    <p className={`flex items-start gap-2 px-2 text-callout text-fg-2 lg:px-0 ${className}`} data-testid="same-as-base">
      <Icon name="info" size={18} className="mt-px shrink-0" />
      {SAME_AS_BASE_LINE}
    </p>
  );
}
