/**
 * Watch: the alerts of a watched wallet, the switch that turns them on for this device, and the rules. Built to the
 * Watch API contracts (src/contracts/watch.ts): nothing here pretends to be live. A server with alerts off says so and offers no button; a
 * device that cannot get alerts says why (on iPhone and iPad: iOS 16.4+ and Lowtide on the Home Screen). The
 * example alerts show only where no real alert exists, and each pill says "Example".
 */
import { useId, useState, type FormEvent, type ReactNode } from "react";
import {
  EXAMPLE_ADDRESS,
  isWalletAddress,
  type WatchAlert,
  type WatchAlertKind,
  type WatchRules,
} from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { formatClockUtc } from "@/lib/format";
import { ConnectWalletButton } from "../ConnectButton";
import type { LoadError } from "../data/api";
import { setWalletInView } from "../data/session";
import { featureOffWords } from "../report/States";
import { BAD_ADDRESS } from "../start/AddressForm";
import { Pill, Spinner, TokenLogo, Toggle, buttonClass, type PillTone } from "../ui/primitives";
import { DEFAULT_PCT_REAL_BELOW, DEFAULT_QUIET_LOCAL, localToUtc, utcToLocal, type DevicePush } from "./watch-api";

const KIND_WORDS: Record<WatchAlertKind, string> = {
  pool_emptied: "Pool emptied",
  pool_down: "Pool down",
  pool_up: "Pool up",
  no_buyers: "No buyers",
  buyers_returned: "Buyers back",
  pct_real_below: "% real dropped",
  token_left: "Left wallet",
  wallet_emptied: "Wallet empty",
};
/** Market alerts are up, down or warn; tokens leaving the wallet are accent: we say what moved, not whether it is bad. */
const KIND_TONE: Record<WatchAlertKind, PillTone> = {
  pool_emptied: "down",
  pool_down: "down",
  pool_up: "up",
  no_buyers: "down",
  buyers_returned: "up",
  pct_real_below: "warn",
  token_left: "accent",
  wallet_emptied: "accent",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2 Dec, 18:13" (UTC). */
export const dayClockUtc = (iso: string) => {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${formatClockUtc(iso)}`;
};

/** One alert from the watcher (contract WatchAlert). Example alerts say so in their pill. */
export function AlertRow({ alert, first }: { alert: WatchAlert; first: boolean }) {
  const change =
    alert.changePct !== null && (alert.kind === "pool_down" || alert.kind === "pool_up")
      ? ` ${Math.abs(Math.round(alert.changePct))}%`
      : "";
  return (
    <li
      className={`flex min-h-row items-start gap-3 py-3 ${first ? "" : "border-t border-hairline"}`}
      data-testid="alert-row"
      data-kind={alert.kind}
    >
      {alert.token ? (
        <TokenLogo token={alert.token} size={40} />
      ) : alert.kind === "wallet_emptied" ? (
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-pill bg-accent-tint text-accent"
          aria-hidden
        >
          <Icon name="wallet" size={20} />
        </span>
      ) : (
        <span className="size-10 shrink-0 rounded-pill bg-surface-3" aria-hidden />
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {/* The pill sits in the title row and drops under the title when the row is too narrow (phones). */}
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          <span className="truncate text-body font-medium text-fg-1">{alert.token?.name ?? "Your wallet"}</span>
          <Pill tone={KIND_TONE[alert.kind]}>
            {alert.example ? "Example · " : ""}
            {KIND_WORDS[alert.kind]}
            {change}
          </Pill>
        </div>
        <span className="text-callout text-fg-2">{alert.text}</span>
        <time dateTime={alert.at} className="text-footnote text-fg-2">
          {dayClockUtc(alert.at)} UTC
        </time>
      </div>
    </li>
  );
}

const TINT: Record<PillTone, string> = {
  up: "bg-up-tint text-up",
  warn: "bg-warn-tint text-warn",
  down: "bg-down-tint text-down",
  neutral: "bg-surface-3 text-fg-2",
  accent: "bg-accent-tint text-accent",
};
const EXAMPLES: { kind: WatchAlertKind; text: string }[] = [
  { kind: "pool_down", text: "The money in its pools fell by half or more within the hour." },
  { kind: "buyers_returned", text: "Buyers are back. A sale of your whole bag finds a route again." },
  { kind: "token_left", text: "It left this wallet. We show what the last check saw." },
];

/**
 * What alerts look like, in the AlertRow layout, with no numbers, no token and no time: each pill says "Example" in
 * the neutral tone, so none is ever mistaken for a live alert. Shown only while there is no real alert.
 */
export function ExampleAlertRows() {
  return (
    <>
      {EXAMPLES.map((e, i) => (
        <li
          key={e.kind}
          className={`flex min-h-row items-start gap-3 py-3 ${i ? "border-t border-hairline" : ""}`}
          data-testid="example-alert"
          data-kind={e.kind}
        >
          <span
            className={`flex size-10 shrink-0 items-center justify-center rounded-pill ${TINT[KIND_TONE[e.kind]]}`}
            aria-hidden
          >
            <Icon name="watch" size={20} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
              <span className="text-body font-medium text-fg-1">A token you hold</span>
              <Pill tone="neutral">Example · {KIND_WORDS[e.kind]}</Pill>
            </div>
            <span className="text-callout text-fg-2">{e.text}</span>
          </div>
        </li>
      ))}
    </>
  );
}

// ---------------------------------------------------------------- Watch with no wallet in view

const KEPT = "Nothing is kept until you turn on alerts.";

/**
 * "Pick a wallet to watch": paste an address (checked like the wallet field, with the same words), connect a wallet,
 * or use the example basket. Each one only puts the wallet in view for this tab (session memory, nothing stored) and
 * the page shows it, still on /watch. Nothing is kept until "Turn on alerts".
 */
export function PickWallet({ note }: { note: Note | null }) {
  const id = useId();
  const [value, setValue] = useState("");
  const [touched, setTouched] = useState(false);
  const trimmed = value.trim();
  const valid = isWalletAddress(trimmed);
  const showError = touched && trimmed.length > 0 && !valid;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (valid) setWalletInView(trimmed);
    else document.getElementById(`${id}-input`)?.focus();
  };
  return (
    <section
      aria-labelledby={`${id}-h`}
      className="flex flex-col gap-3 rounded-card bg-surface-1 p-5 sm:gap-4 sm:p-6"
      data-testid="watch-pick"
    >
      <div className="flex items-baseline justify-between gap-4">
        <h2 id={`${id}-h`} className="text-body font-semibold text-fg-1 sm:text-headline">
          Pick a wallet to watch
        </h2>
        <p className="hidden text-right text-footnote text-fg-2 sm:block">{KEPT}</p>
      </div>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3 sm:flex-row" aria-label="Watch a wallet">
        <div
          className={`flex h-13 min-w-0 shrink-0 items-center gap-3 rounded-tile border bg-surface-2 px-4 transition-colors focus-within:border-fg-2 sm:flex-1 ${showError ? "border-down" : "border-control"}`}
        >
          <Icon name="check" size={16} className="shrink-0 text-fg-3" />
          <input
            id={`${id}-input`}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (e.target.value.trim().length >= 32) setTouched(true);
            }}
            onBlur={() => setTouched(true)}
            placeholder="Paste a Solana wallet address"
            aria-label="Solana wallet address"
            aria-invalid={showError || undefined}
            aria-describedby={showError ? `${id}-error` : undefined}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            className="min-w-0 flex-1 bg-transparent text-callout text-fg-1 outline-none placeholder:text-fg-3"
          />
        </div>
        <button type="submit" className={buttonClass("primary", "field", "w-full shrink-0 sm:w-auto")}>
          Watch
        </button>
      </form>
      {showError ? (
        <p id={`${id}-error`} role="alert" className="flex items-start gap-2 px-1 text-footnote text-down">
          <Icon name="warning" size={16} className="mt-px shrink-0" />
          {BAD_ADDRESS}
        </p>
      ) : null}
      {/* Phones: the two pills share one row, 50/50, with no icons so the words fit (one pill a row below 360 px). From
          640 px: "Or" and the two pills with their icons. */}
      <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:flex sm:items-center">
        <span className="hidden pr-1 text-footnote text-fg-3 sm:inline">Or</span>
        <div className="flex min-w-0 flex-col gap-1">
          <ConnectWalletButton
            variant="quiet"
            size="pair"
            iconSize={16}
            iconClassName="hidden sm:block"
            className="w-full sm:w-auto"
            onConnected={(a) => setWalletInView(a)}
          />
        </div>
        <button
          type="button"
          onClick={() => setWalletInView(EXAMPLE_ADDRESS)}
          className={buttonClass("quiet", "pair", "w-full sm:w-auto")}
        >
          <Icon name="wallet" size={16} className="hidden shrink-0 text-accent sm:block" />
          <span className="sm:hidden">Example basket</span>
          <span className="hidden sm:inline">Use the example basket</span>
        </button>
      </div>
      <p className="text-center text-footnote text-fg-2 sm:hidden">{KEPT}</p>
      {note ? <NoteLine note={note} /> : null}
    </section>
  );
}

// ---------------------------------------------------------------- what the watch card says under the wallet

/** A short line after an action: what happened, in plain words. */
export type Note = { tone: "neutral" | "good" | "error"; text: string };

/** Words for a failed change ("turn on alerts", "save your rules"...). */
export function actionError(error: LoadError, doing: string): Note {
  if (error.kind === "network")
    return { tone: "error", text: `You seem to be offline, so we could not ${doing}. Try again.` };
  if (error.kind === "api" && error.error.code === "rate_limited") {
    const s = error.error.retryAfterSec;
    return {
      tone: "neutral",
      text: `Busy right now. Try again in ${s < 90 ? `${s} seconds` : `${Math.ceil(s / 60)} minutes`}.`,
    };
  }
  return { tone: "error", text: `We could not ${doing} just now. Try again in a moment.` };
}

export function NoteLine({ note }: { note: Note | null }) {
  return (
    <p
      role="status"
      className={`min-h-0 text-callout ${note?.tone === "error" ? "text-down" : note?.tone === "good" ? "text-up" : "text-fg-2"}`}
      data-testid="watch-note"
    >
      {note?.text ?? ""}
    </p>
  );
}

function Block({
  title,
  children,
  testId,
  icon,
}: {
  title: string;
  children: ReactNode;
  testId: string;
  icon?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 rounded-tile bg-surface-2 p-4" data-testid={testId}>
      {icon}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3 className="text-body font-medium text-fg-1">{title}</h3>
        {children}
      </div>
    </div>
  );
}

/** The server has no push keys: Watch is shown, but nothing can be switched on. */
export function NotConfigured() {
  return (
    <Block
      title="Alerts aren't switched on yet"
      testId="watch-not-configured"
      icon={<Icon name="info" size={20} className="mt-0.5 shrink-0 text-fg-2" />}
    >
      <p className="text-callout text-fg-2">
        Lowtide can't send alerts from here yet, so there is nothing to turn on. You can still check this wallet any
        time.
      </p>
    </Block>
  );
}

/** Watch is full right now (503 service_unavailable, feature `watch`): when to try again only when the server says. */
export function WatchFull({ retryAfterSec }: { retryAfterSec: number | null }) {
  const w = featureOffWords("watch", retryAfterSec);
  return (
    <Block
      title={w.title}
      testId="watch-full"
      icon={<Icon name="info" size={20} className="mt-0.5 shrink-0 text-warn" />}
    >
      <p className="text-callout text-fg-2">{w.body}</p>
    </Block>
  );
}

/**
 * The line for a watch the server no longer has (404): the push service said this device's subscription is gone, so
 * the server deleted the watch, and this device forgot it.
 */
export const GONE_TEXT =
  "Alerts stopped on this device: its notifications were switched off or expired, so the watch and its alerts were deleted. You can start watching again any time.";

/** Why this device cannot get alerts. iPhone and iPad first: they need iOS 16.4+ and Lowtide on the Home Screen. */
export function DeviceBlocked({ device }: { device: Exclude<DevicePush, "unknown" | "default" | "granted"> }) {
  if (device === "ios_install") {
    return (
      <Block
        title="Add Lowtide to your Home Screen first"
        testId="ios-hint"
        icon={<Icon name="info" size={20} className="mt-0.5 shrink-0 text-accent" />}
      >
        <p className="text-callout text-fg-2">
          On iPhone and iPad, alerts need iOS 16.4 or later and Lowtide opened from the Home Screen.
        </p>
        <ol className="mt-1 flex list-decimal flex-col gap-1 pl-5 text-callout text-fg-1">
          <li>In Safari, tap Share.</li>
          <li>Tap Add to Home Screen.</li>
          <li>Open Lowtide from your Home Screen and come back to Watch.</li>
        </ol>
      </Block>
    );
  }
  const [title, body] =
    device === "ios_update"
      ? ["Alerts need iOS 16.4 or later", "Update iOS, then open Lowtide from your Home Screen again."]
      : device === "denied"
        ? [
            "Notifications are blocked",
            "Lowtide is not allowed to show notifications in this browser. Allow them in the site settings, then come back here.",
          ]
        : [
            "This browser can't get alerts",
            "It can't show notifications from websites. Try another browser on this device.",
          ];
  return (
    <Block
      title={title}
      testId={`device-${device}`}
      icon={<Icon name="info" size={20} className="mt-0.5 shrink-0 text-warn" />}
    >
      <p className="text-callout text-fg-2">{body}</p>
    </Block>
  );
}

/** The one button that asks for permission (only on tap) and creates the watch. */
export function TurnOn({ onTap, busy }: { onTap: () => void; busy: boolean }) {
  return (
    <div className="flex flex-col gap-2" data-testid="turn-on">
      <button
        type="button"
        onClick={onTap}
        disabled={busy}
        className={buttonClass("primary", "control", "w-full lg:w-auto lg:self-start")}
      >
        {busy ? <Spinner /> : <Icon name="watch" size={18} />}
        {busy ? "Turning on alerts" : "Turn on alerts"}
      </button>
      <p className="text-footnote text-fg-2">
        Your browser asks to allow notifications first. To send alerts, Lowtide keeps this wallet's address, your rules
        and this device's notification address. Stop watching deletes all of it.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- rules

function RuleRow({
  label,
  sub,
  first,
  children,
}: {
  label: string;
  sub?: ReactNode;
  first?: boolean;
  children: ReactNode;
}) {
  return (
    <li className={`flex flex-col gap-3 py-3 ${first ? "" : "border-t border-hairline"}`}>
      <div className="flex min-h-10 items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col">
          <span className="text-callout text-fg-1">{label}</span>
          {sub ? <span className="text-footnote text-fg-2">{sub}</span> : null}
        </div>
        {children}
      </div>
    </li>
  );
}

const PCT_STEPS = [10, 20, 30, 40, 50, 60, 70, 80, 90];
const zoneName = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return null;
  }
};

const field = "min-h-control rounded-tile border border-control bg-surface-2 px-3 text-callout text-fg-1";

/**
 * The rules, switchable. Quiet hours are kept in UTC (as the server reads them) and shown, and picked, in this
 * device's local time.
 */
export function RulesList({
  rules,
  onChange,
  disabled,
}: {
  rules: WatchRules;
  onChange: (r: WatchRules) => void;
  disabled: boolean;
}) {
  const q = rules.quietHours;
  const local = q ? { from: utcToLocal(q.from), to: utcToLocal(q.to) } : null;
  const zone = zoneName();
  const setQuiet = (from: string, to: string) =>
    onChange({ ...rules, quietHours: { from: localToUtc(from), to: localToUtc(to), timeZone: "UTC" } });
  return (
    <ul data-testid="rule-list">
      <RuleRow label="No buyers for a token I hold" first>
        <Toggle
          checked={rules.noBuyers}
          onChange={(v) => onChange({ ...rules, noBuyers: v })}
          label="No buyers for a token I hold"
          disabled={disabled}
        />
      </RuleRow>
      <RuleRow label="Pool drops by half">
        <Toggle
          checked={rules.poolDropsByHalf}
          onChange={(v) => onChange({ ...rules, poolDropsByHalf: v })}
          label="Pool drops by half"
          disabled={disabled}
        />
      </RuleRow>
      <RuleRow label="Tokens leave this wallet">
        <Toggle
          checked={rules.tokensLeave}
          onChange={(v) => onChange({ ...rules, tokensLeave: v })}
          label="Tokens leave this wallet"
          disabled={disabled}
        />
      </RuleRow>
      <RuleRow
        label={
          rules.pctRealBelow === null ? "My % real falls below a line" : `My % real falls below ${rules.pctRealBelow}%`
        }
      >
        <Toggle
          checked={rules.pctRealBelow !== null}
          onChange={(v) => onChange({ ...rules, pctRealBelow: v ? DEFAULT_PCT_REAL_BELOW : null })}
          label="My % real falls below a line"
          disabled={disabled}
        />
      </RuleRow>
      {rules.pctRealBelow !== null ? (
        <li className="flex items-center justify-between gap-4 pb-3">
          <label htmlFor="pct-below" className="text-footnote text-fg-2">
            Alert below
          </label>
          <select
            id="pct-below"
            className={field}
            value={rules.pctRealBelow}
            disabled={disabled}
            onChange={(e) => onChange({ ...rules, pctRealBelow: Number(e.target.value) })}
          >
            {[...new Set([...PCT_STEPS, rules.pctRealBelow])]
              .sort((a, b) => a - b)
              .map((n) => (
                <option key={n} value={n}>
                  {n}%
                </option>
              ))}
          </select>
        </li>
      ) : null}
      <RuleRow
        label="Quiet hours"
        sub={
          local && q ? (
            <span data-testid="quiet-hours">
              {local.from} to {local.to} your time{zone ? ` (${zone})` : ""} · {q.from} to {q.to} UTC
            </span>
          ) : (
            "No alerts at night"
          )
        }
      >
        <Toggle
          checked={q !== null}
          onChange={(v) =>
            v ? setQuiet(DEFAULT_QUIET_LOCAL.from, DEFAULT_QUIET_LOCAL.to) : onChange({ ...rules, quietHours: null })
          }
          label="Quiet hours"
          disabled={disabled}
        />
      </RuleRow>
      {local ? (
        <li className="grid grid-cols-2 gap-3 pb-3">
          <label className="flex min-w-0 flex-col gap-1 text-footnote text-fg-2">
            From (your time)
            <input
              type="time"
              className={`${field} w-full min-w-0`}
              value={local.from}
              disabled={disabled}
              onChange={(e) => e.target.value && e.target.value !== local.from && setQuiet(e.target.value, local.to)}
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-footnote text-fg-2">
            To (your time)
            <input
              type="time"
              className={`${field} w-full min-w-0`}
              value={local.to}
              disabled={disabled}
              onChange={(e) => e.target.value && e.target.value !== local.to && setQuiet(local.from, e.target.value)}
            />
          </label>
        </li>
      ) : null}
    </ul>
  );
}
