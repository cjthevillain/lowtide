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
