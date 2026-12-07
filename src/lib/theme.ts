/**
 * Light and dark. One pick per device, shared by the landing and the app:
 * localStorage["lowtide-theme"] is "light" or "dark"; with no key the theme is Auto and follows the device.
 *
 * Working out the theme: a share page (/s/…) is always dark (it matches the card that was shared); otherwise the stored
 * pick; with no pick, the device's prefers-color-scheme. When storage cannot be read, dark (the look from before).
 *
 * THEME_HEAD_SCRIPT runs in the page head before the first paint (the root route renders it with the response's CSP
 * nonce), so the first paint is already in the right theme. It sets data-theme and color-scheme on <html> and owns the
 * theme-color tag. After hydration the root's useThemeSync keeps it right: Auto follows the device live, a pick made
 * in another tab follows here, and a move to or from a share page re-applies it.
 */

export const THEME_KEY = "lowtide-theme";
export type Theme = "light" | "dark";
/** What the person chose: Auto (no key), Light or Dark. */
export type ThemePick = "auto" | Theme;

import { setRevealOrigin, watchPresses } from "./theme-reveal";

const DARK_QUERY = "(prefers-color-scheme: dark)";
const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";

/**
 * The bar colour: the app's page is black in dark, the landing's (and How we calculate's and the share page's) is
 * #0C0D10; all are #FAFAF7 in light.
 */
export const THEME_COLOR = {
  app: { dark: "#000000", light: "#FAFAF7" },
  landing: { dark: "#0C0D10", light: "#FAFAF7" },
} as const;

/** A share page: always dark. */
export function isSharePath(path: string): boolean {
  return path.startsWith("/s/");
}

/** A stored value as a pick: anything but "light" or "dark" is Auto. */
export function pickOf(stored: string | null | undefined): ThemePick {
  return stored === "light" || stored === "dark" ? stored : "auto";
}

/**
 * The theme for a page. `pick` is null when storage could not be read (then dark). `deviceDark` is the device's
 * prefers-color-scheme, asked only on Auto.
 */
export function resolveTheme(path: string, pick: ThemePick | null, deviceDark: () => boolean): Theme {
  if (isSharePath(path)) return "dark";
  if (pick === null) return "dark";
  if (pick !== "auto") return pick;
  return deviceDark() ? "dark" : "light";
}

/** Pages in the landing's look, outside the app: the landing and How we calculate. */
export const SEA_PATHS: readonly string[] = ["/", "/how"];

export function themeColor(theme: Theme, path: string): string {
  return THEME_COLOR[SEA_PATHS.includes(path) || isSharePath(path) ? "landing" : "app"][theme];
}

/**
 * The head script: the same rules as resolveTheme and themeColor (the unit test runs both on the same cases). It also
 * puts the pick on <html> as data-pick, so the Appearance control shows it before the app's code runs.
 */
export const THEME_HEAD_SCRIPT =
  `(function(){var d=document,r=d.documentElement,p=location.pathname,t="dark",k="auto";` +
  `try{var s=localStorage.getItem(${JSON.stringify(THEME_KEY)});if(s==="light"||s==="dark")k=s;` +
  `if(p.indexOf("/s/")!==0)t=k!=="auto"?k:matchMedia(${JSON.stringify(DARK_QUERY)}).matches?"dark":"light"}catch(e){t="dark"}` +
  `r.setAttribute("data-theme",t);r.setAttribute("data-pick",k);r.style.colorScheme=t;` +
  `var m=d.querySelector('meta[name="theme-color"]');if(!m){m=d.createElement("meta");m.name="theme-color";d.head.appendChild(m)}` +
  `m.content=t==="light"?${JSON.stringify(THEME_COLOR.app.light)}:(${JSON.stringify(SEA_PATHS)}.indexOf(p)>=0||p.indexOf("/s/")===0)?${JSON.stringify(THEME_COLOR.landing.dark)}:${JSON.stringify(THEME_COLOR.app.dark)}})()`;

// ---------------------------------------------------------------- in the browser

/** The pick for this tab: read once from storage, then kept here (a pick still works when storage cannot be written). */
let current: ThemePick | null | undefined;
const listeners = new Set<() => void>();

