/**
 * Check before you buy, before a token is picked: the ask card (the address field), "Recently checked" (the last three
 * results on this device), and three lists to start from: the tokens of the wallet in view, and CoinGecko's trending
 * and newest pools on Solana. The lists cost no quote: a tap runs Check for that token at $100, and only then are
 * quotes asked for.
 *
 * Layouts: from 1280 px three equal cards in a row (two without a wallet); from 768 px the wallet's tokens as a chip
 * row and the two market lists side by side; on phones a Trading now | New pools switch.
 */
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  COINGECKO_API_URL,
  NOT_AVAILABLE,
  STATUS_LABEL,
  type Holding,
  type MarketList,
  type MarketListRow,
  type MarketLists,
  type WalletReport,
} from "@/contracts/client";
import {
  formatClockUtc,
  formatHours,
  formatTokenAmount,
  formatUsd,
  formatUsdCompact,
  formatUsdWhole,
  pctRealWhole,
} from "@/lib/format";
import { listRows, sortRows, toneOf, TONE_FILL } from "../data/report";
import { useTableSort } from "../data/session";
import type { ResourceState } from "../data/store";
import { Skeleton, StatusPill, TokenLogo } from "../ui/primitives";
import { backToneOf } from "./RoundTripResult";
import type { TokenChoice } from "./token-choice";
import { MintForm } from "./TokenPicker";
import { useCheckedStatus, useRecentChecks, type NoRouteStatus, type RecentCheck } from "./recent";

/** A tap on a list row checks the token at this amount. */
export const START_USD = 100;
/** The wallet card shows at most this many tokens, like the market lists. */
const WALLET_ROWS = 6;

export type StartProps = {
  /** "wide" from 1280 px, "desk" from 1024, "tablet" from 768, else "phone". */
  layout: "wide" | "desk" | "tablet" | "phone";
  wallet: WalletReport | null;
  lists: ResourceState<MarketLists>;
  /** Run Check for a token at an amount (fresh quotes). */
  onCheck: (mint: string, usd: number) => void;
  /** The address field was submitted. */
  onPaste: (mint: string) => void;
  checking: string | null;
  known: (mint: string) => TokenChoice | null;
  /** The link's mint when it is not a Solana address: in the field, with the error under it. */
  invalid?: string | null;
};

const ASK_NOTE = "Quotes only. Nothing is bought or signed here.";

