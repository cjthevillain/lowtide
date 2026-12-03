/**
 * Token detail: exit-door curve, tiles, What we see. Data: GET /api/token/$mint?address=...
 * Phones: a full page with back and bell. Desktop: the wallet's holdings on the left and this token in a side panel.
 */
import { useEffect, useRef, type ReactNode } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { EXAMPLE_ADDRESS, isSolanaAddress, type SourceHealth, type TokenDetail, type WalletReport } from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { SourceHealthSlot, usePublishSourceHealth } from "@/components/SourceHealthBanner";
import { formatUsd, shortAddress } from "@/lib/format";
import { api, keys } from "@/components/app/data/api";
import { setWalletInView } from "@/components/app/data/session";
import { peek, useResource } from "@/components/app/data/store";
import { useWalletResource } from "@/components/app/data/wallet";
import { FreshnessLabel } from "@/components/app/report/Freshness";
import { CompactHoldings } from "@/components/app/report/Holdings";
import { LoadErrorState } from "@/components/app/report/States";
import { ProgressLabel, pctWord } from "@/components/app/report/Summary";
import { TokenSkeleton, TokenView } from "@/components/app/token/TokenView";
import { useIsDesktop } from "@/components/app/ui/motion";
import { Skeleton, TokenLogo } from "@/components/app/ui/primitives";

export const Route = createFileRoute("/_app/w/$address/t/$mint")({
  head: ({ params }) => ({ meta: [{ title: `Token ${shortAddress(params.mint)} · Lowtide` }] }),
  component: TokenPage,
});

const NO_SOURCES: SourceHealth[] = [];

/** The server waits up to 20 s for a token's quote; if it is still on its way, ask again a few times. */
const CHECKING_RETRY_MS = 3000;
const CHECKING_RETRIES = 5;
function useRefreshWhileChecking(detail: TokenDetail | null, reload: () => void) {
  const tries = useRef(0);
  const checking = detail?.holding.status === "checking" || (detail?.holding.quote.kind === "not_quoted" && detail.holding.quote.reason === "pending");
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
  // Ask for the snapshot of the report already on screen, when there is one.
  const res = useResource<TokenDetail>(valid ? keys.token(address, mint) : null, (s) =>
    api.token(mint, address, s, peek<WalletReport>(keys.wallet(address))?.snapshotId),
  );
  // The wallet report: loaded for the desktop list, only read (if already here) on phones.
  const wallet = useWalletResource(address, desktop);
  useEffect(() => setWalletInView(address), [address]);
  useRefreshWhileChecking(res.data, res.reload);
  usePublishSourceHealth(res.data?.sourceHealth ?? NO_SOURCES, res.reload);
  const detail = res.data;

  const heading = (
    <h1 className="flex min-w-0 items-baseline gap-2">
      <span className="truncate text-body font-semibold text-fg-1">{detail ? detail.token.name : "Token"}</span>
      {detail ? <span className="shrink-0 text-callout text-fg-2">{detail.token.symbol}</span> : null}
    </h1>
  );
  const logo = detail ? <TokenLogo token={detail.token} size={28} /> : null;

  const body: ReactNode = !valid ? (
    <>
      <EmptyState tone="error" icon="warning" title="That is not a token address" body="Check the link and try again." />
      <Attribution className="text-center" />
    </>
  ) : detail ? null : res.status === "error" && res.error ? (
    <>
      <LoadErrorState error={res.error} what="this token" onRetry={res.reload} offerExample={address !== EXAMPLE_ADDRESS} />
      <Attribution className="text-center" />
    </>
  ) : (
    <>
      <TokenSkeleton />
      {/* The credit is in the server HTML too: the token's numbers are CoinGecko's from the first paint on. */}
      <Attribution className="text-center" />
    </>
  );

  const view = (layout: "page" | "panel", header: ReactNode) =>
    detail ? (
      <TokenView key={detail.token.mint} detail={detail} report={wallet.data} address={address} layout={layout} header={header} onRetry={res.reload} />
    ) : (
      <div className="flex flex-col gap-6">
        {header}
        {body}
      </div>
    );

  if (!desktop) {
    return (
      <>
        {view(
          "page",
          <>
            <header className="grid min-h-14 grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-2">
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
            <SourceHealthSlot />
          </>,
        )}
      </>
    );
  }

  const report = wallet.data;
  return (
    <>
      <header className="flex min-h-14 items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <p className="text-title text-fg-1">{address === EXAMPLE_ADDRESS ? "Example basket" : "Wallet"}</p>
          {report && !report.progress.complete ? (
            <ProgressLabel report={report} />
          ) : report ? (
            <FreshnessLabel
              at={report.snapshotAt}
              freshness={report.freshness}
              example={report.example}
              refreshing={wallet.refreshing}
              onRefresh={wallet.reload}
            />
          ) : null}
        </div>
        {report && report.progress.complete && report.totals.ifSoldNowUsd.value !== null ? (
          <p className="text-callout text-fg-2">
            If sold now <span className="font-semibold text-fg-1">{formatUsd(report.totals.ifSoldNowUsd.value)}</span>
            {pctWord(report) ? ` · ${pctWord(report)} real` : null}
          </p>
        ) : null}
      </header>
      <SourceHealthSlot />
      {/* The list keeps at least 300 px (logo, name, value, status): from 1024 to about 1150 px the panel gives up the
          rest, instead of the list cutting off its status pills and names. */}
      <div className="grid grid-cols-[minmax(300px,1fr)_minmax(0,520px)] items-start gap-6">
        {report ? (
          <CompactHoldings report={report} selected={mint} />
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
        <aside aria-label="Token" className="rounded-card bg-surface-1 p-6" data-testid="token-panel">
          {view(
            "panel",
            <header className="flex min-h-11 items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                {logo}
                {heading}
              </div>
              <Link
                to="/w/$address"
                params={{ address }}
                aria-label="Close the token panel"
                className="flex size-11 shrink-0 items-center justify-center rounded-pill bg-surface-2 text-fg-1 hover:bg-surface-3"
              >
                <Icon name="close" size={20} />
              </Link>
            </header>,
          )}
        </aside>
      </div>
    </>
  );
}
