/**
 * The landing page ("/"): when the tide goes out, you see what's really there.
 * Sections: top bar, hero, live quote strip, the tide story (research), the app in a lit panel, what it does,
 * three numbers, how we protect you, questions, the closing call to action and the footer.
 * Styles: landing.css (linked by the route). Scroll motion: scroll-scenes.ts. Live numbers: live.tsx.
 */
import { useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { EXAMPLE_ADDRESS } from "@/contracts/client";
import { AppPanel } from "./AppPanel";
import { Bento } from "./Bento";
import { SourceLine } from "./CreditLine";
import { Drain } from "./Drain";
import { quoteWindow } from "./format-time";
import { Hero, TopNav } from "./Hero";
import { IosInstallHint } from "./InstallHint";
import { LiveExampleProvider, quotesIn, useLive } from "./live";
import { startScrollScenes } from "./scroll-scenes";
import { Faq, FinalCta, Footer, Protect, ThreeNumbers } from "./Sections";
import { Ticker } from "./Ticker";

function Product() {
  const { report } = useLive();
  const r = report.state === "ready" ? report.data : null;
  const window_ = r?.progress.complete ? quoteWindow(r.quotedFrom, r.quotedTo) : null;
  const when = !r ? "" : !r.progress.complete ? ` · ${quotesIn(r)}, still checking` : window_ ? ` · quoted ${window_}` : "";
  return (
    <section id="the-app" className="lt-product" data-lt="product" aria-labelledby="lt-app-title">
      <div className="lt-pglow" aria-hidden="true" />
      <div className="lt-wrap">
        <p className="lt-kick">The app</p>
        <h2 id="lt-app-title" className="lt-h2">
          Your whole wallet, at low tide.
        </h2>
        <p className="lt-lead">One number you can trust, and the reason behind every token. In your browser, on desktop and phone.</p>
      </div>
      <div className="lt-pers">
        <AppPanel />
      </div>
      <SourceLine className="lt-src">
        {r ? (r.example?.label ?? "Example basket") : "Example basket · real tokens, example sizes, quoted live"}
        {when}
      </SourceLine>
      <div className="lt-product-cta">
        <Link to="/w/$address" params={{ address: EXAMPLE_ADDRESS }} className="lt-btn lt-btn-ghost">
          Open the example basket
        </Link>
      </div>
    </section>
  );
}

export function Landing() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    return startScrollScenes(el);
  }, []);

  return (
    <LiveExampleProvider>
      <div className="lt" ref={root}>
        <a href="#main" className="lt-skip">
          Skip to content
        </a>
        <div className="lt-grain" aria-hidden="true" />
        <TopNav />
        <main id="main">
          <Hero />
          <Ticker />
          <Drain />
          <Product />
          <Bento />
          <ThreeNumbers />
          <Protect />
          <Faq />
          <FinalCta />
        </main>
        <Footer />
        <IosInstallHint />
      </div>
    </LiveExampleProvider>
  );
}
