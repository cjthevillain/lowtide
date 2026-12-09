/**
 * The one-column token page's top bar: "← All holdings" back to the wallet at the same scroll position, and "2 of 6"
 * with ‹ › through the tokens in the holdings table's current order (dimmed and aria-disabled at the ends). Stepping
 * replaces the history entry, so the browser's Back still goes to the wallet. Shown from 1024 to 1279 px only (CSS).
 */
import { Link, useNavigate } from "@tanstack/react-router";
import type { WalletReport } from "@/contracts/client";
import { Icon } from "@/components/Icon";
import { listRows, sortRows } from "../data/report";
import { restoreWalletScrollNext, useTableSort } from "../data/session";

export function TokenTopBar({ address, mint, report }: { address: string; mint: string; report: WalletReport | null }) {
  const sort = useTableSort();
  const navigate = useNavigate();
  const rows = report ? sortRows(listRows(report), sort.key, sort.dir) : [];
  const i = rows.findIndex((h) => h.token.mint === mint);
  const step = (to: number, label: string, icon: "back" | "forward") => {
    const target = i >= 0 ? rows[to] : undefined;
    return (
      <button
        type="button"
        aria-label={label}
        aria-disabled={target ? undefined : true}
        onClick={() => {
          if (target)
            void navigate({ to: "/w/$address/t/$mint", params: { address, mint: target.token.mint }, replace: true });
        }}
        className={`flex size-11 shrink-0 items-center justify-center rounded-pill bg-surface-2 text-fg-1 ${target ? "hover:bg-surface-3 active:bg-surface-3 active:scale-[0.98]" : "cursor-default opacity-40"}`}
      >
        <Icon name={icon} size={20} />
      </button>
    );
  };
  return (
    <nav
      aria-label="Tokens"
      className="hidden items-center justify-between gap-4 lg:flex xl:hidden"
      data-testid="token-top-bar"
    >
      <Link
        to="/w/$address"
        params={{ address }}
        resetScroll={false}
        onClick={() => restoreWalletScrollNext(address)}
        className="inline-flex h-11 items-center gap-2 rounded-pill bg-surface-2 pl-3 pr-4 text-fg-1 hover:bg-surface-3 active:bg-surface-3 active:scale-[0.98]"
      >
        <Icon name="arrow" size={18} className="rotate-180" />
        <span className="text-callout font-regular">All holdings</span>
      </Link>
      {i >= 0 ? (
        <div className="flex items-center gap-2">
          <p className="pr-2 text-footnote text-fg-2" data-testid="token-step">
            {i + 1} of {rows.length}
          </p>
          {step(i - 1, "Previous token", "back")}
          {step(i + 1, "Next token", "forward")}
        </div>
      ) : null}
    </nav>
  );
}
