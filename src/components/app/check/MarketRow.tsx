/**
 * The rows of Check's starting lists: a market row (logo, symbol and flags, its pool, its 24h volume or the status
 * from a check in this tab), the loading rows and the empty list. A tap checks the token at START_USD.
 */
import { useState, type ReactNode } from "react";
import { NOT_AVAILABLE, type MarketListRow } from "@/contracts/client";
import { formatHours, formatUsdCompact, formatUsdWhole } from "@/lib/format";
import { Skeleton, StatusPill } from "../ui/primitives";
import type { NoRouteStatus } from "./recent";

/** A tap on a list row checks the token at this amount. */
export const START_USD = 100;

export const ROW =
  "lt-press relative flex h-[60px] w-full items-center gap-3 rounded-tile px-3 text-left transition-colors hover:bg-surface-2 focus-visible:bg-surface-2";

/** The base token's logo, or the first letter of its symbol (a leading "$" skipped) on surface 3. */
function ListAvatar({ row }: { row: MarketListRow }) {
  const [failed, setFailed] = useState(false);
  if (row.token.logoUrl && !failed) {
    return (
      <img
        src={row.token.logoUrl}
        alt=""
        width={28}
        height={28}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="size-7 shrink-0 rounded-pill bg-surface-3 object-cover"
      />
    );
  }
  const letter = row.token.symbol.replace(/^\$+/, "").trim().charAt(0).toUpperCase() || "?";
  return (
    <span
      aria-hidden
      className="flex size-7 shrink-0 items-center justify-center rounded-pill bg-surface-3 text-[12px] font-semibold leading-4 text-fg-2"
    >
      {letter}
    </span>
  );
}

/** "Pool $40.4K · 26 days old", "Pool under $0.01". */
function poolLine(row: MarketListRow, now: number): string {
  const size =
    row.pool.reserveUsd.value === null
      ? `size ${NOT_AVAILABLE.toLowerCase()}`
      : formatUsdCompact(row.pool.reserveUsd.value).replace(/^Under/, "under");
  const hours = row.pool.createdAt ? (now - Date.parse(row.pool.createdAt)) / 3_600_000 : null;
  return `Pool ${size}${hours !== null && hours >= 0 ? ` · ${formatHours(hours)} old` : ""}`;
}

/** A small warn pill after the symbol: "Lookalike", "Token fee 2.5%". */
function Flag({ children, id }: { children: ReactNode; id: string }) {
  return (
    <span
      className="inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-pill bg-warn-tint px-2 text-[12px] font-regular leading-4 text-warn"
      data-testid={id}
    >
      {children}
    </span>
  );
}

/** "2.5" for 250 basis points (at most two decimals, no trailing zeros). */
const feePct = (bps: number) => String(Number((bps / 100).toFixed(2)));

export function MarketRow({
  row,
  at,
  status,
  onCheck,
}: {
  row: MarketListRow;
  at: string;
  status: NoRouteStatus | null;
  onCheck: (mint: string, usd: number) => void;
}) {
  const vol = row.volume24hUsd.value;
  const fee = row.transferFeeBps !== null && row.transferFeeBps > 0 ? row.transferFeeBps : null;
  return (
    <button type="button" onClick={() => onCheck(row.token.mint, START_USD)} className={ROW} data-testid="market-row">
      <ListAvatar row={row} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-callout font-regular text-fg-1">{row.token.symbol}</span>
          {row.lookalike ? <Flag id="lookalike-flag">Lookalike</Flag> : null}
          {fee !== null ? <Flag id="transfer-fee-flag">Token fee {feePct(fee)}%</Flag> : null}
        </span>
        <span className="truncate text-footnote text-fg-3">{poolLine(row, Date.parse(at))}</span>
      </span>
      {status ? (
        <>
          <StatusPill status={status} size="md" className="shrink-0" />
          <span className="sr-only">
            , from your check. Check {row.token.symbol} at {formatUsdWhole(START_USD)}
          </span>
        </>
      ) : (
        <span
          className={`shrink-0 text-right ${vol === null ? "text-footnote text-fg-2" : "text-callout font-semibold text-fg-1"}`}
        >
          {vol === null ? NOT_AVAILABLE : formatUsdCompact(vol)}
          <span className="sr-only">
            {" "}
            traded in 24 hours. Check {row.token.symbol} at {formatUsdWhole(START_USD)}
          </span>
        </span>
      )}
    </button>
  );
}

export function SkeletonRows() {
  return (
    <ul aria-hidden aria-busy="true" className="flex flex-col" data-testid="market-loading">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <li key={i} className="flex h-[60px] items-center gap-3 px-3">
          <Skeleton className="size-7 shrink-0 rounded-pill" />
          <span className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-3 w-32" />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Unavailable() {
  return (
    <p className="flex min-h-[120px] items-center px-3 text-callout text-fg-2" data-testid="market-unavailable">
      Not available right now
    </p>
  );
}
