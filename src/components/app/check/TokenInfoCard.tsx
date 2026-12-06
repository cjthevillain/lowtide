/**
 * Check before you buy: what CoinGecko says about a pasted token before any quote.
 */
import { IDLE_POOL_LABEL, NOT_AVAILABLE, poolMoneyForSale, type Reason, type TokenInfo } from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { Icon } from "@/components/Icon";
import { formatUsdCompact, formatUtc } from "@/lib/format";
import { poolFigure } from "../data/insights";

/** The dot before a "What we see" line, by its tone (here and on the round-trip result). */
export const REASON_DOT: Record<Reason["tone"], string> = {
  good: "bg-up",
  warn: "bg-warn",
  bad: "bg-down",
  neutral: "bg-fg-3",
};

function poolCountText(info: TokenInfo): string {
  const n = info.pools.count.value;
  if (n === null) return NOT_AVAILABLE;
  return info.pools.countCapped ? `${n}+` : String(n);
}

const usdOrNot = (v: number | null) => (v === null ? NOT_AVAILABLE : formatUsdCompact(v));

/**
 * An idle pool's figure: what a sale could reach in it, never more than the token's liquidity (the same cap, and the
 * same figure, as the wallet's line and the token page's Pool size tile).
 */
function idleFigure(reserve: number | null, liquidity: number | null): string {
  const v = poolMoneyForSale(reserve, liquidity);
  return v === null ? NOT_AVAILABLE : poolFigure(v);
}

/**
 * What CoinGecko says about a pasted token before any quote: its pools, liquidity and 24h volume, the largest pools,
 * and "What we see" (a lookalike, a transfer fee, a young pool...). Unknown values say "Not available", never 0.
 */
export function TokenInfoCard({ info }: { info: TokenInfo }) {
  const stats: [string, string][] = [
    ["Pools", poolCountText(info)],
    ["Liquidity", usdOrNot(info.pools.totalReserveUsd.value)],
    ["24h volume", usdOrNot(info.pools.volume24hUsd.value)],
  ];
  return (
    <section
      aria-labelledby="ti-h"
      className="flex flex-col gap-3 rounded-card bg-surface-1 p-4 lg:bg-surface-2"
      data-testid="token-info"
    >
      <h2 id="ti-h" className="text-callout font-medium text-fg-1">
        About this token
      </h2>
      <dl className="grid grid-cols-3 gap-2">
        {stats.map(([k, v]) => (
          <div key={k} className="flex min-w-0 flex-col gap-1 rounded-tile bg-surface-2 px-3 py-2 lg:bg-surface-3">
            <dt className="text-footnote text-fg-2">{k}</dt>
            <dd className={v === NOT_AVAILABLE ? "text-footnote text-fg-2" : "text-body font-semibold text-fg-1"}>
              {v}
            </dd>
          </div>
        ))}
      </dl>
      {info.pools.top.length ? (
        <details className="group" data-testid="top-pools">
          <summary className="flex min-h-chip cursor-pointer list-none items-center justify-between gap-3 text-callout text-fg-2 hover:text-fg-1 [&::-webkit-details-marker]:hidden">
            <span>
              {info.pools.top.length === 1 ? "The largest pool" : `The ${info.pools.top.length} largest pools`}
            </span>
            <Icon name="down" size={18} className="shrink-0 transition-transform group-open:rotate-180" />
          </summary>
          <ul>
            {info.pools.top.map((p) => (
              <li
                key={p.address}
                className="flex min-h-11 items-center justify-between gap-3 border-t border-hairline py-2"
                data-idle={p.idle || undefined}
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-callout font-medium text-fg-1">{p.name}</span>
                  {p.idle ? (
                    // A pool that claims money but did not trade: say so next to its DEX.
                    <span className="truncate text-footnote text-fg-2" data-testid="pool-idle">
                      {p.dex ? `${p.dex} · ` : null}
                      <span className="text-warn">{IDLE_POOL_LABEL}</span>
                    </span>
                  ) : p.dex ? (
                    <span className="truncate text-footnote text-fg-2">{p.dex}</span>
                  ) : null}
                </span>
                <span className="shrink-0 text-right text-callout text-fg-1" data-testid="pool-figure">
                  {p.idle
                    ? idleFigure(p.reserveUsd.value, info.pools.totalReserveUsd.value)
                    : usdOrNot(p.reserveUsd.value)}
                </span>
              </li>
            ))}
          </ul>
          {/* CoinGecko's pool reserve counts both tokens in the pool; the Liquidity tile counts this token's side only. */}
          <p className="border-t border-hairline pt-2 text-footnote text-fg-2" data-testid="pool-size-note">
            A pool’s size counts both of its tokens, so it can be more than the liquidity above.
          </p>
        </details>
      ) : null}
      {info.reasons.length ? (
        <ul data-testid="token-info-reasons">
          {info.reasons.map((r, i) => (
            <li
              key={`${r.code}-${i}`}
              className={`flex min-h-11 items-center gap-3 py-2 text-callout text-fg-1 ${i ? "border-t border-hairline" : ""}`}
            >
              <span aria-hidden className={`size-2 shrink-0 rounded-pill ${REASON_DOT[r.tone]}`} />
              {r.text}
            </li>
          ))}
        </ul>
      ) : null}
      <Attribution quotes={false} note={`Price and pools as of ${formatUtc(info.at)}`} />
    </section>
  );
}

/** The token info while it loads: the shape of the card, nothing that looks like a number. */
export function TokenInfoSkeleton() {
  return (
    <div
      className="flex flex-col gap-3 rounded-card bg-surface-1 p-4 lg:bg-surface-2"
      aria-busy="true"
      data-testid="token-info-loading"
    >
      <p className="sr-only" role="status">
        Getting the token’s price and pools
      </p>
      <span className="lt-skeleton block h-5 w-32 rounded-tile" />
      <div className="grid grid-cols-3 gap-2">
        {[0, 1, 2].map((i) => (
          <span key={i} className="lt-skeleton block h-14 rounded-tile" />
        ))}
      </div>
    </div>
  );
}
