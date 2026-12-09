/**
 * The "Example" label for payloads built from the example basket (`example` set in the contract). Shown next to
 * the numbers, never hidden: example data is always labelled. The recording time at the end of its words is shown in
 * the visitor's clock, as in the header, with UTC in its tooltip.
 */
import type { ExampleInfo } from "@/contracts/client";
import { formatUtc } from "@/lib/format";
import { LocalTime } from "./app/ui/LocalTime";

export function ExampleLabel({ example, className = "" }: { example: ExampleInfo | null; className?: string }) {
  if (!example) return null;
  const at = example.recordedAt;
  const utc = at ? formatUtc(at) : null;
  // The label writes its date with no-break spaces; compare the words, keep the label's own spacing before the time.
  const plain = example.label.replace(/\u00a0/g, " ");
  const lead = at && utc && plain.endsWith(utc) ? example.label.slice(0, -utc.length) : null;
  return (
    <p className={`inline-flex items-center gap-2 text-footnote text-fg-2 ${className}`} data-testid="example-label">
      <span className="shrink-0 whitespace-nowrap rounded-pill bg-surface-3 px-2 py-1 font-regular text-fg-1">
        Example
      </span>
      <span>
        {lead !== null && at && utc ? (
          <>
            {lead}
            <span className="whitespace-nowrap">
              <LocalTime iso={at} utc={utc} />
            </span>
          </>
        ) : (
          example.label
        )}
      </span>
    </p>
  );
}
