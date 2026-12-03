/**
 * Watch: the wallet being watched (its % real now), recent alerts and the alert rules. Push alerts are wired later,
 * so the switches show their real state (off) and say so; an illustrative alert is always labelled "Example alert"
 * and carries no numbers.
 */
import { useSyncExternalStore } from "react";
import { type WatchAlert, type WatchAlertKind } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { formatClockUtc } from "@/lib/format";
import { Pill, TokenLogo, Toggle } from "../ui/primitives";

const KIND_WORDS: Record<WatchAlertKind, string> = {
  pool_emptied: "Pool emptied",
  pool_down: "Pool down",
  pool_up: "Pool up",
  no_buyers: "No buyers",
  buyers_returned: "Buyers back",
  pct_real_below: "% real dropped",
};
const KIND_TONE: Record<WatchAlertKind, "up" | "down" | "warn"> = {
  pool_emptied: "down",
  pool_down: "down",
  pool_up: "up",
  no_buyers: "down",
  buyers_returned: "up",
  pct_real_below: "warn",
};

/** One alert from the watcher (contract WatchAlert). Example alerts say so in their pill. */
export function AlertRow({ alert, first }: { alert: WatchAlert; first: boolean }) {
  const change = alert.changePct !== null && (alert.kind === "pool_down" || alert.kind === "pool_up") ? ` ${Math.abs(Math.round(alert.changePct))}%` : "";
  return (
    <li className={`flex min-h-row items-center gap-3 py-3 ${first ? "" : "border-t border-hairline"}`} data-testid="alert-row">
      {alert.token ? <TokenLogo token={alert.token} size={40} /> : <span className="size-10 shrink-0 rounded-pill bg-surface-3" aria-hidden />}
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body font-medium text-fg-1">{alert.token?.name ?? "Your wallet"}</span>
        <span className="text-callout text-fg-2">{alert.text}</span>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <Pill tone={KIND_TONE[alert.kind]}>
          {alert.example ? "Example · " : ""}
          {KIND_WORDS[alert.kind]}
          {change}
        </Pill>
        <span className="text-footnote text-fg-2">{formatClockUtc(alert.at)}</span>
      </div>
    </li>
  );
}

/** What an alert looks like, with no numbers and no token: clearly an example, never mistaken for a live alert. */
export function ExampleAlertRow() {
  return (
    <li className="flex min-h-row items-center gap-3 py-3" data-testid="example-alert">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-pill bg-down-tint text-down" aria-hidden>
        <Icon name="watch" size={20} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-medium text-fg-1">A token you hold</span>
        <span className="text-callout text-fg-2">Its pool lost most of its money within the hour.</span>
      </div>
      <Pill tone="neutral">Example alert</Pill>
    </li>
  );
}

const subscribeNothing = () => () => {};

/** Whether this browser can show push alerts at all (iOS needs 16.4+ and the app on the home screen). */
export function usePushSupport(): "supported" | "unsupported" | "unknown" {
  return useSyncExternalStore(
    subscribeNothing,
    () => ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window ? "supported" : "unsupported"),
    () => "unknown",
  );
}

export function RuleRow({ label, sub, first }: { label: string; sub?: string; first?: boolean }) {
  return (
    <li className={`flex min-h-14 items-center justify-between gap-4 py-2 ${first ? "" : "border-t border-hairline"}`}>
      <div className="flex min-w-0 flex-col">
        <span className="text-callout text-fg-1">{label}</span>
        {sub ? <span className="text-footnote text-fg-2">{sub}</span> : null}
      </div>
      <Toggle checked={false} onChange={() => {}} label={label} disabled />
    </li>
  );
}
