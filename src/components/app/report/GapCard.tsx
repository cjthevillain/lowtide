/**
 * "Where the gap comes from": what each token loses if sold now (on screen minus if sold now, net), biggest first, the
 * top three on rows of their own and the rest on one row; the rows add up to the summary's gap to the cent. A row that
 * nets a gain or comes to $0.00 shows its amount over an empty track and "—" for its share. A By token / History switch
 * shows the tab's history body instead (HistoryCard); By token while the wallet has fewer than 3 checks, History from
 * 3, and the person's pick holds for the session.
 *
 * From 1280 px both views sit in one grid cell, the other one hidden, so the card beside the summary keeps its height
 * when the view switches. Below 1280 px only the picked view is drawn and the card takes its natural height in each
 * (the shift follows the person's own tap). The history body always starts right under the head.
 *
 * Layouts: from 1280 px a card beside the summary; from 1024 to 1279 px a full-width card under it (where the history
 * strip was); on phones a card after the summary with a link row at the bottom instead of the switch.
 */
import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import type { WalletReport } from "@/contracts/client";
import { formatLoss } from "@/lib/format";
import { gapRows, type GapRow } from "../data/insights";
import { TONE_FILL } from "../data/report";
import { gapViewOf, setGapView, useGapViewPick, type GapView, type HistoryPoint } from "../data/session";
import { TokenLogo } from "../ui/primitives";
import { HistoryBody } from "./HistoryCard";

const EMPTY_WORDS = "Nothing lost if sold now: every token sells in full at the screen price.";

const SUBTITLE: Record<GapView, string> = {
  token: "What each token loses if sold now",
  history: "On screen and if sold now, check by check",
};

const checksWord = (n: number) => `${n} ${n === 1 ? "check" : "checks"}`;

export function GapCard({ report, history, layout }: { report: WalletReport; history: HistoryPoint[]; layout: "wide" | "strip" | "phone" }) {
  const pick = useGapViewPick();
  const view = gapViewOf(pick, history.length);
  const id = useId();
  const { rows, anyLoss } = gapRows(report);
  const phone = layout === "phone";
  const wide = layout === "wide";
  const panelId = `${id}-panel`;
  const historyBody = <HistoryBody points={history} layout={layout} />;
  const byToken = !anyLoss ? (
    <p className="pt-4 text-callout text-fg-2" data-testid="gap-empty">
      {EMPTY_WORDS}
    </p>
  ) : (
    <ul className={phone ? "flex flex-col" : "flex flex-col pt-3"} data-testid="gap-rows">
      {rows.map((r, i) => (phone ? <PhoneRow key={r.key} row={r} first={i === 0} /> : <DeskRow key={r.key} row={r} last={i === rows.length - 1} />))}
    </ul>
  );
  return (
    <section
      aria-labelledby={`${id}-h`}
      className={`flex min-w-0 flex-col rounded-card bg-surface-1 ${phone ? "gap-1 p-5" : "p-6"}`}
      data-testid="gap-card"
      data-view={view}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={`${id}-h`} className="text-body font-medium text-fg-1">
            Where the gap comes from
          </h2>
          <p className="text-footnote text-fg-3" data-testid="gap-sub">
            {SUBTITLE[view]}
          </p>
        </div>
        {phone ? null : <ViewSwitch view={view} checks={history.length} panelId={panelId} />}
      </div>
      <div id={panelId} role={phone ? undefined : "tabpanel"} aria-labelledby={phone ? undefined : `${panelId}-${view}`} className={wide ? "grid" : undefined} data-testid="gap-panel">
        {wide ? (
          <>
            <Layer on={view === "token"}>{byToken}</Layer>
            {/* Keyed by the view, so the history enters again (its lines draw in) each time it is picked. */}
            <Layer key={view} on={view === "history"}>
              {historyBody}
            </Layer>
          </>
        ) : view === "token" ? (
          byToken
        ) : (
          historyBody
        )}
      </div>
      {phone ? (
        <button
          type="button"
          onClick={() => setGapView(view === "token" ? "history" : "token")}
          aria-controls={panelId}
          className="mt-1 flex h-11 items-center justify-center border-t border-hairline text-callout font-medium text-accent"
          data-testid="gap-toggle"
        >
          {view === "token" ? `History · ${checksWord(history.length)}` : "By token"}
        </button>
      ) : null}
    </section>
  );
}

/** From 1280 px, one view in the shared grid cell, at its top; the view not picked keeps its place but is hidden. */
function Layer({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <div className={`col-start-1 row-start-1 min-w-0 self-start ${on ? "" : "invisible"}`} aria-hidden={on ? undefined : true} inert={!on} data-on={on}>
      {children}
    </div>
  );
}

