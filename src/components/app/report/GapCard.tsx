/**
 * "Where the gap comes from": what each token loses if sold now (on screen minus if sold now, net), biggest first, the
 * top three on rows of their own and the rest on one row; the rows add up to the summary's gap to the cent. A row that
 * nets a gain or comes to $0.00 shows its amount over an empty track and "—" for its share. A By token / History switch
 * shows the tab's history body instead (HistoryCard) once the tab has 2 checks (with one, the card is By token and
 * its title row only); By token while the wallet has fewer than 3 checks, History from 3, and the person's pick holds
 * for the session.
 *
 * From 1280 px both views sit in one grid cell, the other one hidden, so the card beside the summary keeps its height
 * when the view switches. Below 1280 px only the picked view is drawn and the card takes its natural height in each
 * (the shift follows the person's own tap). The history body always starts right under the head.
 *
 * When the report first shows, each row's fill grows in with the tide (700 ms in, 70 ms apart), its amount and share
 * fading in. While quotes come in the card keeps one slot per row to quote (at most four) from the first frame, so it
 * never changes height: a row still checking says "At screen price for now", with a Checking chip and the water wash
 * on its track; when its quote lands it fills in the same way, and rows that change places move to their new slots.
 *
 * Layouts: from 1280 px a card beside the summary; from 1024 to 1279 px a full-width card under it (where the history
 * strip was); on phones a card after the summary with a link row at the bottom instead of the switch.
 */
