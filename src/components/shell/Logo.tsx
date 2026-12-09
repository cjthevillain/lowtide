/**
 * The Vessel lockup ("lowtide"), the same mark as the landing's nav: 32 px tall at the top of the sidebar, 28 at the
 * foot of phone pages (AppearanceRow). The light wordmark on dark, the ink one on light, since the light wordmark
 * would vanish there. Both images are in the page and CSS shows the one for the theme (styles.css), so it never
 * flashes.
 */
export function Logo({ height = 32 }: { height?: number }) {
  // Lazy: the sidebar's is never fetched on phones, the foot's only once it is near the screen, and the hidden theme's
  // never.
  const common = {
    width: Math.round((561 / 160) * height),
    height,
    decoding: "async",
    loading: "lazy",
  } as const;
  return (
    <>
      <img {...common} src="/brand/lockup.svg" alt="Lowtide" className="lt-logo-lit" />
      <img {...common} src="/brand/lockup-ink.svg" alt="Lowtide" className="lt-logo-ink" />
    </>
  );
}
