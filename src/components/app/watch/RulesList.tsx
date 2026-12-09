/**
 * Watch rules, switchable. Quiet hours are kept in UTC (as the server reads them) and shown, and picked, in this
 * device's local time, in 24 h like the UTC line under them.
 */
import type { ReactNode } from "react";
import type { WatchRules } from "@/contracts/client";
import { Toggle } from "../ui/primitives";
import { Select } from "../ui/Select";
import { DEFAULT_PCT_REAL_BELOW, DEFAULT_QUIET_LOCAL, localToUtc, utcToLocal } from "./watch-api";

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

/** Every half hour of the day, "00:00" to "23:30". */
export const HALF_HOURS = Array.from(
  { length: 48 },
  (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`,
);

/** The half hours, plus the time already set when it falls between two (a zone 45 minutes off UTC). */
export const quietChoices = (current: string) => [...new Set([...HALF_HOURS, current])].sort();

const zoneName = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return null;
  }
};

const field = "min-h-control rounded-tile border border-control bg-surface-2 px-3 text-callout text-fg-1";

export function RulesList({
  rules,
  onChange,
  disabled,
  dim = false,
}: {
  rules: WatchRules;
  onChange: (r: WatchRules) => void;
  disabled: boolean;
  /** Alerts paused: the switches read as inactive but can still be changed. */
  dim?: boolean;
}) {
  const q = rules.quietHours;
  const local = q ? { from: utcToLocal(q.from), to: utcToLocal(q.to) } : null;
  const zone = zoneName();
  const setQuiet = (from: string, to: string) =>
    onChange({ ...rules, quietHours: { from: localToUtc(from), to: localToUtc(to), timeZone: "UTC" } });
  const toggle = { disabled, dim };
  return (
    <ul data-testid="rule-list">
      <RuleRow label="No buyers for a token I hold" first>
        <Toggle
          checked={rules.noBuyers}
          onChange={(v) => onChange({ ...rules, noBuyers: v })}
          label="No buyers for a token I hold"
          {...toggle}
        />
      </RuleRow>
      <RuleRow label="Pool drops by half">
        <Toggle
          checked={rules.poolDropsByHalf}
          onChange={(v) => onChange({ ...rules, poolDropsByHalf: v })}
          label="Pool drops by half"
          {...toggle}
        />
      </RuleRow>
      <RuleRow label="Tokens leave this wallet">
        <Toggle
          checked={rules.tokensLeave}
          onChange={(v) => onChange({ ...rules, tokensLeave: v })}
          label="Tokens leave this wallet"
          {...toggle}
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
          {...toggle}
        />
      </RuleRow>
      {rules.pctRealBelow !== null ? (
        <li className="flex items-center justify-between gap-4 pb-3">
          <label htmlFor="pct-below" className="text-footnote text-fg-2">
            Alert below
          </label>
          <Select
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
          </Select>
        </li>
      ) : null}
      <RuleRow
        label="Quiet hours"
        sub={
          local && q ? (
            // Two lines, so neither time ever wraps around a separator.
            <>
              <span className="block" data-testid="quiet-hours">
                {local.from} to {local.to} your time
                {/* The zone name is left out on phones, where it would sit alone on a line. */}
                {zone ? <span className="hidden sm:inline"> ({zone})</span> : null}
              </span>
              <span className="block" data-testid="quiet-hours-utc">
                {q.from} to {q.to} UTC
              </span>
            </>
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
          {...toggle}
        />
      </RuleRow>
      {local ? (
        <li className="grid grid-cols-2 gap-3 pb-3">
          <label className="flex min-w-0 flex-col gap-1 text-footnote text-fg-2">
            From (your time)
            <Select
              wrap="w-full min-w-0"
              className={`${field} w-full min-w-0`}
              value={local.from}
              disabled={disabled}
              onChange={(e) => e.target.value !== local.from && setQuiet(e.target.value, local.to)}
            >
              {quietChoices(local.from).map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-footnote text-fg-2">
            To (your time)
            <Select
              wrap="w-full min-w-0"
              className={`${field} w-full min-w-0`}
              value={local.to}
              disabled={disabled}
              onChange={(e) => e.target.value !== local.to && setQuiet(local.from, e.target.value)}
            >
              {quietChoices(local.to).map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </label>
        </li>
      ) : null}
    </ul>
  );
}
