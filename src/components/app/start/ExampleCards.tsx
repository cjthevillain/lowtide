/**
 * "Or open an example" on /w: one card per example basket (Simple, Messy), each a whole link to its report, with the
 * basket's live % real as a ring and "6 tokens · 74% real" (floored, as everywhere). The numbers are the example's
 * own report, which the server keeps for every visitor, so the report page then shows the same snapshot. While it
 * loads the ring and the line are skeletons; when it cannot be had, the card says what it is without a number.
 * The cards' data code (ExampleCardsLive.tsx) loads after the page: until then the cards show as loading, at the same
 * size.
 */
import { Suspense, lazy } from "react";
import { Link } from "@tanstack/react-router";
import { EXAMPLE_ADDRESSES, type ExampleAddress } from "@/contracts/client";
import { pctRealLabel } from "@/lib/format";
import { Icon } from "@/components/Icon";
import { Skeleton } from "../ui/primitives";
import { EXAMPLE_NAMES } from "../example-names";

const R = 18;
const C = 2 * Math.PI * R;

/** The % real ring, 44 px: a surface-3 track and an accent arc, the floored number in the middle. */
function Ring({ pct, about }: { pct: number; about: boolean }) {
  const f = Math.max(0, Math.min(100, pct)) / 100;
  return (
    <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden className="shrink-0">
      <circle cx="22" cy="22" r={R} fill="none" className="stroke-surface-3" strokeWidth="4" />
      <circle
        cx="22"
        cy="22"
        r={R}
        fill="none"
        className="stroke-accent"
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray={`${(C * f).toFixed(1)} ${C.toFixed(1)}`}
        transform="rotate(-90 22 22)"
      />
      <text
        x="22"
        y="26.5"
        textAnchor="middle"
        className="fill-fg-1 font-semibold tabular-nums"
        style={{ fontSize: 13 }}
      >
        {pctRealLabel(pct, about)}
      </text>
    </svg>
  );
}

/** What a card shows: loading, no number to be had, or the basket's % real and token count. */
export type CardState =
  { kind: "loading" } | { kind: "unavailable" } | { kind: "ready"; pct: number; about: boolean; tokens: number };

export function ExampleCard({ address, state: s }: { address: ExampleAddress; state: CardState }) {
  return (
    <Link
      to="/w/$address"
      params={{ address }}
      className="flex min-h-row items-center gap-3 rounded-card bg-surface-1 p-4 transition-colors hover:bg-surface-2"
      data-testid="example-card"
      data-state={s.kind}
    >
      {s.kind === "loading" ? <Skeleton className="size-11 shrink-0 rounded-pill" /> : null}
      {s.kind === "ready" ? <Ring pct={s.pct} about={s.about} /> : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-body font-semibold text-fg-1">{EXAMPLE_NAMES[address]} example</span>
        {s.kind === "loading" ? (
          <span className="flex h-5 items-center">
            <Skeleton className="h-3.5 w-32 rounded-pill" />
          </span>
        ) : (
          <span className="truncate text-callout text-fg-2">
            {s.kind === "ready"
              ? `${s.tokens} ${s.tokens === 1 ? "token" : "tokens"} · ${pctRealLabel(s.pct, s.about)}% real`
              : "Live quotes, example amounts"}
          </span>
        )}
      </span>
      <Icon name="forward" size={20} className="shrink-0 text-fg-3" />
    </Link>
  );
}

const Live = lazy(() => import("./ExampleCardsLive"));

const loading = EXAMPLE_ADDRESSES.map((a) => <ExampleCard key={a} address={a} state={{ kind: "loading" }} />);

export function ExampleCards() {
  return (
    <section aria-labelledby="examples-h" className="flex flex-col gap-3" data-testid="example-cards">
      {/* On narrow phones the note drops under the heading as one line, rather than both sides wrapping. */}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-2">
        <h2 id="examples-h" className="whitespace-nowrap text-callout font-semibold text-fg-1">
          Or open an example
        </h2>
        <span className="whitespace-nowrap text-footnote text-fg-3">Real tokens, example amounts</span>
      </div>
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Suspense fallback={loading}>
          <Live />
        </Suspense>
      </div>
    </section>
  );
}
