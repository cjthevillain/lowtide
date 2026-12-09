/**
 * The landing page ("/"), Sea glass: what’s your wallet really worth?
 * S1 hero and peek card, S2 what we found, S3 how it works, S4 the app, S5 what it does, S6 a few more things,
 * S7 share, S8 nothing hidden, S9 questions, S11 footer (there is no S10: S9 runs straight into the footer).
 * S1 is SeaHero.tsx, S4 SeaApp.tsx, S5 SeaChapters.tsx; the other sections have a file each in sections/.
 * Styles: sea.css (linked by the route), scoped to the .sg root: light when <html> has data-theme="light", dark when
 * it has data-theme="dark" (the visitor's pick, dark with none, or the device on Auto; the nav's ThemeButton switches
 * it). Without JavaScript it is dark. Live numbers: live.tsx (one example-basket snapshot).
 * The notch (notch/): a floating bar that follows the section being read, once the nav has scrolled away.
 * Motion: sea-motion.ts (the switch in the head, the reveals after hydration) and the motion part of sea.css.
 * Without JavaScript the live slots show one still line instead of placeholders (NoScript.tsx).
 */
import { IosInstallHint } from "./InstallHint";
import { LiveExampleProvider } from "./live";
import { NoScriptStyle } from "./NoScript";
import { SeaApp } from "./SeaApp";
import { SeaChapters } from "./SeaChapters";
import { Notch } from "./notch/Notch";
import { SeaHero, SeaNav } from "./SeaHero";
import { SeaFooter } from "./sections/Footer";
import { SeaHidden } from "./sections/Hidden";
import { SeaHow } from "./sections/How";
import { SeaMore } from "./sections/More";
import { SeaQuestions } from "./sections/Questions";
import { SeaResearch } from "./sections/Research";
import { SeaShare } from "./sections/Share";
import { useMotionSwitch, useReveals } from "./sea-motion";

export function Landing() {
  useMotionSwitch();
  useReveals();
  return (
    <LiveExampleProvider recorded>
      <div className="sg">
        <NoScriptStyle />
        <a href="#main" className="sg-skip">
          Skip to content
        </a>
        <SeaNav />
        <Notch />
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
