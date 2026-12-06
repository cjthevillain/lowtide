/** The Midnight top bar of the share page (/s/$pct). The landing has its own Sea glass nav (SeaHero.tsx). */
import { Link } from "@tanstack/react-router";
import { NavConnect } from "./NavConnect";

export function TopNav() {
  return (
    <header className="lt-top">
      <nav className="lt-nav lt-wrap" aria-label="Site">
        <a href="/" className="lt-logo" aria-label="Lowtide home">
          <img src="/brand/lockup.svg" width={112} height={32} alt="Lowtide" />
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
