/**
 * The holdings: phone rows (logo, name, amount; what it sells for now, a small % real meter and the status pill), the
 * desktop table (sortable, % real lowest first, "92% · Price slips" in one pill) and the compact list beside the token
 * panel from 1280 px. Rows left out of the totals are listed apart with the reason, never as 0. Rows whose quote is
 * still on its way (a partial report) sit in the list with a placeholder for the value and their pill (Checking), and
 * fill in on the next poll.
 */
import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { DUST_LINE_USD, NOT_AVAILABLE, STATUS_LABEL, type Holding, type WalletReport } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { formatPctChange, formatTokenAmount, formatTokenAmountShort, formatUsd } from "@/lib/format";
import { countPills, pctRealText, type CountPill } from "../data/insights";
import { CLEAN_SALE, cleanSaleWords } from "../data/clean-sale";
import { isQuotePending, listRows, notInTotalsWords, outRows, sortRows, toneOf, type SortKey } from "../data/report";
import { setTableSort, useTableSort, type TableSort } from "../data/session";
import { useIsDesktop, useIsWide } from "../ui/motion";
import { Pill, StatusPill, TokenLogo, type PillSize } from "../ui/primitives";
import { Wash } from "../ui/Vessel";
import { TransferTax } from "./TransferTax";

const tokenLink = (address: string, mint: string) => ({
  to: "/w/$address/t/$mint" as const,
  params: { address, mint },
});

/** What the row sells for now, or "Not available" (never 0 for an unknown). */
function sellNowText(h: Holding): string {
  return h.sellNowUsd.value === null ? NOT_AVAILABLE : formatUsd(h.sellNowUsd.value);
}

// ---------------------------------------------------------------- phone rows

/**
 * A list row's corners: the first and last rows of a card take its 20 px corners, so a pressed or hovered row's fill
 * and its focus ring (drawn inside the row) follow the card's edge.
 */
const rowCorners = (i: number, n: number) =>
  `${i === 0 ? "rounded-t-card" : ""} ${i === n - 1 ? "rounded-b-card" : ""}`;

export function HoldingRow({ h, address, i, n }: { h: Holding; address: string; i: number; n: number }) {
  const pending = isQuotePending(h);
  const dim = h.status === "dead";
  return (
    <li className={i === 0 ? "" : "border-t border-hairline"}>
      <Link
        {...tokenLink(address, h.token.mint)}
        className={`lt-press -mx-4 flex min-h-row items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-offset-[-2px] ${rowCorners(i, n)}`}
        data-testid="holding-row"
        data-status={pending ? "pending" : h.status}
        data-mints={h.token.mint}
      >
        <TokenLogo token={h.token} size={40} className={dim ? "opacity-60" : ""} />
        {/* Names and amounts are never cut: a long name wraps, and on phones a token fee note has its own line. */}
        <span className="flex min-w-0 flex-1 flex-col">
          <span
            className={`break-words text-pretty text-body font-regular ${dim ? "text-fg-2" : "text-fg-1"}`}
            data-testid="row-name"
          >
            {h.token.name}
          </span>
          <span className="break-words text-callout text-fg-2" data-testid="row-amount">
            <span className="whitespace-nowrap">
              {formatTokenAmountShort(h.amount.raw, h.amount.decimals)} {h.token.symbol}
            </span>
            <TransferTax h={h} phone />
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          {pending ? (
            <>
              <Wash className="h-5 w-20" />
              <span className="sr-only">Getting a sell quote</span>
              <StatusPill status={h.status} />
            </>
          ) : (
            <>
              <span
                className={`text-body font-regular ${h.sellNowUsd.value === null ? "text-fg-2" : dim ? "text-fg-2" : "text-fg-1"}`}
              >
                {sellNowText(h)}
              </span>
              {/* The pill carries the % and the status (no meter beside it). Under 375 px its dot goes: the colour still
                  says the status, and the name and amount keep the room. */}
              <PctStatusPill h={h} dotClassName="max-[374px]:hidden" />
            </>
          )}
        </span>
      </Link>
    </li>
  );
}

