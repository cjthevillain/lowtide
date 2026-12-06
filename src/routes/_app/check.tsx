/**
 * Check before you buy: a round trip (buy, then sell straight back, if the price stays the same).
 * Data: GET /api/token-info/$mint (what the token is, its CoinGecko price and pools, before any quote), then
 * GET /api/check?mint=&usd=. Steps live in the URL: no token yet, ?mint= (token info and the amount), ?mint=&usd=
 * (the result). A pasted token gets its amount step only once its token info is here.
 *
 * With no token picked, the starting screen (CheckStart): the address field, the last checks on this device, and
 * lists to start from (the wallet in view, then GET /api/market-lists: CoinGecko's Solana trending and new pools).
 * A tap on a list runs Check at $100; no quote is asked for before.
 */
import { Suspense, lazy, useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  COINGECKO_API_URL,
  ROUND_TRIP_MAX_USD,
  isSolanaAddress,
  type MarketLists,
  type RoundTripCheck,
  type SourceHealth,
  type TokenInfo,
} from "@/contracts/client";
import { Attribution, SourcesLink } from "@/components/Attribution";
import { Icon } from "@/components/Icon";
import { SourceHealthSlot, usePublishSourceHealth } from "@/components/SourceHealthBanner";
import { formatUtc } from "@/lib/format";
import { api, keys } from "@/components/app/data/api";
import { useSession } from "@/components/app/data/session";
import { clearMintRedirect, mintRedirectedTo } from "@/components/app/data/mint-redirect";
import { load, peek, useResource } from "@/components/app/data/store";
import { useWalletResource } from "@/components/app/data/wallet";
import { AmountStep } from "@/components/app/check/AmountStep";
import { RoundTripResult } from "@/components/app/check/RoundTripResult";
import { choiceFromInfo, tokenChoices, type TokenChoice } from "@/components/app/check/token-choice";
import { TokenInfoCard, TokenInfoSkeleton } from "@/components/app/check/TokenInfoCard";
import { TokenCard, TokenPickerSheet } from "@/components/app/check/TokenPicker";
import { CheckStart, type StartProps } from "@/components/app/check/CheckStart";
import { rememberCheck } from "@/components/app/check/recent";
import { LoadErrorState } from "@/components/app/report/States";
import { useIsDesktop, useIsTablet, useIsWide } from "@/components/app/ui/motion";
import { useMountedOnce } from "@/components/app/ui/lazy";
import { Skeleton, TokenLogo, buttonClass } from "@/components/app/ui/primitives";

/** `mint` as in the link: a token address, or text that is not one (the page says so under the field). */
type Search = { mint?: string; usd?: number };

export const Route = createFileRoute("/_app/check")({
  validateSearch: (s: Record<string, unknown>): Search => {
    const mint = typeof s.mint === "string" && s.mint.trim() ? s.mint.trim().slice(0, 100) : undefined;
    const usd = Number(s.usd);
    return {
      mint,
      usd:
        mint && isSolanaAddress(mint) && usd > 0 && usd <= ROUND_TRIP_MAX_USD ? Math.round(usd * 100) / 100 : undefined,
    };
  },
  head: () => ({ meta: [{ title: "Check before you buy · Lowtide" }] }),
  component: CheckPage,
});

const NO_SOURCES: SourceHealth[] = [];
const TITLE = "Check before you buy";

// "Where this data came from" loads only when it is first opened.
const SourcesSheet = lazy(() =>
  import("@/components/app/sheets/SourcesSheet").then((m) => ({ default: m.SourcesSheet })),
);

