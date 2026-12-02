/**
 * Watch: alerts about pools a wallet holds (the old recorder becomes the watcher) and the rules a person turns on.
 * Alerts on the landing page are marked `example: true` and labelled "Example alert".
 */
import { z } from 'zod';
import { IsoUtc, PlainText, SourceId, TokenRef, Usd, WalletAddress } from './primitives';

export const WatchAlertKind = z.enum(['pool_emptied', 'pool_down', 'pool_up', 'no_buyers', 'buyers_returned', 'pct_real_below']);
export type WatchAlertKind = z.infer<typeof WatchAlertKind>;

export const WatchAlert = z
  .object({
    id: z.string().regex(/^[A-Za-z0-9_-]{4,64}$/),
    kind: WatchAlertKind,
    /** True for alerts shown as examples (landing). The UI labels them "Example alert". */
    example: z.boolean(),
    address: WalletAddress.nullable(),
    /** Null only for wallet-wide alerts (pct_real_below). */
    token: TokenRef.nullable(),
    /** Pool value (or % real) before and after the change. */
    from: Usd,
    to: Usd,
    changePct: z.number().nullable(),
    windowMinutes: z.number().int().positive(),
    at: IsoUtc,
    /** Plain English, e.g. "$16,659 to $0.39 in one hour". */
    text: PlainText,
    source: SourceId,
  })
  .refine((a) => (a.kind === 'pct_real_below') === (a.token === null), { message: 'only wallet-wide alerts have no token', path: ['token'] });
export type WatchAlert = z.infer<typeof WatchAlert>;

const HHMM = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/);

export const WatchRules = z.object({
  noBuyers: z.boolean(),
  poolDropsByHalf: z.boolean(),
  /** Alert when % real falls below this; null = off. */
  pctRealBelow: z.number().int().min(1).max(99).nullable(),
  quietHours: z.object({ from: HHMM, to: HHMM, timeZone: z.literal('UTC') }).nullable(),
});
export type WatchRules = z.infer<typeof WatchRules>;

export const WatchSubscription = z.object({
  address: WalletAddress,
  enabled: z.boolean(),
  rules: WatchRules,
  /** Web push state on this device. iOS needs 16.4+ and the app installed. */
  push: z.enum(['on', 'off', 'unsupported', 'denied']),
});
export type WatchSubscription = z.infer<typeof WatchSubscription>;
