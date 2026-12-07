/**
 * The holdings: phone rows (logo, name, amount; what it sells for now, a small % real meter and the status pill), the
 * desktop table (sortable, % real lowest first, "92% · Price slips" in one pill) and the compact list beside the token
 * panel from 1280 px. Rows left out of the totals are listed apart with the reason, never as 0. Rows whose quote is
 * still on its way (a partial report) sit in the list with a placeholder for the value and their pill (Checking), and
 * fill in on the next poll.
 */
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  DUST_LINE_USD,
  EXIT_DOOR_LABEL,
  NOT_AVAILABLE,
  STATUS_LABEL,
  type Holding,
  type WalletReport,
} from "@/contracts/client";
import { Icon } from "@/components/Icon";
import {
  formatPctChange,
  formatTokenAmount,
  formatTokenAmountShort,
  formatUsd,
  formatUsdWhole,
  pctRealWhole,
} from "@/lib/format";
import { countPills, type CountPill } from "../data/insights";
import {
  TONE_FILL,
  isQuotePending,
  listRows,
  notInTotalsWords,
  outRows,
  sortRows,
  toneOf,
  type SortKey,
} from "../data/report";
import { setTableSort, useTableSort } from "../data/session";
import { useIsWide } from "../ui/motion";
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

export function pctText(h: Holding): string {
  const p = h.pctReal;
  if (p.value === null) return NOT_AVAILABLE;
  return p.priceLag ? "≈100%" : `${pctRealWhole(p.value)}%`;
}

/** The exit door in the table: a measured part of the bag is its amount (whole dollars), else "Whole bag", "Part of bag" or "None". */
export function exitDoorText(h: Holding): string {
  const d = h.exitDoor;
  if (d.kind === "part_of_bag" && d.measured) return formatUsdWhole(d.measured.usd);
  return EXIT_DOOR_LABEL[d.kind];
}

/** The 32 x 4 meter: how much of the screen price a full sale keeps. */
function Meter({ h }: { h: Holding }) {
  const v = h.pctReal.value;
  return (
    <span aria-hidden className="relative block h-1 w-8 shrink-0 overflow-hidden rounded-pill bg-surface-3">
      {v !== null && v > 0 ? (
        <span
          className={`absolute inset-y-0 left-0 rounded-pill ${TONE_FILL[toneOf(h.status)]}`}
          style={{ width: `${Math.max(8, v)}%` }}
        />
      ) : null}
    </span>
  );
}

// ---------------------------------------------------------------- phone rows

export function HoldingRow({ h, address, first }: { h: Holding; address: string; first: boolean }) {
  const pending = isQuotePending(h);
  const dim = h.status === "dead";
  return (
    <li className={first ? "" : "border-t border-hairline"}>
      <Link
        {...tokenLink(address, h.token.mint)}
        className="lt-press -mx-4 flex min-h-row items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2 focus-visible:bg-surface-2"
        data-testid="holding-row"
        data-status={pending ? "pending" : h.status}
        data-mints={h.token.mint}
      >
        <TokenLogo token={h.token} size={40} className={dim ? "opacity-60" : ""} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={`truncate text-body font-regular ${dim ? "text-fg-2" : "text-fg-1"}`}>{h.token.name}</span>
          <span className="flex min-w-0 text-callout text-fg-2">
            <span className="truncate">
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
              <span className="flex items-center gap-2">
                <Meter h={h} />
                <StatusPill status={h.status} />
              </span>
            </>
          )}
        </span>
      </Link>
    </li>
  );
}

/** Phone list: the rows in the totals (engine order, biggest gap first), then rows still checking; the first `limit`. */
export function HoldingsList({ report, limit }: { report: WalletReport; limit?: number }) {
  const rows = listRows(report);
  const shown = limit ? rows.slice(0, limit) : rows;
  if (!shown.length) return null;
  return (
    <ul className="rounded-card bg-surface-1 px-4" data-testid="holdings-list">
      {shown.map((h, i) => (
        <HoldingRow key={h.token.mint} h={h} address={report.address} first={i === 0} />
      ))}
    </ul>
  );
}

