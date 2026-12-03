/**
 * The Display value ("$8,605.58" with dimmed decimals). Counts up when it first appears and glides when it changes.
 * Screen readers get the exact value once; the moving digits are hidden from them. Very large values (a whale or an
 * exchange wallet: "$79,598,661.38") step the size down so they stay on one line on a phone; the line height stays.
 */
import { NOT_AVAILABLE } from "@/contracts/client";
import { splitUsd } from "@/lib/format";
import { useCountUp } from "./motion";

export function HeroValue({ value, className = "" }: { value: number | null; className?: string }) {
  const shown = useCountUp(value ?? 0, 900);
  if (value === null) {
    return <p className={`text-title text-fg-2 ${className}`}>{NOT_AVAILABLE}</p>;
  }
  const exact = splitUsd(value);
  const moving = splitUsd(Math.round(shown * 100) / 100);
  const chars = exact.whole.length + exact.decimals.length;
  const fontSize = chars <= 13 ? undefined : chars <= 15 ? 44 : 36;
  return (
    <p className={`whitespace-nowrap text-display text-fg-1 ${className}`} style={fontSize ? { fontSize } : undefined} data-testid="hero-value">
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
