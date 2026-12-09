/**
 * Check before you buy, before a token is picked: the ask card (the address field), "Recently checked" (the last three
 * results on this device), and three lists to start from: the tokens of the wallet in view, and CoinGecko's trending
 * and newest pools on Solana. The lists cost no quote: a tap runs Check for that token at $100, and only then are
 * quotes asked for.
 *
 * Layouts, chosen by CSS so the server's page is already the right one: from 1280 px three equal cards in a row (two
 * without a wallet); from 768 px the wallet's tokens as a chip row and the two market lists side by side; on phones a
 * Trading now | New pools switch. Recently checked is a line in the ask card from 1024 px, its own rows below that.
 * The market lists are in MarketLists.tsx.
 */
import { useId } from "react";
import { STATUS_LABEL, type Holding, type MarketLists as Lists, type WalletReport } from "@/contracts/client";
import { formatTokenAmount, formatUsd, formatUsdWhole, wholePctDown } from "@/lib/format";
import { LocalTime } from "../ui/LocalTime";
import { listRows, sortRows, toneOf, TONE_FILL } from "../data/report";
import { useTableSort } from "../data/session";
import type { ResourceState } from "../data/store";
import { StatusPill, TokenLogo } from "../ui/primitives";
import { backToneOf } from "./RoundTripResult";
import { Foot, MarketLists } from "./MarketLists";
import { ROW, START_USD } from "./MarketRow";
import type { TokenChoice } from "./token-choice";
import { MintForm } from "./TokenPicker";
import { exampleTitle } from "../example-names";
import { useRecentChecks, type RecentCheck } from "./recent";

/** The wallet card shows at most this many tokens, like the market lists. */
const WALLET_ROWS = 6;

export type StartProps = {
  wallet: WalletReport | null;
  lists: ResourceState<Lists>;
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
  const recent = useRecentChecks();
  const walletRows = p.wallet ? sortWallet(p.wallet) : [];
  return (
    <div className="flex flex-col gap-6" data-testid="check-start">
      <AskCard {...p} recent={recent} />
      {recent.length ? <RecentRows recent={recent} onCheck={p.onCheck} /> : null}
      {walletRows.length ? <WalletChips report={p.wallet!} rows={walletRows} onCheck={p.onCheck} /> : null}
      <MarketLists
        lists={p.lists}
        onCheck={p.onCheck}
        first={walletRows.length ? <WalletCard report={p.wallet!} rows={walletRows} onCheck={p.onCheck} /> : null}
      />
    </div>
  );
}

/** The wallet's tokens in the holdings table's order (the rows in the totals, then those still checking). */
function sortWallet(r: WalletReport): Holding[] {
  return listRows(r);
}

// ---------------------------------------------------------------- ask card and Recently checked

function AskCard({ recent, onPaste, checking, known, onCheck, invalid }: StartProps & { recent: RecentCheck[] }) {
  return (
    <section
      aria-labelledby="ask-h"
      className="flex flex-col gap-3 rounded-card bg-surface-1 p-5 lg:gap-4 lg:p-6"
      data-testid="ask-card"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="ask-h" className="text-headline text-fg-1">
          Pick a token to check
        </h2>
        <p className="hidden text-footnote text-fg-2 lg:block">{ASK_NOTE}</p>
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
      <p className="text-center text-footnote text-fg-3 lg:hidden">{ASK_NOTE}</p>
      {recent.length ? <RecentLine recent={recent} onCheck={onCheck} /> : null}
    </section>
  );
}

const recentWords = (r: RecentCheck) => `${r.name} · ${formatUsdWhole(r.inUsd)} in, ${formatUsd(r.backUsd)} back`;
const recentPct = (r: RecentCheck) => `${wholePctDown(r.pct)}%`;

