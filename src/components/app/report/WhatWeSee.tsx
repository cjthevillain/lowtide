/**
 * The wallet's "What we see": up to three plain-English sentences built from the report (data/insights.ts), each with
 * a dot in the tone of its fact. One card with the title inside: from 1280 px three cells in a row, from 1024 to
 * 1279 px stacked rows, on phones a list.
 */
import type { WalletReport } from "@/contracts/client";
import { whatWeSee, type SeeTone } from "../data/insights";

const DOT: Record<SeeTone, string> = { down: "bg-down", warn: "bg-warn", up: "bg-up", neutral: "bg-fg-3" };

export function WhatWeSeeCard({ report, layout }: { report: WalletReport; layout: "wide" | "strip" | "phone" }) {
  const sentences = whatWeSee(report);
  if (!sentences.length) return null;
  const dot = (t: SeeTone) => <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-pill ${DOT[t]}`} />;
  if (layout === "phone") {
    return (
      <section
        aria-labelledby="wws-h"
        className="flex flex-col rounded-card bg-surface-1 px-4 pb-2 pt-4"
        data-testid="what-we-see"
      >
        <h2 id="wws-h" className="text-body font-regular text-fg-1">
          What we see
        </h2>
        <ul>
          {sentences.map((s, i) => (
            <li
              key={s.key}
              className={`flex items-start gap-3 py-3.5 text-callout text-fg-1 ${i ? "border-t border-hairline" : ""}`}
              data-testid="see-line"
              data-tone={s.tone}
            >
              {dot(s.tone)}
              <span>{s.text}</span>
            </li>
          ))}
        </ul>
      </section>
    );
  }
  const wide = layout === "wide";
  // From 1024 px the title sits inside the card, as Holdings and "Where the gap comes from" do, inset like the
  // lines' text; the column dividers start under it and stop 24 px above the card's bottom edge.
  return (
    <section
      aria-labelledby="wws-h"
      className={`flex flex-col gap-2 rounded-card bg-surface-1 pt-6 ${wide ? "pb-6" : ""}`}
      data-testid="what-we-see"
    >
      <h2 id="wws-h" className="px-6 text-headline text-fg-1">
        What we see
      </h2>
      <ul className={wide ? "flex items-stretch" : "flex flex-col px-6"}>
        {sentences.map((s, i) => (
          <li
            key={s.key}
            className={
              wide
                ? `flex min-w-0 flex-1 items-start gap-3 px-6 pt-5 text-callout text-fg-1 ${i ? "border-l border-hairline" : ""}`
                : `flex items-start gap-3 py-4 text-callout text-fg-1 ${i ? "border-t border-hairline" : ""}`
            }
            data-testid="see-line"
            data-tone={s.tone}
          >
            {dot(s.tone)}
            <span>{s.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
