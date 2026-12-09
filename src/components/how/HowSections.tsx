/**
 * How we calculate, after the worked example: what each number means, where they come from, the status words (with
 * the Dead or No buyers steps), freshness, missing data and limits. Every rule number is read from
 * src/contracts/rules.ts and the status words from the contract labels, so the page and the engine never disagree.
 */
import type { ReactNode } from "react";
import {
  CACHE_TTL_SEC,
  CROSS_CHECK_PROBE_USD,
  CROSS_CHECK_RULE_PARTS,
  CURVE_POINTS_TARGET,
  DEAD_RESERVE_USD,
  DEAD_VOLUME_24H_USD,
  DUST_LINE_USD,
  FRESHNESS_TTL_SEC,
  PRICE_CACHE_SEC,
  QUOTE_CACHE_SEC,
  QUOTE_SLIPPAGE_BPS,
  SALE_COMPUTE_UNITS_ASSUMED,
  SELLS_IN_FULL_LINE,
  STATUS_LABEL,
  STATUS_MEANING,
  STATUS_TONE,
  type StatusPill,
} from "@/contracts/client";
import { Credit } from "@/components/landing/CreditLine";
import { formatNumber } from "@/lib/format";
import { PillIcon } from "@/components/landing/SeaParts";
import { durationWords } from "./how-view";

const usd = (n: number) => `$${formatNumber(n, 2)}`;
const pct = (n: number) => `${formatNumber(n, 2)}%`;
/** Straight quotes in the rule texts as typographic ones. */
const curly = (s: string) => s.replace(/"([^"]*)"/g, "“$1”");
const NBSP = "\u00a0";

