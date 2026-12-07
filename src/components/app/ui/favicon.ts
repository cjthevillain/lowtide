/** The tab's favicon with its water at the page's % real (tab.ts loads this once there is a level to draw). */

/** The water in the favicon's ring for a share `p` from 0 to 1: a chord across the inner circle, or none. */
export function faviconWater(p: number): string | null {
  if (p <= 0.005) return null;
  if (p >= 0.995) return "M6.9 16a9.1 9.1 0 1 0 18.2 0a9.1 9.1 0 1 0 -18.2 0Z";
  const y = 16 + 9.1 - 18.2 * p;
  const dx = Math.sqrt(9.1 ** 2 - (y - 16) ** 2);
  const n = (v: number) => String(Math.round(v * 100) / 100);
  return `M${n(16 + dx)} ${n(y)}H${n(16 - dx)}A9.1 9.1 0 ${y < 16 ? 1 : 0} 0 ${n(16 + dx)} ${n(y)}Z`;
}

/** The favicon (tile and ring as in public/brand/favicon.svg) with its water at `p`. */
export function faviconSvg(p: number): string {
  const water = faviconWater(p);
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">' +
    '<rect width="32" height="32" rx="7" fill="#101114"/>' +
    '<path fill="#FFFFFF" fill-rule="evenodd" d="M4.5 16a11.5 11.5 0 1 0 23 0a11.5 11.5 0 1 0 -23 0ZM7.1 16a8.9 8.9 0 1 1 17.8 0a8.9 8.9 0 1 1 -17.8 0Z"/>' +
    (water ? `<path fill="#62E0FF" d="${water}"/>` : "") +
    "</svg>"
  );
}
