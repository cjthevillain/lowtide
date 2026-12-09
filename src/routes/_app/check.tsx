/**
 * Check before you buy: a round trip (buy, then sell straight back, if the price stays the same). Its state is
 * useCheckFlow; this file lays it out. Data: GET /api/token-info/$mint (what the token is, its CoinGecko price and pools, before any quote), then
 * GET /api/check?mint=&usd=. Steps live in the URL: no token yet, ?mint= (token info and the amount), ?mint=&usd=
 * (the result). A pasted token gets its amount step only once its token info is here.
 *
 * With no token picked, the starting screen (CheckStart): the address field, the last checks on this device, and
 * lists to start from (the wallet in view, then GET /api/market-lists: CoinGecko's Solana trending and new pools).
 * A tap on a list, a pasted token or a link without an amount runs Check at $100; no quote is asked for before.
 */
import { HelpLink } from "@/components/shell/HelpLink";
import { Suspense, lazy, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ROUND_TRIP_MAX_USD, USDC_MINT, isSolanaAddress, roundTripNothingToCheck } from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { Icon } from "@/components/Icon";
import { SourceHealthSlot } from "@/components/SourceHealthBanner";
import { formatUtc } from "@/lib/format";
import { LocalTime } from "@/components/app/ui/LocalTime";
import { AmountStep } from "@/components/app/check/AmountStep";
import { CheckVerdict, CheckVerdictSkeleton } from "@/components/app/check/CheckVerdict";
import { RoundTripResult, SameAsBase } from "@/components/app/check/RoundTripResult";
import { TokenInfoCard, TokenInfoSkeleton } from "@/components/app/check/TokenInfoCard";
import { TokenCard, TokenPickerSheet } from "@/components/app/check/TokenPicker";
import { CheckStart } from "@/components/app/check/CheckStart";
import { START_USD } from "@/components/app/check/MarketRow";
import { useCheckFlow } from "@/components/app/check/useCheckFlow";
import { LoadErrorState } from "@/components/app/report/States";
import { useMountedOnce } from "@/components/app/ui/lazy";
import { Skeleton, TokenLogo, buttonClass } from "@/components/app/ui/primitives";

/**
 * `mint` as in the link: a token address, or text that is not one (the page says so under the field). A token with no
 * amount in the link is checked at START_USD at once, every way in; `step=amount` (from "Change the amount") and an
 * amount that is not valid open the amount step instead.
 */
type Search = { mint?: string; usd?: number; step?: "amount" };

export const Route = createFileRoute("/_app/check")({
  validateSearch: (s: Record<string, unknown>): Search => {
    // An older link wrote the address JSON-quoted ("%22…%22"): the same address.
    const text = typeof s.mint === "string" ? s.mint.trim().replace(/^"(.*)"$/, "$1") : "";
    const mint = text ? text.slice(0, 100) : undefined;
    const token = !!mint && isSolanaAddress(mint);
    const n = Number(s.usd);
    const usd = token && n > 0 && n <= ROUND_TRIP_MAX_USD ? Math.round(n * 100) / 100 : undefined;
    // Once validated, the link is written back without a bad amount: say amount step in it, or it would read as none.
    const step = token && usd === undefined && (s.step === "amount" || s.usd !== undefined) ? "amount" : undefined;
    // A token with no amount is quoted at $100 at once; USDC has no round trip to quote, so it stays before Review.
    return {
      mint,
      usd: usd ?? (token && !step && mint !== USDC_MINT ? START_USD : undefined),
      ...(step ? { step } : {}),
    };
  },
  head: () => ({ meta: [{ title: "Check before you buy · Lowtide" }] }),
  component: CheckPage,
});

const TITLE = "Check before you buy";

/** Where each copy of the verdict shows: below 1280 px; from 1280 px and 900 px tall; from 1280 px and shorter. */
const VERDICT_AT = {
  narrow: "xl:hidden",
  tall: "hidden xl:[@media(height>=900px)]:flex",
  short: "hidden xl:[@media(height<900px)]:flex",
} as const;

// "Where this data came from" loads only when it is first opened.
const SourcesSheet = lazy(() =>
  import("@/components/app/sheets/SourcesSheet").then((m) => ({ default: m.SourcesSheet })),
);

