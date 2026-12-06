/**
 * The % in a Share pill. The first time a wallet's reveal plays in this tab, Share would give the answer away before
 * the Vessel does, so the % keeps its place unseen until the tide rests, then fades in. Shown again, refreshed, or
 * under reduced motion it is simply there.
 */
import type { ReactNode } from "react";
import { GLIDE_CSS } from "../ui/curves";
import { useReducedMotion, useRested } from "../ui/motion";

/** Where a wallet's If sold now comes to rest: the tide's key. */
export const tideKey = (address: string) => `wallet:${address}:sold-now`;

/** The share %'s fade once the tide rests, in ms. */
export const SHARE_FADE = 200;

export function SharePct({ address, children }: { address: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  const held = !useRested(tideKey(address)) && !reduce;
  return (
    <span
      style={{ opacity: held ? 0 : 1, transition: `opacity ${SHARE_FADE}ms ${GLIDE_CSS}` }}
      data-testid="share-pct"
      data-held={held || undefined}
    >
      {children}
    </span>
  );
}
