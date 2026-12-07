/**
 * The wallet loader's pace while a partial report fills in: the server's wait is kept between half a second and ten
 * seconds, and a hidden tab stops asking until it is shown again. The API is a stub; the reports are TEST DATA with
 * only the fields the loader reads.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WalletReport } from "@/contracts/client";
import { api } from "./api";
import { walletLoader } from "./wallet";

/** A report the loader can read: partial with a poll wait, or complete. */
const report = (complete: boolean, pollAfterMs: number | null = complete ? null : 1000) =>
  ({ snapshotId: "s1", progress: { complete, pollAfterMs } }) as unknown as WalletReport;

/** A document with a visibility state the test sets, and its listeners. */
function fakeDocument() {
  const listeners = new Set<() => void>();
  const doc = {
    visibilityState: "visible" as "visible" | "hidden",
    addEventListener: (_: string, f: () => void) => listeners.add(f),
    removeEventListener: (_: string, f: () => void) => listeners.delete(f),
  };
  const show = () => {
    doc.visibilityState = "visible";
    listeners.forEach((f) => f());
  };
  return { doc, show };
}

let page: ReturnType<typeof fakeDocument>;
beforeEach(() => {
  vi.useFakeTimers();
  page = fakeDocument();
  vi.stubGlobal("document", page.doc);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Stub the API with these answers in turn; returns how many calls were made so far. */
function answers(...reports: WalletReport[]) {
  const wallet = vi.spyOn(api, "wallet");
  for (const r of reports) wallet.mockResolvedValueOnce({ ok: true, data: r });
  return () => wallet.mock.calls.length;
}

describe("wallet loader pace", () => {
  it("keeps the server's wait between half a second and ten seconds", async () => {
    const calls = answers(report(false, 50), report(false, 60_000), report(true));
    const done = walletLoader("A")(new AbortController().signal, () => {}, null);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls()).toBe(1);
    await vi.advanceTimersByTimeAsync(499);
    expect(calls(), "not before half a second").toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls()).toBe(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls(), "not more than ten seconds").toBe(3);
    expect((await done).ok).toBe(true);
  });

  it("stops asking while the tab is hidden, and asks again once it is shown", async () => {
    const calls = answers(report(false), report(true));
    const done = walletLoader("A")(new AbortController().signal, () => {}, null);
    await vi.advanceTimersByTimeAsync(0);
    page.doc.visibilityState = "hidden";
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls(), "a hidden tab does not ask").toBe(1);
    page.show();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls()).toBe(2);
    expect((await done).ok).toBe(true);
  });
});
