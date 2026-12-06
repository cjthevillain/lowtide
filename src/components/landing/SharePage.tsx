/**
 * The page a shared result opens ("/s/72"): the shared percentage, and the way to check your own wallet. It only ever
 * knows the facts in the link (the number, whether it is the example basket, "≈100"): no amounts, no address, no
 * token names.
 *
 * It wears the landing's look in dark, always (.sg-dark), to match the card that was shared: the landing's nav (no
 * theme button), the hero's aurora, its gauge and light pill button, its ask box and its footer. Styles: sea.css and
 * share.css, both linked by the route. No motion of its own: the page is one screen and shows at rest.
 */
import { AskBox } from "./AskBox";
import { Credit } from "./CreditLine";
import { ArcGauge } from "./SeaParts";
import { SeaNav } from "./SeaHero";
import { SeaFooter } from "./sections/Footer";
import { shareHeadline, type ShareFacts } from "./share-pct";

export function SharePage({ facts }: { facts: ShareFacts }) {
  return (
    <div className="sg sg-dark sp">
      <a href="#main" className="sg-skip">
        Skip to content
      </a>
      <SeaNav page="share" />
      <main id="main">
        <section className="sp-hero" aria-labelledby="sp-title" data-testid="share-hero">
          <div className="sg-aurora sg-aurora-hero" aria-hidden="true">
            <i className="sg-blob sg-b1" />
            <i className="sg-blob sg-b2" />
            <i className="sg-blob sg-b3" />
          </div>
          <div className="sp-in">
            <span className="sp-gauge" data-long={facts.about ? "" : undefined}>
              <ArcGauge pct={facts.pct} about={facts.about} size={176} stroke={(4.5 * 176) / 56} />
              <small aria-hidden="true">% real</small>
            </span>
            <h1 id="sp-title" className="sg-h2 sp-title">
              {shareHeadline(facts)}
            </h1>
            <p className="sg-lead sp-lead">
              {facts.example
                ? "Someone shared Lowtide’s example basket: how much of it would really pay out if sold now. Only the percentage: no amounts, no address."
                : "Someone shared how much of their Solana wallet would really pay out if sold now. Only the percentage: no amounts, no address."}
              {facts.about ? " A sale beat the screen price, so it shows as about 100%." : ""}
            </p>
            <a className="sg-btn sg-btn-ink sg-btn-lg" href="#check-yours">
              What’s yours?
            </a>
            <p className="sg-src">
              <Credit />
            </p>
          </div>
        </section>
        <section id="check-yours" className="sp-check" aria-labelledby="sp-check-title">
          <h2 id="sp-check-title" className="sg-h2">
            See your wallet at low tide.
          </h2>
          <AskBox id="sp-ask" />
          <p className="sg-src">Read-only · Nothing to sign · No account</p>
        </section>
      </main>
      <SeaFooter page="share" />
    </div>
  );
}
