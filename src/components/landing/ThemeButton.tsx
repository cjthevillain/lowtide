/**
 * The landing's light and dark switch (K1 A): a 44 px round button just left of Connect wallet. It shows where a tap
 * takes you, a moon on a light page and a sun on a dark one, and sets the other theme as an explicit pick, which the
 * app uses too (src/lib/theme.ts). The icon follows <html data-theme> in CSS, so the first paint is already right;
 * aria-pressed and the tip come in once the page's code runs. Without JavaScript it cannot work, so it is not shown
 * (.sg-js, NoScript.tsx) and the page follows the device.
 */
import { useState, useSyncExternalStore } from "react";
import { currentTheme, subscribeTheme, toggleTheme } from "@/lib/theme";

const ICON = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

export function ThemeButton() {
  const theme = useSyncExternalStore(subscribeTheme, currentTheme, () => null);
  // The tip goes away on Escape until the pointer leaves or the focus moves on.
  const [tipOff, setTipOff] = useState(false);
  // A tap never shows the tip (some phones keep a hover after a tap): it waits for a mouse or the keyboard again.
  const [tapped, setTapped] = useState(false);
  const dark = theme === "dark";
  return (
    <>
      <button
        type="button"
        className="sg-theme sg-js"
        aria-label="Dark mode"
        aria-pressed={theme === null ? undefined : dark}
        onClick={toggleTheme}
        onKeyDown={(e) => e.key === "Escape" && setTipOff(true)}
        onPointerDown={(e) => setTapped(e.pointerType !== "mouse")}
        onPointerEnter={(e) => e.pointerType === "mouse" && setTapped(false)}
        onPointerLeave={() => setTipOff(false)}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && setTapped(false)}
        onBlur={() => setTipOff(false)}
        data-testid="theme-button"
      >
        <svg className="sg-theme-moon" {...ICON}>
          <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />
        </svg>
        <svg className="sg-theme-sun" {...ICON}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
        </svg>
      </button>
      {/* Beside the button, not in it: the button's name stays "Dark mode" alone. */}
      {theme !== null && !tipOff && !tapped && (
        <span className="sg-tip" aria-hidden data-testid="theme-tip">
          {dark ? "Switch to light" : "Switch to dark"}
        </span>
      )}
    </>
  );
}
