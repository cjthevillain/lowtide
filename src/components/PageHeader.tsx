import type { ReactNode } from "react";
import { HelpLink } from "./shell/HelpLink";

/** Page title row: the h1 plus an optional trailing slot (share button, status). */
export function PageHeader({ title, sub, trailing }: { title: string; sub?: ReactNode; trailing?: ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-title text-fg-1">{title}</h1>
        {sub ? <div className="mt-2 text-callout text-fg-2">{sub}</div> : null}
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {trailing}
        <HelpLink />
      </div>
    </header>
  );
}

/** A secondary pill button or link look (56 high), from the design system. */
export const pillButton =
  "inline-flex min-h-control items-center justify-center rounded-pill bg-surface-3 px-6 text-body font-semibold text-fg-1 hover:bg-surface-2";
