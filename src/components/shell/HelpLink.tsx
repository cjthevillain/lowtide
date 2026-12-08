/**
 * From 1024 px: "?" in the bottom-right corner of every app page, a 44 px circle that opens How we calculate. Its name
 * shows beside it on hover or keyboard focus. It floats over the page, so it carries a soft shadow. Below 1024 px the
 * foot of the page has the link instead (Appearance.tsx).
 */
import { Link } from "@tanstack/react-router";

export function HelpLink() {
  return (
    <Link
      to="/how"
      aria-label="How we calculate"
      className="group fixed bottom-6 right-6 z-20 hidden size-11 items-center justify-center rounded-pill bg-surface-2 text-[18px] font-semibold leading-none text-fg-2 shadow-[inset_0_0_0_1px_var(--color-hairline),0_6px_20px_rgb(0_0_0/0.28)] transition-colors hover:bg-surface-3 hover:text-fg-1 focus-visible:text-fg-1 lg:flex"
      data-testid="help-how"
    >
      <span aria-hidden>?</span>
      <span
        aria-hidden
        className="pointer-events-none absolute right-full mr-2 whitespace-nowrap rounded-pill bg-surface-3 px-3 py-1.5 text-footnote font-semibold text-fg-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        How we calculate
      </span>
    </Link>
  );
}
