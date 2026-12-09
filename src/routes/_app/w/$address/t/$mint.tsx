/**
 * Token detail: exit-door curve, tiles, What we see. Data: GET /api/token/$mint?address=...
 * Phones: a full page with back and bell. From 1024 to 1279 px: one column, "← All holdings" and ‹ › through the
 * tokens in the holdings table's order, the token in one card. From 1280 px: the wallet's holdings on the left and this
 * token in a side panel. The layout is CSS (lg and xl), so the server's page is already the one the screen shows.
 */
import { HelpLink } from "@/components/shell/HelpLink";
import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import {
  isExampleAddress,
  isSolanaAddress,
  type SourceHealth,
  type TokenDetail,
  type WalletReport,
} from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { SourceHealthSlot, usePublishSourceHealth } from "@/components/SourceHealthBanner";
import { formatUsd, moneyShown, shortAddress } from "@/lib/format";
import { api, keys } from "@/components/app/data/api";
import { setWalletInView } from "@/components/app/data/session";
import { peek, useResource } from "@/components/app/data/store";
import { useWalletResource } from "@/components/app/data/wallet";
import { useMintRedirect } from "@/components/app/data/mint-redirect";
import { FreshnessLabel } from "@/components/app/report/Freshness";
import { CompactHoldings } from "@/components/app/report/Holdings";
import { LoadErrorState } from "@/components/app/report/States";
import { ProgressLabel, pctWord } from "@/components/app/report/Progress";
import { TokenSkeleton } from "@/components/app/token/TokenCards";
import { TokenView } from "@/components/app/token/TokenView";
import { PoolActivityCard } from "@/components/app/token/PoolActivity";
import { TokenTopBar } from "@/components/app/token/TokenTopBar";
import { usePanelEscape } from "@/components/app/token/usePanelEscape";
import { useIsDesktop, useIsWide } from "@/components/app/ui/motion";
import { useMountedOnce } from "@/components/app/ui/lazy";
import { Skeleton, TokenLogo } from "@/components/app/ui/primitives";
import { useTokenTab } from "@/components/app/ui/tab";
import { exampleTitle } from "@/components/app/example-names";

export const Route = createFileRoute("/_app/w/$address/t/$mint")({
  head: ({ params }) => ({ meta: [{ title: `Token ${shortAddress(params.mint)} · Lowtide` }] }),
  component: TokenPage,
});

const NO_SOURCES: SourceHealth[] = [];

// "Where this data came from" loads only when it is first opened.
const SourcesSheet = lazy(() =>
  import("@/components/app/sheets/SourcesSheet").then((m) => ({ default: m.SourcesSheet })),
);

/** The server waits up to 20 s for a token's quote; if it is still on its way, ask again a few times. */
const CHECKING_RETRY_MS = 3000;
const CHECKING_RETRIES = 5;
function useRefreshWhileChecking(detail: TokenDetail | null, reload: () => void) {
  const tries = useRef(0);
  const checking =
    detail?.holding.status === "checking" ||
    (detail?.holding.quote.kind === "not_quoted" && detail.holding.quote.reason === "pending");
  useEffect(() => {
    if (!detail || !checking) {
      tries.current = 0;
      return;
    }
    if (tries.current >= CHECKING_RETRIES) return;
    const id = setTimeout(() => {
      tries.current += 1;
      reload();
    }, CHECKING_RETRY_MS);
    return () => clearTimeout(id);
  }, [detail, checking, reload]);
}

