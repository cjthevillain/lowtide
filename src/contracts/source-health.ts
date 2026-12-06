import { z } from "zod";
import { ExternalSource, IsoUtc, PlainText } from "./primitives";

/**
 * Health of one outside source, as the server saw it while building the payload. The source-health banner is drawn
 * from this ("Sell quotes are slow right now · showing the last quote from 40s ago").
 *  ok        answering normally
 *  slow      answering, but slower than the target, or we are serving a cached value
 *  degraded  some calls fail (for example rate limits); values may be missing
 *  down      no successful call within the window
 *  unknown   not checked yet (cold start, or the engine is not built yet)
 */
export const SourceStatus = z.enum(["ok", "slow", "degraded", "down", "unknown"]);
export type SourceStatus = z.infer<typeof SourceStatus>;

/**
 * The server's CoinGecko key: `missing` (none set), `rejected` (CoinGecko's last answer was 401 or 403) or `ok`
 * (CoinGecko accepted it). Never the key or any part of it.
 */
export const CoinGeckoKeyStatus = z.enum(["missing", "rejected", "ok"]);
export type CoinGeckoKeyStatus = z.infer<typeof CoinGeckoKeyStatus>;

export const SourceHealth = z
  .object({
    source: ExternalSource,
    status: SourceStatus,
    checkedAt: IsoUtc.nullable(),
    lastOkAt: IsoUtc.nullable(),
    /** Plain-English line for the banner. Required whenever the status is not ok. */
    message: PlainText.nullable(),
    rateLimited: z.boolean(),
    /** When we are showing a cached value instead of a fresh one: the time that value was read. */
    showingCachedFrom: IsoUtc.nullable(),
    /**
     * CoinGecko only: the server's key (CoinGeckoKeyStatus). Left out for the other sources, and while a key is set
     * but no call has said yet. Not shown on screen yet. Since 6 Dec.
     */
    keyStatus: CoinGeckoKeyStatus.optional(),
  })
  .refine((h) => h.status === "ok" || h.message !== null, {
    message: "a source that is not ok explains why",
    path: ["message"],
  })
  .refine((h) => h.keyStatus === undefined || h.source === "coingecko", {
    message: "only CoinGecko has a key status",
    path: ["keyStatus"],
  });
export type SourceHealth = z.infer<typeof SourceHealth>;

/** One entry per outside source, each source once. */
export const SourceHealthList = z
  .array(SourceHealth)
  .max(3)
  .refine((l) => new Set(l.map((h) => h.source)).size === l.length, "each source appears once");
export type SourceHealthList = z.infer<typeof SourceHealthList>;

export { STATUS_SEVERITY, worstSource } from "./source-health-rank";
