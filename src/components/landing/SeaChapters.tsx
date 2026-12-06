/**
 * S5 "What it does": three tinted chapters, each with a card in the app's own format. The values are fixed,
 * dated examples (Delia token page at 15:48 UTC and a $100 check at 17:54 UTC, both on 3 Dec 2026), labelled
 * "Example" with their quote times. The chapter 3 push uses the app's real "no buyers" alert wording, live from the
 * example snapshot when TED has no route in it (sea-view.ts).
 *
 * Each chapter starts with its H3 (the numbered labels were dropped on 3 Dec).
 *
 * Motion: each chapter rises 24 as it comes in; its text follows (title, body, bullets) and the UI card rises
 * after 200 ms (on its own on phones, as it enters). Inside the cards: the reasons step in, the four bars grow and
 * $95.84 counts up, the push drops in (sea.css, sea-motion.ts).
 */
import type { ReactNode } from "react";
import { splitUsd } from "@/lib/format";
import { Credit } from "./CreditLine";
import { utcDay, utcTime } from "./format-time";
import { useLive } from "./live";
import { CheckIcon, Count, Kicker, Logo, SeaMark, SeaPill, type CountText } from "./SeaParts";
import { chapterAlert, tokenBySymbol } from "./sea-view";

function Bullets({ items }: { items: string[] }) {
  return (
    <ul className="sg-bullets sg-only-d">
      {items.map((t, i) => (
        <li key={t} data-ri={i}>
          <CheckIcon />
          {t}
        </li>
      ))}
    </ul>
  );
}

function Chapter({
  n,
  tone,
  title,
  body,
  bullets,
  card,
  flip = false,
}: {
  n: string;
  tone: "teal" | "lilac" | "peach";
  title: string;
  body: ReactNode;
  bullets: string[];
  card: ReactNode;
  flip?: boolean;
}) {
  return (
    <article
      className={`sg-ch sg-ch-${tone}${flip ? " sg-ch-flip" : ""}`}
      aria-labelledby={`sg-ch-${n}`}
      data-testid={`chapter-${n}`}
      data-reveal="group"
    >
      <div className="sg-ch-text">
        <h3 id={`sg-ch-${n}`} className="sg-h3" data-ri="0">
          {title}
        </h3>
        <p className="sg-ch-body" data-ri="1">
          {body}
        </p>
        <Bullets items={bullets} />
      </div>
      <div className="sg-ch-ui" data-ri="0" data-own="phone">
        {card}
      </div>
    </article>
  );
}

const REASONS: [warn: boolean, text: string][] = [
  [true, "Selling the whole bag pays 93% of the screen price."],
  [false, "Up to $432.47 sells while keeping 95% of the screen price."],
  [false, "The pool opened 3 days ago."],
  [false, "The top 10 wallets hold 42% of the supply."],
];

function TokenCard() {
  const { report } = useLive();
  const delia = tokenBySymbol(report.state === "ready" ? report.data : null, "DELIA");
  const pill = <SeaPill facts={{ status: "price_slips", pct: 93, about: false }} />;
  return (
    <div className="sg-uicard sg-tokcard">
      <div className="sg-tok-pill-m sg-only-m">{pill}</div>
      <div className="sg-tok-head">
        <Logo token={delia ?? { logoUrl: null, symbol: "Delia" }} size={44} />
        <div className="sg-tok-name">
          <b>Delia</b>
          <span>
            DELIA · $0.00005544 · <em className="sg-red">−58.7% in 24h</em>
          </span>
        </div>
        <span className="sg-only-d">{pill}</span>
      </div>
      <p className="sg-uicard-title">What we see</p>
      <ul className="sg-reasons">
        {REASONS.map(([warn, text]) => (
          <li key={text}>
            <span className={warn ? "sg-rdot sg-rdot-w" : "sg-rdot"} aria-hidden="true">
              {warn ? "!" : "i"}
            </span>
            {text}
          </li>
        ))}
      </ul>
      <p className="sg-uicard-foot">Example: 13,000,000 DELIA · 17 quotes, 3 Dec 2026, 15:48 UTC</p>
    </div>
  );
}

const SIZES: [string, string, number, boolean][] = [
  ["$50", "$48.36 · 97%", 96.7, true],
  ["$100", "$95.84 · 96%", 95.8, true],
  ["$500", "$446.67 · 89%", 89.3, false],
  ["$1,000", "$823.36 · 82%", 82.3, false],
];

/** "$95" and the dimmed ".84", for the count-up. */
function dollarsCents(v: number): CountText {
  const { whole, decimals } = splitUsd(Math.round(v * 100) / 100);
  return [whole, decimals];
}

function CheckCard() {
  const { report } = useLive();
  const delia = tokenBySymbol(report.state === "ready" ? report.data : null, "DELIA");
  return (
    <div className="sg-uicard sg-chkcard">
      <div className="sg-chk-head">
        <p className="sg-uicard-title">Check before you buy</p>
        <span className="sg-chk-chip">
          <Logo token={delia ?? { logoUrl: null, symbol: "Delia" }} size={28} />
          Delia
        </span>
      </div>
      <div className="sg-seg" aria-hidden="true">
        {SIZES.map(([s]) => (
          <span key={s} className={s === "$100" ? "is-on" : ""}>
            {s}
          </span>
        ))}
      </div>
      <p className="sg-chk-k">$100 in comes back as</p>
      <div className="sg-chk-big">
        <b>
          <Count value={95.84} format={dollarsCents} />
        </b>
        <span className="sg-pill" data-tone="up">
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="sg-pill-ic">
            <circle cx="8" cy="8" r="6" fill="none" stroke="var(--bd)" strokeWidth="2.5" />
            <circle
              cx="8"
              cy="8"
              r="6"
              transform="rotate(-90 8 8)"
              fill="none"
              stroke="var(--ring)"
              strokeWidth="2.5"
              strokeDasharray="36.13 37.7"
            />
          </svg>
          <span>96% comes back</span>
        </span>
      </div>
      <ul className="sg-chk-rows">
        {SIZES.map(([s, v, w, ok]) => (
          <li key={s} className={s === "$100" ? "is-on" : ""}>
            <span className="sg-chk-s">{s}</span>
            <span className="sg-chk-track" aria-hidden="true">
              <i className={ok ? "is-ok" : "is-slip"} style={{ width: `${w}%` }} />
            </span>
            <span className="sg-chk-v">{v}</span>
          </li>
        ))}
      </ul>
      <p className="sg-uicard-foot">If the price stays the same · Quoted 3 Dec 2026, 17:54 UTC</p>
    </div>
  );
}

