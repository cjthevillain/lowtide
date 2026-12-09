/**
 * The token page's cards besides the chart and tiles: the status card that replaces the chart when a sale would not
 * work (or flags a lookalike), the note when the curve cannot be drawn, "What we see" and the loading shape.
 */
import type { ReactNode } from "react";
import {
  NOT_TRADABLE_WORDS,
  NOT_AVAILABLE,
  STATUS_MEANING,
  UNKNOWN_NOTE,
  type Reason,
  type TokenDetail,
} from "@/contracts/client";
import { Icon, type IconName } from "@/components/Icon";
import { buttonClass } from "../ui/primitives";
import { notInTotalsWords } from "../data/report";
import { noRouteWords } from "../data/insights";

/** A Dead token with no pool line: the status rule in plain words (the How page keeps the exact one). */
const DEAD_WORDS = "No buyer came back, and there is little or no money left to sell into.";

const notTradable = (h: TokenDetail["holding"]) =>
  h.quote.kind === "no_route" && h.quote.noRouteReason === "not_tradable";

/** The card that replaces the chart when a sale would not work, or flags a lookalike. */
export function StatusCard({
  detail,
  onRetry,
  card,
  poolLine,
}: {
  detail: TokenDetail;
  onRetry: () => void;
  card: string;
  poolLine: string | null;
}) {
  const h = detail.holding;
  let icon: IconName = "info";
  // A neutral chip sits one surface above its card, so it shows on the panel's surface-2 cards too.
  let tone = `${card === "bg-surface-2" ? "bg-surface-3" : "bg-surface-2"} text-fg-2`;
  let title = "";
  let body = "";
  let action: ReactNode = null;
  switch (h.status) {
    case "no_buyers":
      icon = "close";
      tone = "bg-down-tint text-down";
      title = "No buyers right now";
      // Not tradable, a pool nobody traded, or no route: the same sentences as the wallet's line.
      body = `${noRouteWords(h)} The price on screen is the last trade, not an offer.`;
      break;
    case "dead":
      icon = "warning";
      title = "The pool is empty";
      body = `${poolLine ? `${notTradable(h) ? NOT_TRADABLE_WORDS.sale(h.token.name) : "No buyer came back."} ${poolLine}` : DEAD_WORDS} The price on screen is the last trade, not an offer.`;
      break;
    case "lookalike":
      icon = "warning";
      tone = "bg-down-tint text-down";
      title = "Lookalike name";
      body = lookalikeWords(h);
      break;
    case "unavailable":
      title = NOT_AVAILABLE;
      body = STATUS_MEANING.unavailable;
      action = (
        <button type="button" onClick={onRetry} className={buttonClass("secondary", "chip", "mt-2 self-start")}>
          Try again
        </button>
      );
      break;
    case "checking":
      title = "Still checking";
      body = `${STATUS_MEANING.checking} This page updates by itself when it arrives.`;
      break;
    case "not_checked":
      title = "Not checked";
      body = notInTotalsWords(h);
      break;
    default:
      return null;
  }
  return (
    <div className={`flex items-start gap-4 rounded-card p-5 ${card}`} data-testid="status-card">
      <span className={`flex size-12 shrink-0 items-center justify-center rounded-pill ${tone}`}>
        <Icon name={icon} size={24} />
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="text-body font-regular text-fg-1">{title}</h2>
        <p className="text-pretty text-callout text-fg-2" data-testid="status-body">
          {body}
        </p>
        {action}
      </div>
    </div>
  );
}

/**
 * What the lookalike card says. A copy of a coin that has a Solana address names "a bigger token at a different
 * address"; a copy of a coin with no Solana address at all (a Solana "BTC") uses the row's own line from the engine.
 */
function lookalikeWords(h: TokenDetail["holding"]): string {
  const l = h.lookalikeOf;
  const own = h.reasons.find((r) => r.code === "lookalike")?.text;
  if (!l) return own ?? STATUS_MEANING.lookalike;
  if (l.mint === null)
    return (
      own ??
      `Same name as ${l.name} (${l.symbol}), a coin with no Solana address of its own. The screen price may belong to the other one.`
    );
  return `Same name as ${l.name} (${l.symbol}), a bigger token at a different address. The screen price may belong to the other one.`;
}

/** The sale curve could not be drawn: say why ("Not available" and the engine's note), never an empty chart. */
export function CurveUnavailable({ curve, card }: { curve: TokenDetail["curve"]; card: string }) {
  if ("points" in curve) return null;
  const why = curve.note ?? UNKNOWN_NOTE[curve.reason];
  return (
    <div className={`flex items-start gap-3 rounded-card p-5 ${card}`} data-testid="curve-unavailable">
      <Icon name="info" size={18} className="mt-px shrink-0 text-fg-2" />
      <p className="text-callout text-fg-2">
        <span className="font-regular text-fg-1">What you keep as you sell more: {NOT_AVAILABLE}.</span> {why}
      </p>
    </div>
  );
}

const REASON_DOT: Record<Reason["tone"], string> = {
  good: "bg-up",
  warn: "bg-warn",
  bad: "bg-down",
  neutral: "bg-fg-3",
};

export function WhatWeSee({ reasons, card, inset }: { reasons: Reason[]; card: string; inset: boolean }) {
  if (!reasons.length) return null;
  return (
    <section aria-labelledby="wws-h" className="flex flex-col gap-2">
      <h2 id="wws-h" className={`flex min-h-chip items-center text-headline text-fg-1 ${inset ? "px-2" : ""}`}>
        What we see
      </h2>
      <ul className={`rounded-card px-5 ${card}`} data-testid="what-we-see">
        {reasons.map((r, i) => (
          <li
            key={`${r.code}-${i}`}
            className={`flex min-h-14 items-center py-3 text-callout text-fg-1 ${i ? "border-t border-hairline" : ""}`}
          >
            {/* The dot sits on the first line's middle ((20 - 8) / 2), however many lines the words take. */}
            <span className="flex items-start gap-4">
              <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-pill ${REASON_DOT[r.tone]}`} />
              <span>{r.text}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Loading shape for the token view. */
export function TokenSkeleton({ className = "" }: { className?: string }) {
  return (
    <div className={`flex flex-col gap-6 ${className}`} aria-busy="true" data-testid="token-loading">
      <p className="sr-only" role="status">
        Getting sell quotes for this token
      </p>
      {/* On the hero's lane: 8 px in on the page and in the one column, none in the panel (from 1280 px). */}
      <div className="flex flex-col gap-2 px-2 xl:px-0">
        <span className="lt-skeleton block h-5 w-56" />
        <span className="lt-skeleton block h-4 w-40" />
      </div>
      <div className="flex flex-col gap-2 px-2 pt-2 xl:px-0 xl:pt-0">
        <span className="lt-skeleton block h-5 w-40" />
        <span className="lt-skeleton block h-15 w-56" />
        <span className="lt-skeleton block h-4 w-48" />
      </div>
      <span className="lt-skeleton block h-11 w-full rounded-pill" />
      {/* The chart card's own height once loaded: 264 px (its 196 px chart, title and padding), 272 in the one column
          from 1024 to 1279 px, where the title has more room under it. */}
      <span className="lt-skeleton block h-66 w-full rounded-card lg:h-68 xl:h-66" data-testid="token-loading-chart" />
    </div>
  );
}