/** Phone list: the rows in the totals and those still checking, in the table's order (sortWords); the first `limit`. */
export function HoldingsList({ report, limit }: { report: WalletReport; limit?: number }) {
  const sort = useTableSort();
  const rows = sortRows(listRows(report), sort.key, sort.dir);
  const shown = limit ? rows.slice(0, limit) : rows;
  if (!shown.length) return null;
  return (
    <ul className="rounded-card bg-surface-1 px-4" data-testid="holdings-list">
      {shown.map((h, i) => (
        <HoldingRow key={h.token.mint} h={h} address={report.address} i={i} n={shown.length} />
      ))}
    </ul>
  );
}

/** Rows that are not in the totals, each with its reason. Shown under the list on phones and under the table. */
export function OutOfTotals({ report }: { report: WalletReport }) {
  const desktop = useIsDesktop();
  const all = outRows(report);
  // Dust (worth under the dust line, not quoted) can run to dozens of rows on a busy wallet: grouped under one line.
  const dust = all.filter(isDust);
  const grouped = dust.length >= DUST_GROUP_MIN;
  const rows = grouped ? all.filter((h) => !isDust(h)) : all;
  const unpriced = report.unpricedAccounts.value;
  if (!all.length && !unpriced) return null;
  return (
    <section aria-labelledby="not-in-total" className="flex flex-col gap-2" data-testid="out-of-totals">
      <div className="flex min-h-chip items-center px-4 lg:px-0">
        <h2 id="not-in-total" className="text-headline text-fg-1">
          Not in the total
        </h2>
      </div>
      {rows.length ? (
        // From 1024 px the rows take the table's lanes: 24 px in, 32 px logos and 15 px names, so logos, names and
        // pills line up with the Holdings table above. On phones the reason takes the row's width (it says the status).
        <ul className="rounded-card bg-surface-1 px-4 lg:px-6">
          {rows.map((h, i) => (
            <li key={h.token.mint} className={i ? "border-t border-hairline" : ""}>
              <Link
                {...tokenLink(report.address, h.token.mint)}
                className={`lt-press -mx-4 flex min-h-row items-center gap-3 px-4 py-3 hover:bg-surface-2 focus-visible:outline-offset-[-2px] lg:-mx-6 lg:px-6 ${rowCorners(i, rows.length)}`}
                data-testid="out-row"
              >
                <TokenLogo token={h.token} size={desktop ? 32 : 40} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-body font-regular text-fg-1 lg:text-callout">{h.token.name}</span>
                  <span className="text-pretty text-callout text-fg-2">{notInTotalsWords(h)}</span>
                </span>
                <StatusPill status={h.status} className="max-sm:hidden" />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {grouped ? <DustGroup rows={dust} address={report.address} /> : null}
      {unpriced ? (
        <p className="px-4 text-footnote text-fg-2 lg:px-0">
          {unpriced === 1 ? "1 more token account has" : `${unpriced} more token accounts have`} no price we can read,
          so {unpriced === 1 ? "it is" : "they are"} not counted.
        </p>
      ) : null}
    </section>
  );
}

const DUST_GROUP_MIN = 3;
const isDust = (h: Holding) => h.quote.kind === "not_quoted" && h.quote.reason === "dust";

/** "34 tokens worth under $0.01 each", with Show to list them (each still opens its token page). */
function DustGroup({ rows, address }: { rows: Holding[]; address: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-card bg-surface-1 px-4" data-testid="dust-group">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="dust-list"
        className="-mx-4 flex min-h-row w-[calc(100%+2rem)] items-center gap-3 rounded-card px-4 py-3 text-left hover:bg-surface-2"
      >
        <span className="flex shrink-0 -space-x-3" aria-hidden>
          {rows.slice(0, 3).map((h) => (
            <TokenLogo key={h.token.mint} token={h.token} size={28} className="ring-2 ring-surface-1" />
          ))}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-body font-regular text-fg-1">
            {rows.length}&nbsp;tokens worth under {formatUsd(DUST_LINE_USD)} each
          </span>
          <span className="text-callout text-fg-2">Too small to ask for a quote, so they are not in the total.</span>
        </span>
        <span className="shrink-0 text-callout font-semibold text-accent">{open ? "Hide" : "Show"}</span>
      </button>
      {open ? (
        <ul id="dust-list" className="border-t border-hairline pb-2">
          {rows.map((h) => (
            <li key={h.token.mint}>
              <Link
                {...tokenLink(address, h.token.mint)}
                className="-mx-2 flex min-h-12 items-center gap-3 rounded-tile px-2 text-callout hover:bg-surface-2"
                data-testid="dust-row"
              >
                <TokenLogo token={h.token} size={28} />
                <span className="min-w-0 flex-1 truncate font-regular text-fg-1">{h.token.name}</span>
                <span className="shrink-0 text-fg-2">
                  {h.onScreenUsd.value === null ? NOT_AVAILABLE : formatUsd(h.onScreenUsd.value)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- desktop table

type Col = { key: SortKey | null; label: string; width: number | null; align: "left" | "right" };

const SORT_LABEL: Record<SortKey, string> = { onScreen: "On screen", sellNow: "If sold now", pctReal: "% real" };
/** "% real, lowest first": the order the table and the phone list share, in the same words at every size. */
export const sortWords = (s: TableSort) =>
  `${SORT_LABEL[s.key]}, ${s.dir === "asc" ? "lowest first" : "highest first"}`;

/**
 * The columns: the Token column takes the rest (at least 220 px at 1024, 264 there in fact; 260 or more from 1280
 * px). The Clean sale column shows from 1280 px; below that it is on the token page only. % real and the status share one pill.
 */
function columns(wide: boolean): Col[] {
  const w = wide ? 128 : 116;
  return [
    { key: null, label: "Token", width: null, align: "left" },
    { key: "onScreen", label: SORT_LABEL.onScreen, width: w, align: "right" },
    { key: "sellNow", label: SORT_LABEL.sellNow, width: w, align: "right" },
    ...(wide ? [{ key: null, label: CLEAN_SALE, width: 128, align: "right" } as Col] : []),
    { key: "pctReal", label: SORT_LABEL.pctReal, width: wide ? 202 : 188, align: "right" },
  ];
}

/**
 * One pill for % real and the status ("92% · Price slips"), so a % is never shown in colour only. A row with no % (still
 * checking, not checked, not available) shows the status alone.
 */
export function PctStatusPill({
  h,
  size = "md",
  className,
  dotClassName,
}: {
  h: Holding;
  size?: PillSize;
  className?: string;
  dotClassName?: string;
}) {
  const label = STATUS_LABEL[h.status];
  const pct = pctRealText(h);
  return (
    <Pill tone={toneOf(h.status)} size={size} className={className} dotClassName={dotClassName} data-testid="pct-pill">
      {pct === null ? label : `${pct} · ${label}`}
    </Pill>
  );
}

const COUNT_PILL: Record<CountPill["status"], string> = {
  sells_in_full: "bg-up-tint text-up",
  price_slips: "bg-warn-tint text-warn",
  no_buyers: "bg-down-tint text-down",
  dead: "bg-surface-3 text-fg-2",
  lookalike: "bg-down-tint text-down",
};

/** "3 sell in full", "2 price slips", "1 dead": counts of the rows by status, only those above 0. */
export function CountPills({ report, className = "" }: { report: WalletReport; className?: string }) {
  const pills = countPills(report);
  if (!pills.length) return null;
  return (
    <ul
      className={`flex flex-wrap items-center gap-1.5 ${className}`}
      aria-label="Tokens by status"
      data-testid="count-pills"
    >
      {pills.map((p) => (
        <li
          key={p.status}
          className={`inline-flex h-[26px] items-center gap-1.5 whitespace-nowrap rounded-pill px-2.5 text-footnote font-regular ${COUNT_PILL[p.status]}`}
          data-status={p.status}
        >
          <span aria-hidden className={`size-1.5 rounded-pill ${p.status === "dead" ? "bg-fg-3" : "bg-current"}`} />
          {p.text}
        </li>
      ))}
    </ul>
  );
}

/** The On screen cell: the value, and its 24h change under it ("−35.6% in 24h"; nothing when CoinGecko sent none). */
function OnScreenCell({ h }: { h: Holding }) {
  const change = h.change24hPct.value;
  return (
    <span className="flex flex-col items-end gap-0.5">
      <span className="text-callout text-fg-2">
        {h.onScreenUsd.value === null ? NOT_AVAILABLE : formatUsd(h.onScreenUsd.value)}
      </span>
      {change !== null ? (
        <span className="text-footnote text-fg-3" data-testid="change-24h">
          {formatPctChange(change)} in 24h
        </span>
      ) : null}
    </span>
  );
}

export function HoldingsTable({ report, meta }: { report: WalletReport; meta: ReactNode }) {
  const wide = useIsWide();
  const sort = useTableSort();
  const rows = sortRows(listRows(report), sort.key, sort.dir);
  const cols = columns(wide);
  const toggle = (key: SortKey) =>
    setTableSort(
      sort.key === key
        ? { key, dir: sort.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "pctReal" ? "asc" : "desc" },
    );
  return (
    <section
      aria-labelledby="holdings-h"
      className="rounded-card bg-surface-1 px-6 pb-2 pt-2"
      data-testid="holdings-table"
    >
      {/* From 1280 px the quote time sits at the end of the title's line; below that, on its own line under it, so a
          long time never pushes the count pills onto a second line. */}
      <div className="flex min-h-control flex-col justify-center gap-1 pb-2 pt-4 xl:flex-row xl:items-center xl:justify-between xl:gap-6 xl:py-0">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <h2 id="holdings-h" className="text-headline text-fg-1">
            Holdings
          </h2>
          <CountPills report={report} />
        </div>
        {meta ? <p className="text-footnote text-fg-3 xl:shrink-0 xl:text-right">{meta}</p> : null}
      </div>
      {/* Fits its card at every desktop width (no inside scroll): at 1024 px the fixed columns take 408 of 672 px. It
          reaches 12 px into the card's padding on each side, and the first and last cells take those 12 px back, so the
          text stays in line with the title while a hovered or lit row's fill and its accent line keep clear of the
          logo and the pill. The cells draw the rules and the fill (lt-trow), so a row's fill has rounded ends. */}
      <table className="-mx-3 w-[calc(100%+24px)] table-fixed border-separate border-spacing-0 text-callout [&_tr>*:first-child]:pl-3 [&_tr>*:last-child]:pr-3">
        <caption className="sr-only">Holdings, sorted by {sortWords(sort)}</caption>
        <colgroup>
          {cols.map((c) => (
            <col key={c.label} style={c.width ? { width: c.width } : undefined} />
          ))}
        </colgroup>
        <thead>
          <tr className="h-10 [&>th]:border-b [&>th]:border-hairline">
            {cols.map((c) => {
              const active = c.key !== null && sort.key === c.key;
              return (
                <th
                  key={c.label}
                  scope="col"
                  aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                  className={`text-footnote font-regular ${c.align === "right" ? "text-right" : "text-left"} ${active ? "text-fg-1" : "text-fg-2"}`}
                >
                  {c.key ? (
                    // On a right-aligned column the arrow goes before the label, so the label ends on the values' edge
                    // whether or not its arrow shows.
                    <button
                      type="button"
                      onClick={() => toggle(c.key!)}
                      className={`-mx-2 inline-flex min-h-chip items-center gap-1 rounded-tile px-2 hover:text-fg-1 ${c.align === "right" ? "flex-row-reverse" : ""} ${active ? "font-semibold" : ""}`}
                    >
                      {c.label}
                      <Icon
                        name={active ? (sort.dir === "asc" ? "up" : "down") : "up"}
                        size={14}
                        strokeWidth={2}
                        className={active ? "" : "opacity-0"}
                      />
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((h) => {
            const pending = isQuotePending(h);
            return (
              <tr
                key={h.token.mint}
                className="lt-trow relative h-16"
                data-testid="holding-row"
                data-status={pending ? "pending" : h.status}
                data-mints={h.token.mint}
              >
                <td className="py-2 pr-4">
                  <span className="flex min-w-0 items-center gap-3">
                    <TokenLogo token={h.token} size={32} />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <Link
                        {...tokenLink(report.address, h.token.mint)}
                        className="truncate font-regular text-fg-1 after:absolute after:inset-0 after:content-['']"
                        data-testid="token-name"
                      >
                        {h.token.name}
                      </Link>
                      <span className="truncate text-footnote text-fg-3">
                        {formatTokenAmount(h.amount.raw, h.amount.decimals)} {h.token.symbol}
                        <TransferTax h={h} />
                      </span>
                    </span>
                  </span>
                </td>
                <td className="text-right">
                  <OnScreenCell h={h} />
                </td>
                {pending ? (
                  <>
                    <td className="text-right">
                      <span className="sr-only">Getting a sell quote</span>
                      <Wash className="ml-auto h-5 w-20" />
                    </td>
                    {wide ? (
                      <td className="text-right">
                        <Wash className="ml-auto h-5 w-20" />
                      </td>
                    ) : null}
                  </>
                ) : (
                  <>
                    <td
                      className={`text-right font-semibold ${h.sellNowUsd.value === null ? "text-fg-2" : "text-fg-1"}`}
                    >
                      {sellNowText(h)}
                    </td>
                    {wide ? <td className="truncate pl-2 text-right text-fg-2">{cleanSaleWords(h.exitDoor)}</td> : null}
                  </>
                )}
                <td className="text-right">
                  <PctStatusPill h={h} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

// ---------------------------------------------------------------- compact list beside the token panel

export function CompactHoldings({ report, selected }: { report: WalletReport; selected: string }) {
  const rows = listRows(report);
  return (
    <section
      aria-labelledby="holdings-compact"
      className="flex flex-col rounded-card bg-surface-1 px-3 pb-3 pt-2"
      data-testid="holdings-compact"
    >
      <div className="flex min-h-control items-center justify-between gap-4 px-3">
        <h2 id="holdings-compact" className="text-headline text-fg-1">
          Holdings
        </h2>
        <p className="text-footnote text-fg-2">
          {rows.length} {rows.length === 1 ? "token" : "tokens"} · if sold now
        </p>
      </div>
      <ul className="flex flex-col">
        {rows.map((h) => {
          const on = h.token.mint === selected;
          return (
            <li key={h.token.mint}>
              <Link
                {...tokenLink(report.address, h.token.mint)}
                aria-current={on ? "page" : undefined}
                className={`flex min-h-14 items-center gap-2 rounded-tile px-3 text-callout transition-colors ${on ? "bg-surface-2" : "hover:bg-surface-2"}`}
              >
                <TokenLogo token={h.token} size={28} />
                <span className="min-w-0 flex-1 truncate font-regular text-fg-1">{h.token.name}</span>
                {isQuotePending(h) ? (
                  <>
                    <Wash className="h-5 w-20" />
                    <span className="sr-only">Getting a sell quote</span>
                    <span className="flex w-28 shrink-0 justify-end">
                      <StatusPill status={h.status} />
                    </span>
                  </>
                ) : (
                  <>
                    <span className={`font-regular ${h.sellNowUsd.value === null ? "text-fg-2" : "text-fg-1"}`}>
                      {sellNowText(h)}
                    </span>
                    <span className="flex w-28 shrink-0 justify-end">
                      <StatusPill status={h.status} />
                    </span>
                  </>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
