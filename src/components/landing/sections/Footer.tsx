/**
 * The landing's S11 footer, "Waterline": links and the live "Low tide now" line, then the word cut by the water.
 * "Check a wallet" opens the paste-an-address dialog (app/check-wallet.ts) over the page; without JavaScript, or opened
 * in a new tab, it is a link to /w, which the server sends to the landing.
 */
import { Link } from "@tanstack/react-router";
import { onCheckWalletClick } from "@/components/app/check-wallet";
import { Credit } from "../CreditLine";
import { pctRealLabel } from "@/lib/format";
import { LocalClock, LocalDay } from "@/components/app/ui/LocalTime";
import { useLive } from "../live";
import { quotedAt } from "../sea-view";

/**
 * "Low tide now: the example basket is 81% real · 16:37" (the visitor's clock, no day: it is now): the hero's snapshot
 * (no call of its own), the % rounded down. Shown once every quote is in. The recorded example is not now, so it reads
 * "Recorded 2 Dec: the example basket was 85% real" (its day, in the visitor's clock) with a grey dot, short enough
 * to share the links' row from 1280 px like the live line.
 * While it loads, if it fails or has no %, the line keeps its height at opacity 0 and says nothing (never a 0).
 * Without JavaScript it is not shown at all (NoScript.tsx).
 */
function TideNow() {
  const { report } = useLive();
  const r = report.state === "ready" && report.data.progress.complete ? report.data : null;
  const p = r?.totals.pctReal;
  if (!r || p?.value == null)
    return <p className="sg-wl-now" data-state="wait" data-testid="tide-now" aria-hidden="true" />;
  const about = "priceLag" in p ? p.priceLag : false;
  const pct = `${pctRealLabel(p.value, about)}% real`;
  const recorded = report.state === "ready" && report.recorded === true;
  return (
    <p className="sg-wl-now" data-state={recorded ? "recorded" : "ready"} data-testid="tide-now">
      <i className="sg-wl-dot" aria-hidden="true" />
      {recorded ? (
        <span>
          Recorded <LocalDay iso={quotedAt(r)} />: the example basket was {pct}
        </span>
      ) : (
        <span>
          Low tide now: the example basket is {pct} · <LocalClock iso={quotedAt(r)} />
        </span>
      )}
    </p>
  );
}

/**
 * One big "lowtide" cut by a waterline. Above the line it is text, read once; the copy below it, in the water, is decor
 * drawn by CSS (its letters at 22% are not text to read, so no contrast check counts them). Both copies rise into their
 * clips together as the footer comes in (data-reveal="word", sea-motion.ts and sea.css).
 * `page`: elsewhere than the landing the section links lead back to the landing's sections. The share page shows no
 * "Low tide now" line: it loads no example basket.
 */
export function SeaFooter({ page = "landing" }: { page?: "landing" | "how" | "share" }) {
  const home = page === "landing" ? "" : "/";
  return (
    <footer className="sg-foot" data-testid="s11" data-reveal="word">
      <div className="sg-foot-in sg-foot-top">
        <nav className="sg-foot-nav" aria-label="Footer">
          <ul>
            <li>
              <a href="/w" onClick={onCheckWalletClick} aria-haspopup="dialog">
                Check a wallet
              </a>
            </li>
            <li>
              <Link to="/check">Check before you buy</Link>
            </li>
            <li>
              <Link to="/watch">Watch</Link>
            </li>
            <li>
              <a href={`${home}#share`}>Share</a>
            </li>
          </ul>
          <ul className="sg-foot-learn">
            <li>
              <Link to="/how">How we calculate</Link>
            </li>
            <li>
              <a href={`${home}#research`}>What we found</a>
            </li>
            <li>
              <a href={`${home}#faq`}>Questions</a>
            </li>
          </ul>
        </nav>
        {page === "share" ? null : <TideNow />}
      </div>
      <div className="sg-wl-clip" data-testid="wl-clip">
        <p className="sg-wl-word sg-wl-ink">lowtide</p>
      </div>
      <div className="sg-wl-water" data-testid="wl-water">
        <div className="sg-wl-strip" aria-hidden="true">
          <span className="sg-wl-word sg-wl-glass" />
        </div>
        <div className="sg-foot-in sg-wl-credits">
          <p>
            <Credit balances lines />
          </p>
          <p>Estimates only. Not advice.</p>
        </div>
      </div>
    </footer>
  );
}
