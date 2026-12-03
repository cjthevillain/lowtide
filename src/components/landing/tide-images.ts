/**
 * The two tide photos (hero and closing call to action), as public/landing holds them. AVIF first, WebP next, JPEG last.
 * Wide screens get the full scene (3840:2172, horizon at 57.32% from the top). Phones (up to 700 px) get a crop:
 * the hero uses the centre 37.5% of the scene at full height, so its horizon sits at the same 57.32%; the closing
 * photo uses its own phone crop. The hero's picture (the shore poster, or this still when HERO_MOTION is "water" or
 * "still") is the page's largest paint, so the route head preloads the AVIF that matches the screen.
 */
import type { LinkHTMLAttributes } from "react";
import { HERO_MOTION, HERO_POSTER } from "./hero-motion";

export type TideName = "hero" | "cta";

/** Phones (up to 700 px wide). */
export const PHONE_MEDIA = "(max-width: 700px)";
export const WIDE_MEDIA = "(min-width: 701px)";
/** The wide photo is drawn at least 1280 px wide (see .lt-hero --iw). */
export const WIDE_SIZES = "(max-width: 1280px) 1280px, 100vw";
/** On phones the hero crop is 101.25% of the screen width (the centre 37.5% of a 270vw scene). */
const PHONE_SIZES: Record<TideName, string> = { hero: "102vw", cta: "100vw" };

const wide = (base: string, ext: string) => `/landing/${base}-1920.${ext} 1920w, /landing/${base}-3840.${ext} 3840w`;
const phoneCta = (ext: string) => `/landing/cta-m-720.${ext} 720w, /landing/cta-m-1080.${ext} 1080w`;
/** The phone crop at two widths: 800 (made from the same master for screens that need fewer pixels) and 1200. */
const heroPhone = (ext: string) => `/landing/hero-tide-mobile-crop-800x1207.${ext} 800w, /landing/hero-tide-mobile-crop-1200x1810.${ext} 1200w`;

export type TideSources = {
  phoneAvif: string;
  phoneWebp: string;
  phoneJpeg: string;
  phoneSizes: string;
  wideAvif: string;
  wideWebp: string;
  fallback: string;
};

export function tideSources(name: TideName): TideSources {
  const base = name === "hero" ? "hero-tide" : "cta-tide";
  return {
    phoneAvif: name === "hero" ? heroPhone("avif") : phoneCta("avif"),
    phoneWebp: name === "hero" ? heroPhone("webp") : phoneCta("webp"),
    phoneJpeg: name === "hero" ? "/landing/hero-tide-mobile-crop-1200x1810.jpg 1200w" : "/landing/cta-m-720.jpg 720w",
    phoneSizes: PHONE_SIZES[name],
    wideAvif: wide(base, "avif"),
    wideWebp: wide(base, "webp"),
    fallback: `/landing/${base}-1920.jpg`,
  };
}

/** Head links that preload the hero's picture (shore poster or still) in the format and size the screen will pick. */
export function heroPreloads(): LinkHTMLAttributes<HTMLLinkElement>[] {
  if (HERO_MOTION === "video") {
    const { wide, phone } = HERO_POSTER;
    return [
      { rel: "preload", as: "image", type: "image/avif", href: `${phone.base}.avif`, media: PHONE_MEDIA, fetchPriority: "high" },
      { rel: "preload", as: "image", type: "image/avif", href: `${wide.base}.avif`, media: WIDE_MEDIA, fetchPriority: "high" },
    ];
  }
  const s = tideSources("hero");
  return [
    { rel: "preload", as: "image", type: "image/avif", imageSrcSet: s.phoneAvif, imageSizes: s.phoneSizes, media: PHONE_MEDIA, fetchPriority: "high" },
    { rel: "preload", as: "image", type: "image/avif", imageSrcSet: s.wideAvif, imageSizes: WIDE_SIZES, media: WIDE_MEDIA, fetchPriority: "high" },
  ];
}
