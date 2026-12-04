/**
 * The Vessel lockup ("lowtide"). On dark: the lit version from 32 px high and up, the flat one below (brand notes). On
 * light: the ink version (the flat lockup with an ink wordmark and deep-ice water), since the light wordmark would
 * vanish there. Both images are in the page and CSS shows the one for the theme (styles.css), so it never flashes.
 */
export function Logo({ height = 32, lazy = false }: { height?: number; lazy?: boolean }) {
  const width = Math.round((561 / 160) * height);
  // `lazy` for the sidebar copy: phones hide the sidebar, so they never fetch it (and the page does not preload it).
  // The hidden one is never fetched either while it is lazy.
  const common = { width, height, decoding: "async", loading: lazy ? "lazy" : undefined } as const;
  return (
    <>
      <img {...common} src={height >= 32 ? "/brand/lockup.svg" : "/brand/lockup-flat.svg"} alt="Lowtide" className="lt-logo-lit" />
      <img {...common} src="/brand/lockup-ink.svg" alt="Lowtide" className="lt-logo-ink" />
    </>
  );
}
