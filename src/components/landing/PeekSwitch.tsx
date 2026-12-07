/**
 * Simple | Messy on the hero's peek card: which example basket the card shows. A radio group whose options are links
 * to each example's report, so without JavaScript they still open it; in the browser a tap swaps the card in place.
 * Tab reaches the chosen one; the arrow keys, Home and End pick the other (radio behaviour).
 */
import type { KeyboardEvent, MouseEvent } from "react";
import { EXAMPLE_ADDRESSES, type ExampleAddress } from "@/contracts/client";

const NAMES: Record<ExampleAddress, string> = { "example-basket": "Simple", "example-messy": "Messy" };

export function PeekSwitch({ value, onPick }: { value: ExampleAddress; onPick: (a: ExampleAddress) => void }) {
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
    onPick(next);
    e.currentTarget.parentElement?.querySelector<HTMLAnchorElement>(`[data-value="${next}"]`)?.focus();
  };
  const onClick = (e: MouseEvent<HTMLAnchorElement>, a: ExampleAddress) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onPick(a);
  };
  return (
    <div className="sg-xswitch" role="radiogroup" aria-label="Example basket" data-testid="peek-switch">
      {EXAMPLE_ADDRESSES.map((a, i) => (
        <a
          key={a}
          href={`/w/${a}`}
          role="radio"
          aria-checked={a === value}
          tabIndex={a === value ? 0 : -1}
          data-value={a}
          data-label={NAMES[a]}
          onClick={(e) => onClick(e, a)}
          onKeyDown={(e) => onKey(e, i)}
        >
          {NAMES[a]}
        </a>
      ))}
    </div>
  );
}
