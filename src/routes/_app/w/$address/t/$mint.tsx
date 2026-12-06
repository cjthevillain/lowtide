/**
 * Token detail: exit-door curve, tiles, What we see. Data: GET /api/token/$mint?address=...
 * Phones: a full page with back and bell. From 1024 to 1279 px: one column, "← All holdings" and ‹ › through the
 * tokens in the holdings table's order, the token in one card. From 1280 px: the wallet's holdings on the left and this
 * token in a side panel.
 */
import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  EXAMPLE_ADDRESS,
  isSolanaAddress,
  type SourceHealth,
  type TokenDetail,
  type WalletReport,
} from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icon";
import { SourceHealthSlot, usePublishSourceHealth } from "@/components/SourceHealthBanner";
import { formatUsd, shortAddress } from "@/lib/format";
import { api, keys } from "@/components/app/data/api";
import { restoreWalletScrollNext, setWalletInView, useTableSort } from "@/components/app/data/session";
import { listRows, sortRows } from "@/components/app/data/report";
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
import { useIsDesktop, useIsWide } from "@/components/app/ui/motion";
import { useMountedOnce } from "@/components/app/ui/lazy";
import { Skeleton, TokenLogo } from "@/components/app/ui/primitives";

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
  const detail = res.data;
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
    <h1 className="flex min-w-0 items-baseline gap-2">
      <span className="truncate text-body font-semibold text-fg-1">{detail ? detail.token.name : "Token"}</span>
      {detail ? <span className="shrink-0 text-callout text-fg-2">{detail.token.symbol}</span> : null}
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
        offerExample={address !== EXAMPLE_ADDRESS}
      />
      <Attribution className="mt-auto text-center" />
    </>
  ) : (
    <>
      <TokenSkeleton />
      {/* The credit is in the server HTML too: the token's numbers are CoinGecko's from the first paint on. At the foot,
          as in the settled states, so it stays put when an error or an empty state replaces the skeleton. */}
      <Attribution className="mt-auto text-center" />
    </>
  );

  const view = (layout: "page" | "column" | "panel", header: ReactNode) =>
    detail ? (
      <TokenView
        key={detail.token.mint}
        detail={detail}
        report={wallet.data}
        address={address}
        layout={layout}
        header={header}
        onRetry={res.reload}
        onSources={openSources}
      />
    ) : (
      <div className={`flex flex-col gap-6 ${layout === "page" ? "flex-1" : ""}`}>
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
        {sourcesSheet}
      </>
    );
  }

  const report = wallet.data;
  const pageHead = (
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
              onSources={openSources}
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
    </>
  );

  // 1024 to 1279 px: one column. The list is hidden while a token is open; the top bar goes back to it or steps on.
  if (!wide) {
    return (
      <>
        {pageHead}
        <TopBar address={address} mint={mint} report={report} />
        <section aria-label="Token" className="rounded-card bg-surface-1 p-7" data-testid="token-card">
          {view(
            "column",
            <header className="flex min-w-0 items-center gap-3">
              {detail ? <TokenLogo token={detail.token} size={40} /> : null}
              <h1 className="flex min-w-0 items-baseline gap-2">
                <span className="truncate text-headline text-fg-1">{detail ? detail.token.name : "Token"}</span>
                {detail ? <span className="shrink-0 text-callout text-fg-2">{detail.token.symbol}</span> : null}
              </h1>
            </header>,
          )}
        </section>
        {sourcesSheet}
      </>
    );
  }

  return (
    <>
      {pageHead}
      {/* The list keeps at least 300 px (logo, name, value, status): from 1024 to about 1150 px the panel gives up the
          rest, instead of the list cutting off its status pills and names. */}
      <div className="grid grid-cols-[minmax(300px,1fr)_minmax(0,520px)] items-start gap-6">
        {report ? (
          <div className="flex min-w-0 flex-col gap-6">
            <CompactHoldings report={report} selected={mint} />
            {detail?.poolActivity ? <PoolActivityCard activity={detail.poolActivity} name={detail.token.name} /> : null}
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
      {sourcesSheet}
    </>
  );
}

/**
 * The one-column token page's top bar: "← All holdings" back to the wallet at the same scroll position, and "2 of 6"
 * with ‹ › through the tokens in the holdings table's current order (dimmed and aria-disabled at the ends). Stepping
 * replaces the history entry, so the browser's Back still goes to the wallet.
 */
function TopBar({ address, mint, report }: { address: string; mint: string; report: WalletReport | null }) {
  const sort = useTableSort();
  const navigate = useNavigate();
  const rows = report ? sortRows(listRows(report), sort.key, sort.dir) : [];
  const i = rows.findIndex((h) => h.token.mint === mint);
  const step = (to: number, label: string, icon: "back" | "forward") => {
    const target = i >= 0 ? rows[to] : undefined;
    return (
      <button
        type="button"
        aria-label={label}
        aria-disabled={target ? undefined : true}
        onClick={() => {
          if (target)
            void navigate({ to: "/w/$address/t/$mint", params: { address, mint: target.token.mint }, replace: true });
        }}
        className={`flex size-11 shrink-0 items-center justify-center rounded-pill bg-surface-2 text-fg-1 ${target ? "hover:bg-surface-3" : "cursor-default opacity-40"}`}
      >
        <Icon name={icon} size={20} />
      </button>
    );
  };
  return (
    <nav aria-label="Tokens" className="flex items-center justify-between gap-4" data-testid="token-top-bar">
      <Link
        to="/w/$address"
        params={{ address }}
        resetScroll={false}
        onClick={() => restoreWalletScrollNext(address)}
        className="inline-flex h-11 items-center gap-2 rounded-pill bg-surface-2 pl-3 pr-4 text-fg-1 hover:bg-surface-3"
      >
        <Icon name="arrow" size={18} className="rotate-180" />
        <span className="text-callout font-medium">All holdings</span>
      </Link>
      {i >= 0 ? (
        <div className="flex items-center gap-2">
          <p className="pr-2 text-footnote text-fg-2" data-testid="token-step">
            {i + 1} of {rows.length}
          </p>
          {step(i - 1, "Previous token", "back")}
          {step(i + 1, "Next token", "forward")}
        </div>
      ) : null}
    </nav>
  );
}
