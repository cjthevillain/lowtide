/**
 * "3 empty accounts · About $0.92 back": the clean-up summary from the report (measured per account by the engine; in
 * SOL when SOL's price is not known). Opens the clean-up sheet. Hidden when there is nothing to close or clean-up does
 * not apply (the example).
 */
import { NOT_AVAILABLE, UNKNOWN_NOTE, type Cleanup } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { aboutUsd, capitalise, formatSol } from "@/lib/format";

export type CleanupKnown = Extract<Cleanup, { emptyAccounts: number }>;
export const isCleanupKnown = (c: Cleanup): c is CleanupKnown => "emptyAccounts" in c;

/**
 * "about $2.80" for `lamports` of the rent (the report's reclaimableUsd sets the rate: SOL's CoinGecko price), else
 * "about 0.0041 SOL" to `digits` places when that price is not known.
 */
export function rentBackWords(c: CleanupKnown, lamports: string, digits: number): string {
  const all = Number(c.reclaimableLamports);
  const usd = c.reclaimableUsd?.value ?? null;
  const share = usd !== null && all > 0 ? (usd * Number(lamports)) / all : null;
  return aboutUsd(share) ?? `about ${formatSol(lamports, digits)}`;
}

export function cleanupWords(c: Cleanup): { title: string; sub: string } | null {
  if (!isCleanupKnown(c)) {
    if (c.reason === "not_applicable") return null;
    return { title: "Empty accounts", sub: `${NOT_AVAILABLE}. ${c.note ?? UNKNOWN_NOTE[c.reason]}` };
  }
  if (c.emptyAccounts === 0) return null;
  return {
    title: `${c.emptyAccounts} empty ${c.emptyAccounts === 1 ? "account" : "accounts"}`,
    sub: `${capitalise(rentBackWords(c, c.reclaimableLamports, 4))} back`,
  };
}

export function CleanupCard({ cleanup, onOpen }: { cleanup: Cleanup; onOpen: () => void }) {
  const words = cleanupWords(cleanup);
  if (!words) return null;
  const known = isCleanupKnown(cleanup);
  const inner = (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-pill bg-surface-2 text-accent">
        <Icon name="cleanup" size={20} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col text-left">
        <span className="text-body font-medium text-fg-1">{words.title}</span>
        <span className="text-callout text-fg-2">
          {known ? <span className="whitespace-nowrap">{words.sub}</span> : words.sub}
        </span>
      </span>
      {known ? <Icon name="forward" size={20} className="shrink-0 text-fg-2" /> : null}
    </>
  );
  return known ? (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-row w-full items-center gap-3 rounded-card bg-surface-1 px-4 py-3 transition-colors hover:bg-surface-2"
      data-testid="cleanup-card"
    >
      {inner}
    </button>
  ) : (
    <div className="flex min-h-row items-center gap-3 rounded-card bg-surface-1 px-4 py-3" data-testid="cleanup-card">
      {inner}
    </div>
  );
}
