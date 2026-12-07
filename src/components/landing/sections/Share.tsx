/**
 * The landing's S7 "Share": the share card with the example snapshot's % real.
 */
import { useLive, useLiveBusy } from "../live";
import { CheckIcon, Kicker } from "../SeaParts";
import { ShareCard, sharePct } from "../ShareCard";

export function SeaShare() {
  const { report } = useLive();
  const busy = useLiveBusy();
  const pct = sharePct(report.state === "ready" ? report.data : null);
  return (
    <section id="share" className="sg-sec sg-share" aria-labelledby="sg-share-title" data-testid="s7">
      <div className="sg-in">
        <div className="sg-share-card" data-reveal="self">
          <span className="sg-share-glow" aria-hidden="true" />
          <div className="sg-share-text" data-reveal="group">
            <Kicker ri={0}>Share</Kicker>
            <h2 id="sg-share-title" className="sg-h2 sg-h2-md" data-ri="1">
              Share the %, not the amounts.
            </h2>
            <p className="sg-lead" data-ri="2">
              <span className="sg-only-d">
                Your card shows percentages only. The link opens a page where friends can check their own wallet.
              </span>
              <span className="sg-only-m">
                Percentages only on the card. No balances, no address. The link lets friends check their own wallet.
              </span>
            </p>
            <ul className="sg-bullets sg-bullets-acc sg-only-d" data-ri="3">
              {[
                "No balances and no address on the card",
                "Name your biggest leak, or leave it off",
                "Wide for X, square for chats",
                "The link is a Solana Action (Blink) too",
              ].map((t) => (
                <li key={t}>
                  <CheckIcon />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="sg-share-cards" data-reveal="group">
            <ShareCard pct={pct} variant="wide" ri={0} live busy={busy} />
            <span className="sg-only-d" data-ri="1">
              <ShareCard pct={pct} variant="square" live busy={busy} />
            </span>
            <ul className="sg-bullets sg-bullets-acc sg-only-m">
              {[
                "Name your biggest leak, or leave it off",
                "Wide for X, square for chats",
                "The link is a Solana Action (Blink) too",
              ].map((t) => (
                <li key={t}>
                  <CheckIcon />
                  {t}
                </li>
              ))}
            </ul>
            <p className="sg-share-cap">
              <span className="sg-only-d">Example cards from the example basket’s % real</span>
              <span className="sg-only-m">Example card from the example basket’s % real</span>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
