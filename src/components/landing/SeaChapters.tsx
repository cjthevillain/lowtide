/**
 * S5 "What it does": three tinted chapters, each with a card in the app's own format (FeatureCards.tsx). The token
 * page and Check cards come from the example basket as the server last read it (feature-facts.ts), or from the dated
 * snapshot (3 Dec 2026) when it has nothing recent; the footnote says which. The chapter 3 push uses the app's real
 * "no buyers" alert wording, live from the example snapshot when TED has no route in it (sea-view.ts).
 *
 * Each chapter starts with its H3, with no numbered label.
 *
 * Motion: each chapter rises 24 as it comes in; its text follows (title, body, bullets) and the UI card rises
 * after 200 ms (on its own on phones, as it enters). Inside the cards: the reasons step in, the four bars grow and
 * the amount that comes back counts up, the push drops in (sea.css, sea-motion.ts).
 */
import type { ReactNode } from "react";
import { Link, getRouteApi } from "@tanstack/react-router";
import { formatClockUtc, formatDateUtc, formatUtc } from "@/lib/format";
import { LocalTime } from "@/components/app/ui/LocalTime";
import { Credit } from "./CreditLine";
import { useLive } from "./live";
import { CheckCard, TokenCard, WatchCard } from "./FeatureCards";
import { ArrowIcon, CheckIcon } from "./SeaParts";
import { chapterAlert } from "./sea-view";
import { EXAMPLE_ADDRESS, type FeatureFacts } from "@/contracts/client";

const landing = getRouteApi("/");

/** "Example data, live: quoted 05:35" (the visitor's clock), or "Example data from 3 Dec 2026" for the dated snapshot. */
export function featureNote(f: Pick<FeatureFacts, "live" | "at">): ReactNode {
  if (!f.live) return `Example data from ${formatDateUtc(f.at)}`;
  return (
    <>
      Example data, live: quoted <LocalTime iso={f.at} />
    </>
  );
}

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
  link,
  flip = false,
}: {
  n: string;
  tone: "teal" | "lilac" | "peach";
  title: string;
  body: ReactNode;
  bullets: string[];
  card: ReactNode;
  /** The one quiet link into the app, at the end of the chapter's words. */
  link: ReactNode;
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
        {link}
      </div>
      <div className="sg-ch-ui" data-ri="0" data-own="phone">
        {card}
      </div>
    </article>
  );
}

export function SeaChapters() {
  const { report } = useLive();
  const { features } = landing.useLoaderData();
  const mint = features.token.mint;
  const alert = chapterAlert(report.state === "ready" ? report.data : null);
  // The footnote already names the cards' day, so before the page is live an alert from that same day shows its time
  // only; in the visitor's clock it says its day whenever that is not today.
  const alertAt = (
    <LocalTime
      iso={alert.at}
      utc={
        alert.live && formatDateUtc(alert.at) !== formatDateUtc(features.at)
          ? formatUtc(alert.at)
          : `${formatClockUtc(alert.at)} UTC`
      }
    />
  );
  const note = featureNote(features);
  return (
    <section id="features" className="sg-sec sg-feat" aria-labelledby="sg-feat-title" data-testid="s5">
      <div className="sg-in">
        <div className="sg-head sg-head-split" data-reveal="group">
          <div>
            <h2 id="sg-feat-title" className="sg-h2" data-ri="0">
              Know where <span className="sg-nw">the water is,</span> <span className="sg-nw">before it moves.</span>
            </h2>
          </div>
          <p className="sg-lead sg-only-d" data-ri="1">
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
              "Clean sale: how much sells before the price slips",
            ]}
            card={<TokenCard facts={features.token} />}
            link={
              <Link
                to="/w/$address/t/$mint"
                params={{ address: EXAMPLE_ADDRESS, mint }}
                className="sg-link"
                data-ri="2"
                data-testid="chapter-link"
              >
                See a token explained <ArrowIcon />
              </Link>
            }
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
            card={<CheckCard facts={features.check} name={features.token.name} symbol={features.token.symbol} />}
            link={
              <Link to="/check" search={{ mint }} className="sg-link" data-ri="2" data-testid="chapter-link">
                Check a token <ArrowIcon />
              </Link>
            }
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
            link={
              <Link to="/watch" className="sg-link" data-ri="2" data-testid="chapter-link">
                Watch a wallet <ArrowIcon />
              </Link>
            }
          />
        </div>
        <p className="sg-src sg-feat-src" data-testid="feature-note">
          <span className="sg-only-d">
            {note}. Alert text uses the app’s wording with the example basket ({alertAt}).{" "}
          </span>
          <span className="sg-only-m">
            {note}. Alerts use the app’s wording with the example basket ({alertAt}).{" "}
          </span>
          <Credit quotesLabel="Quotes: Jupiter" />
        </p>
      </div>
    </section>
  );
}