/** From 1024 px: Recently checked as a line of pills in the ask card. */
function RecentLine({ recent, onCheck }: { recent: RecentCheck[]; onCheck: StartProps["onCheck"] }) {
  const id = useId();
  return (
    <div className="hidden flex-wrap items-center gap-x-3 gap-y-2 lg:flex" data-testid="recent-checks">
      <p className="text-footnote text-fg-2" id={id}>
        Recently checked
      </p>
      <ul aria-labelledby={id} className="flex flex-wrap items-center gap-2">
        {recent.map((r) => (
          <li key={r.mint}>
            <button
              type="button"
              onClick={() => onCheck(r.mint, r.inUsd)}
              className="flex h-8 items-center gap-2 rounded-pill bg-surface-2 py-1 pl-1 pr-3 text-footnote font-regular text-fg-1 hover:bg-surface-3"
              data-testid="recent-check"
            >
              <TokenLogo token={r} size={24} />
              <span className="whitespace-nowrap">{recentWords(r)}</span>
              <span className={backToneOf(r.pct)}>{recentPct(r)}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="text-footnote text-fg-3">
        <LocalTime iso={recent[0]!.at} />
      </p>
    </div>
  );
}

/** Below 1024 px: Recently checked as rows under the ask card. */
function RecentRows({ recent, onCheck }: { recent: RecentCheck[]; onCheck: StartProps["onCheck"] }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2 lg:hidden" data-testid="recent-checks">
      <div className="flex items-center justify-between gap-4 px-0.5">
        <h2 id={id} className="text-footnote text-fg-2">
          Recently checked
        </h2>
        <p className="text-footnote text-fg-3">
          <LocalTime iso={recent[0]!.at} />
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {recent.map((r) => (
          <li key={r.mint}>
            <button
              type="button"
              onClick={() => onCheck(r.mint, r.inUsd)}
              className="lt-press flex h-14 w-full items-center gap-3 rounded-tile bg-surface-1 pl-2.5 pr-4 text-left hover:bg-surface-2"
              data-testid="recent-check"
            >
              <TokenLogo token={r} size={32} />
              <span className="min-w-0 flex-1 truncate text-callout font-regular text-fg-1">{recentWords(r)}</span>
              <span className={`shrink-0 text-callout font-regular ${backToneOf(r.pct)}`}>{recentPct(r)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

// ---------------------------------------------------------------- the wallet in view
const walletLabel = (r: WalletReport) => exampleTitle(r.address) ?? "This wallet";

function WalletRow({ h, onCheck }: { h: Holding; onCheck: StartProps["onCheck"] }) {
  return (
    <button type="button" onClick={() => onCheck(h.token.mint, START_USD)} className={ROW} data-testid="wallet-row">
      <TokenLogo token={h.token} size={28} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-callout font-regular text-fg-1">{h.token.name}</span>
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
  const id = useId();
  const sort = useTableSort();
  const shown = sortRows(rows, sort.key, sort.dir).slice(0, WALLET_ROWS);
  const at = report.quotedTo ?? report.snapshotAt;
  return (
    <section
      aria-labelledby={id}
      className="hidden min-w-0 flex-col gap-1 rounded-card bg-surface-1 px-3 pb-3 pt-5 xl:flex"
      data-testid="wallet-card"
    >
      <div className="flex items-baseline justify-between gap-3 px-3 pb-1">
        <h2 id={id} className="text-body font-regular text-fg-1">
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
      <Foot>
        Status from the wallet check, <LocalTime iso={at} />
      </Foot>
    </section>
  );
}

/** Below 1280 px: the wallet's tokens as a row of chips that scrolls sideways. */
function WalletChips({
  report,
  rows,
  onCheck,
}: {
  report: WalletReport;
  rows: Holding[];
  onCheck: StartProps["onCheck"];
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3 xl:hidden" data-testid="wallet-chips">
      <div className="flex items-baseline justify-between gap-3 px-0.5">
        <h2 id={id} className="text-body font-semibold text-fg-1">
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
              className="flex h-11 items-center gap-2 whitespace-nowrap rounded-pill bg-surface-1 pl-2 pr-3.5 lg:h-10 text-callout font-regular text-fg-1 hover:bg-surface-2"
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
