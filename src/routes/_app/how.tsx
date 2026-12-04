/**
 * How we calculate. Every rule number on this page is read from src/contracts/rules.ts
 * and the status words from the contract labels, so the page and the engine can never disagree.
 */
import type { ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  CROSS_CHECK_PROBE_USD,
  CROSS_CHECK_RULE_TEXT,
  CURVE_POINTS_TARGET,
  DEAD_RESERVE_USD,
  DEAD_VOLUME_24H_USD,
  DUST_LINE_USD,
  FRESHNESS_TTL_SEC,
  QUOTE_SLIPPAGE_BPS,
  SALE_COMPUTE_UNITS_ASSUMED,
  SELLS_IN_FULL_LINE,
  STATUS_LABEL,
  STATUS_MEANING,
  STATUS_TONE,
  type StatusPill,
} from "@/contracts/client";
import { Attribution } from "@/components/Attribution";
import { PageHeader } from "@/components/PageHeader";

const DESCRIPTION =
  "How Lowtide works out On screen, If sold now and % real: where each number comes from, what the status words mean, how fresh the numbers are and what we cannot know.";

export const Route = createFileRoute("/_app/how")({
  head: () => ({
    meta: [
      { title: "How we calculate · Lowtide" },
      { name: "description", content: DESCRIPTION },
    ],
  }),
  component: HowPage,
});

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const pct = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;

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
  [
    "Exit door",
    `The largest amount you can sell and still keep about ${SELLS_IN_FULL_LINE}% of the screen price.`,
    `${CURVE_POINTS_TARGET} sell quotes, from ${usd(CROSS_CHECK_PROBE_USD)} to the whole amount: Jupiter`,
  ],
  ["Your amount", "The token balances in the wallet. Read-only.", "Balances: Solana RPC"],
] as const;

/** The two status words that hang on the 95% line say the line's number from the rules. */
function meaning(s: StatusPill): string {
  if (s === "sells_in_full") return `A full sale keeps ${SELLS_IN_FULL_LINE}% or more of the screen price.`;
  if (s === "price_slips") return `A full sale keeps less than ${SELLS_IN_FULL_LINE}%. The price moves as you sell.`;
  return STATUS_MEANING[s];
}

const DEAD_RULE = `When no sale route comes back, we only say Dead if CoinGecko lists no pool for the token, or its biggest pool holds under ${usd(DEAD_RESERVE_USD)} and traded under ${usd(DEAD_VOLUME_24H_USD)} in the last 24 hours. Otherwise it is No buyers: money is still in a pool, but nobody is buying right now.`;

const seconds = (n: number) => `${n} seconds`;

function Card({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="rounded-card bg-surface-1 p-6" aria-labelledby={id}>
      <h2 id={id} className="text-headline">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Points({ items }: { items: ReactNode[] }) {
  return (
    <ul className="mt-2 divide-y divide-hairline">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3 py-4 text-callout text-fg-1">
          <span aria-hidden className="mt-2 size-1.5 shrink-0 rounded-pill bg-accent" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function HowPage() {
  return (
    <>
      <PageHeader title="How we calculate" trailing={<Attribution className="hidden lg:block" />} />
      {/* Two columns from 1280 only. From 1024 to 1279 the cards take one 720 wide column, in this order, so the
          three-column table and the side-by-side status rows keep their columns from 1024 (a narrower left column
          squeezed the meanings to a word a line). */}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,400px)]">
        <div className="grid gap-6">
          <Card id="numbers" title="What each number means">
            <dl className="mt-4">
              <div className="hidden border-b border-hairline pb-2 text-footnote text-fg-2 lg:grid lg:grid-cols-[120px_1fr_168px] lg:gap-6" aria-hidden>
                <span>Number</span>
                <span>What it means</span>
                <span className="text-right">Where it comes from</span>
              </div>
              {NUMBERS.map(([term, text, source]) => (
                <div key={term} className="grid gap-1 border-b border-hairline py-4 last:border-b-0 lg:grid-cols-[120px_1fr_168px] lg:gap-6">
                  <dt className="text-callout font-semibold">{term}</dt>
                  <dd className="text-callout text-fg-2">{text}</dd>
                  <dd className="text-footnote text-fg-2 lg:text-right">{source}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card id="status-words" title="Status words">
            <ul className="mt-4 divide-y divide-hairline">
              {(Object.keys(STATUS_LABEL) as StatusPill[]).map((s) => (
                <li key={s} className="flex flex-col gap-2 py-3 lg:flex-row lg:items-center lg:gap-6">
                  <span className="shrink-0 lg:w-36">
                    <span className={`inline-flex h-6 items-center gap-1.5 rounded-pill px-2 text-footnote font-medium ${PILL[STATUS_TONE[s]]}`}>
                      <span aria-hidden className="size-1.5 rounded-pill bg-current" />
                      {STATUS_LABEL[s]}
                    </span>
                  </span>
                  <span className="text-callout text-fg-2">{meaning(s)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 rounded-tile bg-surface-2 p-4 text-callout text-fg-2">
              <span className="font-semibold text-fg-1">Dead or No buyers? </span>
              {DEAD_RULE}
            </p>
          </Card>
        </div>
        <div className="grid gap-6">
          <Card id="freshness" title="Freshness">
            <Points
              items={[
                `Prices: we aim to refresh every ${seconds(FRESHNESS_TTL_SEC.coingecko)}.`,
                `Sell quotes: asked when the page loads and when you refresh. We aim to keep them under ${seconds(FRESHNESS_TTL_SEC.jupiter)} old.`,
                `Balances: read when the page loads. We aim to keep them under ${seconds(FRESHNESS_TTL_SEC.solana_rpc)} old.`,
                "These are targets, not promises. Every number shows the time it was read.",
              ]}
            />
          </Card>
          <Card id="missing" title="Missing data and disagreements">
            <Points
              items={[
                "If a number can’t be read, we show “Not available”. We never show 0 in its place.",
                CROSS_CHECK_RULE_TEXT,
                `Tokens worth under ${usd(DUST_LINE_USD)} on screen are not quoted. They show as Not checked and stay out of the totals.`,
                "If a source is slow, a banner says how old the number is.",
              ]}
            />
          </Card>
          <Card id="limits" title="Limits">
            <Points
              items={[
                "Crypto moves every second. This is an estimate at the time shown, not exact and not advice.",
                "A quote is not a promise. The amount you receive is set when you sign in your wallet.",
                `“At least” is the least a sale would accept: the quote minus ${pct(QUOTE_SLIPPAGE_BPS / 100)} for price moves while it goes through.`,
                `Swap and transfer fees are already inside each quote. The network fee is paid on top, in SOL: an estimate from the base fee and the recent priority fee for ${SALE_COMPUTE_UNITS_ASSUMED.toLocaleString("en-US")} compute units (a sale usually needs fewer).`,
              ]}
            />
          </Card>
        </div>
      </div>
      <Attribution className="lg:hidden" />
    </>
  );
}
