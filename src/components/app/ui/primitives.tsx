/**
 * Small parts from the A · Midnight v2 system sheet: buttons, status pills, token logos, the wallet avatar, toggles,
 * the segmented control, skeletons and the spinner. Every size and colour comes from the design tokens.
 */
import { useState, type KeyboardEvent, type ReactNode } from "react";
import { STATUS_LABEL, type StatusPill as Status, type TokenRef } from "@/contracts/client";
import { toneOf, type Tone } from "../data/report";
import { Icon } from "@/components/Icon";
import { Thumb } from "./Thumb";

// ---------------------------------------------------------------- buttons

export type ButtonVariant = "primary" | "secondary" | "quiet" | "ghost";
const BTN_BASE =
  "inline-flex select-none items-center justify-center gap-2 rounded-pill font-semibold transition-[background-color,filter,transform] duration-150 active:scale-[0.98] disabled:pointer-events-none";
const BTN: Record<ButtonVariant, string> = {
  primary: "bg-fg-1 text-on-light hover:brightness-95 active:bg-pressed disabled:bg-surface-2 disabled:text-fg-3",
  // Pressed reads on a phone too, where there is no hover: a step darker (secondary) or a step up (quiet, ghost).
  secondary:
    "bg-surface-3 text-fg-1 hover:brightness-125 active:brightness-90 disabled:bg-surface-2 disabled:text-fg-3",
  quiet: "bg-surface-2 text-fg-1 hover:bg-surface-3 active:bg-surface-3 disabled:text-fg-3",
  ghost: "text-accent hover:bg-surface-2 active:bg-surface-3 disabled:text-fg-3",
};
/**
 * control: 56 high. chip: 44 high. Watch's "Pick a wallet" card: field, 52 high beside its 52 px text field, and pair,
 * a chip with less side room on phones, where two share a row.
 */
const SIZE = {
  control: "min-h-control px-6 text-body",
  field: "h-13 px-7 text-callout",
  chip: "min-h-chip px-4 text-callout",
  pair: "min-h-chip whitespace-nowrap px-3 text-callout sm:px-4",
} as const;
export type ButtonSize = keyof typeof SIZE;

/** Class names for a button, or for a link that looks like one. */
export function buttonClass(variant: ButtonVariant = "primary", size: ButtonSize = "control", extra = ""): string {
  return `${BTN_BASE} ${BTN[variant]} ${SIZE[size]} ${extra}`;
}