function CheckPage() {
  const { mint: asked, usd } = Route.useSearch();
  // A link whose mint is not a Solana address: the starting screen, with the error under the field.
  const mint = asked && isSolanaAddress(asked) ? asked : undefined;
  const badMint = asked && !mint ? asked : null;
  const navigate = useNavigate({ from: "/check" });
  const desktop = useIsDesktop();
  const wide = useIsWide();
  const tablet = useIsTablet();
  const inView = useSession((s) => s.walletInView);
  // Tokens to pick from: the wallet opened in this tab, if its report is already here (no extra request).
  const wallet = useWalletResource(inView, false);
  const choices = tokenChoices(wallet.data);
  const result = useResource<RoundTripCheck>(mint && usd ? keys.check(mint, usd) : null, (s) =>
    api.check(mint!, usd!, s),
  );
  // What the token is, before any quote (cached by the server for a minute; free to ask again).
  const info = useResource<TokenInfo>(mint ? keys.tokenInfo(mint) : null, (s) => api.tokenInfo(mint!, s));
  const [amount, setAmount] = useState(usd ? String(usd) : "500");
  const [picker, setPicker] = useState(false);
  // A pasted address stays where it was pasted ("Checking…") until its token info is here (or has failed, which the
  // page then explains); a token picked from a list, or one already looked up in this tab, moves on at once.
  const [checking, setChecking] = useState<string | null>(null);
  const infoHere = Boolean(info.data && info.data.token.mint === mint);
  // The starting screen: no token yet, or a token pasted on it that is still being looked up.
  const start = !mint || (checking === mint && !picker && !infoHere && info.status !== "error");
  const lists = useResource<MarketLists>(start ? keys.marketLists() : null, (s) => api.marketLists(s));
  const retry = result.data ? result.reload : mint ? info.reload : lists.reload;
  usePublishSourceHealth(
    result.data?.sourceHealth ??
      info.data?.sourceHealth ??
      (start ? lists.data?.sourceHealth : undefined) ??
      NO_SOURCES,
    retry,
  );
  const [sources, setSources] = useState(false);
  const sourcesMounted = useMountedOnce(sources);
  const openSources = () => setSources(true);
  // A token address opened as a wallet was sent here: say so on this visit, until the next check or navigation.
  const [redirectNote, setRedirectNote] = useState(() => mintRedirectedTo());
  useEffect(() => clearMintRedirect(), []);
  if (redirectNote !== null && (redirectNote !== mint || usd !== undefined)) setRedirectNote(null);

  const check = result.data;
  // "Recently checked": each result that comes back is kept on this device (the last three).
  useEffect(() => {
    if (check && mint && usd && check.token.mint === mint && check.selectedUsd === usd) rememberCheck(check);
  }, [check, mint, usd]);
  const held = mint ? choices.find((c) => c.mint === mint) : undefined;
  const infoData = info.data && info.data.token.mint === mint ? info.data : null;
  const choice: TokenChoice | null = mint
    ? infoData
      ? { ...choiceFromInfo(infoData), ...(held ? { priceUsd: held.priceUsd ?? infoData.price.usd.value } : {}) }
      : (held ?? { mint, token: check && check.token.mint === mint ? check.token : null, priceUsd: null })
    : null;
  // A pasted token gets the amount step once we know what it is; a token from the wallet in view straight away.
  const known = Boolean(held || infoData);
  const infoBody = infoData ? (
    <TokenInfoCard info={infoData} />
  ) : info.status === "error" && info.error ? (
    <LoadErrorState
      error={info.error}
      what="this token"
      onRetry={info.reload}
      offerExample={false}
      extra={
        <button type="button" onClick={() => setPicker(true)} className={buttonClass("secondary")}>
          Pick another token
        </button>
      }
    />
  ) : mint ? (
    <TokenInfoSkeleton />
  ) : null;

  // Always fresh quotes for a review, a list tap or a recent check opened again.
  const runCheck = (m: string, value: number) => {
    load(keys.check(m, value), (s) => api.check(m, value, s), true);
    setAmount(String(value));
    setChecking(null);
    void navigate({ search: { mint: m, usd: value } });
  };
  const review = () => {
    const n = Number(amount);
    if (!mint || !(n > 0)) return;
    runCheck(mint, Math.round(n * 100) / 100);
  };
  const pick = (m: string, via: "field" | "list") => {
    void navigate({ search: { mint: m } });
    if (via === "field" && !peek<TokenInfo>(keys.tokenInfo(m))) {
      setChecking(m);
      return;
    }
    setChecking(null);
    setPicker(false);
  };
  // The check is back: close the sheet (state adjusted while rendering, so the sheet never shows a stale state).
  if (checking !== null && mint === checking && (infoData !== null || info.status === "error")) {
    setChecking(null);
    setPicker(false);
  }
  const closePicker = () => {
    setChecking(null);
    setPicker(false);
  };
  // What is already here about a token, with no new call: the wallet in view's row, or token info from this tab.
  const atHand = (m: string): TokenChoice | null => {
    const own = choices.find((c) => c.mint === m);
    if (own) return own;
    const cached = peek<TokenInfo>(keys.tokenInfo(m));
    return cached ? choiceFromInfo(cached) : null;
  };

  const note = `Buy and sell quotes: Jupiter${check ? ` · Quoted ${formatUtc(check.snapshotAt)}` : ""}`;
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
        onRetry={retry}
      />
    </Suspense>
  ) : null;

  const resultBody =
    mint && usd ? (
      check ? (
        <RoundTripResult check={check} />
      ) : result.status === "error" && result.error ? (
        <LoadErrorState error={result.error} what="this round trip" onRetry={result.reload} />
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
      open={picker}
      onClose={closePicker}
      choices={choices}
      onPick={pick}
      checking={checking}
      known={atHand}
    />
  );
  const startLayout: StartProps["layout"] = wide ? "wide" : desktop ? "desk" : tablet ? "tablet" : "phone";
  const startScreen = (
    <CheckStart
      layout={startLayout}
      wallet={wallet.data}
      lists={lists}
      onCheck={runCheck}
      onPaste={(m) => pick(m, "field")}
      checking={checking}
      known={atHand}
      invalid={badMint}
    />
  );

  // Phones: the result is its own step with a back button to the amount.
  if (!desktop && mint && usd) {
    return (
      <>
        <header className="grid min-h-14 grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-2">
          <button
            type="button"
            onClick={() => void navigate({ search: { mint } })}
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
        <h1 className="sr-only">{TITLE}</h1>
        <SourceHealthSlot />
        {resultBody}
        <footer className="mt-auto pt-6">{credit}</footer>
        {sourcesSheet}
      </>
    );
  }

  return (
    <>
      <header className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-1 px-2 lg:px-0">
        <h1 className="text-title text-fg-1">{TITLE}</h1>
        <div className="hidden lg:block">{credit}</div>
        {start ? (
          <p className="w-full text-balance text-[12px] leading-4 text-fg-2 lg:hidden" data-testid="attribution">
            <span className="whitespace-nowrap">
              Powered by{" "}
              <a
                href={COINGECKO_API_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-fg-1"
              >
                CoinGecko API
              </a>{" "}
              ·
            </span>{" "}
            <span className="whitespace-nowrap">Buy and sell quotes: Jupiter ·</span>{" "}
            <SourcesLink onClick={openSources} />
          </p>
        ) : null}
      </header>
      <SourceHealthSlot />
      {redirectNote !== null && !start ? (
        // As wide as the column under it (the left one from 1024 px).
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)]">
          <p
            className="flex items-start gap-3 rounded-tile bg-accent-tint px-4 py-3 text-callout text-fg-1"
            data-testid="mint-note"
          >
            <Icon name="info" size={20} className="mt-0.5 shrink-0 text-accent" />
            That&apos;s a token address, not a wallet, so here it is in Check.
          </p>
        </div>
      ) : null}
      {start ? (
        startScreen
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)]">
          <section aria-label="Amount" className="flex flex-col gap-6 lg:rounded-card lg:bg-surface-1 lg:p-6">
            <div className="flex flex-col gap-3">
              <TokenCard choice={choice!} onOpen={() => setPicker(true)} />
              {infoBody}
            </div>
            {known ? (
              <AmountStep amount={amount} setAmount={setAmount} desktop={desktop} onReview={review} busy={false} />
            ) : null}
          </section>
          {desktop ? (
            <section aria-label="Round trip" className="rounded-card bg-surface-1 p-6">
              {resultBody ?? (
                <p className="py-12 text-center text-callout text-fg-2">
                  Pick an amount and press Review to see what comes back, if the price stays the same.
                </p>
              )}
            </section>
          ) : null}
        </div>
      )}
      {start ? null : <footer className="mt-auto pt-6 lg:hidden">{credit}</footer>}
      {pickerSheet}
      {sourcesSheet}
    </>
  );
}