import {
  Fragment,
  useId,
  useLayoutEffect,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import type { WalletReport } from "@/contracts/client";
import { formatLoss } from "@/lib/format";
import { OTHER_TOKENS, gapRowSpoken, type GapRow } from "../data/insights";
import { TONE_FILL } from "../data/report";
import {
  HISTORY_MIN_CHECKS,
  gapViewOf,
  setGapView,
  useGapViewPick,
  type GapView,
  type HistoryPoint,
} from "../data/session";
import { EBB_CSS, SETTLE_CSS, glide, settle, unit } from "../ui/curves";
import { useReducedMotion } from "../ui/motion";
import { TokenLogo } from "../ui/primitives";
import { Thumb } from "../ui/Thumb";
import { CheckingChip, Wash } from "../ui/Vessel";
import { HistoryBody } from "./HistoryCard";
import { tideRows, type TideRow } from "./tide";
import { useFirstFade } from "./TideParts";
import { TIDE, useTideRows, type Tide } from "./useTide";

const EMPTY_WORDS = "Nothing lost if sold now: every token sells in full at the screen price.";

const SUBTITLE: Record<GapView, string> = {
  token: "What each token loses if sold now",
  history: "On screen and if sold now, check by check",
};

const checksWord = (n: number) => `${n} ${n === 1 ? "check" : "checks"}`;
/** The row's tokens, for the linked hover with Holdings. */
const mintsOf = (row: GapRow) => row.tokens.map((h) => h.token.mint).join(" ");

export function GapCard({
  report,
  tide,
  history,
  layout,
}: {
  report: WalletReport;
  tide: Tide;
  history: HistoryPoint[];
  layout: "wide" | "strip" | "phone";
}) {
  const pick = useGapViewPick();
  const view = gapViewOf(pick, history.length);
  const id = useId();
  useTideRows(tide);
  const rows = tideRows(report);
  const anyLoss = rows.length > 0 || !report.progress.complete;
  const listRef = useSlotMoves(rows);
  const fadeRef = useFirstFade<HTMLElement>(tide.fadeIn);
  const phone = layout === "phone";
  const wide = layout === "wide";
  const canSwitch = history.length >= HISTORY_MIN_CHECKS;
  const panelId = `${id}-panel`;
  const historyBody = <HistoryBody points={history} layout={layout} />;
  const byToken = !anyLoss ? (
    <p className="pt-4 text-callout text-fg-2" data-testid="gap-empty">
      {EMPTY_WORDS}
    </p>
  ) : (
    <ul ref={listRef} className={phone ? "flex flex-col" : "flex flex-col pt-3"} data-testid="gap-rows">
      {rows.map((r, i) =>
        phone ? (
          <PhoneRow
            key={r.key}
            row={r}
            first={i === 0}
            p={tide.rowProgress(r.key)}
            streaming={!report.progress.complete}
          />
        ) : (
          <DeskRow key={r.key} row={r} last={i === rows.length - 1} p={tide.rowProgress(r.key)} />
        ),
      )}
    </ul>
  );
  return (
    <section
      ref={fadeRef}
      aria-labelledby={`${id}-h`}
      className={`flex min-w-0 flex-col rounded-card bg-surface-1 ${phone ? "gap-1 p-4" : "p-6"}`}
      data-testid="gap-card"
      data-view={view}
    >
      {/* The head keeps the switch's height without it (one check), so the second check adds the switch in place. */}
      <div className={`flex flex-wrap items-start justify-between gap-x-4 gap-y-3 ${phone ? "" : "min-h-12"}`}>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={`${id}-h`} className="text-body font-regular text-fg-1">
            Where the gap comes from
          </h2>
          <p className="text-footnote text-fg-3" data-testid="gap-sub">
            {SUBTITLE[view]}
          </p>
        </div>
        {phone || !canSwitch ? null : <ViewSwitch view={view} checks={history.length} panelId={panelId} />}
      </div>
      <div
        id={panelId}
        role={phone || !canSwitch ? undefined : "tabpanel"}
        aria-labelledby={phone || !canSwitch ? undefined : `${panelId}-${view}`}
        className={wide ? "grid" : undefined}
        data-testid="gap-panel"
      >
        {wide ? (
          <>
            <Layer on={view === "token"}>{byToken}</Layer>
            {/* Keyed by the view, so the history enters again (its lines draw in) each time it is picked. */}
            {canSwitch ? (
              <Layer key={view} on={view === "history"}>
                {historyBody}
              </Layer>
            ) : null}
          </>
        ) : view === "token" ? (
          byToken
        ) : (
          historyBody
        )}
      </div>
      {phone && canSwitch ? (
        <button
          type="button"
          onClick={() => setGapView(view === "token" ? "history" : "token")}
          aria-controls={panelId}
          className="mt-1 flex h-11 items-center justify-center border-t border-hairline text-callout font-regular text-accent"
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
    <div
      className={`col-start-1 row-start-1 min-w-0 self-start ${on ? "" : "invisible"}`}
      aria-hidden={on ? undefined : true}
      inert={!on}
      data-on={on}
    >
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
    <div
      role="tablist"
      aria-label="Show the gap"
      className="relative flex shrink-0 gap-0.5 rounded-pill bg-surface-2 p-0.5"
      data-testid="gap-switch"
    >
      <Thumb at={view} className="inset-y-0.5 rounded-pill bg-surface-3" />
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
            className={`relative z-[1] h-11 whitespace-nowrap rounded-pill px-3.5 text-footnote transition-colors ${on ? "font-regular text-fg-1" : "text-fg-2 hover:text-fg-1"}`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * The row's title. "Other tokens" says its count to screen readers too, since the "+N" badge beside it is hidden; a
 * merged row shown by its symbols ("USDC, SOL") is heard by its names ("USD Coin, Solana").
 */
function RowName({ row }: { row: GapRow }) {
  const spoken = gapRowSpoken(row.tokens);
  return (
    <span className="truncate text-callout font-regular text-fg-1" data-testid="gap-name">
      {spoken ? (
        <>
          <span aria-hidden="true">{row.name}</span>
          <span className="sr-only">{spoken}</span>
        </>
      ) : (
        row.name
      )}
      {row.name === OTHER_TOKENS ? <span className="sr-only">, {row.tokens.length} tokens</span> : null}
    </span>
  );
}

function Avatar({ row, size }: { row: GapRow; size: number }) {
  if (!row.merged) return <TokenLogo token={row.tokens[0]!.token} size={size} />;
  return (
    <span
      aria-hidden
      style={{ width: size, height: size }}
      className="flex shrink-0 items-center justify-center rounded-pill bg-surface-3 text-[12px] font-semibold leading-4 text-fg-2"
    >
      +{row.tokens.length}
    </span>
  );
}

/**
 * Rows that change places (a later quote with a bigger gap, rows merging into the "+N" row) move to their new slots
 * over 320 ms (settle). Every slot has the same height, so only the rows move.
 */
function useSlotMoves(rows: TideRow[]) {
  const ref = useRef<HTMLUListElement>(null);
  const before = useRef<string[]>([]);
  const reduce = useReducedMotion();
  const order = rows.map((r) => r.key).join("|");
  useLayoutEffect(() => {
    const ul = ref.current;
    const keys = order ? order.split("|") : [];
    const prev = before.current;
    before.current = keys;
    if (!ul || reduce || !prev.length || ul.children.length < 2) return;
    const items = [...ul.children] as HTMLElement[];
    const slot = items[1]!.offsetTop - items[0]!.offsetTop;
    items.forEach((li, i) => {
      const was = prev.indexOf(keys[i]!);
      if (was < 0 || was === i) return;
      li.animate([{ transform: `translateY(${(was - i) * slot}px)` }, { transform: "none" }], {
        duration: 320,
        easing: SETTLE_CSS,
      });
    });
  }, [order, reduce]);
  return ref;
}

/** A row's entry (p from 0 to 1 over 800 ms): its fill grows from the left, its amount fades in over the first 30%. */
const fillStyle = (p: number): CSSProperties | undefined =>
  p >= 1 ? undefined : { transform: `scaleX(${settle(p)})` };
const amountStyle = (p: number): CSSProperties | undefined => (p >= 1 ? undefined : { opacity: glide(unit(p / 0.3)) });
/** ...and its share over the last 40%. */
const shareStyle = (p: number): CSSProperties | undefined =>
  p >= 1 ? undefined : { opacity: glide(unit((p - 0.6) / 0.4)) };

function Bar({ row, track, height, p }: { row: TideRow; track: string; height: string; p: number }) {
  if (row.checking) return <Wash className={`w-full ${height}`} />;
  return (
    <span
      aria-hidden
      className={`relative block w-full overflow-hidden rounded-pill ${track} ${height}`}
      data-testid="gap-track"
    >
      {/* A row that gains or comes to $0.00 has an empty track. */}
      {row.kind === "loss" ? <Fill row={row} p={p} /> : null}
    </span>
  );
}

/**
 * The fill: its length is the row's loss against the biggest one, at least 6 px. When a bigger loss lands later the
 * length changes; it eases there (a scale from the old length) instead of jumping.
 */
function Fill({ row, p }: { row: TideRow; p: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const was = useRef(0);
  const reduce = useReducedMotion();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const prev = was.current;
    was.current = w;
    if (!reduce && prev > 0 && w > 0 && Math.abs(prev - w) > 0.5) {
      el.animate([{ transform: `scaleX(${prev / w})` }, { transform: "none" }], {
        duration: TIDE.step,
        easing: EBB_CSS,
      });
    }
  }, [row.fillPct, reduce]);
  return (
    <span ref={ref} className="absolute inset-y-0 left-0 origin-left" style={{ width: `${row.fillPct}%`, minWidth: 6 }}>
      <span className={`block h-full origin-left rounded-pill ${TONE_FILL[row.tone]}`} style={fillStyle(p)} />
    </span>
  );
}

/**
 * The row's amount: "−$401.74", "+$6.81" in the up colour for a gain, "$0.00"; a Checking chip while its quote is on its
 * way. The sign never wraps off its number.
 */
function Amount({ row, p }: { row: TideRow; p: number }) {
  if (row.checking) return <CheckingChip />;
  return (
    <span
      className={`whitespace-nowrap text-callout font-semibold ${row.kind === "gain" ? "text-up" : "text-fg-1"}`}
      style={amountStyle(p)}
      data-testid="gap-amount"
    >
      {formatLoss(row.lossUsd)}
    </span>
  );
}

/** "72%" (with "72% of the gap" for screen readers); "—" for a row that gains or comes to $0.00; nothing while checking. */
function Share({ row }: { row: GapRow & { checking?: boolean } }) {
  if (row.checking) return null;
  if (row.sharePct === null) return <span aria-hidden>—</span>;
  return (
    <>
      <span aria-hidden>{row.sharePct}%</span>
      <span className="sr-only">{row.sharePct}% of the gap</span>
    </>
  );
}

function Reason({ row, merged }: { row: TideRow; merged: boolean }) {
  return (
    <span className={`text-footnote text-fg-3 ${merged ? "" : "truncate"}`} data-testid="gap-reason">
      <ReasonParts reason={row.reason} />
    </span>
  );
}

/**
 * The row's second line, one unbreakable part per count ("Mostly sell in full ·", "35 no buyers"), so a narrow row
 * wraps only after a " · " and never inside "35 no buyers".
 */
function ReasonParts({ reason }: { reason: string }) {
  const parts = reason.split(" · ");
  return parts.map((part, i) => (
    <Fragment key={i}>
      {i ? " " : null}
      <span className="whitespace-nowrap">{i < parts.length - 1 ? `${part} ·` : part}</span>
    </Fragment>
  ));
}

function DeskRow({ row, last, p }: { row: TideRow; last: boolean; p: number }) {
  return (
    <li
      className={`flex h-[60px] items-center gap-3 ${last ? "" : "border-b border-hairline"}`}
      data-testid="gap-row"
      data-kind={row.checking ? "checking" : row.kind}
      data-mints={mintsOf(row)}
    >
      <Avatar row={row} size={28} />
      <span className="flex w-[200px] min-w-0 shrink-0 flex-col">
        <RowName row={row} />
        <Reason row={row} merged={row.merged && !row.checking} />
      </span>
      <span className="min-w-0 flex-1">
        <Bar row={row} track="bg-surface-2" height="h-1.5" p={p} />
      </span>
      {row.checking ? (
        // Checking spans the amount and share columns (84 + 12 + 40) and ends on the % column's edge, as in Holdings.
        <span className="flex w-[136px] shrink-0 justify-end" data-testid="gap-share">
          <CheckingChip />
        </span>
      ) : (
        <>
          {/* At least 84 px; a large amount widens its column and the bar gives way. */}
          <span className="flex min-w-[84px] shrink-0 justify-end text-right">
            <Amount row={row} p={p} />
          </span>
          {/* A share's digits re-flow inside this fixed box as quotes come in (data-count: nothing else moves). */}
          <span
            className="w-10 shrink-0 text-right text-footnote text-fg-3"
            style={shareStyle(p)}
            data-testid="gap-share"
            data-count
          >
            <Share row={row} />
          </span>
        </>
      )}
    </li>
  );
}

function PhoneRow({ row, first, p, streaming }: { row: TideRow; first: boolean; p: number; streaming: boolean }) {
  return (
    <li
      className={`flex flex-col gap-2 py-3 ${first ? "" : "border-t border-hairline"}`}
      data-testid="gap-row"
      data-kind={row.checking ? "checking" : row.kind}
      data-mints={mintsOf(row)}
    >
      <span className="flex items-center gap-3">
        <Avatar row={row} size={28} />
        <span className="flex min-w-0 flex-1 flex-col">
          <RowName row={row} />
          <Reason row={row} merged={row.merged && !row.checking} />
        </span>
        {/* While quotes come in, as wide as a Checking chip or an amount, so a quote landing moves nothing beside it; a
            new box once all are in, at the width its amount needs. */}
        <span
          key={streaming ? "streaming" : "done"}
          className={`flex min-h-9 shrink-0 flex-col items-end justify-center ${streaming ? "min-w-[84px]" : ""}`}
        >
          <Amount row={row} p={p} />
          {row.checking ? null : (
            <span className="text-footnote text-fg-3" style={shareStyle(p)} data-testid="gap-share" data-count>
              <Share row={row} />
            </span>
          )}
        </span>
      </span>
      <Bar row={row} track="bg-surface-3" height="h-1" p={p} />
    </li>
  );
}
