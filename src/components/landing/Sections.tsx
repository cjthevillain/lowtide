/** The share page's closing call to action and footer (Midnight). The landing has its own Sea glass sections. */
import { Link } from "@tanstack/react-router";
import { AddressForm } from "./AddressForm";
import { Credit } from "./CreditLine";
import { InstallButton } from "./InstallHint";
import { TidePicture } from "./TidePicture";

export function FinalCta() {
  return (
    <section id="check-yours" className="lt-final" aria-labelledby="lt-final-title">
      <div className="lt-tide" aria-hidden="true">
        <div className="lt-tide-in">
          <div className="lt-tide-mask">
            <TidePicture name="cta" />
          </div>
        </div>
      </div>
      <div className="lt-horizon" aria-hidden="true" style={{ opacity: 0.55 }} />
      <div className="lt-copy lt-wrap">
        <h2 id="lt-final-title">See your wallet at low tide.</h2>
        <AddressForm id="lt-addr-final" />
        <p className="lt-credit">
          Read-only. Nothing stored. Works in your browser, add it to your home screen. <InstallButton />
        </p>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="lt-foot">
      <div className="lt-wrap">
        <img
          src="/brand/lockup-flat.svg"
          alt="Lowtide"
          width={91}
          height={26}
          style={{ height: 26, width: "auto" }}
          loading="lazy"
        />
        <p className="lt-src">
          <Credit balances />
        </p>
        <nav className="lt-foot-links" aria-label="Footer">
          <Link to="/how">How we calculate</Link>
          <a href="/#faq">Questions</a>
          <span>Estimates only. Not advice.</span>
        </nav>
      </div>
    </footer>
  );
}
