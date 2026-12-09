/**
 * Shared parts of the wallet screens: the page header (phone: wallet chip and share; desktop: the title, freshness and
 * Share), the footer credit with the quote window, and the hook that loads a report and keeps the tab's session in step.
 */
import { HelpLink } from "@/components/shell/HelpLink";
import { useEffect, type ReactNode } from "react";
import { EXAMPLE_ADDRESSES, isExampleAddress, type SourceHealth, type WalletReport } from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { Icon } from "@/components/Icon";
import { usePublishSourceHealth } from "@/components/SourceHealthBanner";
import { QuotedWindow } from "../ui/LocalTime";
import { WalletChipButton } from "../WalletMenu";
import { recordCheck, setWalletInView } from "../data/session";
import { useWalletResource } from "../data/wallet";
import { buttonClass } from "../ui/primitives";
import { sharePct } from "../data/share";
import type { LoadError } from "../data/api";
import { errorWords } from "../data/error-words";
import { EXAMPLE_TITLES, exampleTitle } from "../example-names";
import { ExampleSwitch } from "./ExampleSwitch";
import { SharePct } from "./SharePct";

const NO_SOURCES: SourceHealth[] = [];

/**
 * Load the wallet report for the address in the URL (filling in while quotes arrive); remember the wallet in view, and
 * the check in this tab's history once every quote is in.
 */
export function useWalletReport(address: string) {
  const res = useWalletResource(address);
  useEffect(() => setWalletInView(address), [address]);
  useEffect(() => {
    if (res.data && res.data.progress.complete) recordCheck(res.data);
  }, [res.data]);
  usePublishSourceHealth(res.data?.sourceHealth ?? NO_SOURCES, res.reload);
  return res;
}

export const reportTitle = (address: string) => exampleTitle(address) ?? "Wallet";

/**
 * The page header. The h1 is visible from 1024 px; phones show the wallet chip in its place (the h1 stays for screen
 * readers). On an example's report (`exampleSwitch`), the Simple | Messy switch follows the h1 from 1024 px, and is
 * the first block under the header below that.
 */
export function ReportHeader({
  address,
  title,
  freshness,
  trailing,
  exampleSwitch = false,
}: {
  address: string;
  title: string;
  freshness?: ReactNode;
  trailing?: ReactNode;
  exampleSwitch?: boolean;
}) {
  const example = exampleSwitch && isExampleAddress(address) ? address : null;
  return (
    <>
      <header className="flex min-h-14 items-center justify-between gap-4">
        {/* From 1024 to 1279 px the freshness line sits under the title (its line kept from the first paint), so
            neither wraps inside itself; from 1280 px all three share one line. */}
        <div className="flex min-w-0 items-center gap-4 lg:grid lg:grid-cols-[auto_auto] lg:justify-start lg:gap-x-4 xl:flex">
          <span className="min-w-0 lg:hidden">
            <WalletChipButton address={address} />
          </span>
          {/* On an example, the other example's title shares the h1's cell, unseen: switching between them moves
              nothing beside the title. */}
          <div className="contents lg:col-start-1 lg:row-start-1 lg:inline-grid">
            <h1 className="sr-only text-title text-fg-1 lg:not-sr-only lg:col-start-1 lg:row-start-1 lg:whitespace-nowrap">
              {title}
            </h1>
            {example
              ? EXAMPLE_ADDRESSES.filter((a) => a !== example).map((a) => (
                  <span
                    key={a}
                    aria-hidden
                    className="invisible hidden whitespace-nowrap text-title lg:col-start-1 lg:row-start-1 lg:block"
                  >
                    {EXAMPLE_TITLES[a]}
                  </span>
                ))
              : null}
          </div>
          {example ? <ExampleSwitch address={example} className="hidden lg:col-start-2 lg:row-span-2 lg:grid" /> : null}
          {freshness ? (
            <span className="hidden whitespace-nowrap lg:col-start-1 lg:row-start-2 lg:block lg:min-h-4 xl:min-h-0">
              {freshness}
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {trailing}
          <HelpLink />
        </div>
      </header>
      {example ? <ExampleSwitch address={example} className="grid w-full lg:hidden" /> : null}
    </>
  );
}

/**
 * Share: a round icon button on phones, "Share 72%" from 1024 px. Only with the server's share payload, which comes
 * once every quote is in and % real is known.
 */
export function ShareButton({ report, onClick }: { report: WalletReport; onClick: () => void }) {
  if (!report.share) return null;
  const word = sharePct(report.share);
  return (
    <>
      <button
        type="button"
        onClick={onClick}
        aria-label={`Share ${word}`}
        className="flex size-11 shrink-0 items-center justify-center rounded-pill bg-surface-2 text-fg-1 hover:bg-surface-3 lg:hidden"
      >
        <Icon name="share" size={20} />
      </button>
      <span className="hidden lg:block">
        <button type="button" onClick={onClick} className={buttonClass("secondary", "chip", "px-5")}>
          <Icon name="share" size={18} />
          Share <SharePct address={report.address}>{word}</SharePct>
        </button>
      </span>
    </>
  );
}

/** The credit (with Sources, once there is a report) and the quote window ("Quoted 2 Dec 2026, 14:01 to 14:04 UTC"). */
export function ReportFooter({ report, onSources }: { report: WalletReport | null; onSources?: () => void }) {
  const note = report ? <QuotedWindow from={report.quotedFrom} to={report.quotedTo} /> : undefined;
  return (
    <footer className="mt-auto flex flex-col items-center px-6 pt-8 text-center">
      <Attribution note={note} onSources={report ? onSources : undefined} className="text-center" />
    </footer>
  );
}

/**
 * A failed reload while the last report stays on screen, or (`partial`) quotes that stopped filling in: the rows
 * already quoted stay, the rest keep saying Checking, and Try again picks up from the same snapshot.
 */
export function RefreshError({
  error,
  onRetry,
  partial = false,
}: {
  error: LoadError;
  onRetry: () => void;
  partial?: boolean;
}) {
  const w = errorWords(error, "this wallet");
  return (
    <div
      role="status"
      className="flex min-h-chip items-center gap-3 rounded-tile bg-surface-1 px-4 py-2 text-callout text-fg-2"
      data-testid="refresh-error"
    >
      <Icon name="warning" size={18} className="shrink-0 text-warn" />
      <p className="flex-1">
        {partial ? (error.kind === "stalled" ? w.title : `${w.title}. Sell quotes stopped coming in`) : w.title}.{" "}
        {partial ? "Showing the tokens checked so far." : "Showing the last check."}
      </p>
      {w.retry ? (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-chip shrink-0 rounded-pill px-3 font-semibold text-accent hover:bg-surface-2"
        >
          Try again
        </button>
      ) : null}
    </div>
  );
}
