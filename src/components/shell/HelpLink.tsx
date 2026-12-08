/**
 * From 1024 px: "?" at the right end of each app page's header (beside Share on the wallet), a 44 px circle that opens
 * How we calculate. Its name shows under it on hover or keyboard focus. Below 1024 px the foot of the page has the link
 * instead (Appearance.tsx). The start page has no header row, so the shell puts it in the page's top-right corner there.
 */
import { Link } from "@tanstack/react-router";

/** `corner`: the start page's top-right corner (absolute in the shell); otherwise it sits in a header row. */
export function HelpLink({ corner = false }: { corner?: boolean }) {
  return (
    <Link
      to="/how"
      aria-label="How we calculate"
      className={`group ${corner ? "absolute right-8 top-6 z-10" : "relative"} hidden size-11 shrink-0 items-center justify-center rounded-pill bg-surface-2 text-[18px] font-semibold leading-none text-fg-2 transition-colors hover:bg-surface-3 hover:text-fg-1 focus-visible:text-fg-1 lg:flex`}
      data-testid="help-how"
    >
      <span aria-hidden>?</span>
      <span
        aria-hidden
        className="pointer-events-none absolute right-0 top-full z-30 mt-2 whitespace-nowrap rounded-pill bg-surface-3 px-3 py-1.5 text-footnote font-semibold text-fg-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        How we calculate
      </span>
    </Link>
  );
}
