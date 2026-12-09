/**
 * The token page's tiles (pool size, 24h volume, holders, pool age...): each value as shown, and its caption when
 * the number crosses the engine's flag line.
 */
import {
  CREATOR_FLAG_PCT,
  IDLE_POOL_LABEL,
  NEW_POOL_HOURS,
  NOT_AVAILABLE,
  TOP10_FLAG_PCT,
  type Tile,
  creatorIsHigh,
  poolIsNew,
  top10IsHigh,
} from "@/contracts/client";
import { formatHours, formatNumber, formatUsdCompact } from "@/lib/format";
import { poolFigure } from "../data/insights";

export function tileValue(t: Tile): string | null {
  const v = t.value.value;
  if (v === null) return null;
  switch (t.unit) {
    case "usd":
      // An idle pool's figure reads to the cent, as on the wallet and Check ("$22.93").
      return t.idle ? poolFigure(v) : formatUsdCompact(v);
    case "pct":
      return `${formatNumber(v, 1, 1)}%`;
    case "count":
      return formatNumber(v);
    case "hours":
      return formatHours(v);
  }
}

/**
 * A tile's caption when its number crosses the engine's flag line (contracts/rules.ts, the same check the engine words
 * its "What we see" line with). Null for a tile with no flag, an unknown value, or a value on the calm side.
 */
const TILE_FLAG: Partial<Record<Tile["id"], { is: (v: number) => boolean; caption: string }>> = {
  pool_age: { is: poolIsNew, caption: `Opened in the last ${NEW_POOL_HOURS / 24} days` },
  top10_holders: {
    is: top10IsHigh,
    caption: `${TOP10_FLAG_PCT === 50 ? "Half" : `${TOP10_FLAG_PCT}%`} or more of the supply`,
  },
  creator_share: { is: creatorIsHigh, caption: `${CREATOR_FLAG_PCT}% or more of the supply` },
};
export function tileFlag(t: Tile): string | null {
  const f = TILE_FLAG[t.id];
  const v = t.value.value;
  return f && v !== null && f.is(v) ? f.caption : null;
}

/**
 * The tiles' grid, with no hole in its last row: two columns on a phone and in the side panel; in the one-column card
 * (1024 to 1279 px) four in one row when there are four, else rows of three.
 */
export function tileColumns(count: number, layout: "page" | "column" | "panel"): string {
  if (layout !== "column") return "grid-cols-2";
  return count === 4 ? "grid-cols-4" : "grid-cols-3";
}

export function Tiles({ tiles, layout, card }: { tiles: Tile[]; layout: "page" | "column" | "panel"; card: string }) {
  if (!tiles.length) return null;
  const column = layout === "column";
  return (
    <dl className={`grid gap-2 ${tileColumns(tiles.length, layout)}`} data-testid="tiles">
      {tiles.map((t) => {
        const v = tileValue(t);
        const caption = tileFlag(t);
        return (
          <div
            key={t.id}
            className={`flex min-w-0 flex-col gap-1 ${column ? "rounded-tile px-5 py-3.5" : "rounded-tile p-5"} ${card}`}
            data-tile={t.id}
          >
            <dt className="text-footnote text-fg-2">{t.label}</dt>
            <dd className={v === null ? "text-callout text-fg-2" : "text-[20px] font-semibold leading-6 text-fg-1"}>
              {v ?? NOT_AVAILABLE}
            </dd>
            {t.idle && v !== null ? (
              // A pool that claims money but did not trade: its figure is what a sale could reach (the wallet's figure).
              <dd className="text-footnote text-warn" data-testid="tile-idle">
                {IDLE_POOL_LABEL}
              </dd>
            ) : null}
            {caption ? (
              // The engine's flag for this number: a warn dot and its words, under the value.
              <dd className="flex items-start gap-1.5 pt-1 text-footnote text-warn" data-testid="tile-flag">
                <span aria-hidden className="mt-[5px] size-1.5 shrink-0 rounded-pill bg-warn" />
                {caption}
              </dd>
            ) : null}
          </div>
        );
      })}
    </dl>
  );
}
