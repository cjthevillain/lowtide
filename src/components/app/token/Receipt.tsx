/**
 * The receipt under the exit-door chart: every row of a sale of the size picked, from that size's own quote, adding
 * up to the cent. Review sale shows the same rows (ReceiptRows) without the card. A quote, not a trade.
 */
import { useEffect, useState } from "react";
import { COINGECKO_API_URL, type RouteStep } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import {
  receiptAnnouncement,
  receiptLead,
  receiptRows,
  routePath,
  routeVenues,
  type ReceiptContext,
  type ReceiptRow,
  type ReceiptSale,
} from "./receipt-rows";
import { RouteSteps } from "./RouteSteps";
import { LocalTime } from "../ui/LocalTime";

function Row({ row, ruled }: { row: ReceiptRow; ruled: boolean }) {
  const size = row.indent ? "text-footnote" : "text-callout";
  const rule =
    row.indent || !ruled ? "" : row.total ? "border-t border-dashed border-control" : "border-t border-hairline";
  return (
    <div
      className={`grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 ${row.indent ? "py-1.5 pl-4" : "py-2.5"} ${rule}`}
      data-row={row.id}
    >
      {/* Balanced, so a narrow label never leaves one word alone on its last line. */}
      <dt className={`text-balance ${size} ${row.total ? "font-regular text-fg-1" : "text-fg-2"}`}>{row.label}</dt>
      <dd
        className={`whitespace-nowrap text-right ${
          row.total ? "text-headline font-semibold" : size
        } ${row.muted ? "text-fg-3" : row.down ? "text-down" : "text-fg-1"}`}
        data-value
      >
        {row.value}
      </dd>
      {row.note ? (
        <dd className="col-span-2 text-pretty pt-0.5 text-footnote text-fg-3">
          {row.at ? (
            <span className="whitespace-nowrap">
              {row.note}, <LocalTime iso={row.at} seconds />
            </span>
          ) : (
            row.note
          )}
        </dd>
      ) : null}
    </div>
  );
}

/** How the sale goes: the tokens it passes through, then (smaller) the exchanges it uses; opens to the steps. */
function RouteRow({ route }: { route: RouteStep[] }) {
  return (
    <details className="group border-t border-hairline" data-testid="receipt-route">
      <summary className="grid cursor-pointer list-none grid-cols-[auto_minmax(0,1fr)] gap-x-4 py-2.5 [&::-webkit-details-marker]:hidden">
        <span className="text-callout text-fg-2">How it sells</span>
        <span className="flex items-start justify-end gap-1 text-right text-callout text-fg-1">
          <span className="min-w-0 text-balance break-words" data-testid="receipt-route-value">
            {routePath(route)}
          </span>
          <Icon name="down" size={18} className="mt-px shrink-0 text-fg-2 transition-transform group-open:rotate-180" />
        </span>
        <span className="col-span-2 text-pretty pt-0.5 text-footnote text-fg-3" data-testid="receipt-venues">
          Through {routeVenues(route)}
        </span>
      </summary>
      <RouteSteps route={route} />
    </details>
  );
}

/** The receipt's rows, and the route under them when the sale has one. */
export function ReceiptRows({
  sale,
  ctx,
  ruleFirst = true,
}: {
  sale: ReceiptSale;
  ctx: ReceiptContext;
  /** A hairline above the first row too (the card; the sheet starts right under its title). */
  ruleFirst?: boolean;
}) {
  const rows = receiptRows(sale, ctx);
  return (
    <div className="flex flex-col">
      <dl className="flex flex-col">
        {rows.map((r, i) => (
          <Row key={r.id} row={r} ruled={ruleFirst || i > 0} />
        ))}
      </dl>
      {sale.outcome === "quoted" && sale.route ? <RouteRow route={sale.route} /> : null}
    </div>
  );
}

/**
 * The receipt's credit: where the prices and the quotes come from, and that nothing was sold. Where the line is too
 * narrow for all of it (phones), it breaks after a "·", never inside a part.
 */
export function ReceiptFoot() {
  return (
    <p className="border-t border-hairline pt-3 text-footnote text-fg-3" data-testid="receipt-foot">
      <span className="whitespace-nowrap" data-part>
        Prices:{" "}
        <a
          href={COINGECKO_API_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="text-fg-2 underline underline-offset-2 hover:text-fg-1"
        >
          CoinGecko API
        </a>{" "}
        ·
      </span>{" "}
      <span className="whitespace-nowrap" data-part>
        Sell quotes: Jupiter ·
      </span>{" "}
      <span className="whitespace-nowrap" data-part>
        Nothing was sold
      </span>
    </p>
  );
}

/** The polite line a screen reader hears once the size has stopped changing for half a second. */
function useSettledWords(words: string): string {
  const [said, setSaid] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setSaid(words), 500);
    return () => clearTimeout(id);
  }, [words]);
  return said;
}

export function Receipt({ sale, ctx, card }: { sale: ReceiptSale; ctx: ReceiptContext; card: string }) {
  const said = useSettledWords(receiptAnnouncement(sale));
  return (
    <section
      aria-label="Receipt for this sale"
      className={`lt-receipt flex flex-col rounded-t-card px-5 pb-7 pt-5 ${card}`}
      data-testid="receipt"
      data-outcome={sale.outcome}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-body font-semibold text-fg-1">Receipt</h2>
        <span className="whitespace-nowrap text-footnote text-fg-3">A quote, not a trade</span>
      </div>
      <p className="pb-3 pt-1 text-footnote text-fg-2" data-testid="receipt-lead">
        {receiptLead(sale)}
      </p>
      <ReceiptRows sale={sale} ctx={ctx} />
      <ReceiptFoot />
      <p className="sr-only" aria-live="polite" data-testid="receipt-live">
        {said}
      </p>
    </section>
  );
}