export function CheckStart(p: StartProps) {
  const phone = p.layout === "phone" || p.layout === "tablet";
  const recent = useRecentChecks();
  const walletRows = p.wallet ? sortWallet(p.wallet) : [];
  return (
    <div className="flex flex-col gap-6" data-testid="check-start">
      <AskCard {...p} recent={recent} phone={phone} />
      {phone && recent.length ? <RecentRows recent={recent} onCheck={p.onCheck} /> : null}
      {p.layout === "wide" ? (
        <div className={`grid gap-6 ${walletRows.length ? "grid-cols-3" : "grid-cols-2"}`}>
          {walletRows.length ? <WalletCard report={p.wallet!} rows={walletRows} onCheck={p.onCheck} /> : null}
          <MarketCard kind="trending" lists={p.lists} onCheck={p.onCheck} />
          <MarketCard kind="new" lists={p.lists} onCheck={p.onCheck} />
        </div>
      ) : (
        <>
          {walletRows.length ? <WalletChips report={p.wallet!} rows={walletRows} onCheck={p.onCheck} /> : null}
          {p.layout === "phone" ? (
            <MarketSwitch lists={p.lists} onCheck={p.onCheck} />
          ) : (
            <div className="grid grid-cols-2 gap-6">
              <MarketCard kind="trending" lists={p.lists} onCheck={p.onCheck} />
              <MarketCard kind="new" lists={p.lists} onCheck={p.onCheck} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** The wallet's tokens in the holdings table's order (the rows in the totals, then those still checking). */
function sortWallet(r: WalletReport): Holding[] {
  return listRows(r);
}

// ---------------------------------------------------------------- ask card and Recently checked

function AskCard({
  phone,
  recent,
  onPaste,
  checking,
  known,
  onCheck,
  invalid,
}: StartProps & { phone: boolean; recent: RecentCheck[] }) {
  return (
    <section
      aria-labelledby="ask-h"
      className={`flex flex-col rounded-card bg-surface-1 ${phone ? "gap-3 p-5" : "gap-4 p-6"}`}
      data-testid="ask-card"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="ask-h" className="text-headline text-fg-1">
          Pick a token to check
        </h2>
        {phone ? null : <p className="text-footnote text-fg-2">{ASK_NOTE}</p>}
      </div>
      <MintForm
        key={invalid ?? ""}
        onPick={onPaste}
        checking={checking}
        known={known}
        idPrefix="ask-mint"
        compact
        invalid={invalid}
      />
      {phone ? (
        <p className="text-center text-footnote text-fg-3">{ASK_NOTE}</p>
      ) : recent.length ? (
        <RecentLine recent={recent} onCheck={onCheck} />
      ) : null}
    </section>
  );
}

const recentWords = (r: RecentCheck) => `${r.name} · ${formatUsdWhole(r.inUsd)} in, ${formatUsd(r.backUsd)} back`;
const recentPct = (r: RecentCheck) => `${pctRealWhole(r.pct)}%`;

function RecentLine({ recent, onCheck }: { recent: RecentCheck[]; onCheck: StartProps["onCheck"] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-testid="recent-checks">
      <p className="text-footnote text-fg-2" id="recent-h">
        Recently checked
      </p>
      <ul aria-labelledby="recent-h" className="flex flex-wrap items-center gap-2">
        {recent.map((r) => (
          <li key={r.mint}>
            <button
              type="button"
              onClick={() => onCheck(r.mint, r.inUsd)}
              className="flex h-8 items-center gap-2 rounded-pill bg-surface-2 py-1 pl-1 pr-3 text-footnote font-medium text-fg-1 hover:bg-surface-3"
              data-testid="recent-check"
            >
              <TokenLogo token={r} size={24} />
              <span className="whitespace-nowrap">{recentWords(r)}</span>
              <span className={backToneOf(r.pct)}>{recentPct(r)}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="text-footnote text-fg-3">{formatClockUtc(recent[0]!.at)} UTC</p>
    </div>
  );
}

function RecentRows({ recent, onCheck }: { recent: RecentCheck[]; onCheck: StartProps["onCheck"] }) {
  return (
    <section aria-labelledby="recent-h" className="flex flex-col gap-2" data-testid="recent-checks">
      <div className="flex items-center justify-between gap-4 px-0.5">
        <h2 id="recent-h" className="text-footnote text-fg-2">
          Recently checked
        </h2>
        <p className="text-footnote text-fg-3">{formatClockUtc(recent[0]!.at)} UTC</p>
      </div>
      <ul className="flex flex-col gap-2">
        {recent.map((r) => (
          <li key={r.mint}>
            <button
              type="button"
              onClick={() => onCheck(r.mint, r.inUsd)}
              className="flex h-14 w-full items-center gap-3 rounded-[16px] bg-surface-1 pl-2.5 pr-4 text-left hover:bg-surface-2"
              data-testid="recent-check"
            >
              <TokenLogo token={r} size={32} />
              <span className="min-w-0 flex-1 truncate text-callout font-medium text-fg-1">{recentWords(r)}</span>
              <span className={`shrink-0 text-callout font-medium ${backToneOf(r.pct)}`}>{recentPct(r)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------- shared list parts

const walletLabel = (r: WalletReport) => (r.example ? "Example basket" : "This wallet");

/** The card foot: a hairline, then "Listed by CoinGecko · 19:36 UTC". */
function Foot({ children }: { children: ReactNode }) {
  return <p className="mt-1 border-t border-hairline px-3 pt-3 text-[12px] leading-4 text-fg-3">{children}</p>;
}

const CgLink = () => (
  <a
    href={COINGECKO_API_URL}
    target="_blank"
    rel="noopener noreferrer"
    className="underline underline-offset-2 hover:text-fg-1"
  >
    CoinGecko
  </a>
);

function listFoot(kind: "trending" | "new", list: MarketList | null): ReactNode {
  const time = list ? ` · ${formatClockUtc(list.at)} UTC` : "";
  return kind === "trending" ? (
    <>
      Listed by <CgLink />
      {time}
    </>
  ) : (
    <>
      Newest first, listed by <CgLink />
      {time}
    </>
  );
}

const ROW =
  "relative flex h-[60px] w-full items-center gap-3 rounded-tile px-3 text-left transition-colors hover:bg-surface-2 focus-visible:bg-surface-2";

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

/** "Pool $40.4K · 26 days old". */
export function poolLine(row: MarketListRow, now: number): string {
  const size =
    row.pool.reserveUsd.value === null
      ? `size ${NOT_AVAILABLE.toLowerCase()}`
      : formatUsdCompact(row.pool.reserveUsd.value);
  const hours = row.pool.createdAt ? (now - Date.parse(row.pool.createdAt)) / 3_600_000 : null;
  return `Pool ${size}${hours !== null && hours >= 0 ? ` · ${formatHours(hours)} old` : ""}`;
}

/** A small warn pill after the symbol: "Lookalike", "Transfer fee 2.5%". */
function Flag({ children, id }: { children: ReactNode; id: string }) {
  return (
    <span
      className="inline-flex h-5 shrink-0 items-center whitespace-nowrap rounded-pill bg-warn-tint px-2 text-[12px] font-medium leading-4 text-warn"
      data-testid={id}
    >
      {children}
    </span>
  );
}

/** "2.5" for 250 basis points (at most two decimals, no trailing zeros). */
const feePct = (bps: number) => String(Number((bps / 100).toFixed(2)));

function MarketRow({
  row,
  at,
  status,
  onCheck,
}: {
  row: MarketListRow;
  at: string;
  status: NoRouteStatus | null;
  onCheck: StartProps["onCheck"];
}) {
  const vol = row.volume24hUsd.value;
  const fee = row.transferFeeBps !== null && row.transferFeeBps > 0 ? row.transferFeeBps : null;
  return (
    <button type="button" onClick={() => onCheck(row.token.mint, START_USD)} className={ROW} data-testid="market-row">
      <ListAvatar row={row} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate text-callout font-medium text-fg-1">{row.token.symbol}</span>
          {row.lookalike ? <Flag id="lookalike-flag">Lookalike</Flag> : null}
          {fee !== null ? <Flag id="transfer-fee-flag">Transfer fee {feePct(fee)}%</Flag> : null}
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

function SkeletonRows() {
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

const TITLE = { trending: "Trading now on Solana", new: "New pools on Solana" } as const;

/** One market list's body: its rows, six skeleton rows while loading, or "Not available right now". */
function MarketBody({
  kind,
  lists,
  onCheck,
  divided,
}: {
  kind: "trending" | "new";
  lists: ResourceState<MarketLists>;
  onCheck: StartProps["onCheck"];
  divided: boolean;
}) {
  const data = lists.data?.[kind];
  if (!lists.data) {
    if (lists.status === "error") return <Unavailable />;
    return (
      <>
        <p className="sr-only" role="status">
          Getting {TITLE[kind]}
        </p>
        <SkeletonRows />
      </>
    );
  }
  if (!data || !("rows" in data) || !data.rows.length) return <Unavailable />;
  return <MarketRows list={data} kind={kind} onCheck={onCheck} divided={divided} />;
}

function MarketRows({
  list,
  kind,
  onCheck,
  divided,
}: {
  list: MarketList;
  kind: "trending" | "new";
  onCheck: StartProps["onCheck"];
  divided: boolean;
}) {
  const statusOf = useCheckedStatus();
  return (
    <ul className="flex flex-col" data-testid={`market-${kind}`}>
      {list.rows.map((r, i) => (
        <li key={r.token.mint} className="relative">
          {divided && i ? <span aria-hidden className="absolute inset-x-3 top-0 h-px bg-hairline" /> : null}
          <MarketRow row={r} at={list.at} status={statusOf(r.token.mint)} onCheck={onCheck} />
        </li>
      ))}
    </ul>
  );
}

function Unavailable() {
  return (
    <p className="flex min-h-[120px] items-center px-3 text-callout text-fg-2" data-testid="market-unavailable">
      Not available right now
    </p>
  );
}

const listOf = (lists: ResourceState<MarketLists>, kind: "trending" | "new"): MarketList | null => {
  const l = lists.data?.[kind];
  return l && "rows" in l ? l : null;
};

function MarketCard({
  kind,
  lists,
  onCheck,
}: {
  kind: "trending" | "new";
  lists: ResourceState<MarketLists>;
  onCheck: StartProps["onCheck"];
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="flex min-w-0 flex-col gap-1 rounded-card bg-surface-1 px-3 pb-3 pt-5"
      data-testid={`market-card-${kind}`}
    >
      <div className="flex items-baseline justify-between gap-3 px-3 pb-1">
        <h2 id={id} className="text-body font-medium text-fg-1">
          {TITLE[kind]}
        </h2>
        <p className="text-footnote text-fg-2">24h volume</p>
      </div>
      <div className="flex-1">
        <MarketBody kind={kind} lists={lists} onCheck={onCheck} divided={false} />
      </div>
      <Foot>{listFoot(kind, listOf(lists, kind))}</Foot>
    </section>
  );
}

/** Phones: Trading now | New pools, one list at a time. */
function MarketSwitch({ lists, onCheck }: { lists: ResourceState<MarketLists>; onCheck: StartProps["onCheck"] }) {
  const [kind, setKind] = useState<"trending" | "new">("trending");
  const id = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const options: ["trending" | "new", string][] = [
    ["trending", "Trading now"],
    ["new", "New pools"],
  ];
  const go = (i: number) => {
    const j = (i + options.length) % options.length;
    setKind(options[j]![0]);
    refs.current[j]?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.key === "ArrowRight") go(i + 1);
    else if (e.key === "ArrowLeft") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(options.length - 1);
    else return;
    e.preventDefault();
  };
  return (
    <section aria-label="Tokens on Solana" className="flex flex-col gap-3" data-testid="market-switch">
      <div role="tablist" aria-label="Which list" className="flex gap-1 rounded-pill bg-surface-1 p-1">
        {options.map(([k, label], i) => {
          const on = k === kind;
          return (
            <button
              key={k}
              ref={(el) => {
                refs.current[i] = el;
              }}
              id={`${id}-${k}`}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`${id}-panel`}
              tabIndex={on ? 0 : -1}
              onClick={() => setKind(k)}
              onKeyDown={(e) => onKey(e, i)}
              // 40 tall in a 48 track: the hit area takes in 2 px above and below, so a finger gets 44.
              className={`relative h-10 flex-1 rounded-pill text-callout transition-colors after:absolute after:inset-x-0 after:-inset-y-0.5 ${on ? "bg-surface-3 font-semibold text-fg-1" : "text-fg-2 hover:text-fg-1"}`}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-${kind}`}
        className="flex flex-col gap-2"
        data-testid={`market-card-${kind}`}
      >
        <div className="flex items-center justify-between gap-3 px-1.5 text-footnote text-fg-2">
          <h2>{TITLE[kind]}</h2>
          <p>24h volume</p>
        </div>
        <div className="rounded-card bg-surface-1 p-1">
          <MarketBody kind={kind} lists={lists} onCheck={onCheck} divided />
        </div>
        <p className="pt-2 text-center text-[12px] leading-4 text-fg-3">{listFoot(kind, listOf(lists, kind))}</p>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- the wallet in view

function WalletRow({ h, onCheck }: { h: Holding; onCheck: StartProps["onCheck"] }) {
  return (
    <button type="button" onClick={() => onCheck(h.token.mint, START_USD)} className={ROW} data-testid="wallet-row">
      <TokenLogo token={h.token} size={28} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-callout font-medium text-fg-1">{h.token.name}</span>
        <span className="truncate text-footnote text-fg-3">
          {formatTokenAmount(h.amount.raw, h.amount.decimals)} {h.token.symbol}
        </span>
      </span>
      <StatusPill status={h.status} size="md" />
      <span className="sr-only">
        . Check {h.token.name} at {formatUsdWhole(START_USD)}
      </span>
    </button>
  );
}

function WalletCard({
  report,
  rows,
  onCheck,
}: {
  report: WalletReport;
  rows: Holding[];
  onCheck: StartProps["onCheck"];
}) {
  const sort = useTableSort();
  const shown = sortRows(rows, sort.key, sort.dir).slice(0, WALLET_ROWS);
  const at = report.quotedTo ?? report.snapshotAt;
  return (
    <section
      aria-labelledby="in-wallet-h"
      className="flex min-w-0 flex-col gap-1 rounded-card bg-surface-1 px-3 pb-3 pt-5"
      data-testid="wallet-card"
    >
      <div className="flex items-baseline justify-between gap-3 px-3 pb-1">
        <h2 id="in-wallet-h" className="text-body font-medium text-fg-1">
          In this wallet
        </h2>
        <p className="text-footnote text-fg-2">{walletLabel(report)}</p>
      </div>
      <ul className="flex flex-1 flex-col">
        {shown.map((h) => (
          <li key={h.token.mint}>
            <WalletRow h={h} onCheck={onCheck} />
          </li>
        ))}
      </ul>
      <Foot>Status from the wallet check, {formatClockUtc(at)} UTC</Foot>
    </section>
  );
}

/** From 768 px to 1279 px and on phones: the wallet's tokens as a row of chips that scrolls sideways. */
function WalletChips({
  report,
  rows,
  onCheck,
}: {
  report: WalletReport;
  rows: Holding[];
  onCheck: StartProps["onCheck"];
}) {
  return (
    <section aria-labelledby="in-wallet-h" className="flex min-w-0 flex-col gap-3" data-testid="wallet-chips">
      <div className="flex items-baseline justify-between gap-3 px-0.5">
        <h2 id="in-wallet-h" className="text-body font-semibold text-fg-1">
          In this wallet
        </h2>
        <p className="text-footnote text-fg-2">{walletLabel(report)}</p>
      </div>
      {/* relative: the chips' screen-reader text stays inside the scrolling row (it would widen the page). */}
      <ul className="relative -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0 [scrollbar-width:none]">
        {rows.map((h) => (
          <li key={h.token.mint} className="shrink-0">
            <button
              type="button"
              onClick={() => onCheck(h.token.mint, START_USD)}
              className="flex h-10 items-center gap-2 whitespace-nowrap rounded-pill bg-surface-1 pl-2 pr-3.5 text-callout font-medium text-fg-1 hover:bg-surface-2"
              data-testid="wallet-chip"
            >
              <TokenLogo token={h.token} size={24} />
              {h.token.name}
              <span aria-hidden className={`size-1.5 rounded-pill ${TONE_FILL[toneOf(h.status)]}`} />
              <span className="sr-only">
                , {STATUS_LABEL[h.status]}. Check it at {formatUsdWhole(START_USD)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
