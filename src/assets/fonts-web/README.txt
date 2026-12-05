Latin subset of Geist (variable wght 100-900), SIL OFL 1.1 (see ../fonts/OFL.txt).
Made from the @fontsource-variable/geist latin-wght-normal woff2 with the subset-font tool (HarfBuzz), keeping ASCII
U+0020-007E plus U+00A0, U+00B7, U+00D7, U+2013-2014, U+2018-2019, U+201C-201D, U+2022, U+2026, U+2191, U+2193, U+2212.
It keeps the OpenType features ccmp dnom frac liga locl numr pnum tnum (tabular figures) and kern.
The unicode-range in src/styles.css must match. Other characters outside the subset fall back to the system font, except the two in geist-symbols.woff2 below.

geist-symbols.woff2: the two glyphs "→" (U+2192) and "≈" (U+2248), variable wght 100-900, from Geist-Variable.woff2
in the geist npm package 1.9.2 (font Version 1.900, SIL OFL 1.1), made with fontTools pyftsubset
--unicodes=U+2192,U+2248 --flavor=woff2 --layout-features='' --no-hinting. It is a second @font-face of the Geist
family at the end of src/styles.css with unicode-range U+2192, U+2248; being this small, the build inlines it into the
stylesheet (font-src allows data:).

Landing page only (src/components/landing/sea.css, linked by the "/" route; not preloaded, font-display: swap):

geist-mono-subset.woff2: Geist Mono Regular (weight 400) for the landing's labels and kickers, SIL OFL 1.1 (see
GeistMono-OFL.txt). From GeistMono-Regular.woff2 in the geist npm package 1.9.2, subset with the subset-font tool
(HarfBuzz) to U+0020-007E, U+00A0, U+00B7, U+2013-2014, U+2019, U+2212. The unicode-range in sea.css must match.

geist-landing-symbols.woff2: the two Geist glyphs "¢" (U+00A2) and "÷" (U+00F7) the shared subset lacks, variable
wght 100-900, from Geist-Variable.woff2 in the same package, subset the same way. It is the "Geist Sea" @font-face in
sea.css with unicode-range U+00A2, U+00F7; the build inlines it into the stylesheet. The wallet page's first-visit
guide (src/components/app/guide/FirstVisitGuide.tsx, loaded only when it shows) adds the same file as a Geist face for
U+00F7 only, through the FontFace API, for its "If sold now ÷ On screen".
