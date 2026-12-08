/**
 * The landing's S2 "What we found": the study's headline figures, from research.ts.
 */
import { Link } from "@tanstack/react-router";
import { EXAMPLE_MESSY_ADDRESS } from "@/contracts/client";
import { Credit } from "../CreditLine";
import { RESEARCH, RESEARCH_COUNT, RESEARCH_USD } from "../research";
import { ArrowIcon, Count } from "../SeaParts";

function RingSmall() {
  // 33.5% filled, neutral track: the study's % real (not a status).
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6" fill="none" stroke="var(--n-track)" strokeWidth="2.5" />
      <circle
        cx="8"
        cy="8"
        r="6"
        transform="rotate(-90 8 8)"
        fill="none"
        stroke="var(--t1)"
        strokeWidth="2.5"
        strokeDasharray="12.63 37.7"
      />
    </svg>
  );
}

export function SeaResearch() {
  const w = (v: number) => ({ flexGrow: v });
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
          <div className="sg-rcard-top">
            <p className="sg-rcard-total">
              <b>$1.00</b>
              <span className="sg-only-d">on screen, in the wallets we checked</span>
              <span className="sg-only-m">on screen</span>
            </p>
            <span className="sg-rpill">
              <RingSmall />
              {RESEARCH.pctReal} real
            </span>
          </div>
          <div className="sg-rbar" aria-hidden="true">
            <i className="sg-bar-k" style={w(RESEARCH_USD.ifSoldNow)} />
            <i className="sg-bar-s" style={w(RESEARCH_USD.priceImpact)} />
            <i className="sg-bar-n" style={w(RESEARCH_USD.noRoute)} />
          </div>
          <dl className="sg-rlegend">
            <div style={w(RESEARCH_USD.ifSoldNow)}>
              <dt>
                <i className="sg-sq sg-bar-k" aria-hidden="true" />
                If sold now
              </dt>
              <dd className="sg-rv">{RESEARCH.centsIfSold}</dd>
              <dd className="sg-rsub sg-only-d">What’s really there</dd>
            </div>
            <div style={w(RESEARCH_USD.priceImpact)}>
              <dt>
                <i className="sg-sq sg-bar-s" aria-hidden="true" />
                <span className="sg-only-d">The price slips as you sell</span>
                <span className="sg-only-m">Price slips · {RESEARCH.priceImpactShare} of gap</span>
              </dt>
              <dd className="sg-rv sg-warn-t">−{RESEARCH.centsPriceImpact}</dd>
              <dd className="sg-rsub sg-only-d">{RESEARCH.priceImpactShare} of the gap</dd>
            </div>
            <div style={w(RESEARCH_USD.noRoute)}>
              <dt>
                <i className="sg-sq sg-bar-n" aria-hidden="true" />
                <span className="sg-only-d">No buyers at all</span>
                <span className="sg-only-m">No buyers · {RESEARCH.noRouteShare} of gap</span>
              </dt>
              <dd className="sg-rv sg-down-t">−{RESEARCH.centsNoRoute}</dd>
              <dd className="sg-rsub sg-only-d">{RESEARCH.noRouteShare} of the gap</dd>
            </div>
          </dl>
        </div>
        <dl className="sg-stats" data-reveal="group">
          <div data-ri="0" data-own="phone">
            <dt className="sg-down-t">
              <Count value={RESEARCH_COUNT.screenRatio} format={(v) => `${Math.round(v)}×`} />
            </dt>
            <dd>
              <span className="sg-only-d">what wallet apps show, against what selling would really pay out</span>
              <span className="sg-only-m">what the screen shows, against what selling pays</span>
            </dd>
          </div>
          <div data-ri="1" data-own="phone">
            <dt>
              <Count value={RESEARCH_COUNT.medianPctReal} format={(v) => `${v.toFixed(1)}%`} />
            </dt>
            <dd>
              <span className="sg-only-d">
                real in the typical wallet: what it would pay out, against what the screen said
              </span>
              <span className="sg-only-m">real in the typical wallet</span>
            </dd>
          </div>
          <div data-ri="2" data-own="phone">
            <dt>$0</dt>
            <dd>
              <span className="sg-only-d">for a token nobody will buy, whatever price the screen shows</span>
              <span className="sg-only-m">for a token nobody will buy, whatever the screen shows</span>
            </dd>
          </div>
        </dl>
        <p className="sg-src">
          <span className="sg-only-d">
            {RESEARCH.citation}: {RESEARCH.walletsPriced} with priced tokens of {RESEARCH.walletsSampled} sampled, added
            together ·{" "}
          </span>
          <span className="sg-only-m">{RESEARCH.citation} · </span>
          <Credit />
        </p>
      </div>
    </section>
  );
}
