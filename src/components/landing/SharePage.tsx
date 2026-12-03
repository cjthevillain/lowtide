/**
 * The page a shared result opens ("/s/72"): the shared percentage, and the way to check your own wallet. It only ever
 * knows the facts in the link (the number, whether it is the example basket, "≈100"): no amounts, no address, no
 * token names.
 */
import { Credit } from "./CreditLine";
import { Gauge } from "./Gauge";
import { TopNav } from "./TopNav";
import { FinalCta, Footer } from "./Sections";
import { shareHeadline, type ShareFacts } from "./share-pct";

export function SharePage({ facts }: { facts: ShareFacts }) {
  return (
    <div className="lt">
      <a href="#main" className="lt-skip">
        Skip to content
      </a>
      <div className="lt-grain" aria-hidden="true" />
      <TopNav />
      <main id="main">
        <section className="lt-sharepage" aria-labelledby="lt-share-title">
          <div className="lt-glow" aria-hidden="true" />
          <div className="lt-wrap lt-sharepage-in">
            <Gauge value={facts.pct} size={176} stroke={7} lag={facts.about} />
            <h1 id="lt-share-title" className="lt-h2">
              {shareHeadline(facts)}
            </h1>
            <p className="lt-lead">
              {facts.example
                ? "Someone shared Lowtide’s example basket: how much of it would really pay out if sold now. Only the percentage: no amounts, no address."
                : "Someone shared how much of their Solana wallet would really pay out if sold now. Only the percentage: no amounts, no address."}
              {facts.about ? " A sale beat the screen price, so it shows as about 100%." : ""}
            </p>
            <a className="lt-btn lt-btn-acc" href="#check-yours">
              What’s yours?
            </a>
            <p className="lt-credit">
              <Credit />
            </p>
          </div>
        </section>
        <FinalCta />
      </main>
      <Footer />
    </div>
  );
}
