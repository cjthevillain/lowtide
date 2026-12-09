/**
 * A line of short parts split by middle dots ("Powered by CoinGecko API · Sell quotes: Jupiter · Sources") that wraps
 * between parts, and never ends or starts a line with a dot. Each part after the first carries its dot in front; the
 * row is shifted left by one dot's width and clipped at the line's edge (it follows the text-align around it), so the dot of a part that starts a line falls
 * in the clipped strip. The text keeps its " · " for copying and for screen readers. Styles: .lt-dots in styles.css.
 */
import type { ReactNode } from "react";

export function DotLine({
  parts,
  className = "",
  testId,
}: {
  parts: ReactNode[];
  className?: string;
  testId?: string;
}) {
  const shown = parts.filter((p) => p !== null && p !== undefined && p !== false);
  return (
    <span className={`lt-dots ${className}`} data-testid={testId}>
      <span className="lt-dots-in">
        {shown.map((p, i) => (
          <span key={i} className="lt-dots-part" data-part>
            <span className="lt-dot">{i === 0 ? "" : " · "}</span>
            {p}
          </span>
        ))}
      </span>
    </span>
  );
}
