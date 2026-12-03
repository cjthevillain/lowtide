/**
 * The holdings: phone rows (logo, name, amount; what it sells for now, a small % real meter and the status pill), the
 * desktop table (sortable, % real lowest first) and the compact list beside the desktop token panel. Rows left out of
 * the totals are listed apart with the reason, never as 0. Rows whose quote is still on its way (a partial report) sit
 * in the list with a placeholder for the value and their pill (Checking), and fill in on the next poll.
 */
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { DUST_LINE_USD, EXIT_DOOR_LABEL, NOT_AVAILABLE, type Holding, type WalletReport } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { formatTokenAmount, formatTokenAmountShort, formatUsd, formatUsdWhole, pctRealWhole } from "@/lib/format";
import { TONE_FILL, TONE_TEXT, isQuotePending, listRows, notInTotalsWords, outRows, sortRows, toneOf, type SortKey } from "../data/report";
import { Skeleton, StatusPill, TokenLogo } from "../ui/primitives";

const tokenLink = (address: string, mint: string) => ({ to: "/w/$address/t/$mint" as const, params: { address, mint } });

/** What the row sells for now, or "Not available" (never 0 for an unknown). */
function sellNowText(h: Holding): string {
  return h.sellNowUsd.value === null ? NOT_AVAILABLE : formatUsd(h.sellNowUsd.value);
}

function pctText(h: Holding): string {
  const p = h.pctReal;
  if (p.value === null) return NOT_AVAILABLE;
  return p.priceLag ? "≈100%" : `${pctRealWhole(p.value)}%`;
}

export function exitDoorText(h: Holding): string {
  const d = h.exitDoor;
  if (d.kind === "part_of_bag" && d.measured) return `Up to about ${formatUsdWhole(d.measured.usd)}`;
  return EXIT_DOOR_LABEL[d.kind];
}

