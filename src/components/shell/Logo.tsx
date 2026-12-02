/** The Vessel lockup ("lowtide"), drawn for dark surfaces. 32 px high and up uses the lit version (brand notes). */
export function Logo({ height = 32 }: { height?: number }) {
  const width = Math.round((561 / 160) * height);
  return <img src={height >= 32 ? "/brand/lockup.svg" : "/brand/lockup-flat.svg"} width={width} height={height} alt="Lowtide" decoding="async" />;
}
