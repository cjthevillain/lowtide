/**
 * One token inside a wallet: what you hold, what a sale of a chosen size pays now, the exit-door curve, the tiles and
 * "What we see". Used as the phone page, as the one-column token card from 1024 to 1279 px and as the side panel from
 * 1280 px. Rows with no buyers, a dead pool, a lookalike or a failed quote each get their own card instead of a chart
 * that would mislead.
 */
import { Suspense, lazy, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  CREATOR_FLAG_PCT,
  IDLE_POOL_LABEL,
  NEW_POOL_HOURS,
  NOT_TRADABLE_WORDS,
  NOT_AVAILABLE,
  SCREEN_ABOVE_SMALL_SALE_LABEL,
  TOP10_FLAG_PCT,
  STATUS_MEANING,
  UNKNOWN_NOTE,
  type CurvePoint,
  type ExitCurve,
  type Reason,
  type Tile,
  type TokenDetail,
  type WalletReport,
  creatorIsHigh,
  poolIsNew,
  top10IsHigh,
} from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { PoolActivityCard } from "./PoolActivity";
import { Icon, type IconName } from "@/components/Icon";
import {
  formatLoss,
  formatPctChange,
  formatPrice,
  formatTokenAmount,
  formatUsd,
  formatUsdCompact,
  formatHours,
  formatUtc,
  shownGap,
} from "@/lib/format";
import { AI_LINE_ENABLED } from "../flags";
import { HeroValue } from "../ui/HeroValue";
import { Segmented, StatusPill, buttonClass } from "../ui/primitives";
import { PctStatusPill } from "../report/Holdings";
import type { SellReview } from "../sheets/ReviewSellSheet";
import { useMountedOnce } from "../ui/lazy";
import { networkFeePerSale, networkFeePerSaleUsd, notInTotalsWords } from "../data/report";
import { noRouteWords, poolFigure } from "../data/insights";
import { ExitDoorChart } from "./ExitDoorChart";
import { RouteDetails, atLeastWords } from "./RouteSteps";

// The review sheet loads on the first tap of Review sell, or when the finger reaches it.
const loadReview = () => import("../sheets/ReviewSellSheet");
const ReviewSellSheet = lazy(() => loadReview().then((m) => ({ default: m.ReviewSellSheet })));

type SizeOption = "10" | "25" | "50" | "all";
const OPTIONS: { value: SizeOption; label: string; pct: number }[] = [
  { value: "10", label: "10%", pct: 10 },
  { value: "25", label: "25%", pct: 25 },
  { value: "50", label: "50%", pct: 50 },
  { value: "all", label: "All", pct: 100 },
];

const near = (p: CurvePoint, pct: number) => (pct >= 100 ? p.pctOfBag >= 99.5 : Math.abs(p.pctOfBag - pct) < 0.5);
const isCurve = (c: TokenDetail["curve"]): c is ExitCurve => "points" in c;
const int = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

function sizeWords(pctOfBag: number): string {
  if (pctOfBag >= 99.5) return "all of it";
  if (Math.abs(pctOfBag - 50) < 0.5) return "half of it";
  return `${pctOfBag < 1 ? pctOfBag.toFixed(1) : Math.round(pctOfBag)}% of it`;
}

export function tileValue(t: Tile): string | null {
  const v = t.value.value;
  if (v === null) return null;
  switch (t.unit) {
    case "usd":
      // An idle pool's figure reads to the cent, as on the wallet and Check ("$22.93").
      return t.idle ? poolFigure(v) : formatUsdCompact(v);
    case "pct":
      return `${v.toLocaleString("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 })}%`;
    case "count":
      return int.format(v);
    case "hours":
      return formatHours(v);
  }
}

/**
 * A tile's caption when its number crosses the engine's flag line (contracts/rules.ts, the same check the engine words
 * its "What we see" line with). Null for a tile with no flag, an unknown value, or a value on the calm side.
 */
