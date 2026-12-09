/**
 * The Watch screen's cards, drawn from what WatchPage.tsx works out: the page intro, the placeholder while this
 * device's watches load, the grid with no wallet to show, the watch card's control, recent alerts, the tokens watched,
 * the rules and the other wallets this device watches.
 */
import type { ReactNode } from "react";
import { HelpLink } from "@/components/shell/HelpLink";
import { Attribution } from "@/components/Attribution";
import { Link } from "@tanstack/react-router";
import type { WalletReport, WatchAlert, WatchRules } from "@/contracts/client";
import { formatAgo, shortAddress } from "@/lib/format";
import type { LoadError } from "../data/api";
import type { ResourceState } from "../data/store";
import { LoadErrorState } from "../report/States";
import { Skeleton, Spinner, StatusPill, TokenLogo, Toggle, buttonClass } from "../ui/primitives";
import { LocalTime } from "../ui/LocalTime";
import {
  AlertRow,
  DeviceBlocked,
  ExampleAlertRows,
  GONE_TEXT,
  NotConfigured,
  PickWallet,
  TurnOn,
  WatchFull,
  dayClockUtc,
} from "./WatchParts";
import { RulesList } from "./RulesList";
import { DEFAULT_RULES, type DevicePush, type GoneWatch, type WatchConfig, type WatchState } from "./watch-api";

/** A 503 from the Watch API: alerts not switched on here after all (push), or Watch full (watch). */
export type WatchOff = { feature: "push" | "watch"; retryAfterSec: number | null };
export type WatchBusy = null | "subscribe" | "enabled" | "test" | "delete";

/**
 * The title row as on Wallet and Check (the title alone, centred in 56 px; from 1024 px the credit on the right), then
 * what Watch does. Below 1024 px the credit is the page's footer.
 */
function WatchIntro() {
  return (
    <>
      <header className="flex min-h-14 items-center justify-between gap-6 px-2 lg:px-0">
        <h1 className="text-title text-fg-1">Watch</h1>
        <div className="flex items-center gap-4">
          <Attribution className="hidden text-right lg:block" />
          <HelpLink />
        </div>
      </header>
      {/* A subtitle: 12 px under the title (the header's own room under it), 24 above the cards. */}
      <p className="-mt-6 text-pretty px-2 text-callout text-fg-2 lg:px-0" data-testid="watch-intro">
        We tell you when a token you hold loses its buyers or gets them back, when its pool drops by half, and when
        tokens leave this wallet.
      </p>
    </>
  );
}

/**
 * Until the browser has read this device's watches, the page holds its shape: the same grid and card heights as
 * Watch with no wallet in view (what a fresh tab shows), so the credit under it starts where it ends up (below the
 * fold on phones and tablets) and nothing moves when the cards land.
 */
export function WatchLoading({ credit }: { credit: ReactNode }) {
  return (
    <>
      <WatchIntro />
      <div
        className="grid grid-cols-1 items-start gap-6 lg:max-w-[640px] xl:max-w-none xl:grid-cols-[minmax(0,1fr)_minmax(0,400px)]"
        aria-busy="true"
        data-testid="watch-loading"
      >
        <div className="flex flex-col gap-6">
          <Skeleton className="h-[284px] w-full rounded-card sm:h-[200px]" />
          <Skeleton className="h-[486px] w-full rounded-card sm:h-[320px]" />
        </div>
        <Skeleton className="h-[440px] w-full rounded-card sm:h-[424px] xl:h-[440px]" />
      </div>
      {/* The server renders this state (the watches live on the device), so the credit is in the first HTML. */}
      <footer className="mt-auto pt-6 lg:hidden">{credit}</footer>
    </>
  );
}

/** No wallet to show: pick one, what alerts look like, and the starting rules, switched off. */
export function WatchNoWallet({
  error,
  onRetry,
  gone,
  credit,
}: {
  /** The device's watches failed to load. */
  error: LoadError | null;
  onRetry: () => void;
  gone: GoneWatch | null;
  credit: ReactNode;
}) {
  return (
    <>
      <WatchIntro />
      {error ? (
        <LoadErrorState error={error} what="your watch" onRetry={onRetry} offerExample={false} />
      ) : (
        <div
          className="grid grid-cols-1 items-start gap-6 lg:max-w-[640px] xl:max-w-none xl:grid-cols-[minmax(0,1fr)_minmax(0,400px)]"
          data-testid="watch-none"
        >
          <div className="flex flex-col gap-6">
            {/* A watch the server deleted, with no wallet to show: its line sits in the pick card. */}
            <PickWallet note={gone ? { tone: "neutral", text: GONE_TEXT } : null} />
            <section
              aria-labelledby="alerts-h"
              className="flex flex-col rounded-card bg-surface-1 px-6 pb-2 pt-4"
              data-testid="alerts"
            >
              <div className="flex min-h-chip flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-hairline pb-3">
                <h2 id="alerts-h" className="text-headline text-fg-1">
                  Recent alerts
                </h2>
                <span className="text-footnote text-fg-2" data-testid="last-checked">
                  None yet
                </span>
              </div>
              <p className="pt-4 text-callout text-fg-2">
                Changes we see while you watch show here. This is what they look like:
              </p>
              <ul>
                <ExampleAlertRows />
              </ul>
            </section>
          </div>
          <section
            aria-labelledby="rules-h"
            className="flex flex-col rounded-card bg-surface-1 px-6 pb-4 pt-4"
            data-testid="rules"
          >
            <div className="flex min-h-chip items-center">
              <h2 id="rules-h" className="text-headline text-fg-1">
                Alert me when
              </h2>
            </div>
            {/* The starting rules, switched off until there is a wallet: only the switches dim. */}
            <RulesList rules={DEFAULT_RULES} onChange={() => {}} disabled />
            <p className="pt-2 text-footnote text-fg-2">
              These are the starting rules. You can change them once you pick a wallet.
            </p>
          </section>
        </div>
      )}
      <footer className="mt-auto pt-6 lg:hidden">{credit}</footer>
    </>
  );
}

