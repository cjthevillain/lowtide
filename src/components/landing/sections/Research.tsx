/**
 * The landing's S2 "What we found": the study's headline figures, from research.ts. The one point first: of each $1 on
 * screen, 34¢ is what selling would really pay. Beside it the tide tank: a dollar drawn as a tank of water, filled to
 * 34¢, with the two leaks drained above it (bands in proportion to the study's dollars). Then the typical wallet leads
 * the stats, with the ratio and the no-buyer case supporting.
 */
import { Link } from "@tanstack/react-router";
import { EXAMPLE_MESSY_ADDRESS } from "@/contracts/client";
import { Credit, GLUED_DOT } from "../CreditLine";
import { RESEARCH, RESEARCH_COUNT, RESEARCH_USD } from "../research";
import { ArrowIcon, Count } from "../SeaParts";

/** The tank's bands, top to bottom: drained no-buyers, drained price slips, then the water (what selling pays). */
const BANDS = [
  {
    key: "n",
    usd: RESEARCH_USD.noRoute,
    cents: `−${RESEARCH.centsNoRoute}`,
    name: "No buyers at all",
    share: `${RESEARCH.noRouteShare} of what’s missing`,
  },
  {
    key: "s",
    usd: RESEARCH_USD.priceImpact,
    cents: `−${RESEARCH.centsPriceImpact}`,
    name: "The price slips as you sell",
    share: `${RESEARCH.priceImpactShare} of what’s missing`,
  },
  {
    key: "k",
    usd: RESEARCH_USD.ifSoldNow,
    cents: RESEARCH.centsIfSold,
    name: "If sold now",
    share: `${RESEARCH.pctReal} real`,
  },
] as const;

function TideTank() {
  return (
    <div className="sg-tank-wrap">
      <div className="sg-tank" data-testid="tank" aria-hidden="true">
        {BANDS.map((b) => (
          <i key={b.key} className={`sg-tank-${b.key}`} style={{ flexGrow: b.usd }} />
        ))}
      </div>
      <dl className="sg-tank-labels">
        {BANDS.map((b) => (
          <div key={b.key} className={`sg-tl-${b.key}`} style={{ flexGrow: b.usd }}>
            <dt>{b.name}</dt>
            <dd className="sg-tl-cents">{b.cents}</dd>
            <dd className="sg-tl-share">{b.share}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function SeaResearch() {
  return (
    <section id="research" className="sg-sec sg-research" aria-labelledby="sg-research-title" data-testid="s2">
      <div className="sg-in">
        <div className="sg-head sg-head-split" data-reveal="group">
          <div>
            <h2 id="sg-research-title" className="sg-h2" data-ri="0">
              Two thirds of what memecoin wallets show isn’t really there.
            </h2>
          </div>
          <p className="sg-lead" data-ri="1">
            Wallet apps multiply your tokens by the last price. Lowtide asks for a real sell quote on every token, so
            you see what selling would actually pay.
            <Link to="/w/$address" params={{ address: EXAMPLE_MESSY_ADDRESS }} className="sg-lead-more">
              <span>
                Real wallets are messy.{" "}
                {/* Where the line cannot fit (under 390 px), it breaks between the two sentences, never before the arrow. */}
                <span className="sg-lead-more-go">
                  Open an example
                  <ArrowIcon />
                </span>
              </span>
            </Link>
          </p>
        </div>
        <div className="sg-rcard" data-testid="research" data-reveal="self">
          <div className="sg-ranswer">
            <p className="sg-rwas">
              <s>$1.00</s> on screen
            </p>
            <p className="sg-rwhere">In the wallets we checked</p>
            <p className="sg-rreal">{RESEARCH.centsIfSold}</p>
            <p className="sg-rsay">is what selling would really pay.</p>
          </div>
          <TideTank />
        </div>
        <dl className="sg-stats" data-reveal="group">
          <div data-ri="0" data-own="phone">
            <dt>
              <Count value={RESEARCH_COUNT.medianPctReal} format={(v) => `${v.toFixed(1)}%`} />
            </dt>
            <dd>
              <span className="sg-only-d">
                real in the typical wallet: what selling would pay, against what the screen shows
              </span>
              <span className="sg-only-m">real in the typical wallet</span>
            </dd>
          </div>
          <div data-ri="1" data-own="phone">
            <dt>
              <Count value={RESEARCH_COUNT.screenRatio} format={(v) => `${Math.round(v)}×`} />
            </dt>
            <dd>as much on screen as selling would pay</dd>
          </div>
          <div data-ri="2" data-own="phone">
            <dt>$0</dt>
            <dd>for a token nobody will buy, whatever the screen shows</dd>
          </div>
        </dl>
        <p className="sg-src">
          <span className="sg-only-d">
            {RESEARCH.citation}
            {GLUED_DOT}Totals: the {RESEARCH.walletsPriced} of {RESEARCH.walletsSampled} with priced tokens, added
            together{GLUED_DOT}Typical: the median{GLUED_DOT}
          </span>
          <span className="sg-only-m">
            {RESEARCH.citation}
            {GLUED_DOT}Typical: the median{GLUED_DOT}
          </span>
          <Credit />
        </p>
      </div>
    </section>
  );
}
