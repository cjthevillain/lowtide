/** The Vessel lockup ("lowtide"), drawn for dark surfaces. 32 px high and up uses the lit version (brand notes). */
export function Logo({ height = 32, lazy = false }: { height?: number; lazy?: boolean }) {
  const width = Math.round((561 / 160) * height);
  // `lazy` for the sidebar copy: phones hide the sidebar, so they never fetch it (and the page does not preload it).
  return (
    <img
      src={height >= 32 ? "/brand/lockup.svg" : "/brand/lockup-flat.svg"}
      width={width}
      height={height}
      alt="Lowtide"
      decoding="async"
      loading={lazy ? "lazy" : undefined}
    />
  );
}
