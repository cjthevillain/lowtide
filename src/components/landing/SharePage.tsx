/**
 * The page a shared result opens ("/s/72"): the shared percentage, the biggest leak when the link carries one the
 * server signed ("TED is 90% of the missing 25%." and its pill), and the way to check your own wallet. It only ever
 * knows the facts in the link: percentages and at most one public token symbol. No amounts, no address.
 *
 * It wears the landing's look in dark, always (.sg-dark), to match the card that was shared: the landing's nav (no
 * theme button), the hero's aurora, the card's Vessel filled to the shared % (no number in it: the headline says it,
 * once), the light pill button, its ask box and its footer. Styles: sea.css and
 * share.css, both linked by the route. No motion of its own: the page is one screen and shows at rest.
 */
import { AskBox } from "./AskBox";
import { Credit } from "./CreditLine";
import { PillIcon } from "./SeaParts";
import { SeaNav } from "./SeaHero";
import { SeaFooter } from "./sections/Footer";
import { CardVessel } from "@/components/share/CardParts";
import { leakPill, type ShareFacts, shareHeadline, shareLeakSentence } from "@/contracts/client";

/** The Vessel's size: the wide card's (280) at the page's scale, its line as thick for its size. */
const VESSEL = 176;

/** The leak sentence and the app's pill for it, under the headline. */
function Leak({ facts }: { facts: ShareFacts }) {
  const sentence = shareLeakSentence(facts);
  if (!sentence || !facts.leak) return null;
  const pill = leakPill(facts.leak);
  return (
    <div className="sp-leak" data-testid="share-leak">
      <p className="sp-leak-line">{sentence}</p>
      <span className="sg-pill" data-tone={pill.tone} data-status={facts.leak.status}>
        <PillIcon facts={{ status: facts.leak.status, pct: facts.leak.tokenPctReal }} />
        <span>{pill.text}</span>
      </span>
    </div>
  );
}

/** What the link shared, and what it did not. */
function onlyShared(f: ShareFacts): string {
  if (!f.leak || f.about) return "Only the percentage: no amounts, no address.";
  return f.leak.symbol
    ? "Only percentages and one token name: no amounts, no address."
    : "Only percentages: no amounts, no address.";
}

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
            <span className="sp-vessel" data-testid="share-vessel" data-level={facts.about ? 100 : facts.pct}>
              <CardVessel id="sp-v" size={VESSEL} pct={facts.about ? 100 : facts.pct} line={(4 * VESSEL) / 280} />
            </span>
            <h1 id="sp-title" className="sg-h2 sp-title">
              {shareHeadline(facts)}
            </h1>
            <Leak facts={facts} />
            <p className="sg-lead sp-lead">
              {facts.example
                ? "Someone shared Lowtide’s example basket: how much of it would really pay out if sold now."
                : "Someone shared how much of their Solana wallet would really pay out if sold now."}{" "}
              {onlyShared(facts)}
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
