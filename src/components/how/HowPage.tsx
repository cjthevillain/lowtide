/**
 * How we calculate ("/how"): a page of its own in the landing's Sea glass look, outside the app shell, with the
 * landing's nav (the logo, theme button and Connect wallet, no section links) and footer. The contents are the page's
 * navigation. The hero, then the contents (a sticky column from 1280 px, a sticky chip row below) beside
 * the sections: the worked example first (live from the landing's example-basket snapshot), then what each number
 * means, the sources, the status words, freshness, missing data and limits.
 * Styles: sea.css (the landing's, for the nav, footer, pills and colours) and how.css, both linked by the route.
 */
import { COINGECKO_API_URL } from "@/contracts/client";
import { CREDIT_TEXT } from "@/components/Attribution";
import { LiveExampleProvider } from "@/components/landing/live";
import { NoScriptStyle } from "@/components/landing/NoScript";
import { SeaNav } from "@/components/landing/SeaHero";
import { SeaFooter } from "@/components/landing/sections/Footer";
import { useMotionSwitch, useReveals } from "@/components/landing/sea-motion";
import { Contents } from "./Contents";
import {
  FreshnessSection,
  LimitsSection,
  MissingSection,
  NumbersSection,
  SourcesSection,
  StatusSection,
} from "./HowSections";
import { WorkedExample } from "./WorkedExample";

const PROVIDER = "CoinGecko API";
const LEAD = CREDIT_TEXT.slice(0, CREDIT_TEXT.length - PROVIDER.length);

/** "Powered by CoinGecko API · Sell quotes: Jupiter · Balances: Solana"; two lines on phones, broken after the credit. */
function HeroCredit() {
  return (
    <p className="hw-credit" data-testid="attribution">
      <span>
        {LEAD}
        <a href={COINGECKO_API_URL} target="_blank" rel="noopener noreferrer">
          {PROVIDER}
        </a>
      </span>
      <span className="hw-credit-dot"> · </span>
      <span>Sell quotes: Jupiter · Balances: Solana</span>
    </p>
  );
}

export function HowPage() {
  useMotionSwitch();
  useReveals();
  return (
    <LiveExampleProvider>
      <div className="sg hw">
        <NoScriptStyle />
        <a href="#main" className="sg-skip">
          Skip to content
        </a>
        <SeaNav page="how" />
        <main id="main">
          <header className="hw-hero">
            <h1 className="hw-h1">How we calculate</h1>
            <p className="hw-hero-lead">
              Lowtide puts two numbers side by side: what your tokens are worth on screen, and what selling them right
              now would really pay out. Here is how we get each one, and what we can’t know.
            </p>
            <HeroCredit />
          </header>
          <div className="hw-body">
            <Contents />
            <div className="hw-main">
              <WorkedExample />
              <NumbersSection />
              <SourcesSection />
              <StatusSection />
              <FreshnessSection />
              <MissingSection />
              <LimitsSection />
            </div>
          </div>
        </main>
        <SeaFooter page="how" />
      </div>
    </LiveExampleProvider>
  );
}
