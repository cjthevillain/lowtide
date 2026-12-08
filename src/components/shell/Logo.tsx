/**
 * The Vessel lockup ("lowtide") at the top of the sidebar, the same mark as the landing's nav: the light wordmark on
 * dark, the ink one on light, since the light wordmark would vanish there. Both images are in the page and CSS shows
 * the one for the theme (styles.css), so it never flashes.
 */
const HEIGHT = 32;
const WIDTH = Math.round((561 / 160) * HEIGHT);

export function Logo() {
  // Lazy: phones hide the sidebar, so they never fetch it (and the page does not preload it). The hidden one is never
  // fetched either.
  const common = { width: WIDTH, height: HEIGHT, decoding: "async", loading: "lazy" } as const;
  return (
    <>
      <img {...common} src="/brand/lockup.svg" alt="Lowtide" className="lt-logo-lit" />
      <img {...common} src="/brand/lockup-ink.svg" alt="Lowtide" className="lt-logo-ink" />
    </>
  );
}
