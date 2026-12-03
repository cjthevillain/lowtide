/**
 * The hero: the tide behind the headline, the proof pill, the paste box and the credit (motion spec 1, 2, 6). The tide
 * is the shore loop, full-bleed under a scrim (HERO_MOTION "video"), or the moonlit still with its horizon, glow and
 * light sweep ("water", "still"): see hero-motion.ts.
 */
import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { AddressForm } from "./AddressForm";
import { Credit } from "./CreditLine";
import { HERO_MOTION } from "./hero-motion";
import { HeroMotion } from "./HeroMotion";
import { RESEARCH } from "./research";
import { HeroPoster, TidePicture } from "./TidePicture";
import { VesselLockup } from "./VesselLockup";

/**
 * The nav's "Connect wallet": the app's real connect sheet. Nothing of it is in the landing's first load: the first
 * tap loads the light connect module, which loads the wallet code (pointing at the button starts that early). Once a
 * wallet connects, its report opens. Connecting reads the address only.
 */
const loadConnect = () => import("@/components/app/wallet/connect");

function NavConnect() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const open = async () => {
    setBusy(true);
    setFailed(false);
    const ok = await loadConnect().then(
      (m) =>
        m.openConnect({
          onConnected: (address) => void navigate({ to: "/w/$address", params: { address } }),
          onPasteInstead: () => void navigate({ to: "/w" }),
        }),
      () => false,
    );
    setBusy(false);
    setFailed(!ok);
  };
  return (
    <>
      <button
        type="button"
        className="lt-btn"
        aria-busy={busy || undefined}
        onClick={() => void open()}
        onPointerEnter={() => void loadConnect()}
        onFocus={() => void loadConnect()}
        data-testid="nav-connect"
      >
        {failed ? "Try again" : "Connect wallet"}
      </button>
      <p role="status" className="lt-sr">
        {failed ? "Wallets did not load. Check the connection and try again." : ""}
      </p>
    </>
  );
}

/** Top bar over the hero. */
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
        <NavConnect />
      </nav>
    </header>
  );
}

/** The shore loop over its poster, edge to edge, and the scrim that keeps the copy on near-black. */
function ShoreScene() {
  return (
    <div className="lt-scene" aria-hidden="true">
      <div className="lt-scene-in" data-lt="tide-in">
        <HeroPoster />
        <HeroMotion />
      </div>
      <div className="lt-vig" />
    </div>
  );
}

/** The moonlit still (with the water shader over it in "water"), its horizon line, glow and light sweep. */
function StillScene() {
  return (
    <>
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
    </>
  );
}

export function Hero() {
  const shore = HERO_MOTION === "video";
  return (
    <section className={shore ? "lt-hero lt-hero-shore" : "lt-hero"} data-lt="hero" aria-labelledby="lt-title">
      {shore ? <ShoreScene /> : <StillScene />}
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
