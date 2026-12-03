/**
 * The landing page ("/"), Sea glass: what is your wallet really worth?
 * S1 hero and peek card, S2 what we found, S3 how it works, S4 the app, S5 what it does, S6 a few more things,
 * S7 share, S8 nothing hidden, S9 questions, S11 footer (no S10: the final call was removed on 3 Dec).
 * Styles: sea.css (linked by the route), scoped to the .sg root: light by default, dark under
 * prefers-color-scheme: dark. Live numbers: live.tsx (one example-basket snapshot).
 * Motion: sea-motion.ts (the switch in the head, the reveals after hydration) and the motion part of sea.css.
 * Without JavaScript the live slots show one still line instead of placeholders (NoScript.tsx).
 */
import { IosInstallHint } from "./InstallHint";
import { LiveExampleProvider } from "./live";
import { NoScriptStyle } from "./NoScript";
import { SeaApp } from "./SeaApp";
import { SeaChapters } from "./SeaChapters";
import { SeaHero, SeaNav } from "./SeaHero";
import { SeaFooter, SeaHidden, SeaHow, SeaMore, SeaQuestions, SeaResearch, SeaShare } from "./SeaSections";
import { useMotionSwitch, useReveals } from "./sea-motion";

export function Landing() {
  useMotionSwitch();
  useReveals();
  return (
    <LiveExampleProvider>
      {/* The dark theme's bar colour; the light one is in the route's head (React keeps both in <head>). */}
      <meta name="theme-color" content="#0C0D10" media="(prefers-color-scheme: dark)" />
      <div className="sg">
        <NoScriptStyle />
        <a href="#main" className="sg-skip">
          Skip to content
        </a>
        <SeaNav />
        <main id="main">
          <SeaHero />
          <SeaResearch />
          <SeaHow />
          <SeaApp />
          <SeaChapters />
          <SeaMore />
          <SeaShare />
          <SeaHidden />
          <SeaQuestions />
        </main>
        <SeaFooter />
        <IosInstallHint />
      </div>
    </LiveExampleProvider>
  );
}
