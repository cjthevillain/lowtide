/**
 * S1: the Sea glass nav (rendered by Landing, over the hero) and the hero, on the flat page ground. The peek card under
 * the ask box is the app's summary format, filled from the live example-basket snapshot (live.tsx), never made-up numbers.
 *
 * Motion (sea-motion.ts, sea.css): the hero's load sequence is plain CSS from the first paint. The one move with
 * meaning is the peek's drain: the big number counts down from the on-screen value to If sold now, the gauge empties
 * from 100 to its % real and the losses grow on the bar. It runs only when the visitor has not yet seen the number:
 * the live snapshot came in while the card was still fading in (by 1 s), or the card is still off screen. Then the
 * number first shows the on-screen value and drains at 900 ms (once 30% of the card is in view). Otherwise the real
 * value simply shows, at rest.
 */
import { AskBox } from "./AskBox";
import { Credit } from "./CreditLine";
import { useLive } from "./live";
import { NavConnect } from "./NavConnect";
import { ThemeButton } from "./ThemeButton";
import { SeaLockup } from "./SeaParts";
import { PeekCard } from "./SeaPeek";

/**
 * The site nav. `page`: the page it sits on (`other`: a page of the site outside the three named, the 404). Its four
 * links go to landing sections: bare hashes on the landing, back to the landing's sections elsewhere. How we calculate
 * has no links: its own contents are its navigation, and the logo, theme button and Connect wallet stay where they
 * are on every page. The share page has no theme button, because it stays dark to match the card that was shared.
 */
export function SeaNav({ page = "landing" }: { page?: "landing" | "how" | "share" | "other" }) {
  const home = page === "landing" ? "" : "/";
  return (
    <header className="sg-top">
      <nav className="sg-nav sg-in" aria-label="Site">
        <a href="/" className="sg-logo-link" aria-label="Lowtide home">
          <SeaLockup width={112} intro />
        </a>
        {page === "how" ? null : (
          <div className="sg-nav-links">
            <a href={`${home}#how-it-works`}>How it works</a>
            <a href={`${home}#features`}>Features</a>
            <a href={`${home}#how-we-calculate`}>How we calculate</a>
            <a href={`${home}#faq`}>Questions</a>
          </div>
        )}
        <div className="sg-nav-end">
          {page === "share" ? null : <ThemeButton />}
          <NavConnect className="sg-btn sg-btn-line sg-nav-cta" srClass="sg-sr" />
        </div>
      </nav>
    </header>
  );
}

export function SeaHero() {
  const { report, retry } = useLive();
  return (
    <section className="sg-hero" aria-labelledby="sg-title" data-testid="s1">
      <div className="sg-hero-copy">
        <h1 id="sg-title" className="sg-h1">
          <span className="sg-h1-l">What’s your wallet</span> <span className="sg-h1-l">really worth?</span>
        </h1>
        <p className="sg-sub">
          <span className="sg-sub-lead">A price isn’t a payout.</span> See what each token would really sell for.
        </p>
        <AskBox id="sg-ask-hero" hint="Your address is under Receive in your wallet app." />
        <p className="sg-hcredit">
          <span className="sg-hcredit-a">Read-only · Nothing to sign · No account</span>
          <span className="sg-hcredit-dot"> · </span>
          <span className="sg-hcredit-b">
            <Credit />
          </span>
        </p>
      </div>
      <PeekCard report={report} retry={retry} />
    </section>
  );
}