/** The two-way switch: a tab list (arrow keys, Home and End move and pick). */
function ViewSwitch({ view, checks, panelId }: { view: GapView; checks: number; panelId: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const options: [GapView, string][] = [
    ["token", "By token"],
    ["history", `History · ${checksWord(checks)}`],
  ];
  const go = (i: number) => {
    const next = options[(i + options.length) % options.length]![0];
    setGapView(next);
    refs.current[(i + options.length) % options.length]?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(options.length - 1);
    else return;
    e.preventDefault();
  };
  return (
    <div role="tablist" aria-label="Show the gap" className="flex shrink-0 gap-0.5 rounded-pill bg-surface-2 p-0.5" data-testid="gap-switch">
      {options.map(([v, label], i) => {
        const on = v === view;
        return (
          <button
            key={v}
            ref={(el) => {
              refs.current[i] = el;
            }}
            id={`${panelId}-${v}`}
            type="button"
            role="tab"
            aria-selected={on}
            aria-controls={panelId}
            tabIndex={on ? 0 : -1}
            onClick={() => setGapView(v)}
            onKeyDown={(e) => onKey(e, i)}
            className={`h-8 whitespace-nowrap rounded-pill px-3.5 text-footnote transition-colors ${on ? "bg-surface-3 font-medium text-fg-1" : "text-fg-2 hover:text-fg-1"}`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

function Avatar({ row, size }: { row: GapRow; size: number }) {
  if (!row.merged) return <TokenLogo token={row.tokens[0]!.token} size={size} />;
  return (
    <span aria-hidden style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center rounded-pill bg-surface-3 text-[12px] font-semibold leading-4 text-fg-2">
      +{row.tokens.length}
    </span>
  );
}

function Bar({ row, track, height }: { row: GapRow; track: string; height: string }) {
  return (
    <span aria-hidden className={`relative block w-full overflow-hidden rounded-pill ${track} ${height}`} data-testid="gap-track">
      {/* A row that gains or comes to $0.00 has an empty track. */}
      {row.kind === "loss" ? <span className={`absolute inset-y-0 left-0 rounded-pill ${TONE_FILL[row.tone]}`} style={{ width: `${row.fillPct}%`, minWidth: 6 }} /> : null}
    </span>
  );
}

/** The row's amount: "−$401.74", "+$6.81" in the up colour for a gain, "$0.00". */
function Amount({ row }: { row: GapRow }) {
  return (
    <span className={`text-callout font-semibold ${row.kind === "gain" ? "text-up" : "text-fg-1"}`} data-testid="gap-amount">
      {formatLoss(row.lossUsd)}
    </span>
  );
}

/** "72%" (with "72% of the gap" for screen readers); "—" for a row that gains or comes to $0.00. */
function Share({ row }: { row: GapRow }) {
  if (row.sharePct === null) return <span aria-hidden>—</span>;
  return (
    <>
      <span aria-hidden>{row.sharePct}%</span>
      <span className="sr-only">{row.sharePct}% of the gap</span>
    </>
  );
}

function DeskRow({ row, last }: { row: GapRow; last: boolean }) {
  return (
    <li className={`flex h-[60px] items-center gap-3 ${last ? "" : "border-b border-hairline"}`} data-testid="gap-row" data-kind={row.kind}>
      <Avatar row={row} size={28} />
      <span className="flex w-[200px] min-w-0 shrink-0 flex-col">
        <span className="truncate text-callout font-medium text-fg-1">{row.name}</span>
        <span className={`text-footnote text-fg-3 ${row.merged ? "" : "truncate"}`} data-testid="gap-reason">
          {row.reason}
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <Bar row={row} track="bg-surface-2" height="h-1.5" />
      </span>
      <span className="w-[84px] shrink-0 text-right">
        <Amount row={row} />
      </span>
      <span className="w-10 shrink-0 text-right text-footnote text-fg-3" data-testid="gap-share">
        <Share row={row} />
      </span>
    </li>
  );
}

function PhoneRow({ row, first }: { row: GapRow; first: boolean }) {
  return (
    <li className={`flex flex-col gap-2 py-3 ${first ? "" : "border-t border-hairline"}`} data-testid="gap-row" data-kind={row.kind}>
      <span className="flex items-center gap-3">
        <Avatar row={row} size={28} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-callout font-medium text-fg-1">{row.name}</span>
          <span className={`text-footnote text-fg-3 ${row.merged ? "" : "truncate"}`} data-testid="gap-reason">
            {row.reason}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end">
          <Amount row={row} />
          <span className="text-footnote text-fg-3" data-testid="gap-share">
            <Share row={row} />
          </span>
        </span>
      </span>
      <Bar row={row} track="bg-surface-3" height="h-1" />
    </li>
  );
}