export function Spinner({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
      className={`lt-spinner shrink-0 ${className}`}
    >
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

// ---------------------------------------------------------------- pills and dots

/** The status tones, plus accent: Watch alerts about tokens leaving the wallet (neither good nor bad news by itself). */
export type PillTone = Tone | "accent";
const PILL: Record<PillTone, string> = {
  up: "bg-up-tint text-up",
  warn: "bg-warn-tint text-warn",
  down: "bg-down-tint text-down",
  neutral: "bg-surface-3 text-fg-2",
  accent: "bg-accent-tint text-accent",
};

/** Pill sizes: 24 high (lists), 26 (the desktop holdings table), 28 (the token page from 1024 to 1279 px). */
export type PillSize = "sm" | "md" | "lg";
const PILL_SIZE: Record<PillSize, string> = { sm: "h-6 px-2", md: "h-[26px] px-2.5", lg: "h-7 px-3" };

export function Pill({
  tone,
  children,
  className = "",
  size = "sm",
  dotClassName = "",
  "data-testid": testId,
}: {
  tone: PillTone;
  children: ReactNode;
  className?: string;
  size?: PillSize;
  /** Extra classes for the 6 px dot (the phone holdings row hides it under 375 px). */
  dotClassName?: string;
  "data-testid"?: string;
}) {
  return (
    <span
      data-testid={testId}
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-pill text-footnote font-regular ${PILL_SIZE[size]} ${PILL[tone]} ${className}`}
    >
      <span aria-hidden className={`size-1.5 rounded-pill bg-current ${dotClassName}`} />
      {children}
    </span>
  );
}

export function StatusPill({ status, className, size }: { status: Status; className?: string; size?: PillSize }) {
  return (
    <Pill tone={toneOf(status)} className={className} size={size}>
      {STATUS_LABEL[status]}
    </Pill>
  );
}

// ---------------------------------------------------------------- logos and avatar

/** A token logo from its public image URL, or its first letter when there is none (or it fails to load). */
export function TokenLogo({
  token,
  size = 40,
  className = "",
}: {
  token: Pick<TokenRef, "logoUrl" | "symbol">;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size };
  if (!token.logoUrl || failed) {
    return (
      <span
        aria-hidden
        style={{ ...style, fontSize: Math.round(size * 0.4) }}
        className={`flex shrink-0 items-center justify-center rounded-pill bg-surface-3 font-semibold text-fg-2 ${className}`}
      >
        {token.symbol.trim().charAt(0).toUpperCase() || "?"}
      </span>
    );
  }
  return (
    <img
      src={token.logoUrl}
      alt=""
      width={size}
      height={size}
      style={style}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`lt-logo-ring shrink-0 rounded-pill bg-surface-3 object-cover ${className}`}
    />
  );
}

/**
 * The wallet mark, the same for the example, a pasted and a connected wallet: a neutral circle with the wallet icon.
 * It is not an identity, and it stays quiet so the accent is left for the data.
 */
export function WalletMark() {
  return (
    <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-pill bg-surface-3 text-fg-2">
      <Icon name="wallet" size={16} />
    </span>
  );
}

// ---------------------------------------------------------------- controls

/** On/off switch (role="switch"). The visible "On"/"Off" word sits next to it. */
export function Toggle({
  checked,
  onChange,
  label,
  disabled,
  dim = false,
  showState = true,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
  /** Drawn like a disabled switch (the thing it belongs to is paused) while it can still be changed. */
  dim?: boolean;
  showState?: boolean;
}) {
  const quiet = disabled || dim;
  return (
    <span className="flex shrink-0 items-center gap-3">
      {showState ? (
        <span aria-hidden className="text-footnote text-fg-2">
          {checked ? "On" : "Off"}
        </span>
      ) : null}
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-8 w-13 shrink-0 items-center rounded-pill border transition-colors duration-200 disabled:opacity-55 ${dim ? "opacity-75" : ""} ${checked && !quiet ? "border-accent bg-accent" : "border-control bg-surface-3"}`}
      >
        <span
          aria-hidden
          className={`absolute size-6 rounded-pill transition-transform duration-200 ${checked ? "translate-x-6" : "translate-x-1"} ${checked && !quiet ? "bg-on-light" : "bg-fg-2"}`}
        />
      </button>
    </span>
  );
}

/**
 * Segmented control: one choice from a few (radio group semantics), with one thumb that slides to the chosen option. Tab reaches the chosen option (the first one when
 * none is chosen); the arrow keys move and pick, Home and End go to the ends, skipping disabled options. An option can
 * carry a 16 px icon before its label.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  className = "",
  track = "bg-surface-1",
  "data-testid": testId,
  ...data
}: {
  options: { value: T; label: string; disabled?: boolean; icon?: ReactNode }[];
  value: T | null;
  onChange: (v: T) => void;
  label: string;
  className?: string;
  /** The track's colour class (one step lighter than the card it sits on). */
  track?: string;
  "data-testid"?: string;
  [data: `data-${string}`]: string | undefined;
}) {
  const enabled = options.filter((o) => !o.disabled);
  const tabStop = options.some((o) => o.value === value && !o.disabled) ? value : (enabled[0]?.value ?? null);
  const onKey = (e: KeyboardEvent<HTMLButtonElement>, v: T) => {
    const at = enabled.findIndex((o) => o.value === v);
    const n = enabled.length;
    let to: number;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") to = (at + 1) % n;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") to = (at - 1 + n) % n;
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = n - 1;
    else return;
    e.preventDefault();
    const next = enabled[to];
    if (!next) return;
    onChange(next.value);
    e.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-value="${next.value}"]`)?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      data-testid={testId}
      {...data}
      className={`relative flex h-11 rounded-pill p-1 ${track} ${className}`}
    >
      <Thumb at={value} className="inset-y-1 rounded-pill bg-surface-3" />
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={o.disabled}
            tabIndex={o.value === tabStop ? 0 : -1}
            data-value={o.value}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKey(e, o.value)}
            // 36 tall in a 44 track: the hit area takes in the track's 4 px above and below, so a finger gets 44.
            className={`relative z-[1] flex flex-1 items-center justify-center gap-1.5 rounded-pill text-callout transition-colors duration-200 after:absolute after:inset-x-0 after:-inset-y-1 disabled:text-fg-3 ${on ? "font-semibold text-fg-1" : "font-regular text-fg-2 hover:text-fg-1 active:bg-surface-3"}`}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- loading

export function Skeleton({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  return <span aria-hidden className={`lt-skeleton block ${className}`} style={style} />;
}
