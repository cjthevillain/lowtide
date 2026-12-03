/**
 * Without JavaScript the live example never loads, so the landing's live slots (the hero peek, the S4 window's body and
 * the S7 share cards' middle) would keep their placeholders for ever. Instead each slot shows one still line.
 *
 * Both parts sit in <noscript>, so with JavaScript on the browser never draws them or reads them out: nothing changes.
 *  - NoScriptStyle: inside each slot (`.sg-live`), hides what is there but keeps its space, so the window keeps its
 *    height. An inline <style> is within the CSP as it is (style-src keeps 'unsafe-inline'; scripts stay nonce-only).
 *  - NoScriptLine: the line, centred over its slot. Its look is .sg-nojs in sea.css.
 */
export const NO_SCRIPT_LINE = "Live sell quotes load with JavaScript. Turn it on to see them.";

const CSS = [
  ".sg-live{position:relative}",
  ".sg-live>:not(noscript){visibility:hidden}",
  ".sg-live>noscript{display:contents}",
  // On desktop the loaded Wallet view is as tall as its table with the example basket's six tokens (24 + 425.5 + 28).
  "@media (min-width:1024px){.sg-win .sg-live{min-height:477.5px}}",
].join("");

/** Rendered once, inside the landing's root. */
export function NoScriptStyle() {
  return (
    <noscript>
      <style>{CSS}</style>
    </noscript>
  );
}

/** The last child of a live slot (an element with the `sg-live` class). */
export function NoScriptLine() {
  return (
    <noscript>
      <span className="sg-nojs">{NO_SCRIPT_LINE}</span>
    </noscript>
  );
}