const ALERTS: [string, boolean][] = [
  ["No buyers for a token I hold", true],
  ["Pool drops by half", true],
  ["Tokens leave this wallet", true],
  ["My % real falls below a line", false],
];

function WatchCard({ alert }: { alert: string }) {
  return (
    <div className="sg-watch">
      <div className="sg-push" data-testid="push">
        <span className="sg-push-ic" aria-hidden="true">
          <SeaMark size={26} className="sg-mark-inv" />
        </span>
        <span className="sg-push-t">
          <span className="sg-push-top">
            <b>Lowtide</b>
            <span>now</span>
          </span>
          <span className="sg-push-msg">{alert}</span>
        </span>
      </div>
      <div className="sg-uicard sg-tellcard">
        <div className="sg-tell-head">
          <p className="sg-uicard-title">Tell me when</p>
          <span className="sg-tell-chip">Example alerts</span>
        </div>
        <ul className="sg-tell">
          {ALERTS.map(([label, on]) => (
            <li key={label}>
              {label}
              <span className={on ? "sg-tog is-on" : "sg-tog"} aria-hidden="true">
                <i />
              </span>
              <span className="sg-sr">{on ? "On" : "Off"}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export function SeaChapters() {
  const { report } = useLive();
  const alert = chapterAlert(report.state === "ready" ? report.data : null);
  // The line already names 3 Dec 2026 for the other two quotes, so a snapshot from that day shows its time only (as in the mock-up).
  const alertAt =
    alert.live && utcDay(alert.at) !== "3 Dec 2026"
      ? `${utcDay(alert.at)}, ${utcTime(alert.at)} UTC`
      : `${utcTime(alert.at)} UTC`;
  return (
    <section id="features" className="sg-sec sg-feat" aria-labelledby="sg-feat-title" data-testid="s5">
      <div className="sg-in">
        <div className="sg-head sg-head-split" data-reveal="group">
          <div>
            <Kicker ri={0}>What it does</Kicker>
            <h2 id="sg-feat-title" className="sg-h2" data-ri="1">
              Know where the water is, before it moves.
            </h2>
          </div>
          <p className="sg-lead sg-only-d" data-ri="2">
            Check what you hold, check before you buy, and get a nudge when buyers leave.
          </p>
        </div>
        <div className="sg-chs">
          <Chapter
            n="1"
            tone="teal"
            title="Every token, explained in plain English."
            body={
              <>
                <span className="sg-only-d">
                  Each token gets a % real and the reasons behind it: how far the price slips, how old the pool is, who
                  holds the supply.
                </span>
                <span className="sg-only-m">
                  A % real for each token and the reasons behind it: how far the price slips, how old the pool is, who
                  holds the supply.
                </span>
              </>
            }
            bullets={[
              "A % real for every token",
              "Reasons from live quotes and CoinGecko pool data",
              "The exit door: how much sells before the price slips",
            ]}
            card={<TokenCard />}
          />
          <Chapter
            n="2"
            tone="lilac"
            flip
            title="See what comes back, before you buy."
            body={
              <>
                <span className="sg-only-d">
                  Pick a token and an amount. We quote the buy and the sale straight back, so you see what you would
                  keep if the price stays the same.
                </span>
                <span className="sg-only-m">
                  Pick a token and an amount. We quote the buy and the sale straight back, if the price stays the same.
                </span>
              </>
            }
            bullets={["Four sizes side by side", "Both legs quoted live by Jupiter", "Any token, held or not"]}
            card={<CheckCard />}
          />
          <Chapter
            n="3"
            tone="peach"
            title="A nudge when buyers leave."
            body={
              <>
                <span className="sg-only-d">
                  Watch a wallet and get a push when a token stops finding buyers, its pool drops by half, or your %
                  real falls under your line.
                </span>
                <span className="sg-only-m">
                  Get a push when a token stops finding buyers, its pool drops by half, or your % real falls under your
                  line.
                </span>
              </>
            }
            bullets={[
              "Push alerts from the web app, no app store",
              "Quiet hours keep your nights quiet",
              "Each alert says what changed, in plain words",
            ]}
            card={<WatchCard alert={alert.text} />}
          />
        </div>
        <p className="sg-src sg-feat-src">
          <span className="sg-only-d">
            Example data. Delia page: 17 quotes, 3 Dec 2026, 15:48 UTC. Check: $100 of Delia, 3 Dec 2026, 17:54 UTC.
            Alert text uses the app’s wording with the example basket ({alertAt}).{" "}
          </span>
          <span className="sg-only-m">
            Example data. Delia page: 17 quotes, 3 Dec 2026, 15:48 UTC. Check: $100 of Delia, 3 Dec 2026, 17:54 UTC.
            Alerts use the app’s wording with the example basket ({alertAt}).{" "}
          </span>
          <Credit quotesLabel="Quotes: Jupiter" />
        </p>
      </div>
    </section>
  );
}
