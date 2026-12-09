/**
 * The landing's S8 "How we calculate" ("Three numbers. Nothing hidden."): the example snapshot's receipt, and what
 * Lowtide does and doesn't do. Its anchor, #how-we-calculate, is where every "How we calculate" nav link lands (the
 * landing's nav and notch, the app's "?"); its own link leads on to the full method on /how.
 */
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { NOT_AVAILABLE, type WalletReport } from "@/contracts/client";
import { formatLoss, moneyShown, pctRealLabel } from "@/lib/format";
import { LocalStamp, LocalTime } from "@/components/app/ui/LocalTime";
import { Credit } from "../CreditLine";
import { quotesIn, useLive, useLiveBusy, type Live } from "../live";
import { NoScriptLine } from "../NoScript";
import { ArrowIcon, money } from "../SeaParts";
import { quotedAt } from "../sea-view";

function Receipt({ report }: { report: Live<WalletReport> }) {
  const busy = useLiveBusy();
  const r = report.state === "ready" ? report.data : null;
  const t = r?.totals;
  // On screen − Price slips − No buyers = If sold now, to the cent as shown.
  const shown = t ? moneyShown(t, r?.holdings) : null;
  const loading = report.state === "loading";
  // The placeholders: 80 wide; below 390 the three money rows take 64, close to the loaded values, so the labels
  // wrap the same way loading and loaded.
  const v = (node: ReactNode, money = false) =>
    loading ? <span className={`sg-skel sg-skel-dk sg-rc-sk${money ? " sg-rc-sk-m" : ""}`} /> : node;
  const at = r ? quotedAt(r) : null;
  const p = t?.pctReal;
  const about = p && "priceLag" in p ? p.priceLag : false;
  const loss = (x: number | null | undefined) => (x == null ? NOT_AVAILABLE : formatLoss(x));
  return (
    <div className="sg-receipt sg-live" data-testid="receipt" data-reveal="group" aria-busy={busy}>
      <p className="sg-rc-head" data-ri="0">
        <span>Example basket</span>
        <span>
          {at && r?.progress.complete ? (
            <>
              <span className="sg-only-d">
                <LocalStamp iso={at} />
              </span>
              <span className="sg-only-m">
                <LocalTime iso={at} />
              </span>
            </>
          ) : r ? (
            quotesIn(r)
          ) : loading ? (
            <span className="sg-rc-wait">Asking for live sell quotes…</span>
          ) : (
            NOT_AVAILABLE
          )}
        </span>
      </p>
      <dl className="sg-rc">
        <div data-ri="1">
          <dt>
            On screen<small className="sg-only-d">Your balance × the CoinGecko price</small>
          </dt>
          <dd>{v(money(shown?.onScreen ?? null), true)}</dd>
        </div>
        <div className="sg-rc-gap" data-ri="2">
          <dt>
            <i className="sg-dot-s" aria-hidden="true" />
            Price slips as you sell
          </dt>
          <dd className="sg-rc-slip">{v(loss(shown?.priceSlips), true)}</dd>
        </div>
        <div className="sg-rc-gap" data-ri="3">
          <dt>
            <i className="sg-dot-n" aria-hidden="true" />
            No buyers right now
          </dt>
          <dd className="sg-rc-none">{v(loss(shown?.noBuyers), true)}</dd>
        </div>
        {/* The dashed line draws first (sea.css), then If sold now and % real print under it. */}
        <div className="sg-rc-big sg-rc-rule">
          <dt data-ri="0" className="sg-rc-after">
            If sold now<small className="sg-only-d">Live Jupiter sell quotes for each whole bag</small>
          </dt>
          <dd data-ri="0" className="sg-rc-after">
            {v(money(shown?.ifSoldNow ?? null))}
          </dd>
        </div>
        <div className="sg-rc-big sg-rc-after" data-ri="1">
          <dt>
            % real<small className="sg-only-d">If sold now ÷ on screen</small>
          </dt>
          <dd className="sg-rc-pct">{v(p?.value == null ? NOT_AVAILABLE : `${pctRealLabel(p.value, about)}%`)}</dd>
        </div>
      </dl>
      {/* The parts are rounded so they add up to the total (largest remainder), so one line says both, at every width. */}
      <p className="sg-rc-note sg-rc-after" data-ri="2">
        Rounded to the cent. The parts add up to the total.
      </p>
      <NoScriptLine />
    </div>
  );
}

function Tick() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  );
}
function Cross() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export function SeaHidden() {
  const { report } = useLive();
  const link = (
    <Link to="/how" className="sg-link sg-link-band">
      Read how we calculate <ArrowIcon />
    </Link>
  );
  return (
    <section id="how-we-calculate" className="sg-sec sg-hidden" aria-labelledby="sg-hidden-title" data-testid="s8">
      <div className="sg-in">
        <div className="sg-band" data-reveal="self">
          <div className="sg-band-top">
            <div className="sg-band-text" data-reveal="group">
              <h2 id="sg-hidden-title" className="sg-h2 sg-h2-band" data-ri="0">
                Three numbers. Nothing hidden.
              </h2>
              <p className="sg-lead" data-ri="1">
                <span className="sg-only-d">
                  Every figure carries its source and the time it was quoted. These are estimates, not advice.
                </span>
                <span className="sg-only-m">
                  Every figure carries its source and the time it was quoted. Estimates, not advice.
                </span>
              </p>
              <span className="sg-only-d" data-ri="2">
                {link}
              </span>
            </div>
            <Receipt report={report} />
          </div>
          <div className="sg-dodont" data-reveal="group">
            <div className="sg-do" data-ri="0">
              <h3>We do</h3>
              <ul>
                <li>
                  <Tick />
                  Read your public balances
                </li>
                <li>
                  <Tick />
                  Show sell quotes; any sale happens on Jupiter
                </li>
              </ul>
            </div>
            <div className="sg-dont" data-ri="1">
              <h3>We don’t</h3>
              <ul>
                <li>
                  <Cross />
                  Ask you to sign anything
                </li>
                <li>
                  <Cross />
                  Keep a checked wallet past 10 minutes, unless you watch it
                </li>
              </ul>
            </div>
          </div>
          <span className="sg-only-m">{link}</span>
          <p className="sg-src sg-src-band">
            <Credit balances lines />
          </p>
        </div>
      </div>
    </section>
  );
}
