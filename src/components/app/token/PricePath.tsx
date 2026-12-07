/**
 * "Price, last 24 hours" at the top of Pool activity: a light line of the pool's 15-minute closes (CoinGecko's
 * candles, TokenDetail.poolActivity.pricePath) ending in a dot at the screen price, and a dashed line at what selling
 * the whole holding pays per token when the engine sends one. No axis, no grid, no animation. Every number is the
 * engine's; this file only places them.
 */
import { useId } from "react";
import type { PricePath } from "@/contracts/client";
import { formatPrice } from "@/lib/format";

const DAY_MS = 24 * 3_600_000;
const CANDLE_MS = 15 * 60_000;
/** The plot's own coordinates: x 0-1000 across 24 hours, y 0-100 from the top (stretched to the box). */
const W = 1000;

type Plot = { line: string; area: string; nowY: number; saleY: number | null };

/** The line and area paths, and where the screen price and the sale price sit (y in percent from the top). */
export function pricePathPlot(p: PricePath): Plot {
  const end = Date.parse(p.at);
  // Each close at its candle's end, never past now; then the screen price now.
  const pts = [
    ...p.closes.map((c) => ({ t: Math.min(Date.parse(c.t) + CANDLE_MS, end), v: c.usd })),
    { t: end, v: p.nowUsd },
  ];
  const values = [...pts.map((x) => x.v), ...(p.fullSaleUsd !== null ? [p.fullSaleUsd] : [])];
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const pad = (hi - lo || hi) * 0.12;
  lo -= pad;
  hi += pad;
  const y = (v: number) => ((hi - v) / (hi - lo)) * 100;
  const x = (t: number) => Math.max(0, Math.min(W, ((t - (end - DAY_MS)) / DAY_MS) * W));
  const coords = pts.map((q) => `${x(q.t).toFixed(1)},${y(q.v).toFixed(2)}`);
  const line = `M${coords.join("L")}`;
  const area = `${line}L${W},100L${x(pts[0]!.t).toFixed(1)},100Z`;
  return { line, area, nowY: y(p.nowUsd), saleY: p.fullSaleUsd !== null ? y(p.fullSaleUsd) : null };
}

export function pricePathLabel(p: PricePath): string {
  const from = `Price over the last 24 hours in this pool, from ${formatPrice(p.closes[0]!.usd)} to ${formatPrice(p.nowUsd)} now.`;
  return p.fullSaleUsd === null
    ? from
    : `${from} Selling all of it now pays about ${formatPrice(p.fullSaleUsd)} a token.`;
}

export function PricePathBlock({ path }: { path: PricePath }) {
  const fade = `pp-fade-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const plot = pricePathPlot(path);
  return (
    <div className="flex flex-col gap-2" data-testid="price-path">
      <p className="text-footnote text-fg-2">Price, last 24 hours</p>
      <svg
        role="img"
        aria-label={pricePathLabel(path)}
        className="block h-20 w-full overflow-visible text-fg-2 sm:h-24"
      >
        <defs>
          <linearGradient id={fade} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="currentColor" stopOpacity="0.16" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <svg viewBox={`0 0 ${W} 100`} preserveAspectRatio="none" width="100%" height="100%" aria-hidden="true">
          <path d={plot.area} fill={`url(#${fade})`} />
          <path
            d={plot.line}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {plot.saleY !== null ? (
          <line
            x1="0"
            x2="100%"
            y1={`${plot.saleY.toFixed(2)}%`}
            y2={`${plot.saleY.toFixed(2)}%`}
            stroke="currentColor"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            className="text-accent"
            data-testid="price-path-sale"
          />
        ) : null}
        <circle cx="100%" cy={`${plot.nowY.toFixed(2)}%`} r={3.5} fill="currentColor" className="text-fg-1" />
      </svg>
      <div className="flex justify-between text-footnote text-fg-3" aria-hidden="true">
        <span>24 hours ago</span>
        <span>Now</span>
      </div>
      <p
        className="flex flex-wrap gap-x-4 gap-y-1 text-footnote tabular-nums text-fg-2"
        data-testid="price-path-legend"
      >
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="size-1.5 rounded-pill bg-fg-1" />
          On screen <span className="font-semibold text-fg-1">{formatPrice(path.nowUsd)}</span>
        </span>
        {path.fullSaleUsd !== null ? (
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="w-3 border-t-[1.5px] border-dashed border-accent" />
            If you sold all <span className="font-semibold text-fg-1">{formatPrice(path.fullSaleUsd)}</span>
          </span>
        ) : null}
      </p>
    </div>
  );
}
