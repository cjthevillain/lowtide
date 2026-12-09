/**
 * One token inside a wallet: what you hold, what a sale of a chosen size pays now, the exit-door curve, the tiles and
 * "What we see". Used as the phone page, as the one-column token card from 1024 to 1279 px and as the side panel from
 * 1280 px. Rows with no buyers, a dead pool, a lookalike or a failed quote each get their own card instead of a chart
 * that would mislead.
 */
import { Suspense, lazy, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { ExitCurve, Reason, TokenDetail, WalletReport } from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { formatTokenAmountShort, formatUtc, shownGap } from "@/lib/format";
import { networkFeePerSale } from "../data/report";
import type { SellReview } from "../sheets/ReviewSellSheet";
import { useMountedOnce } from "../ui/lazy";
import { buttonClass } from "../ui/primitives";
import { curveCount } from "./curve-note";
import { LocalTime } from "../ui/LocalTime";
import { ExitDoorChart } from "./ExitDoorChart";
import { PoolActivityCard } from "./PoolActivity";
import { Receipt } from "./Receipt";
import { saleOfHolding, saleOfPoint, type ReceiptContext } from "./receipt-rows";
import { SaleSlider } from "./SaleSlider";
import { isTestSale, testSaleUsd } from "./sale-steps";
import { CurveUnavailable, StatusCard, WhatWeSee } from "./TokenCards";
import { HoldingLines, SaleHero } from "./TokenHero";
import { Tiles } from "./TokenTiles";

// The review sheet loads on the first tap of Review sale, or when the finger reaches it.
const loadReview = () => import("../sheets/ReviewSellSheet");
const ReviewSellSheet = lazy(() => loadReview().then((m) => ({ default: m.ReviewSellSheet })));

/** The sell slider needs at least this many sizes; with fewer there is no picker. */
const SLIDER_MIN_POINTS = 3;
const isCurve = (c: TokenDetail["curve"]): c is ExitCurve => "points" in c;

/** "What we see" lines the token page shows elsewhere: in a tile (pool age, top 10, creator share). */
const IN_A_TILE = new Set(["pool_age", "top10", "creator_share"]);
/** The row's own pool line for a sale with no route ("The biggest pool holds …"): the status card says it. */
const POOL_LINES = ["no_pool", "pool_empty", "pool_size"];

/** The engine's reason code for the cross-check flag ("The screen price is 45% higher than what even a $1 sale gets"). */
const FLAG_REASON = "screen_above_sale";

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
  // While the slider drags, every number follows at once; after the first pick, changes glide for 160 ms.
  const [dragging, setDragging] = useState(false);
  const [moved, setMoved] = useState(false);
  const asSize = (i: number) => (i === lastIndex && points[i]!.pctOfBag >= 99.5 ? null : i);
  const shown = preview !== null ? asSize(preview) : selected;
  const commit = (i: number) => {
    setMoved(true);
    setSelected(asSize(i));
  };
  const previewAt = (i: number | null) => {
    if (i !== null) setMoved(true);
    setPreview(i);
  };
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
  const shownIndex = shown ?? lastIndex;
  const testSale = shown !== null && isTestSale(points, shownIndex) ? testSaleUsd(points[shownIndex]!) : null;

  // The receipt for the size shown, from that size's own quote; for the whole bag with the hero's own figures. With no
  // curve, Review sale still gets the wallet row's whole-bag quote.
  const decimals = h.amount.decimals;
  const symbol = detail.token.symbol;
  const receiptSale = showChart
    ? saleOfPoint(
        points,
        shownIndex,
        decimals,
        symbol,
        whole && onScreen !== null ? { sizeUsd: onScreen, receivedUsd: received } : null,
      )
    : saleOfHolding(h, `${formatTokenAmountShort(h.amount.raw, decimals)} ${symbol}`);
  const sale: SellReview | null =
    receiptSale && received !== null && received > 0 && onScreen !== null
      ? { token: detail.token, sizeRaw: receiptSale.sizeRaw, decimals, receipt: receiptSale }
      : null;
  // The network fee for one sale: the token's own estimate (sent with the token, so a page opened directly has it),
  // else the wallet report's.
  const walletFee = report ? networkFeePerSale(report) : null;
  const feePerSale = detail.fees?.networkFeePerSaleLamports.value ?? walletFee?.lamports ?? null;
  const feePerSaleUsd = detail.fees?.networkFeePerSaleUsd.value ?? walletFee?.usd ?? null;
  const receiptCtx: ReceiptContext = {
    symbol,
    decimals,
    transferBps: h.transferFeeBps.value,
    networkFeeLamports: feePerSale,
    networkFeeUsd: feePerSaleUsd,
  };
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

  const quoteAt = curve ? curve.at : h.quote.kind === "not_quoted" ? null : h.quote.at;
  const quoteWords = curve
    ? `${curveCount(points)}, `
    : h.quote.kind === "no_route"
      ? "Quote tried "
      : h.quote.kind === "quoted"
        ? "Quoted "
        : h.quote.kind === "error"
          ? "Quote failed "
          : null;
  const quoteNote =
    quoteWords !== null && quoteAt ? (
      <>
        {quoteWords}
        <LocalTime iso={quoteAt} utc={formatUtc(quoteAt)} />
      </>
    ) : undefined;

  // Inside a desktop card (the one column or the panel): no side padding of its own.
  const panel = layout !== "page";
  const column = layout === "column";
  // Cards sit one step lighter inside the desktop card (which is surface 1).
  const card = panel ? "bg-surface-2" : "bg-surface-1";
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
      <HoldingLines detail={detail} panel={panel} />

      <SaleHero
        detail={detail}
        address={address}
        received={received}
        onScreen={onScreen}
        gap={gap}
        pctOfBag={point && !whole ? point.pctOfBag : 100}
        testSaleUsd={testSale}
        countMs={dragging ? 0 : moved ? 160 : 900}
        holdHeight={showChart && points.length >= SLIDER_MIN_POINTS}
        flag={flag}
        panel={panel}
        column={column}
      />

      <StatusCard detail={detail} onRetry={onRetry} card={card} poolLine={poolLine?.text ?? null} />
      {!curve &&
      !noRoute &&
      (h.status === "sells_in_full" || h.status === "price_slips" || h.status === "lookalike") ? (
        <CurveUnavailable curve={detail.curve} card={card} />
      ) : null}

      {showChart && curve ? (
        <>
          {points.length >= SLIDER_MIN_POINTS ? (
            <div className={panel ? "" : "px-2"}>
              <SaleSlider
                points={points}
                door={h.exitDoor}
                value={shownIndex}
                symbol={symbol}
                decimals={decimals}
                ring={panel ? "var(--color-surface-1)" : "var(--color-bg)"}
                onPreview={previewAt}
                onCommit={commit}
                onDrag={setDragging}
              />
            </div>
          ) : null}
          <ExitDoorChart
            points={points}
            door={h.exitDoor}
            selected={shownIndex}
            onSelect={commit}
            onPreview={previewAt}
            symbol={symbol}
            card={card}
            wide={column}
          />
          {receiptSale ? <Receipt sale={receiptSale} ctx={receiptCtx} card={card} /> : null}
        </>
      ) : null}

      <Tiles tiles={detail.tiles} layout={layout} card={card} />
      {/* Below 1280 px the pool activity follows the tiles; from 1280 px it sits under the holdings list instead. */}
      {layout !== "panel" && detail.poolActivity ? (
        <PoolActivityCard activity={detail.poolActivity} name={detail.token.name} card={card} />
      ) : null}
      <WhatWeSee reasons={reasons} card={card} inset={!column} />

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
            address={address}
            ctx={receiptCtx}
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
      Review sale
    </button>
  );
}

/** The row's own "What we see" lines, then the token page's, each code once. */
function mergeReasons(row: Reason[], page: Reason[]): Reason[] {
  const seen = new Set<string>();
  return [...row, ...page].filter((r) => (seen.has(r.code) ? false : (seen.add(r.code), true)));
}
