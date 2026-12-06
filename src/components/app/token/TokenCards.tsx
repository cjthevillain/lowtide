/**
 * The token page's cards besides the chart and tiles: the status card that replaces the chart when a sale would not
 * work (or flags a lookalike), the note when the curve cannot be drawn, "What we see", the AI line and the loading
 * shape.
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
  let tone = "bg-surface-2 text-fg-2";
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
      body = `${poolLine ? `${notTradable(h) ? NOT_TRADABLE_WORDS.sale(h.token.name) : "No sell route came back."} ${poolLine}` : STATUS_MEANING.dead} The price on screen is the last trade, not an offer.`;
      break;
    case "lookalike":
      icon = "warning";
      tone = "bg-down-tint text-down";
      title = "Lookalike";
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
    <div className={`flex items-start gap-4 rounded-card p-4 ${card}`} data-testid="status-card">
      <span className={`flex size-12 shrink-0 items-center justify-center rounded-pill ${tone}`}>
        <Icon name={icon} size={24} />
      </span>
      <div className="flex flex-col gap-1">
        <h2 className="text-body font-medium text-fg-1">{title}</h2>
        <p className="text-callout text-fg-2" data-testid="status-body">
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

/** The exit-door curve could not be drawn: say why ("Not available" and the engine's note), never an empty chart. */
export function CurveUnavailable({ curve, card }: { curve: TokenDetail["curve"]; card: string }) {
  if ("points" in curve) return null;
  const why = curve.note ?? UNKNOWN_NOTE[curve.reason];
  return (
    <div className={`flex items-start gap-3 rounded-card p-4 ${card}`} data-testid="curve-unavailable">
      <Icon name="info" size={18} className="mt-px shrink-0 text-fg-2" />
      <p className="text-callout text-fg-2">
        <span className="font-medium text-fg-1">Exit door curve: {NOT_AVAILABLE}.</span> {why}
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
      <ul className={`rounded-card px-4 ${card}`} data-testid="what-we-see">
        {reasons.map((r, i) => (
          <li
            key={`${r.code}-${i}`}
            className={`flex min-h-14 items-center gap-4 py-3 text-callout text-fg-1 ${i ? "border-t border-hairline" : ""}`}
          >
            <span aria-hidden className={`size-2 shrink-0 rounded-pill ${REASON_DOT[r.tone]}`} />
            {r.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The labelled AI line, shown only when AI_LINE_ENABLED is on (it is off). */
export function AiCard({ text, label, card }: { text: string; label: string; card: string }) {
  return (
    <div className={`flex flex-col gap-3 rounded-card p-4 ${card}`} data-testid="ai-line">
      <span className="inline-flex h-7 items-center gap-2 self-start rounded-pill bg-surface-3 px-3 text-footnote text-fg-1">
        <Icon name="cleanup" size={14} className="text-accent" />
        {label}
      </span>
      <p className="text-callout text-fg-1">{text}</p>
    </div>
  );
}

/** Loading shape for the token view. */
export function TokenSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" data-testid="token-loading">
      <p className="sr-only" role="status">
        Getting sell quotes for this token
      </p>
      <div className="flex flex-col gap-2 px-2">
        <span className="lt-skeleton block h-5 w-56" />
        <span className="lt-skeleton block h-4 w-40" />
      </div>
      <div className="flex flex-col gap-2 px-2 pt-2">
        <span className="lt-skeleton block h-5 w-40" />
        <span className="lt-skeleton block h-15 w-56" />
        <span className="lt-skeleton block h-4 w-48" />
      </div>
      <span className="lt-skeleton block h-11 w-full rounded-pill" />
      {/* Short enough that the skeleton and the credit fit a 390 x 844 phone over the foot ("How we calculate" and
          Appearance), so the credit does not move when a short error or empty state replaces the skeleton. */}
      <span className="lt-skeleton block h-52 w-full rounded-card" />
    </div>
  );
}
