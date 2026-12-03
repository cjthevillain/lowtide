/** The hero: the moonlit low tide, the headline, the proof pill, the paste box and the credit (motion spec 1, 2, 6). */
import { Link } from "@tanstack/react-router";
import { AddressForm } from "./AddressForm";
import { Credit } from "./CreditLine";
import { HeroMotion } from "./HeroMotion";
import { RESEARCH } from "./research";
import { TidePicture } from "./TidePicture";
import { VesselLockup } from "./VesselLockup";

/** Top bar over the hero. "Connect wallet" opens the app start page until the wallet button lands there. */
export function TopNav() {
  return (
    <header className="lt-top">
      <nav className="lt-nav lt-wrap" aria-label="Site">
        <a href="/" className="lt-logo" aria-label="Lowtide home">
          <VesselLockup />
        </a>
        <div className="lt-nav-links">
          <a href="/#how-it-works">How it works</a>
          <Link to="/how">How we calculate</Link>
          <a href="/#faq">FAQ</a>
        </div>
        <a className="lt-btn" href="/w">
          Connect wallet
        </a>
      </nav>
    </header>
  );
}

export function Hero() {
  return (
    <section className="lt-hero" data-lt="hero" aria-labelledby="lt-title">
      <div className="lt-tide" aria-hidden="true">
        <div className="lt-tide-in" data-lt="tide-in">
          <div className="lt-tide-mask">
            <div className="lt-media">
              <TidePicture name="hero" priority />
              <HeroMotion />
            </div>
          </div>
        </div>
      </div>
      <div className="lt-glow" aria-hidden="true" />
      <div className="lt-sweep" aria-hidden="true">
        <i />
      </div>
      <div className="lt-horizon" aria-hidden="true" />
      <div className="lt-fadeb" aria-hidden="true" />
      <div className="lt-copy lt-wrap">
        <a className="lt-pill lt-rise lt-r0" href="#research">
          <i className="lt-dot" aria-hidden="true" />
          <span className="lt-d">
            We checked {RESEARCH.walletsPriced} real wallets. The median was <b>{RESEARCH.medianPctReal} real</b>.
          </span>
          <span className="lt-m">
            {RESEARCH.walletsPriced} real wallets. Median: <b>{RESEARCH.medianPctReal} real</b>.
          </span>
        </a>
        <h1 id="lt-title" className="lt-h1">
          <span className="l1">The tide goes out.</span>
          <span className="l2">See what’s really there.</span>
        </h1>
        <p className="lt-sub lt-rise lt-r1">Your wallet shows one number. Lowtide shows what you would get if you sold right now, token by token.</p>
        <AddressForm className="lt-rise lt-r2" id="lt-addr-hero" />
        <p className="lt-credit lt-rise lt-r3">
          Read-only. Nothing stored. · <Credit />
        </p>
      </div>
    </section>
  );
}
