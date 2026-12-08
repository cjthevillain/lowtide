/**
 * Check a wallet's example cards with their numbers (ExampleCards.tsx). A card needs only the finished basket, so it
 * asks the API client for the example's report and, while it is partial, asks again for the same snapshot after the
 * wait the server gives (kept between half a second and ten seconds, paused while the tab is hidden, for at most five
 * minutes).
 *
 * It does not go through the app's wallet loader (data/wallet.ts) on purpose: that loader ships in one file with the
 * landing's live code, and a second, lazy user of it here would split it into a file of its own, one more request
 * before the landing's first paint.
 */
import { useEffect, useState } from "react";
import { EXAMPLE_ADDRESSES, type ExampleAddress, type WalletReport } from "@/contracts/client";
import { api } from "../data/api";
import { ExampleCard, type CardState } from "./ExampleCards";

const MAX_FILL_MS = 5 * 60_000;
const pollWait = (ms: number) => Math.min(10_000, Math.max(500, ms));

/** Wait `ms`, then for as long as the tab is hidden. */
const pause = (ms: number) =>
  new Promise<void>((done) =>
    setTimeout(function check() {
      if (document.visibilityState !== "hidden") return done();
      document.addEventListener("visibilitychange", check, { once: true });
    }, ms),
  );

function stateOf(r: WalletReport): CardState {
  const p = r.totals.pctReal;
  return p.value === null
    ? { kind: "unavailable" }
    : { kind: "ready", pct: p.value, about: p.priceLag, tokens: r.holdings.length };
}

async function finished(address: ExampleAddress, signal: AbortSignal): Promise<CardState> {
  const started = Date.now();
  let snapshot: string | undefined;
  for (;;) {
    const res = await api.wallet(address, signal, snapshot);
    if (signal.aborted || !res.ok) return { kind: "unavailable" };
    const r = res.data;
    if (r.progress.complete) return stateOf(r);
    if (r.progress.pollAfterMs === null || Date.now() - started > MAX_FILL_MS) return { kind: "unavailable" };
    snapshot = r.snapshotId;
    await pause(pollWait(r.progress.pollAfterMs));
    if (signal.aborted) return { kind: "unavailable" };
  }
}

function LiveCard({ address, onOpen }: { address: ExampleAddress; onOpen?: () => void }) {
  const [state, setState] = useState<CardState>({ kind: "loading" });
  useEffect(() => {
    const ac = new AbortController();
    void finished(address, ac.signal).then((s) => {
      if (!ac.signal.aborted) setState(s);
    });
    return () => ac.abort();
  }, [address]);
  return <ExampleCard address={address} state={state} onOpen={onOpen} />;
}

export default function ExampleCardsLive({ onOpen }: { onOpen?: () => void }) {
  return EXAMPLE_ADDRESSES.map((a) => <LiveCard key={a} address={a} onOpen={onOpen} />);
}