const TILE_FLAG: Partial<Record<Tile["id"], { is: (v: number) => boolean; caption: string }>> = {
  pool_age: { is: poolIsNew, caption: `Opened in the last ${NEW_POOL_HOURS / 24} days` },
  top10_holders: {
    is: top10IsHigh,
    caption: `${TOP10_FLAG_PCT === 50 ? "Half" : `${TOP10_FLAG_PCT}%`} or more of the supply`,
  },
  creator_share: { is: creatorIsHigh, caption: `${CREATOR_FLAG_PCT}% or more of the supply` },
};
export function tileFlag(t: Tile): string | null {
  const f = TILE_FLAG[t.id];
  const v = t.value.value;
  return f && v !== null && f.is(v) ? f.caption : null;
}

/** "What we see" lines the token page shows elsewhere: in a tile (pool age, top 10, creator share). */
const IN_A_TILE = new Set(["pool_age", "top10", "creator_share"]);
/** The row's own pool line for a sale with no route ("The biggest pool holds …"): the status card says it. */
const POOL_LINES = ["no_pool", "pool_empty", "pool_size"];

/** The engine's reason code for the cross-check flag ("The screen price is 45% higher than what even a $1 sale gets"). */
const FLAG_REASON = "screen_above_sale";

const REASON_DOT: Record<Reason["tone"], string> = {
  good: "bg-up",
  warn: "bg-warn",
  bad: "bg-down",
  neutral: "bg-fg-3",
};