/**
 * The watch card's control: with a watch, its switch, test alert and stop watching (with a confirm step); without
 * one, whatever stands between this device and "Turn on alerts".
 */
export function WatchControl({
  watch,
  name,
  config,
  ready,
  device,
  off,
  busy,
  confirmDelete,
  onConfirmDelete,
  onEnabled,
  onTest,
  onRemove,
  onSubscribe,
}: {
  watch: WatchState | null;
  name: string;
  config: ResourceState<WatchConfig> & { reload: () => void };
  ready: boolean;
  device: DevicePush;
  off: WatchOff | null;
  busy: WatchBusy;
  confirmDelete: boolean;
  onConfirmDelete: (ask: boolean) => void;
  onEnabled: (enabled: boolean) => void;
  onTest: () => void;
  onRemove: () => void;
  onSubscribe: () => void;
}) {
  const cfg = config.data;
  const canAsk = device === "default" || device === "granted";
  return watch ? (
    <div className="flex flex-col gap-4" data-testid="watch-on">
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col">
          <span className="text-body font-regular text-fg-1">Alerts for this wallet</span>
          <span className="text-footnote text-fg-2" data-testid="watch-status">
            {watch.subscription.enabled
              ? `On · we check every ${watch.checkEveryMinutes} ${watch.checkEveryMinutes === 1 ? "minute" : "minutes"}`
              : "Paused"}
          </span>
        </div>
        <Toggle
          checked={watch.subscription.enabled}
          onChange={onEnabled}
          label="Alerts for this wallet"
          disabled={busy !== null}
        />
      </div>
      {device === "denied" || device === "unsupported" || device === "ios_install" || device === "ios_update" ? (
        <DeviceBlocked device={device} />
      ) : null}
      {off?.feature === "push" ? <NotConfigured /> : null}
      {confirmDelete ? (
        <div className="flex flex-col gap-3 rounded-tile bg-surface-2 p-4" data-testid="confirm-delete">
          <p className="text-callout text-fg-1">
            Stop watching {name}? This deletes the watch, its rules and its alerts.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onRemove}
              disabled={busy !== null}
              className={buttonClass("primary", "chip")}
            >
              {busy === "delete" ? <Spinner /> : null}
              Delete the watch
            </button>
            <button type="button" onClick={() => onConfirmDelete(false)} className={buttonClass("quiet", "chip")}>
              Keep watching
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onTest}
            disabled={busy !== null || !watch.subscription.enabled}
            className={buttonClass("secondary", "chip")}
          >
            {busy === "test" ? <Spinner /> : null}
            Send a test alert
          </button>
          <button
            type="button"
            onClick={() => onConfirmDelete(true)}
            disabled={busy !== null}
            className={buttonClass("ghost", "chip")}
          >
            Stop watching
          </button>
        </div>
      )}
    </div>
  ) : config.status === "error" && config.error && !cfg ? (
    <div className="flex flex-col items-start gap-2" data-testid="watch-config-error">
      <p className="text-callout text-fg-2">
        We could not check whether alerts are on. {config.error.kind === "network" ? "You seem to be offline." : ""}
      </p>
      <button type="button" onClick={config.reload} className={buttonClass("secondary", "chip")}>
        Try again
      </button>
    </div>
  ) : !cfg || device === "unknown" ? (
    <Skeleton className="h-12 w-full rounded-tile" />
  ) : !ready ? (
    <NotConfigured />
  ) : canAsk ? (
    <div className="flex flex-col gap-4">
      {off?.feature === "watch" ? <WatchFull retryAfterSec={off.retryAfterSec} /> : null}
      <TurnOn onTap={onSubscribe} busy={busy === "subscribe"} />
    </div>
  ) : (
    <DeviceBlocked device={device} />
  );
}

