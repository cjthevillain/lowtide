/**
 * The closing tide photo of the share page (/s/$pct), as public/landing holds it. AVIF first, WebP next, JPEG last.
 * Wide screens get the full scene (3840:2172); phones (up to 700 px) get its own crop.
 */
export type TideName = "cta";

/** Phones (up to 700 px wide). */
export const PHONE_MEDIA = "(max-width: 700px)";
/** The wide photo is drawn at least 1280 px wide (see .lt-final in landing.css). */
export const WIDE_SIZES = "(max-width: 1280px) 1280px, 100vw";

const wide = (ext: string) => `/landing/cta-tide-1920.${ext} 1920w, /landing/cta-tide-3840.${ext} 3840w`;
const phone = (ext: string) => `/landing/cta-m-720.${ext} 720w, /landing/cta-m-1080.${ext} 1080w`;

export type TideSources = {
  phoneAvif: string;
  phoneWebp: string;
  phoneJpeg: string;
  phoneSizes: string;
  wideAvif: string;
  wideWebp: string;
  fallback: string;
};

export function tideSources(): TideSources {
  return {
    phoneAvif: phone("avif"),
    phoneWebp: phone("webp"),
    phoneJpeg: "/landing/cta-m-720.jpg 720w",
    phoneSizes: "100vw",
    wideAvif: wide("avif"),
    wideWebp: wide("webp"),
    fallback: "/landing/cta-tide-1920.jpg",
  };
}
