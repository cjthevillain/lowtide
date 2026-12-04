/**
 * Without JavaScript the live example never loads, so the landing's live slots (the hero peek, the S4 window's body,
 * the S7 share cards' middle and the S8 receipt) would keep their placeholders for ever. Instead each slot shows one
 * still line, the hero's Example chip is not shown, the S4 source line says the quotes load with JavaScript, and the
 * footer's "Low tide now" line is not shown.
 *
 * All of it sits in <noscript>, so with JavaScript on the browser never draws it or reads it out: nothing changes.
 *  - NoScriptStyle: inside each slot (`.sg-live`), hides what is there but keeps its space, so the window keeps its
 *    height; hides the chip and the words that only hold with JavaScript (`.sg-js`). An inline <style> is within the
 *    CSP as it is (style-src keeps 'unsafe-inline'; scripts stay nonce-only).
 *  - NoScriptLine: the line, centred over its slot. Its look is .sg-nojs in sea.css.
 *  - NoScriptSwap: words with JavaScript, and the words that stand in for them without it.
 * No slot is ever marked busy in the server HTML: aria-busy is set from the browser (useLiveBusy in live.tsx).
 */
export const NO_SCRIPT_LINE = "Live sell quotes load with JavaScript. Turn it on to see them.";

const CSS = [
  ".sg-live{position:relative}",
  ".sg-live>:not(noscript){visibility:hidden}",
  ".sg-live>noscript{display:contents}",
  // On desktop the loaded Wallet view is as tall as its table with the example basket's six tokens: 24 + a 36 px head
  // and six 64 px rows + 28.
  "@media (min-width:1024px){.sg-win .sg-live{min-height:472px}}",
  // The hero's Example chip, and words that only hold with JavaScript.
  ".sg-hchip,.sg-js{display:none}",
  // The receipt's "Asking for live sell quotes…" never comes true without JavaScript.
  ".sg-rc-wait{display:none}",
  // The footer's "Low tide now" line needs the live example: not shown at all, and its space goes too.
  ".sg-wl-now{display:none}",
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

/** `js` as it is with JavaScript on; without JavaScript, `off` in its place. */
export function NoScriptSwap({ js, off }: { js: string; off: string }) {
  return (
    <>
      <span className="sg-js">{js}</span>
      <noscript>{off}</noscript>
    </>
  );
}
