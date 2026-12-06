/**
 * The wallet's % real in words, and the progress while sell quotes come in. Small on purpose: the Watch, holdings and
 * token pages show them without loading the wallet summary.
 */
import type { WalletReport } from "@/contracts/client";
import { pctRealWhole } from "@/lib/format";
import { MiniVessel } from "../ui/Vessel";

export function pctWord(report: WalletReport): string | null {
  const p = report.totals.pctReal;
  if (p.value === null) return null;
  return p.priceLag ? "≈100%" : `${pctRealWhole(p.value)}%`;
}

/** "Checking sell quotes · 4 of 11" while a partial report fills in (read as "Checking sell quotes, 4 of 11"). */
export function ProgressLabel({ report, className = "" }: { report: WalletReport; className?: string }) {
  const p = report.progress;
  return (
    <span
      className={`flex items-center gap-2 whitespace-nowrap text-footnote text-fg-2 ${className}`}
      role="status"
      data-testid="progress"
    >
      <MiniVessel />
      <span aria-hidden>
        Checking sell quotes · {p.rowsDone} of {p.rowsToQuote}
      </span>
      <span className="sr-only">
        Checking sell quotes, {p.rowsDone} of {p.rowsToQuote}
      </span>
    </span>
  );
}