function CheckPage() {
  const flow = useCheckFlow(Route.useSearch());
  const { mint, usd, check, info, infoData, lists, start, choice } = flow;
  const [sources, setSources] = useState(false);
  const sourcesMounted = useMountedOnce(sources);
  const openSources = () => setSources(true);

  const infoBody = infoData ? (
    <TokenInfoCard info={infoData} />
  ) : info.status === "error" && info.error ? (
    <LoadErrorState
      error={info.error}
      what="this token"
      pasted
      onRetry={info.reload}
      offerExample={false}
      extra={
        <button type="button" onClick={flow.openPicker} className={buttonClass("secondary")}>
          Pick another token
        </button>
      }
    />
  ) : mint ? (
    <TokenInfoSkeleton />
  ) : null;

  // The verdict: under the token picker, folded, up to 1279 px (the right column is too narrow for it there); at the
  // top of the right column from 1280 px, open in a window 900 px tall or more and folded in a shorter one, so the
  // round trip under it still starts on a laptop's first screen. CSS shows one of the three, so the server's page is
  // already the right one and nothing swaps after load. Hidden when the token info failed; About this token shows its
  // own error.
  const verdict = (at: keyof typeof VERDICT_AT) => {
    const wide = at !== "narrow";
    const open = at === "tall";
    const className = VERDICT_AT[at];
    if (infoData?.verdict) return <CheckVerdict info={infoData} wide={wide} open={open} className={className} />;
    return mint && !infoData && info.status !== "error" ? (
      <CheckVerdictSkeleton wide={wide} open={open} className={className} />
    ) : null;
  };

  // A quote time only when a quote came back: USDC's round trip asks Jupiter for nothing, and a round trip whose
  // quotes all failed has nothing quoted to date.
  const anyQuoted = !!check && !roundTripNothingToCheck(check) && check.rows.some((r) => r.backOutUsd.value !== null);
  const note = (
    <>
      Buy and sell quotes: Jupiter
      {anyQuoted ? (
        <>
          {" · Quoted "}
          <LocalTime iso={check!.snapshotAt} utc={formatUtc(check!.snapshotAt)} />
        </>
      ) : null}
    </>
  );
  const credit = (
    <Attribution quotes={false} note={note} onSources={openSources} className="text-center lg:text-right" />
  );
  // What fed this screen: the market lists (starting screen), the token info and the round trip, as already loaded.
  const sourcesSheet = sourcesMounted ? (
    <Suspense fallback={null}>
      <SourcesSheet
        open={sources}
        onClose={() => setSources(false)}
        input={{
          screen: "check",
          lists: start ? lists.data : null,
          info: start ? null : infoData,
          check: check && mint && check.token.mint === mint ? check : null,
        }}
        onRetry={flow.retry}
      />
    </Suspense>
  ) : null;

  const resultBody =
    mint && usd ? (
      check ? (
        <RoundTripResult check={check} />
      ) : flow.result.status === "error" && flow.result.error ? (
        <LoadErrorState error={flow.result.error} what="this round trip" onRetry={flow.result.reload} />
      ) : (
        <div className="flex flex-col gap-4" aria-busy="true" data-testid="check-loading">
          <p className="sr-only" role="status">
            Getting buy and sell quotes
          </p>
          <Skeleton className="h-5 w-64 rounded-tile" />
          <Skeleton className="h-15 w-48 rounded-tile" />
          <Skeleton className="h-5 w-40 rounded-tile" />
          <Skeleton className="mt-4 h-48 w-full rounded-card" />
        </div>
      )
    ) : null;

  const pickerSheet = (
    <TokenPickerSheet
      open={flow.picker}
      onClose={flow.closePicker}
      choices={flow.choices}
      onPick={flow.pick}
      checking={flow.checking}
      known={flow.atHand}
    />
  );
  const startScreen = (
    <CheckStart
      wallet={flow.wallet.data}
      lists={lists}
      onCheck={flow.runCheck}
      onPaste={(m) => flow.pick(m, "field")}
      checking={flow.checking}
      known={flow.atHand}
      invalid={flow.badMint}
    />
  );
  // Phones show the result as its own step, with a back button to the amount; from 1024 px the amount and the result
  // sit side by side. CSS picks one, so the server's page is already the right one. A pasted token still being looked
  // up stays on the starting screen, and a token whose info failed shows why, with no round trip (unless one came back).
  const infoFailed = info.status === "error" && !flow.known && !check;
  const resultStep = Boolean(mint && usd) && !start && !infoFailed;
  // USDC's round trip would trade USDC for USDC: there is nothing to check, whatever the amount.
  const sameAsBase = mint === USDC_MINT;
  const loadingInfo = Boolean(mint) && !infoData && info.status !== "error";
  const loadingResult = resultStep && !check && flow.result.status !== "error";

  return (
    <>
      {resultStep ? (
        <header className="grid min-h-14 grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-2 lg:hidden">
          <button
            type="button"
            onClick={flow.toAmount}
            aria-label="Change the amount"
            className="flex size-11 items-center justify-center rounded-pill bg-surface-2 text-fg-1 hover:bg-surface-3"
          >
            <Icon name="back" size={20} />
          </button>
          <div className="flex min-w-0 items-center justify-center gap-2">
            {choice?.token ? <TokenLogo token={choice.token} size={28} /> : null}
            <p className="truncate text-body font-semibold text-fg-1">{choice?.token?.name ?? "Token"}</p>
            {choice?.token ? <span className="shrink-0 text-callout text-fg-2">{choice.token.symbol}</span> : null}
          </div>
          <span />
        </header>
      ) : null}
      <header
        className={`min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-1 px-2 lg:flex lg:px-0 ${resultStep ? "hidden" : "flex"}`}
      >
        <h1 className={`text-fg-1 ${resultStep ? "sr-only lg:not-sr-only lg:text-title" : "text-title"}`}>{TITLE}</h1>
        <div className="hidden items-center gap-4 lg:flex">
          {credit}
          <HelpLink />
        </div>
        {start ? (
          <Attribution
            quotes="Buy and sell quotes: Jupiter"
            onSources={openSources}
            size="small"
            className="w-full lg:hidden"
          />
        ) : null}
      </header>
      <SourceHealthSlot />
      {flow.redirectNote ? (
        // As wide as the column under it (the left one from 1024 px).
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-[minmax(0,440px)_minmax(0,1fr)]">
          <p
            className="flex items-start gap-3 text-pretty rounded-tile bg-accent-tint px-4 py-3 text-callout text-fg-1"
            data-testid="mint-note"
          >
            <Icon name="info" size={20} className="mt-0.5 shrink-0 text-accent" />
            That’s a token address, so it opened in Check.
          </p>
        </div>
      ) : null}
      {start ? (
        startScreen
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2 xl:grid-cols-[minmax(0,440px)_minmax(0,1fr)]">
          <section
            aria-label="Amount"
            className={`flex-col gap-6 lg:flex lg:rounded-card lg:bg-surface-1 lg:p-6 ${resultStep ? "hidden" : "flex"}`}
          >
            <div className="flex flex-col gap-3">
              <TokenCard choice={choice!} onOpen={flow.openPicker} />
              {verdict("narrow")}
              {infoBody}
            </div>
            {flow.known && sameAsBase ? (
              // Known from the mint alone, so it is said before Review and there is no amount to pick. From 1024 px
              // the round-trip card on the right says it.
              <SameAsBase className="lg:hidden" />
            ) : flow.known ? (
              <AmountStep
                amount={flow.amount}
                setAmount={flow.setAmount}
                onReview={flow.review}
                busy={flow.result.status === "loading" || flow.result.refreshing}
              />
            ) : null}
          </section>
          {infoFailed ? null : (
            <div className={`flex-col gap-6 lg:flex ${resultStep ? "flex" : "hidden"}`}>
              {verdict("tall")}
              {verdict("short")}
              <section
                aria-label="Round trip"
                aria-busy={flow.result.refreshing || undefined}
                className="lg:rounded-card lg:bg-surface-1 lg:p-6"
              >
                {resultBody ??
                  (sameAsBase ? (
                    <SameAsBase />
                  ) : (
                    <p className="text-center text-callout text-fg-2">
                      Pick an amount and press Check to see what comes back, if the price stays the same.
                    </p>
                  ))}
              </section>
              {/* Phones open on the result, so the verdict comes with it there too (the amount step is hidden). It sits
                  under the round trip and shows once it is in: no skeleton above the numbers to shrink and pull them up. */}
              {infoData?.verdict ? <CheckVerdict info={infoData} wide={false} className="lg:hidden" /> : null}
            </div>
          )}
        </div>
      )}
      {/* Phones: the credit waits until the token and the round trip have loaded. Painted with the skeletons, it sat
          inside the first screen and was then pushed below it, which counted as a layout shift. */}
      {start || loadingInfo || loadingResult ? null : <footer className="mt-auto pt-6 lg:hidden">{credit}</footer>}
      {pickerSheet}
      {sourcesSheet}
    </>
  );
}
