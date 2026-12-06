/**
 * The route Jupiter found for one measured sale size, step by step ("JUP → SOL · Whirlpool · 60%"), and the least
 * that sale would accept ("At least $1,337.17 if the price moves 0.5%"). Both come from that size's own quote
 * (`CurvePoint.route`, `CurvePoint.minReceived`); nothing is worked out here.
 */
import type { MinReceived, RouteStep } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { formatUsd, shortAddress } from "@/lib/format";

const pctWords = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;

/** "At least $1,337.17 if the price moves 0.5%", or null when the quote did not send a minimum. */
export function atLeastWords(m: MinReceived | null | undefined): string | null {
  if (!m) return null;
  return `At least ${formatUsd(m.usd)} if the price moves ${pctWords(m.slippageBps / 100)}`;
}

/** The row label in the review sheet: "At least, if the price moves 0.5%". */
export const atLeastLabel = (m: MinReceived | null | undefined) =>
  m ? `At least, if the price moves ${pctWords(m.slippageBps / 100)}` : "At least";

const side = (symbol: string | null, mint: string) => symbol ?? shortAddress(mint);

/** "2 steps" / "1 step". */
export const stepsWords = (route: RouteStep[]) => `${route.length} ${route.length === 1 ? "step" : "steps"}`;

/** The steps in order. A split shows each part's share of that pair. */
export function RouteSteps({ route }: { route: RouteStep[] }) {
  return (
    <ol className="flex flex-col" data-testid="route-steps">
      {route.map((s, i) => (
        <li
          key={`${s.pool}-${i}`}
          className={`flex min-h-10 items-center justify-between gap-4 py-2 ${i ? "border-t border-hairline" : ""}`}
        >
          <span className="flex min-w-0 items-center gap-3">
            <span aria-hidden className="w-4 shrink-0 text-right text-footnote text-fg-3">
              {i + 1}
            </span>
            <span className="truncate text-callout font-medium text-fg-1">
              {side(s.inSymbol, s.inMint)} → {side(s.outSymbol, s.outMint)}
            </span>
          </span>
          <span className="shrink-0 text-right text-callout text-fg-2">
            {s.venue}
            {s.percent !== null && s.percent < 100 ? ` · ${pctWords(Math.round(s.percent * 10) / 10)}` : ""}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Under the chart: the route for the size the hero shows, folded away until asked for. */
export function RouteDetails({
  route,
  inset = true,
}: {
  route: RouteStep[];
  /** Inset from the card's edges (false when the card has its own padding). */ inset?: boolean;
}) {
  return (
    <details className={`group border-t border-hairline pt-2 ${inset ? "mx-6" : ""}`} data-testid="route-details">
      <summary className="flex min-h-chip cursor-pointer list-none items-center justify-between gap-3 rounded-tile text-callout text-fg-2 hover:text-fg-1 [&::-webkit-details-marker]:hidden">
        <span>Route for this size</span>
        <span className="flex items-center gap-2">
          <span className="font-medium text-fg-1">Jupiter · {stepsWords(route)}</span>
          <Icon name="down" size={18} className="shrink-0 transition-transform group-open:rotate-180" />
        </span>
      </summary>
      <RouteSteps route={route} />
    </details>
  );
}