function Section({
  id,
  title,
  lead,
  wide = false,
  children,
}: {
  id: string;
  title: string;
  lead?: string;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section id={id} className="hw-sec" aria-labelledby={`${id}-title`}>
      <div className="hw-sec-head">
        <h2 id={`${id}-title`} className="hw-h2">
          {title}
        </h2>
        {lead ? <p className={wide ? "hw-lead hw-lead-wide" : "hw-lead"}>{lead}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Rows({ items, testId }: { items: ReactNode[]; testId?: string }) {
  return (
    <ul className="hw-card hw-rows" data-testid={testId}>
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------- what each number means

const NUMBERS: [string, string, string][] = [
  ["On screen", "Your amount times CoinGecko’s price. This is the number most wallet apps show.", "CoinGecko API"],
  [
    "If sold now",
    "What a live sell quote pays out for your whole amount, after the price slips and swap fees.",
    "Jupiter",
  ],
  [
    "% real",
    "If sold now divided by On screen. % real is rounded down, so we never overstate what’s there.",
    "From the two above",
  ],
  [
    "Clean sale",
    `The largest amount you can sell and still keep about ${SELLS_IN_FULL_LINE}% of the screen price. We ask for ${CURVE_POINTS_TARGET} sell quotes, from ${usd(CROSS_CHECK_PROBE_USD)} to the whole amount.`,
    "Jupiter",
  ],
  ["Your amount", "The token balances in the wallet. Read-only.", "Solana RPC"],
];

export function NumbersSection() {
  return (
    <Section id="numbers" title="What each number means">
      <dl className="hw-card hw-num">
        {NUMBERS.map(([term, text, source]) => (
          <div key={term} className="hw-num-row">
            <dt>{term}</dt>
            {/* Only "% real" wraps by balance: on every row it would leave "Read-only." alone at 360 px. */}
            <dd className={term === "% real" ? "hw-num-text text-pretty" : "hw-num-text"}>{text}</dd>
            <dd className="hw-num-src">
              <span className="sg-sr">From: </span>
              <span className="hw-src-chip">{source}</span>
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

// ---------------------------------------------------------------- where the numbers come from

const SOURCES: { name: string; sub: string; items: string[]; feeds: string; credit?: boolean }[] = [
  {
    name: "CoinGecko API",
    sub: "Prices and pools",
    items: [
      "Token prices and 24h change",
      "Pools: size, 24h volume and age",
      "Token details, such as holders",
      "Trending and new pools, for Check",
      "The coin list, to spot lookalikes",
    ],
    feeds: "Feeds On screen, Dead and Lookalike",
    credit: true,
  },
  {
    name: "Jupiter",
    sub: "Sell quotes",
    items: [
      "A sell quote for each whole amount",
      `${CURVE_POINTS_TARGET}\u00a0quotes per token, for Clean sale`,
      `A ${usd(CROSS_CHECK_PROBE_USD)} test sale, to check the screen price`,
      "The pools each sale goes through",
    ],
    feeds: "Feeds If sold now, Clean sale, Price slips and No buyers",
  },
  {
    name: "Solana RPC",
    sub: "Balances",
    items: [
      "Token balances, read-only",
      "Token fees (Token-2022)",
      "Frozen and empty accounts",
      "The network fee: base fee plus the recent priority fee",
    ],
    feeds: "Feeds Your amount, Not checked and Clean up",
  },
];

export function SourcesSection() {
  const lead =
    `Three sources. Sell quotes are asked each time you check, unless one is under ${QUOTE_CACHE_SEC}${NBSP}seconds old, and prices are read again once ${PRICE_CACHE_SEC}${NBSP}seconds old. ` +
    `Slower facts are kept longer: pools for ${durationWords(CACHE_TTL_SEC.pools)}, the coin list for ${durationWords(CACHE_TTL_SEC.coinList)}.`;
  return (
    <Section id="sources" title="Where the numbers come from" lead={lead} wide>
      <ul className="hw-srcs">
        {SOURCES.map((s) => (
          <li key={s.name} className="hw-card hw-src">
            <div className="hw-src-head">
              <h3 className="hw-src-name">{s.name}</h3>
              <p className="hw-src-sub">{s.sub}</p>
            </div>
            <ul className="hw-src-items">
              {s.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <div className="hw-src-foot">
              <p>{s.feeds}</p>
              {s.credit ? (
                <p className="hw-src-credit">
                  <Credit quotes={false} />
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}

// ---------------------------------------------------------------- status words

/** The two status words that hang on the 95% line say the line's number from the rules. */
function meaning(s: StatusPill): string {
  if (s === "sells_in_full") return `A full sale keeps ${SELLS_IN_FULL_LINE}% or more of the screen price.`;
  if (s === "price_slips") return `A full sale keeps less than ${SELLS_IN_FULL_LINE}%. The price moves as you sell.`;
  return STATUS_MEANING[s];
}

/** A status word in the app's colours, with its ring icon (Price slips draws its ring half full, as a sign). */
export function StatusWord({ status }: { status: StatusPill }) {
  return (
    <span className="sg-pill hw-pill" data-tone={STATUS_TONE[status]} data-status={status}>
      <PillIcon facts={{ status, pct: status === "price_slips" ? 50 : null }} size={14} />
      <span>{STATUS_LABEL[status]}</span>
    </span>
  );
}

function Arrow({ dir }: { dir: "right" | "down" }) {
  return (
    <svg
      className={`hw-arrow hw-arrow-${dir}`}
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {dir === "right" ? <path d="M2.5 8h11M9.5 4l4 4-4 4" /> : <path d="M8 2.5v11M4 9.5l4 4 4-4" />}
    </svg>
  );
}

/** The arrow between two steps; with a label ("Yes", "No") on the branch it stands for. */
function Go({ label }: { label?: string }) {
  return (
    <div className="hw-f-go">
      {label ? <span className="hw-f-lbl">{label}</span> : null}
      <Arrow dir="right" />
      <Arrow dir="down" />
    </div>
  );
}

/** A question, and the branch that ends in Dead. */
function Step({ q, out }: { q: string; out?: string }) {
  return (
    <div className="hw-f-step">
      <p className="hw-f-q">{q}</p>
      {out ? (
        <p className="hw-f-out">
          <span className="hw-f-lbl">
            {out}
            <Arrow dir="down" />
            <Arrow dir="right" />
          </span>
          <StatusWord status="dead" />
        </p>
      ) : null}
    </div>
  );
}

/** "Dead or No buyers?": the same rule as the Dead meaning, as steps. Left to right from 1024 px, top to bottom below. */
function DeadOrNoBuyers() {
  return (
    <div className="hw-dec" role="group" aria-labelledby="dead-or-no-buyers" data-testid="how-decision">
      <h3 id="dead-or-no-buyers" className="hw-dec-title">
        Dead or No buyers?
      </h3>
      <div className="hw-flow">
        <Step q="No buyer came back" />
        <Go />
        <Step q="Does CoinGecko list a pool for it?" out="No" />
        <Go label="Yes" />
        <Step
          q={`Does its biggest pool hold under ${usd(DEAD_RESERVE_USD)} and trade under ${usd(DEAD_VOLUME_24H_USD)} in 24 hours?`}
          out="Yes"
        />
        <Go label="No" />
        <div className="hw-f-end">
          <StatusWord status="no_buyers" />
          <p>Money is still in a pool, but nobody is buying right now.</p>
        </div>
      </div>
    </div>
  );
}

export function StatusSection() {
  return (
    <Section id="status-words" title="Status words" lead="Every token gets one, in the same colours as the app.">
      <ul className="hw-card hw-status">
        {(Object.keys(STATUS_LABEL) as StatusPill[]).map((s) => (
          <li key={s}>
            <StatusWord status={s} />
            <p>{meaning(s)}</p>
          </li>
        ))}
      </ul>
      <DeadOrNoBuyers />
    </Section>
  );
}

// ---------------------------------------------------------------- freshness

export function FreshnessSection() {
  const tiles: [string, number, string][] = [
    [
      "Prices",
      FRESHNESS_TTL_SEC.coingecko,
      // The tile states the target; prices are read again at half of it, so a page that has just loaded reads Live.
      `Read again once ${PRICE_CACHE_SEC}${NBSP}seconds old. We aim to keep them under ${FRESHNESS_TTL_SEC.coingecko}${NBSP}seconds old.`,
    ],
    [
      "Sell quotes",
      FRESHNESS_TTL_SEC.jupiter,
      // As with prices: the tile states the target; a quote is reused for what the 30 s a page is shown leaves of it.
      `Asked when the page loads and when you refresh, unless one is under ${QUOTE_CACHE_SEC}${NBSP}seconds old. We aim to keep them under ${FRESHNESS_TTL_SEC.jupiter}${NBSP}seconds old.`,
    ],
    [
      "Balances",
      FRESHNESS_TTL_SEC.solana_rpc,
      `Read when the page loads. We aim to keep them under ${FRESHNESS_TTL_SEC.solana_rpc}${NBSP}seconds old.`,
    ],
  ];
  return (
    <Section id="freshness" title="Freshness">
      <ul className="hw-tiles">
        {tiles.map(([label, sec, text]) => (
          <li key={label} className="hw-card hw-tile">
            <span className="hw-tile-l">{label}</span>
            <b className="hw-tile-f">
              {sec}
              {NBSP}s
            </b>
            <p>{text}</p>
          </li>
        ))}
      </ul>
      <p className="hw-after">These are targets, not promises. Every number shows the time it was read.</p>
    </Section>
  );
}

// ---------------------------------------------------------------- missing data and disagreements

export function MissingSection() {
  const x = CROSS_CHECK_RULE_PARTS;
  return (
    <Section id="missing" title="Missing data and disagreements">
      <Rows
        testId="how-missing"
        items={[
          "If a number can’t be read, we show “Not available”. We never show 0 in its place.",
          <div key="cross" className="hw-cross">
            <p>{curly(x.lead)}</p>
            <div className="hw-cases">
              <p className="hw-case hw-case-warn">
                <b>{x.screenAbove.head}</b>
                {curly(x.screenAbove.body)}
              </p>
              <p className="hw-case hw-case-up">
                <b>{x.quoteAbove.head}</b>
                {curly(x.quoteAbove.body)}
              </p>
            </div>
            <p className="hw-cross-note">{curly(x.note)}</p>
          </div>,
          `Tokens worth under ${usd(DUST_LINE_USD)} on screen are not quoted. They show as Not checked and stay out of the totals.`,
          "If a source is slow, a banner says how old the number is.",
        ]}
      />
    </Section>
  );
}

// ---------------------------------------------------------------- limits

export function LimitsSection() {
  return (
    <Section id="limits" title="Limits">
      <Rows
        items={[
          "Crypto moves every second. This is an estimate at the time shown, not exact and not advice.",
          "A quote is not a promise. The amount you receive is set when you sign in your wallet.",
          `“At least” is the least a sale would accept: the quote minus ${pct(QUOTE_SLIPPAGE_BPS / 100)} for price moves while it goes through.`,
          `Swap fees and token fees are already inside each quote. The network fee is paid on top, in SOL: an estimate from the base fee and the recent priority fee for ${formatNumber(SALE_COMPUTE_UNITS_ASSUMED)} compute units (a sale usually needs fewer).`,
        ]}
      />
    </Section>
  );
}
