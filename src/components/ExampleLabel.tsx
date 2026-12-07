/**
 * The "Example" label for payloads built from the example basket (`example` set in the contract). Shown next to
 * the numbers, never hidden: example data is always labelled.
 */
import type { ExampleInfo } from "@/contracts/client";

export function ExampleLabel({ example, className = "" }: { example: ExampleInfo | null; className?: string }) {
  if (!example) return null;
  return (
    <p className={`inline-flex items-center gap-2 text-footnote text-fg-2 ${className}`} data-testid="example-label">
      <span className="shrink-0 whitespace-nowrap rounded-pill bg-surface-3 px-2 py-1 font-regular text-fg-1">
        Example
      </span>
      <span>{example.label}</span>
    </p>
  );
}
