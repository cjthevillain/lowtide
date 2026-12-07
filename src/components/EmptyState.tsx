/**
 * Empty state from the design system: one calm message and its ways forward. `fullAction` lets the actions take the
 * card's whole width (phones stack their buttons edge to edge).
 */
import type { ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

export function EmptyState({
  icon = "wallet",
  title,
  body,
  action,
  tone = "neutral",
  fullAction = false,
}: {
  icon?: IconName;
  title: string;
  body: ReactNode;
  action?: ReactNode;
  tone?: "neutral" | "error";
  fullAction?: boolean;
}) {
  return (
    <section
      className="flex flex-col items-center gap-2 rounded-card bg-surface-1 px-6 py-8 text-center"
      data-testid="empty-state"
    >
      <span
        className={`mb-2 flex size-14 items-center justify-center rounded-pill bg-surface-3 ${tone === "error" ? "text-down" : "text-fg-2"}`}
      >
        <Icon name={icon} />
      </span>
      <h2 className="text-headline text-fg-1">{title}</h2>
      <div className="max-w-sm text-callout text-fg-2">{body}</div>
      {action ? <div className={fullAction ? "w-full" : "mt-4"}>{action}</div> : null}
    </section>
  );
}