/** The 32 x 4 meter: how much of the screen price a full sale keeps. */
function Meter({ h }: { h: Holding }) {
  const v = h.pctReal.value;
  return (
    <span aria-hidden className="relative block h-1 w-8 shrink-0 overflow-hidden rounded-pill bg-surface-3">
      {v !== null && v > 0 ? (
        <span className={`absolute inset-y-0 left-0 rounded-pill ${TONE_FILL[toneOf(h.status)]}`} style={{ width: `${Math.max(8, v)}%` }} />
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
        className="-mx-4 flex min-h-row items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2 focus-visible:bg-surface-2"
        data-testid="holding-row"
        data-status={pending ? "pending" : h.status}
      >
        <TokenLogo token={h.token} size={40} className={dim ? "opacity-60" : ""} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={`truncate text-body font-medium ${dim ? "text-fg-2" : "text-fg-1"}`}>{h.token.name}</span>
          <span className="truncate text-callout text-fg-2">
            {formatTokenAmountShort(h.amount.raw, h.amount.decimals)} {h.token.symbol}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          {pending ? (
            <>
              <Skeleton className="h-5 w-20 rounded-tile" />
              <span className="sr-only">Getting a sell quote</span>
              <StatusPill status={h.status} />
            </>
          ) : (
            <>
              <span className={`text-body font-medium ${h.sellNowUsd.value === null ? "text-fg-2" : dim ? "text-fg-2" : "text-fg-1"}`}>{sellNowText(h)}</span>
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
                  <span className="truncate text-body font-medium text-fg-1">{h.token.name}</span>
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
          {unpriced === 1 ? "1 more token account has" : `${unpriced} more token accounts have`} no price we can read, so{" "}
          {unpriced === 1 ? "it is" : "they are"} not counted.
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
          <span className="text-body font-medium text-fg-1">
            {rows.length} tokens worth under {formatUsd(DUST_LINE_USD)} each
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
                <span className="min-w-0 flex-1 truncate font-medium text-fg-1">{h.token.name}</span>
                <span className="shrink-0 text-fg-2">{h.onScreenUsd.value === null ? NOT_AVAILABLE : formatUsd(h.onScreenUsd.value)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- desktop table

const COLS: { key: SortKey | null; label: string; width: number | null; align: "left" | "right" }[] = [
  { key: null, label: "Token", width: null, align: "left" },
  { key: null, label: "Amount", width: 190, align: "right" },
  { key: "onScreen", label: "On screen", width: 140, align: "right" },
  { key: "sellNow", label: "If sold now", width: 140, align: "right" },
  { key: "pctReal", label: "% real", width: 110, align: "right" },
  { key: null, label: "Exit door", width: 120, align: "right" },
  { key: null, label: "Status", width: 140, align: "right" },
];

export function HoldingsTable({ report, meta }: { report: WalletReport; meta: string }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "pctReal", dir: "asc" });
  const rows = sortRows(listRows(report), sort.key, sort.dir);
  const toggle = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: key === "pctReal" ? "asc" : "desc" }));
  return (
    <section aria-labelledby="holdings-h" className="rounded-card bg-surface-1 px-6 pb-2 pt-2" data-testid="holdings-table">
      <div className="flex min-h-control items-center justify-between gap-6">
        <h2 id="holdings-h" className="text-headline text-fg-1">
          Holdings
        </h2>
        <p className="text-right text-footnote text-fg-3">{meta}</p>
      </div>
      {/* The fixed columns take 840 px and the Token column the rest: 88 px at 1280 px. Narrower (1024 to 1279 px), the
          table keeps that width and scrolls inside its card, instead of the page scrolling and the Token column
          vanishing. The padding keeps the focus ring of the first column visible. */}
      <div className="-mx-2 overflow-x-auto px-2" data-testid="holdings-table-scroll">
        <table className="w-full min-w-[928px] table-fixed border-collapse text-callout">
          <caption className="sr-only">
            Holdings, sorted by {COLS.find((c) => c.key === sort.key)?.label}, {sort.dir === "asc" ? "lowest first" : "highest first"}
          </caption>
          <colgroup>
            {COLS.map((c) => (
              <col key={c.label} style={c.width ? { width: c.width } : undefined} />
            ))}
          </colgroup>
          <thead>
            <tr className="h-10 border-b border-hairline">
              {COLS.map((c) => {
                const active = c.key !== null && sort.key === c.key;
                return (
                  <th
                    key={c.label}
                    scope="col"
                    aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
                    className={`text-footnote font-medium ${c.align === "right" ? "text-right" : "text-left"} ${active ? "text-fg-1" : "text-fg-2"}`}
                  >
                    {c.key ? (
                      <button
                        type="button"
                        onClick={() => toggle(c.key!)}
                        className={`-mx-2 inline-flex min-h-chip items-center gap-1 rounded-tile px-2 hover:text-fg-1 ${active ? "font-semibold" : ""}`}
                      >
                        {c.label}
                        <Icon name={active ? (sort.dir === "asc" ? "up" : "down") : "up"} size={14} strokeWidth={2} className={active ? "" : "opacity-0"} />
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
              const tone = TONE_TEXT[toneOf(h.status)];
              return (
                <tr
                  key={h.token.mint}
                  className="relative h-13 border-b border-hairline last:border-b-0 hover:bg-surface-2"
                  data-testid="holding-row"
                  data-status={pending ? "pending" : h.status}
                >
                  <td className="py-2 pr-4">
                    <Link
                      {...tokenLink(report.address, h.token.mint)}
                      className="flex min-w-0 items-center gap-2 font-medium text-fg-1 after:absolute after:inset-0 after:content-['']"
                    >
                      <TokenLogo token={h.token} size={28} />
                      <span className="truncate">{h.token.name}</span>
                    </Link>
                  </td>
                  <td className="truncate text-right text-fg-2">
                    {formatTokenAmount(h.amount.raw, h.amount.decimals)} {h.token.symbol}
                  </td>
                  <td className="text-right text-fg-2">{h.onScreenUsd.value === null ? NOT_AVAILABLE : formatUsd(h.onScreenUsd.value)}</td>
                  {pending ? (
                    <>
                      <td colSpan={3} className="text-right">
                        <span className="sr-only">Getting a sell quote</span>
                        <Skeleton className="ml-auto h-5 w-64 rounded-tile" />
                      </td>
                      <td className="text-right">
                        <StatusPill status={h.status} />
                      </td>
                    </>
                  ) : (
                    <>
                      <td className={`text-right font-medium ${h.sellNowUsd.value === null ? "text-fg-2" : "text-fg-1"}`}>{sellNowText(h)}</td>
                      <td className={`text-right ${h.pctReal.value === null ? "text-fg-2" : tone}`}>{pctText(h)}</td>
                      <td className="truncate text-right text-fg-2">
                        {h.exitDoor.kind === "part_of_bag" && h.exitDoor.measured ? formatUsdWhole(h.exitDoor.measured.usd) : EXIT_DOOR_LABEL[h.exitDoor.kind]}
                      </td>
                      <td className="text-right">
                        <StatusPill status={h.status} />
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- compact list beside the token panel

export function CompactHoldings({ report, selected }: { report: WalletReport; selected: string }) {
  const rows = listRows(report);
  return (
    <section aria-labelledby="holdings-compact" className="flex flex-col rounded-card bg-surface-1 px-3 pb-3 pt-2" data-testid="holdings-compact">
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
                <span className="min-w-0 flex-1 truncate font-medium text-fg-1">{h.token.name}</span>
                {isQuotePending(h) ? (
                  <>
                    <Skeleton className="h-5 w-20 rounded-tile" />
                    <span className="sr-only">Getting a sell quote</span>
                    <span className="flex w-28 shrink-0 justify-end">
                      <StatusPill status={h.status} />
                    </span>
                  </>
                ) : (
                  <>
                    <span className={`font-medium ${h.sellNowUsd.value === null ? "text-fg-2" : "text-fg-1"}`}>{sellNowText(h)}</span>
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