/** Rows that are not in the totals, each with its reason. Shown under the list on phones and under the table. */
export function OutOfTotals({ report }: { report: WalletReport }) {
  const all = outRows(report);
  // Dust (worth under the dust line, not quoted) can run to dozens of rows on a busy wallet: grouped under one line.
  const dust = all.filter(isDust);
  const grouped = dust.length >= DUST_GROUP_MIN;
  const rows = grouped ? all.filter((h) => !isDust(h)) : all;
  const unpriced = report.unpricedAccounts.value;
  if (!all.length && !unpriced) return null;
  return (
    <section aria-labelledby="not-in-total" className="flex flex-col gap-2" data-testid="out-of-totals">
      <div className="flex min-h-chip items-center px-2">
        <h2 id="not-in-total" className="text-headline text-fg-1">
          Not in the total
        </h2>
      </div>
      {rows.length ? (
        <ul className="rounded-card bg-surface-1 px-4">
          {rows.map((h, i) => (
            <li key={h.token.mint} className={i ? "border-t border-hairline" : ""}>
              <Link
                {...tokenLink(report.address, h.token.mint)}
                className="-mx-4 flex min-h-row items-center gap-3 px-4 py-3 hover:bg-surface-2"
                data-testid="out-row"
              >
                <TokenLogo token={h.token} size={40} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-body font-regular text-fg-1">{h.token.name}</span>
                  <span className="text-callout text-fg-2">{notInTotalsWords(h)}</span>
                </span>
                <StatusPill status={h.status} />
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {grouped ? <DustGroup rows={dust} address={report.address} /> : null}
      {unpriced ? (
        <p className="px-2 text-footnote text-fg-2">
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

/**
 * The columns: the Token column takes the rest (at least 220 px at 1024, 264 there in fact; 260 or more from 1280
 * px). The Exit door shows from 1280 px; below that it is on the token page only. % real and the status share one pill.
 */
function columns(wide: boolean): Col[] {
  const w = wide ? 128 : 116;
  return [
    { key: null, label: "Token", width: null, align: "left" },
    { key: "onScreen", label: "On screen", width: w, align: "right" },
    { key: "sellNow", label: "If sold now", width: w, align: "right" },
    ...(wide ? [{ key: null, label: "Exit door", width: 128, align: "right" } as Col] : []),
    { key: "pctReal", label: "% real", width: wide ? 190 : 176, align: "right" },
  ];
}

/**
 * One pill for % real and the status ("92% · Price slips"), so a % is never shown in colour only. A row with no % (still
 * checking, not checked, not available) shows the status alone.
 */
export function PctStatusPill({ h, size = "md", className }: { h: Holding; size?: PillSize; className?: string }) {
  const label = STATUS_LABEL[h.status];
  return (
    <Pill tone={toneOf(h.status)} size={size} className={className} data-testid="pct-pill">
      {h.pctReal.value === null ? label : `${pctText(h)} · ${label}`}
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

export function HoldingsTable({ report, meta }: { report: WalletReport; meta: string }) {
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
      <div className="flex min-h-control items-center justify-between gap-6">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <h2 id="holdings-h" className="text-headline text-fg-1">
            Holdings
          </h2>
          <CountPills report={report} />
        </div>
        {meta ? <p className="shrink-0 text-right text-footnote text-fg-3">{meta}</p> : null}
      </div>
      {/* Fits its card at every desktop width (no inside scroll): at 1024 px the fixed columns take 408 of 672 px. */}
      <table className="w-full table-fixed border-collapse text-callout">
        <caption className="sr-only">
          Holdings, sorted by {cols.find((c) => c.key === sort.key)?.label},{" "}
          {sort.dir === "asc" ? "lowest first" : "highest first"}
        </caption>
        <colgroup>
          {cols.map((c) => (
            <col key={c.label} style={c.width ? { width: c.width } : undefined} />
          ))}
        </colgroup>
        <thead>
          <tr className="h-10 border-b border-hairline">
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
                    <button
                      type="button"
                      onClick={() => toggle(c.key!)}
                      className={`-mx-2 inline-flex min-h-chip items-center gap-1 rounded-tile px-2 hover:text-fg-1 ${active ? "font-semibold" : ""}`}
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
                className="lt-press relative h-16 border-b border-hairline last:border-b-0 hover:bg-surface-2"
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
                    {wide ? <td className="truncate pl-2 text-right text-fg-2">{exitDoorText(h)}</td> : null}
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
