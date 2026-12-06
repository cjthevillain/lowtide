/** Banner helpers with no zod (browser-safe). */
import type { SourceHealth, SourceStatus } from "./source-health";

/** The banner shows the worst source. Order from best to worst. */
export const STATUS_SEVERITY: Record<SourceStatus, number> = { ok: 0, unknown: 1, slow: 2, degraded: 3, down: 4 };

/** The source the banner should talk about, or null when every source is ok. */
export function worstSource(list: SourceHealth[]): SourceHealth | null {
  const bad = list.filter((h) => h.status !== "ok");
  if (!bad.length) return null;
  return bad.reduce((a, b) => (STATUS_SEVERITY[b.status] > STATUS_SEVERITY[a.status] ? b : a));
}
