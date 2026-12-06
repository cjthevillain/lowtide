/**
 * The Display value ("$8,605.58" with dimmed decimals). Counts up when it first appears and glides when it changes.
 * Screen readers get the exact value once; the moving digits are hidden from them. Very large values (a whale or an
 * exchange wallet: "$79,598,661.38") step the size down so they stay on one line on a phone, and on the narrowest
 * phones the size also follows the screen width so the value fits its box; the line height stays.
 * `countKey` names the number (see useCountUp): shown again with the same value, it does not count up again.
 */
import { NOT_AVAILABLE } from "@/contracts/client";
import { splitUsd, toCents } from "@/lib/format";
import { heroFontSize } from "./hero-size";
import { useCountUp } from "./motion";

export function HeroValue({
  value,
  countKey,
  durationMs = 900,
  holdHeight = false,
  className = "",
}: {
  value: number | null;
  countKey?: string;
  /** How long a change glides; 0 shows each new value at once (a slider being dragged). */
  durationMs?: number;
  /** "Not available" keeps the value's 60 px line (a slider stepping onto a failed quote moves nothing below). */
  holdHeight?: boolean;
  className?: string;
}) {
  const shown = useCountUp(value ?? 0, durationMs, countKey);
  if (value === null) {
    return (
      <p className={`text-title text-fg-2 ${holdHeight ? "flex min-h-[60px] items-center" : ""} ${className}`}>
        {NOT_AVAILABLE}
      </p>
    );
  }
  const exact = splitUsd(value);
  // Whole cents by the same rule as every other figure (toCents), so at rest it prints what formatUsd prints.
  const moving = splitUsd(toCents(shown) / 100);
  const fontSize = heroFontSize(exact.whole.length + exact.decimals.length);
  return (
    <p
      className={`whitespace-nowrap text-display text-fg-1 ${className}`}
      style={{ fontSize }}
      data-testid="hero-value"
    >
      <span className="sr-only">
        {exact.whole}
        {exact.decimals}
      </span>
      <span aria-hidden>
        {moving.whole}
        <span className="text-fg-dim">{moving.decimals}</span>
      </span>
    </p>
  );
}
