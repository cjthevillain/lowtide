/**
 * Watch: push alerts when the pools of a watched wallet change.
 * Data: GET /api/watch/config (are alerts switched on here?), then the watches this device created (their ids are
 * the only thing kept on the device) through GET/PATCH/DELETE /api/watch/$watchId, and POST /api/watch to create one.
 * Permission to notify is asked only when "Turn on alerts" is tapped. Contracts: src/contracts/watch.ts.
 *
 * A watch the server no longer has (404: the push service said this device's subscription is gone, so the server
 * deleted it) is forgotten here and the screen says so in plain words. A 503 says which feature is off: alerts not
 * switched on (no button), or Watch full.
 *
 * The wallet shown is the one picked here, else the wallet in view, else the first one this device watches (an alert
 * opens /watch in a fresh tab, where no wallet is in view). With none of those, the page keeps the same grid: pick a
 * wallet (in view for this tab only, nothing stored), what alerts look like, and the starting rules, switched off.
 */
import { useEffect, useRef, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { EXAMPLE_ADDRESS, NOT_AVAILABLE, type WatchRules } from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { SourceHealthSlot } from "@/components/SourceHealthBanner";
import { formatAgo, shortAddress } from "@/lib/format";
import { useSession } from "@/components/app/data/session";
import { put, useResource } from "@/components/app/data/store";
import { useWalletResource } from "@/components/app/data/wallet";
import { ReportHeader } from "@/components/app/report/ReportParts";
import { LoadErrorState } from "@/components/app/report/States";
import { ProgressLabel, pctWord } from "@/components/app/report/Progress";
import {
  AlertRow,
  DeviceBlocked,
  ExampleAlertRows,
  GONE_TEXT,
  NotConfigured,
  NoteLine,
  PickWallet,
  RulesList,
  TurnOn,
  WatchFull,
  actionError,
  dayClockUtc,
  type Note,
} from "@/components/app/watch/WatchParts";
import {
  DEFAULT_RULES,
  clearGone,
  forgetWatch,
  isGone,
  loadWatches,
  markGone,
  rememberWatch,
  subscribePush,
  unsubscribePush,
  useDevicePush,
  useGoneWatch,
  useStoredWatches,
  watchApi,
  watchKeys,
  watchUnavailable,
  type WatchConfig,
  type WatchState,
} from "@/components/app/watch/watch-api";
import { Vessel } from "@/components/app/ui/Vessel";
import { useNow } from "@/components/app/ui/motion";
import { Skeleton, Spinner, StatusPill, TokenLogo, Toggle, buttonClass } from "@/components/app/ui/primitives";

export const Route = createFileRoute("/_app/watch")({
  head: () => ({ meta: [{ title: "Watch · Lowtide" }] }),
  component: WatchPage,
});

/** How long rule edits settle before they are saved (a time field sends a value per keystroke). */
const SAVE_AFTER_MS = 700;
const NO_WATCHES: WatchState[] = [];

function WatchPage() {
  const inView = useSession((s) => s.walletInView);
  const ids = useStoredWatches();
  const statesKey = ids && ids.length ? watchKeys.states(ids) : null;
  const states = useResource<WatchState[]>(statesKey, (s) => loadWatches(ids ?? [], s));
  const list = states.data ?? NO_WATCHES;
  const [picked, setPicked] = useState<string | null>(null);
  // A stored watch the server no longer has: its wallet stays on screen when this visit saw it.
  const gone = useGoneWatch();
  const address = picked ?? inView ?? list[0]?.subscription.address ?? gone?.address ?? null;
  // Whether alerts are switched on here: asked once there is a wallet to watch.
  const config = useResource<WatchConfig>(address ? watchKeys.config : null, (s) => watchApi.config(s));
  const watch = address ? (list.find((w) => w.subscription.address === address) ?? null) : null;
  const others = list.filter((w) => w.subscription.address !== address);
  const res = useWalletResource(address);
  const device = useDevicePush();
  const now = useNow();
  const credit = <Attribution note="Alert times in UTC" className="text-center" />;

  const [draft, setDraft] = useState<WatchRules>(DEFAULT_RULES);
  const [pending, setPending] = useState<WatchRules | null>(null);
  const [busy, setBusy] = useState<null | "subscribe" | "enabled" | "test" | "delete">(null);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // A 503 from the Watch API: alerts not switched on here after all (push), or Watch full (watch).
  const [off, setOff] = useState<{ feature: "push" | "watch"; retryAfterSec: number | null } | null>(null);

  const replace = (s: WatchState) =>
    statesKey &&
    put(
      statesKey,
      list.map((w) => (w.watchId === s.watchId ? s : w)),
    );

  /** The server no longer has this watch: forget it here and show the not-watching state for its wallet. */
  const goneNow = (w: WatchState) => {
    setPicked(w.subscription.address);
    setPending(null);
    setConfirmDelete(false);
    setNote(null);
    markGone(w.watchId);
  };

  // Rule edits on a live watch: shown at once, saved once they settle.
  const pendingRef = useRef<{ rules: WatchRules; id: string } | null>(null);
  useEffect(() => {
    if (!pending || !watch) return;
    pendingRef.current = { rules: pending, id: watch.watchId };
    const t = setTimeout(async () => {
      const p = pendingRef.current;
      if (!p) return;
      setSaving(true);
      const r = await watchApi.update(p.id, { rules: p.rules });
      setSaving(false);
      if (pendingRef.current !== p) return;
      pendingRef.current = null;
      setPending(null);
      if (r.ok) {
        replace(r.data);
        setNote({ tone: "neutral", text: "Rules saved." });
      } else if (isGone(r.error) && watch) goneNow(watch);
      else setNote(actionError(r.error, "save your rules"));
    }, SAVE_AFTER_MS);
    return () => clearTimeout(t);
    // replace reads the latest list when it runs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, watch?.watchId]);

  // While a watch is open, pick up new alerts on the watcher's own beat (and when the tab comes back).
  const every = watch ? Math.max(1, watch.checkEveryMinutes) : null;
  const reloadStates = states.reload;
  useEffect(() => {
    if (!every) return;
    const tick = () => document.visibilityState === "visible" && reloadStates();
    const t = setInterval(tick, every * 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [every, reloadStates]);

  const header = (
    <header className="flex min-h-14 flex-col justify-center gap-1 px-2 lg:px-0">
      <h1 className="text-title text-fg-1">Watch</h1>
      <p className="text-callout text-fg-2">
        We tell you when a pool you hold empties, drops or gets buyers again, and when tokens leave this wallet.
      </p>
    </header>
  );

  // Until the browser has read this device's watches, the page holds its shape: the same grid and card heights as
  // Watch with no wallet in view (what a fresh tab shows), so the credit under it starts where it ends up (below the
  // fold on phones and tablets) and nothing moves when the cards land.
  if (ids === null || (statesKey && states.status === "loading" && !states.data && !inView)) {
    return (
      <>
        {header}
        <div
          className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)]"
          aria-busy="true"
          data-testid="watch-loading"
        >
          <div className="flex flex-col gap-6">
            <Skeleton className="h-[276px] w-full rounded-card sm:h-[200px] lg:h-[248px] xl:h-[200px]" />
            <Skeleton className="h-[486px] w-full rounded-card sm:h-[320px] lg:h-[546px] xl:h-[320px]" />
          </div>
          <Skeleton className="h-[440px] w-full rounded-card sm:h-[424px] lg:h-[440px]" />
        </div>
        {/* The server renders this state (the watches live on the device), so the credit is in the first HTML. */}
        <footer className="mt-auto pt-6">{credit}</footer>
      </>
    );
  }

  if (!address) {
    return (
      <>
        {header}
        {states.status === "error" && states.error ? (
          <LoadErrorState error={states.error} what="your watch" onRetry={states.reload} offerExample={false} />
        ) : (
          <div
            className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)]"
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
        <footer className="mt-auto pt-6">{credit}</footer>
      </>
    );
  }

  const report = res.data;
  // The % real "right now" only once every quote is in; until then, the progress.
  const partial = report !== null && !report.progress.complete;
  const word = report && !partial ? pctWord(report) : null;
  const name = address === EXAMPLE_ADDRESS ? "the example basket" : shortAddress(address);
  const cfg = config.data;
  const ready = cfg?.push === "ready" && Boolean(cfg.vapidPublicKey) && off?.feature !== "push";
  const canAsk = device === "default" || device === "granted";
  const rules = watch ? (pending ?? watch.subscription.rules) : draft;
  const rulesEditable = watch ? !busy : ready && canAsk && !busy;
  const alerts = watch ? [...watch.alerts].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)) : [];

  const subscribe = async () => {
    if (!cfg || cfg.push !== "ready" || !cfg.vapidPublicKey) return;
    setBusy("subscribe");
    setNote(null);
    const p = await subscribePush(cfg.vapidPublicKey);
    if (!p.ok) {
      setBusy(null);
      if (p.reason === "dismissed")
        setNote({ tone: "neutral", text: "Alerts stay off until you allow notifications for Lowtide." });
      else if (p.reason === "failed")
        setNote({
          tone: "error",
          text: "This browser could not set up notifications. Try again, or try another browser.",
        });
      return;
    }
    const r = await watchApi.create({ address, rules: draft, push: p.push });
    setBusy(null);
    if (r.ok) {
      put(watchKeys.states([...(ids ?? []), r.data.watchId]), [...list, r.data]);
      rememberWatch(r.data.watchId);
      clearGone();
      setOff(null);
      setNote({ tone: "good", text: "Alerts are on for this wallet. Send a test alert to see one." });
      return;
    }
    const u = watchUnavailable(r.error);
    if (u) {
      // Push not switched on: the same state as a config that says so (no button). Watch full: says so, and when.
      setOff(u);
      if (u.feature === "push") config.reload();
    } else setNote(actionError(r.error, "turn on alerts"));
  };

  const setEnabled = async (enabled: boolean) => {
    if (!watch) return;
    setBusy("enabled");
    setNote(null);
    const r = await watchApi.update(watch.watchId, { enabled });
    setBusy(null);
    if (r.ok) {
      replace(r.data);
      setNote({
        tone: "neutral",
        text: enabled ? "Alerts are back on." : "Alerts are paused. Your rules stay as they are.",
      });
    } else if (isGone(r.error)) goneNow(watch);
    else setNote(actionError(r.error, enabled ? "turn alerts back on" : "pause alerts"));
  };

  const sendTest = async () => {
    if (!watch) return;
    setBusy("test");
    setNote(null);
    const r = await watchApi.test(watch.watchId);
    setBusy(null);
    if (r.ok) {
      // 202 with the watch as it is now.
      replace(r.data);
      setNote({ tone: "good", text: "Test alert sent. It can take a few seconds to show on this device." });
      return;
    }
    const u = watchUnavailable(r.error);
    if (r.error.kind === "api" && r.error.status === 429)
      setNote({ tone: "neutral", text: "One test alert a minute. Try again shortly." });
    else if (isGone(r.error)) goneNow(watch);
    else if (u?.feature === "push" && u.retryAfterSec === null) setOff(u);
    else if (u?.feature === "push") {
      const min = Math.max(1, Math.ceil(u.retryAfterSec! / 60));
      setNote({
        tone: "neutral",
        text: `The push service did not take the test alert. Try again in ${min === 1 ? "a minute" : `${min} minutes`}.`,
      });
    } else setNote(actionError(r.error, "send a test alert"));
  };

  const remove = async () => {
    if (!watch) return;
    setBusy("delete");
    setNote(null);
    const r = await watchApi.remove(watch.watchId);
    setBusy(null);
    setConfirmDelete(false);
    if (r.ok || (r.error.kind === "api" && r.error.status === 404)) {
      const rest = (ids ?? []).filter((x) => x !== watch.watchId);
      if (rest.length)
        put(
          watchKeys.states(rest),
          list.filter((w) => w.watchId !== watch.watchId),
        );
      // Keep this wallet on screen (it may have come from the stored watch alone).
      setPicked(watch.subscription.address);
      forgetWatch(watch.watchId);
      if (!rest.length) void unsubscribePush();
      setPending(null);
      setNote({ tone: "neutral", text: "Stopped watching. The watch and its alerts are deleted." });
    } else setNote(actionError(r.error, "stop watching"));
  };

  const control = watch ? (
    <div className="flex flex-col gap-4" data-testid="watch-on">
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col">
          <span className="text-body font-medium text-fg-1">Alerts for this wallet</span>
          <span className="text-footnote text-fg-2" data-testid="watch-status">
            {watch.subscription.enabled
              ? `On · we check every ${watch.checkEveryMinutes} ${watch.checkEveryMinutes === 1 ? "minute" : "minutes"}`
              : "Paused"}
          </span>
        </div>
        <Toggle
          checked={watch.subscription.enabled}
          onChange={(v) => void setEnabled(v)}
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
              onClick={() => void remove()}
              disabled={busy !== null}
              className={buttonClass("primary", "chip")}
            >
              {busy === "delete" ? <Spinner /> : null}
              Delete the watch
            </button>
            <button type="button" onClick={() => setConfirmDelete(false)} className={buttonClass("quiet", "chip")}>
              Keep watching
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void sendTest()}
            disabled={busy !== null || !watch.subscription.enabled}
            className={buttonClass("secondary", "chip")}
          >
            {busy === "test" ? <Spinner /> : null}
            Send a test alert
          </button>
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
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
      <TurnOn onTap={() => void subscribe()} busy={busy === "subscribe"} />
    </div>
  ) : (
    <DeviceBlocked device={device} />
  );

  return (
    <>
      <ReportHeader address={address} title="Watch" />
      <SourceHealthSlot />
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
        <div className="flex flex-col gap-6">
          <section
            aria-labelledby="watching-h"
            className="flex flex-col gap-4 rounded-card bg-surface-1 p-6"
            data-testid="watch-card"
          >
            <div className="flex flex-col items-center gap-4 text-center lg:flex-row lg:text-left">
              {report && !partial ? (
                <Vessel
                  size={96}
                  level={report.totals.pctReal.value}
                  text={word ? word.replace("%", "") : "–"}
                  numberClass="text-title"
                  label={word ? `${word} real` : `% real: ${NOT_AVAILABLE}`}
                />
              ) : res.status === "error" && !report ? null : (
                <Skeleton className="size-24 rounded-pill" />
              )}
              <div className="flex flex-col gap-1">
                <h2 id="watching-h" className="text-body font-medium text-fg-1">
                  {watch ? "Watching" : "Watch"} {name}
                </h2>
                <p className="text-callout text-fg-2">
                  {word
                    ? `${word} real right now. We tell you when that changes.`
                    : "We tell you when its % real changes."}
                </p>
                {partial && !res.error ? (
                  <ProgressLabel report={report} className="justify-center lg:justify-start" />
                ) : null}
              </div>
            </div>
            <div className="flex flex-col gap-3 border-t border-hairline pt-4">
              {control}
              <NoteLine
                note={
                  note ??
                  (!watch && gone && (gone.address === null || gone.address === address)
                    ? { tone: "neutral", text: GONE_TEXT }
                    : null)
                }
              />
            </div>
          </section>

          {res.status === "error" && res.error && !report ? (
            <LoadErrorState
              error={res.error}
              what={name}
              onRetry={res.reload}
              offerExample={address !== EXAMPLE_ADDRESS}
            />
          ) : null}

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
                {watch
                  ? watch.lastCheckedAt
                    ? `Last checked ${dayClockUtc(watch.lastCheckedAt)} UTC (${formatAgo(watch.lastCheckedAt, now || Date.parse(watch.lastCheckedAt))})`
                    : "Not checked yet"
                  : "None yet"}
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
                  {watch ? "Nothing yet. Changes we see show here." : "Changes we see while you watch show here."} This
                  is what they look like:
                </p>
                <ul>
                  <ExampleAlertRows />
                </ul>
              </>
            )}
          </section>

          {report && report.holdings.length ? (
            <section
              aria-labelledby="watched-h"
              className="flex flex-col rounded-card bg-surface-1 px-6 pb-2 pt-4"
              data-testid="watched-tokens"
            >
              <div className="flex min-h-chip items-center justify-between gap-4 border-b border-hairline pb-3">
                <h2 id="watched-h" className="text-headline text-fg-1">
                  {watch?.subscription.enabled ? "Tokens we watch" : "Tokens we would watch"}
                </h2>
                <span className="text-footnote text-fg-2">{report.holdings.length}</span>
              </div>
              <ul>
                {report.holdings.map((h, i) => (
                  <li key={h.token.mint} className={i ? "border-t border-hairline" : ""}>
                    <Link
                      to="/w/$address/t/$mint"
                      params={{ address, mint: h.token.mint }}
                      className="-mx-3 flex min-h-14 items-center gap-3 rounded-tile px-3 hover:bg-surface-2"
                    >
                      <TokenLogo token={h.token} size={32} />
                      <span className="min-w-0 flex-1 truncate text-callout font-medium text-fg-1">{h.token.name}</span>
                      <StatusPill status={h.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <div className="flex flex-col gap-6">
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
            <RulesList
              rules={rules}
              onChange={(r) => (watch ? setPending(r) : setDraft(r))}
              disabled={!rulesEditable}
            />
            <p className="pt-2 text-footnote text-fg-2">
              {watch
                ? "Changes save on their own."
                : !cfg
                  ? ""
                  : !ready
                    ? "These switch on once alerts are switched on."
                    : canAsk
                      ? "Your rules are saved when you turn on alerts."
                      : "These switch on once this device can get alerts."}
            </p>
          </section>
          {others.length ? (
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
                      onClick={() => {
                        setPicked(w.subscription.address);
                        setNote(null);
                        setConfirmDelete(false);
                        clearGone();
                      }}
                      className="-mx-3 flex min-h-14 w-[calc(100%+1.5rem)] items-center justify-between gap-3 rounded-tile px-3 text-left hover:bg-surface-2"
                    >
                      <span className="text-callout font-medium text-fg-1">{shortAddress(w.subscription.address)}</span>
                      <span className="text-footnote text-fg-2">{w.subscription.enabled ? "On" : "Paused"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
      <footer className="mt-auto pt-6">{credit}</footer>
    </>
  );
}
