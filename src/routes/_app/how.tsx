/** How we calculate. The status words come from the contracts so every screen agrees. */
import { createFileRoute } from "@tanstack/react-router";
import { SELLS_IN_FULL_LINE, STATUS_LABEL, STATUS_MEANING, STATUS_TONE, type StatusPill } from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { PageHeader } from "@/components/PageHeader";

export const Route = createFileRoute("/_app/how")({
  head: () => ({ meta: [{ title: "How we calculate · Lowtide" }] }),
  component: HowPage,
});

const PILL: Record<(typeof STATUS_TONE)[StatusPill], string> = {
  up: "bg-up-tint text-up",
  warn: "bg-warn-tint text-warn",
  down: "bg-down-tint text-down",
  neutral: "bg-surface-3 text-fg-2",
};

const NUMBERS = [
  ["On screen", "Your amount times the latest pool price. This is the number most wallet apps show.", "Prices and pools: CoinGecko API"],
  ["If sold now", "What a live sell quote pays out for your whole amount, after the price slips and swap fees.", "Sell quotes: Jupiter"],
  ["% real", "If sold now divided by On screen.", "Worked out from the two numbers above"],
  ["Exit door", `The largest amount you can sell and still keep about ${SELLS_IN_FULL_LINE}% of the screen price.`, "Sell quotes at several sizes: Jupiter"],
  ["Your amount", "The token balances in the wallet. Read-only.", "Balances: Solana RPC"],
] as const;

function HowPage() {
  return (
    <>
      <PageHeader title="How we calculate" trailing={<Attribution className="hidden lg:block" />} />
      <section className="rounded-card bg-surface-1 p-6" aria-labelledby="numbers">
        <h2 id="numbers" className="text-headline">
          What each number means
        </h2>
        <dl className="mt-4 divide-y divide-hairline">
          {NUMBERS.map(([term, meaning, source]) => (
            <div key={term} className="grid gap-1 py-4 lg:grid-cols-[160px_1fr_240px] lg:gap-6">
              <dt className="text-callout font-semibold">{term}</dt>
              <dd className="text-callout text-fg-2">{meaning}</dd>
              <dd className="text-footnote text-fg-3 lg:text-right">{source}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="rounded-card bg-surface-1 p-6" aria-labelledby="status-words">
        <h2 id="status-words" className="text-headline">
          Status words
        </h2>
        <ul className="mt-4 divide-y divide-hairline">
          {(Object.keys(STATUS_LABEL) as StatusPill[]).map((s) => (
            <li key={s} className="flex flex-col gap-2 py-3 lg:flex-row lg:items-center lg:gap-6">
              <span className="shrink-0 lg:w-36">
                <span className={`inline-flex h-6 items-center gap-1.5 rounded-pill px-2 text-footnote font-medium ${PILL[STATUS_TONE[s]]}`}>
                  <span aria-hidden className="size-1.5 rounded-pill bg-current" />
                  {STATUS_LABEL[s]}
                </span>
              </span>
              <span className="text-callout text-fg-2">{STATUS_MEANING[s]}</span>
            </li>
          ))}
        </ul>
      </section>
      <Attribution className="lg:hidden" />
    </>
  );
}