/** Recent alerts, newest first, with when the watcher last checked; example alerts until a real one comes in. */
export function AlertsCard({ watch, alerts, now }: { watch: WatchState | null; alerts: WatchAlert[]; now: number }) {
  return (
    <section
      aria-labelledby="alerts-h"
      className="flex flex-col rounded-card bg-surface-1 px-6 pb-2 pt-4"
      data-testid="alerts"
    >
      <div className="flex min-h-chip flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-hairline pb-3">
        <h2 id="alerts-h" className="text-headline text-fg-1">
          Recent alerts
        </h2>
        <span className="text-footnote text-fg-2" data-testid="last-checked">
          {watch ? (
            watch.lastCheckedAt ? (
              <>
                Last checked <LocalTime iso={watch.lastCheckedAt} utc={`${dayClockUtc(watch.lastCheckedAt)} UTC`} /> (
                {formatAgo(watch.lastCheckedAt, now || Date.parse(watch.lastCheckedAt))})
              </>
            ) : (
              "Not checked yet"
            )
          ) : (
            "None yet"
          )}
        </span>
      </div>
      {alerts.length ? (
        <ul data-testid="alert-list">
          {alerts.map((a, i) => (
            <AlertRow key={a.id} alert={a} first={i === 0} />
          ))}
        </ul>
      ) : (
        <>
          <p className="pt-4 text-callout text-fg-2">
            {watch ? "Nothing yet. Changes we see show here." : "Changes we see while you watch show here."} This is
            what they look like:
          </p>
          <ul>
            <ExampleAlertRows />
          </ul>
        </>
      )}
    </section>
  );
}

/** The wallet's tokens, each linking to its token page, with its status. */
export function WatchedTokens({
  report,
  address,
  watching,
}: {
  report: WalletReport;
  address: string;
  /** Alerts are on for this wallet. */
  watching: boolean;
}) {
  return (
    <section
      aria-labelledby="watched-h"
      className="flex flex-col rounded-card bg-surface-1 px-6 pb-2 pt-4"
      data-testid="watched-tokens"
    >
      <div className="flex min-h-chip items-center justify-between gap-4 border-b border-hairline pb-3">
        <h2 id="watched-h" className="text-headline text-fg-1">
          {watching ? "Tokens we watch" : "Tokens we would watch"}
        </h2>
        <span className="text-footnote text-fg-2">{report.holdings.length}</span>
      </div>
      <ul>
        {report.holdings.map((h, i) => (
          <li key={h.token.mint} className={i ? "border-t border-hairline" : ""}>
            <Link
              to="/w/$address/t/$mint"
              params={{ address, mint: h.token.mint }}
              className="lt-press -mx-3 flex min-h-14 items-center gap-3 rounded-tile px-3 hover:bg-surface-2"
              data-testid="watched-token"
            >
              <TokenLogo token={h.token} size={32} />
              <span className="min-w-0 flex-1 truncate text-callout font-regular text-fg-1">{h.token.name}</span>
              <StatusPill status={h.status} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "Alert me when": the rules, with a Saving line while an edit is saved, and a line on when they apply. */
export function RulesCard({
  rules,
  onChange,
  disabled,
  dim,
  saving,
  hint,
}: {
  rules: WatchRules;
  onChange: (rules: WatchRules) => void;
  disabled: boolean;
  /** Alerts paused: the switches read as inactive. */
  dim?: boolean;
  saving: boolean;
  hint: string;
}) {
  return (
    <section
      aria-labelledby="rules-h"
      className="flex flex-col rounded-card bg-surface-1 px-6 pb-4 pt-4"
      data-testid="rules"
    >
      <div className="flex min-h-chip items-center justify-between gap-4">
        <h2 id="rules-h" className="text-headline text-fg-1">
          Alert me when
        </h2>
        {saving ? (
          <span className="flex items-center gap-2 text-footnote text-fg-2">
            <Spinner size={14} /> Saving
          </span>
        ) : null}
      </div>
      <RulesList rules={rules} onChange={onChange} disabled={disabled} dim={dim} />
      <p className="pt-2 text-footnote text-fg-2">{hint}</p>
    </section>
  );
}

/** The other wallets this device watches; tapping one shows it here. */
export function OtherWatches({ others, onPick }: { others: WatchState[]; onPick: (address: string) => void }) {
  return (
    <section
      aria-labelledby="others-h"
      className="flex flex-col rounded-card bg-surface-1 px-6 pb-2 pt-4"
      data-testid="other-watches"
    >
      <h2 id="others-h" className="text-headline text-fg-1">
        Also watched on this device
      </h2>
      <ul>
        {others.map((w, i) => (
          <li key={w.watchId} className={i ? "border-t border-hairline" : ""}>
            <button
              type="button"
              onClick={() => onPick(w.subscription.address)}
              className="-mx-3 flex min-h-14 w-[calc(100%+1.5rem)] items-center justify-between gap-3 rounded-tile px-3 text-left hover:bg-surface-2"
            >
              <span className="text-callout font-regular text-fg-1">{shortAddress(w.subscription.address)}</span>
              <span className="text-footnote text-fg-2">{w.subscription.enabled ? "On" : "Paused"}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
