/**
 * The page a shared result opens ("/s/72"): the shared percentage, and the way to check your own wallet. It only ever
 * knows the one number in the link: no amounts, no address, no token names.
 */
import { Credit } from "./CreditLine";
import { Gauge } from "./Gauge";
import { TopNav } from "./Hero";
import { FinalCta, Footer } from "./Sections";

export function SharePage({ pct }: { pct: number }) {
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
            <Gauge value={pct} size={176} stroke={7} />
            <h1 id="lt-share-title" className="lt-h2">
              My wallet is {pct}% real.
            </h1>
            <p className="lt-lead">
              Someone shared how much of their Solana wallet would really pay out if sold now. Only the percentage: no amounts, no
              address.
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
