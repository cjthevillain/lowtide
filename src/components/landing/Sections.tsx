/** The quieter sections: three numbers, how we protect you, questions, and the closing call to action with the footer. */
import { Link } from "@tanstack/react-router";
import { AddressForm } from "./AddressForm";
import { Credit, SourceLine } from "./CreditLine";
import { InstallButton } from "./InstallHint";
import { TidePicture } from "./TidePicture";

const NUMBERS = [
  ["On screen", "Your balance times the CoinGecko price. This is the number your wallet app shows."],
  ["If sold now", "A live Jupiter sell quote for your whole bag of each token. If nobody is buying, it counts as zero."],
  ["% real", "If sold now, divided by on screen. One number for the wallet, one for every token."],
] as const;

export function ThreeNumbers() {
  return (
    <section id="how-it-works" className="lt-section lt-sec-numbers" aria-labelledby="lt-numbers-title">
      <div className="lt-wrap lt-numbers">
        <div className="lt-reveal">
          <p className="lt-kick">How we calculate</p>
          <h2 id="lt-numbers-title" className="lt-h2" style={{ fontSize: "min(56px, 9vw)", lineHeight: 1.07 }}>
            Three numbers. Nothing hidden.
          </h2>
          <p className="lt-lead" style={{ marginTop: 20, fontSize: 16, lineHeight: "24px" }}>
            Every figure carries its source and the time it was quoted. These are estimates, not advice.
          </p>
          <SourceLine className="lt-src" balances />
          <p style={{ marginTop: 20 }}>
            <Link to="/how" className="lt-textbtn" style={{ textDecoration: "none", fontWeight: 600 }}>
              Read how we calculate
            </Link>
          </p>
        </div>
        <ol className="lt-reveal">
          {NUMBERS.map(([title, body], i) => (
            <li key={title}>
              <span className="lt-num">{String(i + 1).padStart(2, "0")}</span>
              <div>
                <h3>{title}</h3>
                <p>{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Tick() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--lt-up)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}
function Cross() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--lt-down)" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function Protect() {
  return (
    <section className="lt-wrap" aria-labelledby="lt-protect-title">
      <div className="lt-protect lt-reveal">
        <div>
          <h2 id="lt-protect-title">How we protect you</h2>
          <p className="lt-lead" style={{ marginTop: 16 }}>
            We only read what is already public. Nothing moves unless you sign it in your own wallet.
          </p>
          <SourceLine className="lt-src" balances />
        </div>
        <div className="lt-can">
          <h3 style={{ color: "var(--lt-up)" }}>We can</h3>
          <ul>
            <li>
              <Tick />
              Read your public balances
            </li>
            <li>
              <Tick />
              Show a quote for you to review
            </li>
          </ul>
        </div>
        <div className="lt-can">
          <h3 style={{ color: "var(--lt-down)" }}>We can’t</h3>
          <ul>
            <li>
              <Cross />
              Move tokens without your signature
            </li>
            <li>
              <Cross />
              Store an address you paste
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}

const FAQ = [
  ["Is this advice?", "No. We show what the market would pay right now. What you do with that is up to you."],
  ["How accurate is it?", "Each value is a live sell quote with its time shown. Crypto moves every second, so treat it as a close estimate, not an exact figure."],
  ["Do you store my address?", "No. An address you paste is used for the check and then dropped. Alerts are opt-in."],
  ["Why is it different from my wallet app?", "Wallet apps multiply your tokens by the last price. We ask what you would get if you sold your whole amount, which is often less."],
] as const;

export function Faq() {
  return (
    <section id="faq" className="lt-section" aria-labelledby="lt-faq-title">
      <div className="lt-wrap lt-faq">
        <h2 id="lt-faq-title" className="lt-reveal">
          Questions
        </h2>
        <dl className="lt-reveal">
          {FAQ.map(([q, a]) => (
            <div key={q}>
              <dt>{q}</dt>
              <dd>{a}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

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
        <img src="/brand/lockup-flat.svg" alt="Lowtide" width={91} height={26} style={{ height: 26, width: "auto" }} loading="lazy" />
        <p className="lt-src">
          <Credit balances />
        </p>
        <nav className="lt-foot-links" aria-label="Footer">
          <Link to="/how">How we calculate</Link>
          <a href="#faq">Questions</a>
          <span>Estimates only. Not advice.</span>
        </nav>
      </div>
    </footer>
  );
}
