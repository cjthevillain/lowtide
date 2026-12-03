/**
 * The Vessel lockup for the landing nav, drawn inline so it can play its intro once: the liquid drains from the
 * on-screen line down to the real line and settles, a light sweeps across the glass, then the wordmark resolves.
 * Geometry and timing follow the logo prototype (vessel 512 units, lockup 561 x 160). The motion is plain CSS
 * (keyframes in landing.css), so it starts with the first paint, plays once and is off under reduced motion. Its last
 * frame is the static lockup in public/brand/lockup.svg.
 *
 * Render it once per page: the gradient and clip ids are fixed.
 */
const WORD_PATHS: [number, string][] = [
  [0, "M0 -144V-34A34 34 0 0 0 34 0H41V-19H34A15 15 0 0 1 19 -34V-144Z"],
  [51, "M0 -50a52 52 0 1 0 104 0a52 52 0 1 0 -104 0ZM17 -50a35 35 0 1 1 70 0a35 35 0 1 1 -70 0Z"],
  [163, "M0 -100H18.2L49.2 0H31Z"],
  [163, "M62 -100H80.2L49.2 0H31Z"],
  [163, "M62 -100H80.2L111.2 0H93Z"],
  [163, "M124 -100H142.2L111.2 0H93Z"],
  [332.2, "M0 -130V-34A34 34 0 0 0 34 0H41V-19H34A15 15 0 0 1 19 -34V-130Z"],
  [332.2, "M-19 -100H43V-81H-19Z"],
  [392.2, "M0 -100H19V0H0Z"],
  [392.2, "M-2 -131a11.5 11.5 0 1 0 23 0a11.5 11.5 0 1 0 -23 0Z"],
  [435.2, "M0 -50a52 52 0 1 0 104 0a52 52 0 1 0 -104 0ZM17 -50a35 35 0 1 1 70 0a35 35 0 1 1 -70 0Z"],
  [435.2, "M85 -144H104V0H85Z"],
  [560.2, "M96.44 -23A52 52 0 1 1 103.12 -40.5H18.31A35 35 0 0 0 74.27 -23ZM18.31 -59.5H85.69A35 35 0 0 0 18.31 -59.5Z"],
];

export function VesselLockup({ title = "Lowtide" }: { title?: string }) {
  return (
    <svg className="lv" viewBox="0 0 561 160" width="140" height="40" role="img" aria-label={title} focusable="false">
      <defs>
        <radialGradient id="lv-b" cx="0.34" cy="0.22" r="0.95">
          <stop offset="0" stopColor="#2A3D49" />
          <stop offset="0.45" stopColor="#0E161B" />
          <stop offset="1" stopColor="#030506" />
        </radialGradient>
        <linearGradient id="lv-r" x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.95" />
          <stop offset="0.42" stopColor="#BFEFFF" stopOpacity="0.22" />
          <stop offset="0.7" stopColor="#62E0FF" stopOpacity="0.35" />
          <stop offset="1" stopColor="#8FEAFF" stopOpacity="0.95" />
        </linearGradient>
        <linearGradient id="lv-l" x1="0" y1="338" x2="0" y2="449" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#7CE6FF" />
          <stop offset="0.45" stopColor="#38C2EA" />
          <stop offset="1" stopColor="#0B6485" />
        </linearGradient>
        <linearGradient id="lv-s" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#8DEAFF" />
          <stop offset="0.36" stopColor="#E4FAFF" />
          <stop offset="0.62" stopColor="#A5EEFF" />
          <stop offset="1" stopColor="#63DDFB" />
        </linearGradient>
        <radialGradient id="lv-k" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.7" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="lv-sw" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.38" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id="lv-c">
          <circle cx="256" cy="256" r="193" />
        </clipPath>
        <clipPath id="lv-c0">
          <circle cx="256" cy="256" r="206" />
        </clipPath>
        {/* Below the resting water line: the inner shading lives only in the liquid. */}
        <clipPath id="lv-cl">
          <path d="M81.29 338A174.71 17.47 0 0 1 430.71 338V512H81.29Z M0 338H512V512H0Z" />
        </clipPath>
        <filter id="lv-f3" x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
        <filter id="lv-f8" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="9" />
        </filter>
        <filter id="lv-f16" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="16" />
        </filter>
      </defs>
      <g transform="translate(0 16) scale(0.25)">
        <g className="lv-mark">
          <g className="lv-appear">
            <circle cx="256" cy="256" r="206" fill="url(#lv-b)" />
            <g clipPath="url(#lv-c)">
              <ellipse className="lv-level" cx="256" cy="332" rx="157.24" ry="70" fill="#62E0FF" opacity="0.16" filter="url(#lv-f16)" />
              <path className="lv-tideline" d="M76.14 186A179.86 13 0 0 0 435.86 186" fill="none" stroke="#DFF8FF" strokeWidth="2.5" opacity="0.1" />
              <rect className="lv-level" x="0" y="338" width="512" height="280" fill="url(#lv-l)" />
              <g clipPath="url(#lv-cl)">
                <circle cx="256" cy="256" r="193" fill="none" stroke="#03222E" strokeWidth="44" opacity="0.55" filter="url(#lv-f16)" />
                <ellipse cx="256" cy="427" rx="120" ry="40" fill="url(#lv-k)" opacity="0.75" />
              </g>
              <g className="lv-level">
                <g className="lv-surf">
                  <ellipse cx="256" cy="338" rx="174.71" ry="17.47" fill="url(#lv-s)" />
                  <ellipse cx="256" cy="338" rx="174.71" ry="17.47" fill="none" stroke="#FFFFFF" strokeOpacity="0.85" strokeWidth="1.5" />
                </g>
              </g>
            </g>
            <circle cx="256" cy="256" r="203" fill="none" stroke="url(#lv-r)" strokeWidth="6" />
            <circle cx="256" cy="256" r="193" fill="none" stroke="#FFFFFF" strokeOpacity="0.10" strokeWidth="1.5" />
            <path d="M391.83,406.86 A203 203 0 0 1 120.17,406.86" fill="none" stroke="#62E0FF" strokeWidth="9" strokeLinecap="round" opacity="0.8" filter="url(#lv-f8)" />
            <path d="M104.35,188.48 A166 166 0 0 1 215.84,94.93" fill="none" stroke="#FFFFFF" strokeWidth="11" strokeLinecap="round" opacity="0.92" filter="url(#lv-f3)" />
            <g clipPath="url(#lv-c)">
              <ellipse cx="190" cy="150" rx="150" ry="74" transform="rotate(-38 190 150)" fill="url(#lv-k)" opacity="0.2" />
            </g>
            <path d="M92.04,230.03 A166 166 0 0 1 94.93,215.84" fill="none" stroke="#FFFFFF" strokeWidth="9" strokeLinecap="round" opacity="0.7" filter="url(#lv-f3)" />
            <g clipPath="url(#lv-c0)">
              <rect className="lv-sweep" x="-200" y="0" width="120" height="512" fill="url(#lv-sw)" />
            </g>
          </g>
        </g>
      </g>
      <g transform="translate(158 110) scale(0.6)">
        <g className="lv-word" fill="#F4F4F6">
          {WORD_PATHS.map(([x, d], i) => (
            <path key={i} transform={`translate(${x} 0)`} fillRule="evenodd" d={d} />
          ))}
        </g>
      </g>
    </svg>
  );
}