function TokenPage() {
  const { address, mint } = Route.useParams();
  const valid = isSolanaAddress(mint);
  const desktop = useIsDesktop();
  const wide = useIsWide();
  // Ask for the snapshot of the report already on screen, when there is one.
  const res = useResource<TokenDetail>(valid ? keys.token(address, mint) : null, (s) =>
    api.token(mint, address, s, peek<WalletReport>(keys.wallet(address))?.snapshotId),
  );
  // The wallet report: loaded for the desktop list, only read (if already here) on phones.
  const wallet = useWalletResource(address, desktop);
  useEffect(() => setWalletInView(address), [address]);
  // A token address used as the wallet goes to Check with that token.
  const toCheck = useMintRedirect(address, res.error);
  useRefreshWhileChecking(res.data, res.reload);
  usePublishSourceHealth(res.data?.sourceHealth ?? NO_SOURCES, res.reload);
  usePanelEscape(wide, address, mint);
  const detail = res.data;
  useTokenTab(mint, detail);
  const [sources, setSources] = useState(false);
  const sourcesMounted = useMountedOnce(sources);
  const openSources = detail ? () => setSources(true) : undefined;
  // The sheet tells this token's sources; its Refresh also refreshes the wallet when the header's label is the wallet's.
  const sourcesSheet =
    sourcesMounted && detail ? (
      <Suspense fallback={null}>
        <SourcesSheet
          open={sources}
          onClose={() => setSources(false)}
          input={{ screen: "token", detail }}
          onRefresh={() => {
            if (desktop) wallet.reload();
            res.reload();
          }}
          onRetry={res.reload}
        />
      </Suspense>
    ) : null;

  const heading = (
    <h1
      className="flex min-w-0 items-baseline gap-2"
      aria-label={detail ? `${detail.token.name} ${detail.token.symbol}` : undefined}
    >
      {/* The name is what tells two tokens apart, so it gets the room: the ticker takes at most 35% and is cut
          first; in the panel (from 1280 px) the name can take two lines. */}
      <span className="truncate text-body font-semibold text-fg-1 xl:line-clamp-2 xl:whitespace-normal">
        {detail ? detail.token.name : "Token"}
      </span>
      {detail ? (
        <span className="max-w-[35%] shrink-0 truncate text-callout text-fg-2">{detail.token.symbol}</span>
      ) : null}
    </h1>
  );
  const logo = detail ? <TokenLogo token={detail.token} size={28} /> : null;

  const body: ReactNode = !valid ? (
    <>
      <EmptyState
        tone="error"
        icon="warning"
        title="That is not a token address"
        body="Check the link and try again."
      />
      {/* On a phone the credit sits at the foot of this short page (the wrapper below fills the screen). */}
      <Attribution className="mt-auto text-center" />
    </>
  ) : detail ? null : res.status === "error" && res.error && !toCheck ? (
    <>
      <LoadErrorState
        error={res.error}
        what="this token"
        onRetry={res.reload}
        offerExample={!isExampleAddress(address)}
      />
      <Attribution className="mt-auto text-center" />
    </>
  ) : (
    <>
      {/* Below 1024 px the skeleton keeps the loaded page's sizes and runs past the screen, so its box takes only the
          room the page leaves above the credit and clips the rest. */}
      <div className="relative flex-1 overflow-hidden lg:flex-none lg:overflow-visible">
        <TokenSkeleton className="absolute inset-x-0 top-0 lg:static" />
      </div>
      {/* The credit is in the server HTML too: the token's numbers are CoinGecko's from the first paint on. At the foot,
          as in the settled states, so it stays put when an error or an empty state replaces the skeleton. */}
      <Attribution className="mt-auto text-center" />
    </>
  );

  // Which page this is: phones a full page with back and bell, 1024 to 1279 px one column, from 1280 px the list and a
  // side panel. CSS lays it out, so the server's page is already the right one. Only TokenView's inner spacing follows
  // the media hooks: it appears once its data has loaded in the browser, never in the server's page.
  const layout = wide ? "panel" : desktop ? "column" : "page";
  const columnHeader = (
    <header className="flex min-w-0 items-center gap-3">
      {detail ? <TokenLogo token={detail.token} size={40} /> : null}
      <h1
        className="flex min-w-0 items-baseline gap-2"
        aria-label={detail ? `${detail.token.name} ${detail.token.symbol}` : undefined}
      >
        <span className="truncate text-headline text-fg-1">{detail ? detail.token.name : "Token"}</span>
        {detail ? (
          <span className="max-w-[35%] shrink-0 truncate text-callout text-fg-2">{detail.token.symbol}</span>
        ) : null}
      </h1>
    </header>
  );
  const panelHeader = (
    <header className="flex min-h-11 items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2">
        {logo}
        {heading}
      </div>
      <Link
        to="/w/$address"
        params={{ address }}
        state={{ focusRow: mint }}
        aria-label="Close the token panel"
        className="flex size-11 shrink-0 items-center justify-center rounded-pill bg-surface-2 text-fg-1 hover:bg-surface-3"
      >
        <Icon name="close" size={20} />
      </Link>
    </header>
  );
  const view = detail ? (
    <TokenView
      key={detail.token.mint}
      detail={detail}
      report={wallet.data}
      address={address}
      layout={layout}
      header={layout === "panel" ? panelHeader : layout === "column" ? columnHeader : null}
      onRetry={res.reload}
      onSources={openSources}
    />
  ) : (
    <div className="flex flex-1 flex-col gap-6">
      <div className="hidden lg:contents xl:hidden">{columnHeader}</div>
      <div className="hidden xl:contents">{panelHeader}</div>
      {body}
    </div>
  );

  const report = wallet.data;
  // The side panel is a complementary region beside the list; the one column and the phone page are the page itself.
  const Frame = wide ? "aside" : "section";
  return (
    <>
      <header className="grid min-h-14 grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-2 lg:hidden">
        <Link
          to="/w/$address"
          params={{ address }}
          aria-label="Back to the wallet"
          className="flex size-11 items-center justify-center rounded-pill bg-surface-2 text-fg-1 hover:bg-surface-3"
        >
          <Icon name="back" size={20} />
        </Link>
        <div className="flex min-w-0 items-center justify-center gap-2">
          {logo}
          {heading}
        </div>
        <Link
          to="/watch"
          aria-label="Watch alerts"
          className="flex size-11 items-center justify-center rounded-pill bg-surface-2 text-fg-1 hover:bg-surface-3"
        >
          <Icon name="watch" size={20} />
        </Link>
      </header>
      <header className="hidden min-h-14 items-center justify-between gap-4 lg:flex">
        <div className="flex items-center gap-4">
          <p className="text-title text-fg-1">{exampleTitle(address) ?? "Wallet"}</p>
          {report && !report.progress.complete ? (
            <ProgressLabel report={report} />
          ) : report ? (
            <FreshnessLabel
              at={report.snapshotAt}
              freshness={report.freshness}
              example={report.example}
              refreshing={wallet.refreshing}
              onRefresh={wallet.reload}
              onSources={openSources}
            />
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-4">
          {report && report.progress.complete && report.totals.ifSoldNowUsd.value !== null ? (
            <p className="text-callout text-fg-2">
              If sold now{" "}
              <span className="font-semibold text-fg-1">
                {formatUsd(moneyShown(report.totals, report.holdings).ifSoldNow ?? report.totals.ifSoldNowUsd.value)}
              </span>
              {pctWord(report) ? ` · ${pctWord(report)} real` : null}
            </p>
          ) : null}
          <HelpLink />
        </div>
      </header>
      <SourceHealthSlot />
      {/* 1024 to 1279 px: the list is hidden while a token is open; the top bar goes back to it or steps on. */}
      <TokenTopBar address={address} mint={mint} report={report} />
      {/* From 1280 px the list keeps at least 300 px (logo, name, value, status): up to about 1150 px of content the
          panel gives up the rest, instead of the list cutting off its status pills and names. */}
      <div className="flex flex-1 flex-col lg:flex-none xl:grid xl:grid-cols-[minmax(300px,1fr)_minmax(0,520px)] xl:items-start xl:gap-6">
        <div className="hidden min-w-0 xl:block">
          {report ? (
            <div className="flex min-w-0 flex-col gap-6">
              <CompactHoldings report={report} selected={mint} />
              {detail?.poolActivity ? (
                <PoolActivityCard activity={detail.poolActivity} name={detail.token.name} />
              ) : null}
            </div>
          ) : wallet.status === "error" ? (
            <div className="rounded-card bg-surface-1 p-6 text-callout text-fg-2">
              The wallet&rsquo;s holdings did not load.{" "}
              <Link to="/w/$address" params={{ address }} className="font-semibold text-accent">
                Open the wallet
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-2 rounded-card bg-surface-1 p-6" aria-hidden>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-10 w-full rounded-tile" />
              ))}
            </div>
          )}
        </div>
        <Frame
          aria-label="Token"
          className="flex flex-1 flex-col lg:flex-none lg:rounded-card lg:bg-surface-1 lg:p-7 xl:p-6"
          data-testid={wide ? "token-panel" : "token-card"}
        >
          {view}
        </Frame>
      </div>
      {sourcesSheet}
    </>
  );
}