function readStored(): ThemePick | null {
  try {
    return pickOf(window.localStorage.getItem(THEME_KEY));
  } catch {
    return null;
  }
}

/** The pick in this tab (null: storage could not be read, so the theme is dark and the control shows Auto). */
export function currentPick(): ThemePick | null {
  if (current === undefined) current = readStored();
  return current;
}

function deviceDark(): boolean {
  try {
    return window.matchMedia(DARK_QUERY).matches;
  } catch {
    return true;
  }
}

/** Put the theme for this page on <html> and in the theme-color tag. Returns it. */
export function applyTheme(path: string = window.location.pathname): Theme {
  const theme = resolveTheme(path, currentPick(), deviceDark);
  const root = document.documentElement;
  // The swap is instant: for the one style update that swaps it, no element runs its own colour transition (they
  // would trail it by up to 200 ms; under reduced motion everything has a tiny one).
  const swapping = root.getAttribute("data-theme") !== theme;
  if (swapping) {
    root.classList.add("lt-theme-swap");
    root.setAttribute("data-theme", theme);
  }
  root.setAttribute("data-pick", currentPick() ?? "auto");
  root.style.colorScheme = theme;
  if (swapping) {
    void document.body?.offsetWidth; // the style update, with the swap's class still on
    root.classList.remove("lt-theme-swap");
  }
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
  }
  const color = themeColor(theme, path);
  if (meta.content !== color) meta.content = color;
  return theme;
}

function notify() {
  listeners.forEach((f) => f());
}

export function subscribePick(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/**
 * The Appearance control's choice: Auto removes the key, Light or Dark sets it, and the page swaps at once: where the
 * browser has view transitions the new theme opens as a circle from the pressed control (theme-reveal.ts), and under
 * reduced motion it is simply there.
 */
export function setThemePick(pick: ThemePick): void {
  const swap = () => {
    current = pick;
    try {
      if (pick === "auto") window.localStorage.removeItem(THEME_KEY);
      else window.localStorage.setItem(THEME_KEY, pick);
    } catch {
      /* not kept after a reload; this tab still uses it */
    }
    applyTheme();
    notify();
  };
  const before = document.documentElement.getAttribute("data-theme");
  const after = resolveTheme(window.location.pathname, pick, deviceDark);
  let reduce = true;
  try {
    reduce = window.matchMedia(REDUCE_QUERY).matches;
  } catch {
    /* keep it still */
  }
  if (before !== after && !reduce && typeof document.startViewTransition === "function") {
    setRevealOrigin();
    document.startViewTransition(swap);
  } else swap();
}

/** The theme on <html> now (set by the head script, then applyTheme). */
export function currentTheme(): Theme {
  return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
}

/** Calls `f` whenever the theme on <html> changes, from any source (a pick, the device on Auto, another tab). */
export function subscribeTheme(f: () => void): () => void {
  const watch = new MutationObserver(f);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => watch.disconnect();
}

/** The landing's round button: the opposite of the theme on screen, as an explicit pick. */
export function toggleTheme(): void {
  setThemePick(currentTheme() === "dark" ? "light" : "dark");
}

/**
 * Keep the page's theme right after hydration: on Auto, follow the device as it changes; follow a pick made in another
 * tab; re-apply for `path` (a share page is always dark); note presses, for where the next swap's reveal starts.
 * Returns the function that stops it.
 */
export function watchTheme(path: () => string): () => void {
  const mq = window.matchMedia(DARK_QUERY);
  const onDevice = () => {
    if (currentPick() === "auto") applyTheme(path());
  };
  const onStorage = (e: StorageEvent) => {
    // key null: another tab cleared storage, so this one is back on Auto.
    if (e.key !== null && e.key !== THEME_KEY) return;
    current = pickOf(e.key === null ? null : e.newValue);
    applyTheme(path());
    notify();
  };
  mq.addEventListener("change", onDevice);
  window.addEventListener("storage", onStorage);
  const stopPresses = watchPresses();
  return () => {
    stopPresses();
    mq.removeEventListener("change", onDevice);
    window.removeEventListener("storage", onStorage);
  };
}
