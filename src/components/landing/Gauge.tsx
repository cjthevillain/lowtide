/** The % real gauge: a 300 degree arc, open at the bottom, filled to the value. No currency symbol on it (design rule). */
import { wholePct } from "./pct";

const ARC = "M30 84.64 A40 40 0 1 1 70 84.64";

export function Gauge({
  value,
  size = 64,
  stroke = 7,
  label = "% real",
  lag = false,
}: {
  value: number | null;
  size?: number;
  stroke?: number;
  label?: string;
  lag?: boolean;
}) {
  const v = value === null ? 0 : Math.max(0, Math.min(100, value));
  return (
    <div className="lt-gauge" style={{ position: "relative", width: size, height: size }}>
      <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true">
        <path d={ARC} fill="none" stroke="var(--lt-surface-3)" strokeWidth={stroke} strokeLinecap="round" />
        {value === null ? null : (
          <path
            d={ARC}
            fill="none"
            stroke="var(--lt-accent)"
            strokeWidth={stroke}
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${v} 100`}
          />
        )}
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", textAlign: "center" }}>
        <div>
          <div
            className="lt-num"
            style={{ fontSize: size * 0.3, lineHeight: 1, fontWeight: 400, letterSpacing: "-0.03em" }}
          >
            {value === null ? "–" : `${lag ? "≈" : ""}${wholePct(v)}`}
          </div>
          {label ? (
            <div
              style={{
                fontSize: Math.max(9, size * 0.12),
                lineHeight: 1.2,
                color: "var(--lt-accent)",
                marginTop: size * 0.04,
              }}
            >
              {label}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
