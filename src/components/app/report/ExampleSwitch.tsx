/**
 * Simple | Messy: which example basket is on screen. A radio group whose two options are links to their routes, so
 * each one opens, middle-clicks and shares like any link. Tab reaches the chosen one; the arrow keys, Home and End
 * move to the other and open it (radio behaviour). From 1024 px it sits in the header after the title; below that it
 * is the first block under the header, full width.
 */
import type { KeyboardEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { EXAMPLE_ADDRESSES, type ExampleAddress } from "@/contracts/client";
import { EXAMPLE_NAMES } from "../example-names";

/**
 * `className` carries the display (grid, or hidden at some widths). The options are equal columns, each as wide as the
 * wider label in bold (the unseen bold copy after the label), so picking the other basket moves nothing beside it.
 */
export function ExampleSwitch({ address, className = "grid" }: { address: ExampleAddress; className?: string }) {
  const navigate = useNavigate();
  const onKey = (e: KeyboardEvent<HTMLAnchorElement>, at: number) => {
    const n = EXAMPLE_ADDRESSES.length;
    let to: number;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") to = (at + 1) % n;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") to = (at - 1 + n) % n;
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = n - 1;
    else return;
    e.preventDefault();
    const next = EXAMPLE_ADDRESSES[to]!;
    e.currentTarget.parentElement?.querySelector<HTMLAnchorElement>(`[data-value="${next}"]`)?.focus();
    if (next !== address) void navigate({ to: "/w/$address", params: { address: next }, state: { keepFocus: true } });
  };
  return (
    <div
      role="radiogroup"
      aria-label="Example basket"
      data-testid="example-switch"
      className={`h-11 shrink-0 auto-cols-fr grid-flow-col rounded-pill bg-surface-2 p-0.5 ${className}`}
    >
      {EXAMPLE_ADDRESSES.map((a, i) => {
        const on = a === address;
        return (
          <Link
            key={a}
            to="/w/$address"
            params={{ address: a }}
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            data-value={a}
            data-label={EXAMPLE_NAMES[a]}
            onKeyDown={(e) => onKey(e, i)}
            className={`relative flex h-10 flex-col items-center justify-center rounded-pill px-4 text-callout before:absolute before:inset-x-0 before:-inset-y-0.5 before:content-[''] transition-colors duration-200 after:invisible after:h-0 after:overflow-hidden after:font-semibold after:content-[attr(data-label)] ${on ? "bg-surface-3 font-semibold text-fg-1" : "font-regular text-fg-2 hover:text-fg-1"}`}
          >
            {EXAMPLE_NAMES[a]}
          </Link>
        );
      })}
    </div>
  );
}