export function TokenView({
  detail,
  report,
  address,
  layout,
  header,
  onRetry,
  onSources,
}: {
  detail: TokenDetail;
  /** The wallet report, when cached (network fee estimate). */
  report: WalletReport | null;
  address: string;
  /** Phone page, the one-column card (1024 to 1279 px) or the side panel (1280 px and wider). */
  layout: "page" | "column" | "panel";
  /** The header row (back and bell on phones, the token's name in the card, close in the panel). */
  header: ReactNode;
  onRetry: () => void;
  /** Open "Where this data came from" (the credit's Sources link). */
  onSources?: () => void;
}) {
  const h = detail.holding;
  const curve = isCurve(detail.curve) ? detail.curve : null;
  const points = curve?.points ?? [];
  const lastIndex = points.length - 1;
  // The committed size (null = the whole bag) and the point under a dragging finger or a hovering mouse.
  const [selected, setSelected] = useState<number | null>(null);
  const [preview, setPreview] = useState<number | null>(null);
  const asSize = (i: number) => (i === lastIndex && points[i]!.pctOfBag >= 99.5 ? null : i);
  const shown = preview !== null ? asSize(preview) : selected;
  const [review, setReview] = useState(false);
  const reviewMounted = useMountedOnce(review);

  const noRoute = h.status === "no_buyers" || h.status === "dead";
  const showChart = curve !== null && !noRoute && points.some((p) => p.outcome === "quoted");
  const point = shown !== null ? points[shown] : null;
  const whole = point === null || point === undefined || point.pctOfBag >= 99.5;

  // The hero follows the chosen size: the whole bag (the wallet row) or one measured point.
  const received =
    point && !whole ? point.receivedUsd : point && point.receivedUsd !== null ? point.receivedUsd : h.sellNowUsd.value;
  const onScreen = point && !whole ? point.sizeUsd : (h.onScreenUsd.value ?? point?.sizeUsd ?? null);
  // On screen − the hero = the gap, to the cent as shown (the same rule as the wallet summary).
  const gap = shownGap(onScreen, received);
  const segValue: SizeOption | null =
    shown === null ? "all" : (OPTIONS.find((o) => point && near(point, o.pct))?.value ?? null);
  const options = OPTIONS.filter((o) => o.value === "all" || points.some((p) => near(p, o.pct)));
  const pick = (v: SizeOption) => {
    if (v === "all") return setSelected(null);
    const i = points.findIndex((p) => near(p, Number(v)));
    if (i >= 0) setSelected(i);
  };

  // The measured sale the hero shows: the chosen point, or for the whole bag the curve's last point (the row's own
  // full-sale quote). Its minimum out and route come from that quote only.
  const last = points[lastIndex];
  const salePoint = point && !whole ? point : last && last.pctOfBag >= 99.5 && last.outcome === "quoted" ? last : null;
  const sale: SellReview | null =
    received !== null && received > 0 && onScreen !== null
      ? {
          token: detail.token,
          sizeRaw: point && !whole ? point.sizeRaw : h.amount.raw,
          decimals: h.amount.decimals,
          pctOfBag: point && !whole ? point.pctOfBag : 100,
          receivedUsd: received,
          onScreenUsd: onScreen,
          at: point && !whole ? point.at : h.quote.kind === "quoted" ? h.quote.at : detail.snapshotAt,
          minReceived: salePoint?.minReceived ?? null,
          route: salePoint?.route ?? null,
        }
      : null;
  // The network fee for one sale: the token's own estimate (sent with the token, so a page opened directly has it),
  // else the wallet report's.
  const feePerSale = detail.fees?.networkFeePerSaleLamports?.value ?? (report ? networkFeePerSale(report) : null);
  const feePerSaleUsd = detail.fees?.networkFeePerSaleUsd?.value ?? (report ? networkFeePerSaleUsd(report) : null);
  // "What we see": the row's own lines first, then the token page's (the engine already starts with the row's).
  // The cross-check flag shows its label and its line under the hero, so "What we see" leaves that line out.
  const flag = h.screenAboveSmallSale ? { text: h.reasons.find((r) => r.code === FLAG_REASON)?.text ?? null } : null;
  // With no route, the status card says why and what the biggest pool holds, so the row's own "No route came back…"
  // and pool lines leave "What we see". Pool age, top 10 and creator share are in the tiles.
  const poolLine = noRoute ? (h.reasons.find((r) => POOL_LINES.includes(r.code)) ?? null) : null;
  const reasons = mergeReasons(h.reasons, detail.reasons).filter(
    (r) =>
      (!flag?.text || r.code !== FLAG_REASON) &&
      !IN_A_TILE.has(r.code) &&
      !(noRoute && (POOL_LINES.includes(r.code) || r.code === "no_route")),
  );
  const atLeast = salePoint ? atLeastWords(salePoint.minReceived) : null;

  const quoteNote = curve
    ? `${points.length} quotes, ${formatUtc(curve.at)}`
    : h.quote.kind === "no_route"
      ? `Quote tried ${formatUtc(h.quote.at)}`
      : h.quote.kind === "quoted"
        ? `Quoted ${formatUtc(h.quote.at)}`
        : h.quote.kind === "error"
          ? `Quote failed ${formatUtc(h.quote.at)}`
          : undefined;

  const price = detail.price.usd.value;
  const change = detail.price.change24hPct.value;
  // Inside a desktop card (the one column or the panel): no side padding of its own.
  const panel = layout !== "page";
  const column = layout === "column";
  // Cards sit one step lighter inside the desktop card (which is surface 1).
  const card = panel ? "bg-surface-2" : "bg-surface-1";
  const onScreenLine = (
    <p className="text-callout text-fg-2">
      On screen {onScreen === null ? NOT_AVAILABLE : formatUsd(onScreen)}
      {gap !== null ? (
        <>
          {" · "}
          <span className={`font-medium ${gap >= 0 ? "text-down" : "text-up"}`}>{formatLoss(gap)}</span>
        </>
      ) : null}
    </p>
  );
  const action = (
    <BottomAction
      status={h.status}
      sale={sale}
      onReview={() => setReview(true)}
      className={column ? "w-[280px] shrink-0" : "w-full"}
    />
  );
  const credit = <Attribution note={quoteNote} onSources={onSources} className={column ? "" : "text-center"} />;

  return (
    <div
      className={`flex flex-col ${column ? "gap-6" : panel ? "gap-4" : "gap-6"}`}
      data-testid="token-view"
      data-status={h.status}
    >
      {header}
      <div className={`flex flex-col gap-1 ${panel ? "" : "px-2"}`}>
        <p className="text-body font-medium text-fg-1">
          You hold {formatTokenAmount(h.amount.raw, h.amount.decimals)} {detail.token.symbol}
          {detail.example ? (
            <span className="ml-2 rounded-pill bg-surface-3 px-2 py-1 align-middle text-footnote font-medium text-fg-1">
              Example amount
            </span>
          ) : null}
        </p>
        <p className="text-callout text-fg-2">
          Price {price === null ? NOT_AVAILABLE : formatPrice(price)}
          {change !== null ? (
            <>
              {" · "}
              <span className={`font-medium ${change >= 0 ? "text-up" : "text-down"}`}>
                {formatPctChange(change)} in 24h
              </span>
            </>
          ) : null}
        </p>
      </div>

      <section
        aria-labelledby="sale-h"
        className={`flex flex-col gap-2 ${panel ? "" : "px-2 pt-2"}`}
        data-testid="token-hero"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="sale-h" className="text-callout text-fg-2">
            If you sold {sizeWords(point && !whole ? point.pctOfBag : 100)} now
          </h2>
          {column ? null : <StatusPill status={h.status} />}
        </div>
        <HeroValue value={received} countKey={`token:${address}:${detail.token.mint}`} />
        {column ? (
          // The whole bag's % real and status in one pill, on the right of the On screen line.
          <div className="flex items-center justify-between gap-4">
            {onScreenLine}
            <PctStatusPill h={h} size="lg" />
          </div>
        ) : (
          onScreenLine
        )}
        {atLeast && showChart ? (
          <p className="text-footnote text-fg-2" data-testid="at-least">
            {atLeast}
          </p>
        ) : null}
        {flag ? (
          <p className="flex items-start gap-2 pt-1 text-callout text-fg-2" data-testid="cross-check-flag">
            <Icon name="warning" size={18} className="mt-0.5 shrink-0 text-warn" />
            <span>
              <span className="font-medium text-warn">{SCREEN_ABOVE_SMALL_SALE_LABEL}.</span>
              {flag.text ? ` ${flag.text}` : null}
            </span>
          </p>
        ) : null}
      </section>

      <StatusCard detail={detail} onRetry={onRetry} card={card} poolLine={poolLine?.text ?? null} />
      {!curve &&
      !noRoute &&
      (h.status === "sells_in_full" || h.status === "price_slips" || h.status === "lookalike") ? (
        <CurveUnavailable curve={detail.curve} card={card} />
      ) : null}

      {showChart && curve ? (
        <>
          {options.length > 1 ? (
            <div className="flex flex-col gap-3">
              <p className={`text-callout text-fg-2 ${panel ? "" : "px-2"}`}>
                Selling this much of your {detail.token.symbol}
              </p>
              <Segmented
                label={`Selling this much of your ${detail.token.symbol}`}
                options={options}
                value={segValue}
                onChange={pick}
                track={column ? "bg-surface-2" : undefined}
              />
            </div>
          ) : null}
          <ExitDoorChart
            points={points}
            door={h.exitDoor}
            selected={shown ?? lastIndex}
            onSelect={(i) => setSelected(asSize(i))}
            onPreview={setPreview}
            symbol={detail.token.symbol}
            card={card}
            wide={column}
            footer={salePoint?.route ? <RouteDetails route={salePoint.route} inset={!column} /> : null}
          />
        </>
      ) : null}

      <Tiles tiles={detail.tiles} layout={layout} card={card} />
      {/* Below 1280 px the pool activity follows the tiles; from 1280 px it sits under the holdings list instead. */}
      {layout !== "panel" && detail.poolActivity ? (
        <PoolActivityCard activity={detail.poolActivity} name={detail.token.name} card={card} />
      ) : null}
      <WhatWeSee reasons={reasons} card={card} inset={!column} />
      {AI_LINE_ENABLED && detail.ai ? <AiCard text={detail.ai.text} label={detail.ai.label} card={card} /> : null}

      {column ? (
        // The credit on the left, the action on the right.
        <footer className="flex items-center justify-between gap-6" data-testid="token-foot">
          {credit}
          {action}
        </footer>
      ) : (
        <>
          <footer className="flex flex-col items-center px-4 pt-2 text-center">{credit}</footer>
          {action}
        </>
      )}

      {reviewMounted ? (
        <Suspense fallback={null}>
          <ReviewSellSheet
            open={review}
            onClose={() => setReview(false)}
            review={sale}
            holding={h}
            address={address}
            networkFeeLamports={feePerSale}
            networkFeeUsd={feePerSaleUsd}
          />
        </Suspense>
      ) : null}
    </div>
  );
}

