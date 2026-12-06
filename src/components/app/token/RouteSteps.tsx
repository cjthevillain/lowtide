/**
 * The route Jupiter found for one measured sale size, step by step ("JUP → SOL · Whirlpool · 60%"), from that size's
 * own quote (`CurvePoint.route`); nothing is worked out here. The receipt's Route row opens to these steps.
 */
import type { RouteStep } from "@/contracts/client";
import { shortAddress } from "@/lib/format";

const pctWords = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;

const side = (symbol: string | null, mint: string) => symbol ?? shortAddress(mint);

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