function BottomAction({
  status,
  sale,
  onReview,
  className,
}: {
  status: TokenDetail["holding"]["status"];
  sale: SellReview | null;
  onReview: () => void;
  className: string;
}) {
  if (status === "no_buyers") {
    return (
      <Link to="/watch" className={buttonClass("quiet", "control", className)} data-testid="alert-buyers">
        Alert me if buyers return
      </Link>
    );
  }
  if (!sale || status === "dead" || status === "unavailable") return null;
  return (
    <button
      type="button"
      onClick={onReview}
      onPointerEnter={() => void loadReview()}
      onFocus={() => void loadReview()}
      className={buttonClass("primary", "control", className)}
      data-testid="sell-action"
    >
      Review sell
    </button>
  );
}

const notTradable = (h: TokenDetail["holding"]) =>
  h.quote.kind === "no_route" && h.quote.noRouteReason === "not_tradable";

/** The card that replaces the chart when a sale would not work, or flags a lookalike. */
function StatusCard({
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

/** The row's own "What we see" lines, then the token page's, each code once. */
function mergeReasons(row: Reason[], page: Reason[]): Reason[] {
  const seen = new Set<string>();
  return [...row, ...page].filter((r) => (seen.has(r.code) ? false : (seen.add(r.code), true)));
}

/** The exit-door curve could not be drawn: say why ("Not available" and the engine's note), never an empty chart. */
function CurveUnavailable({ curve, card }: { curve: TokenDetail["curve"]; card: string }) {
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

function Tiles({ tiles, layout, card }: { tiles: Tile[]; layout: "page" | "column" | "panel"; card: string }) {
  if (!tiles.length) return null;
  const column = layout === "column";
  return (
    // The engine sends six tiles: two rows of three on the desktop card and panel, three rows of two on a phone.
    <dl
      className={`grid gap-2 ${column ? "grid-cols-3" : layout === "panel" ? "grid-cols-2 xl:grid-cols-3" : "grid-cols-2"}`}
      data-testid="tiles"
    >
      {tiles.map((t) => {
        const v = tileValue(t);
        const caption = tileFlag(t);
        return (
          <div
            key={t.id}
            className={`flex min-w-0 flex-col gap-1 ${column ? "rounded-[16px] px-4 py-3.5" : "rounded-tile p-4"} ${card}`}
            data-tile={t.id}
          >
            <dt className="text-footnote text-fg-2">{t.label}</dt>
            <dd className={v === null ? "text-callout text-fg-2" : "text-[20px] font-semibold leading-6 text-fg-1"}>
              {v ?? NOT_AVAILABLE}
            </dd>
            {t.idle && v !== null ? (
              // A pool that claims money but did not trade: its figure is what a sale could reach (the wallet's figure).
              <dd className="text-footnote text-warn" data-testid="tile-idle">
                {IDLE_POOL_LABEL}
              </dd>
            ) : null}
            {caption ? (
              // The engine's flag for this number: a warn dot and its words, under the value.
              <dd className="flex items-start gap-1.5 pt-1 text-footnote text-warn" data-testid="tile-flag">
                <span aria-hidden className="mt-[5px] size-1.5 shrink-0 rounded-pill bg-warn" />
                {caption}
              </dd>
            ) : null}
          </div>
        );
      })}
    </dl>
  );
}

function WhatWeSee({ reasons, card, inset }: { reasons: Reason[]; card: string; inset: boolean }) {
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

/** The labelled AI line (kept for later; AI_LINE_ENABLED is off). */
function AiCard({ text, label, card }: { text: string; label: string; card: string }) {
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
