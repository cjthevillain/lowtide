/**
 * The animated hero. HERO_MOTION picks it, and Hero.tsx lays the hero out for it:
 *  - "video" (default): real footage of the sea washing over wet sand and draining away, graded to the Midnight
 *    palette, a seamless 20.4 s loop (AV1 WebM, H.264 MP4) with a portrait phone cut. It fills the hero edge to edge
 *    under a dark scrim. Its first frame (HERO_POSTER, AVIF/WebP/JPEG) is the page's largest paint and what stays on
 *    screen under reduced motion, Save-Data, before the first video frame and if the video fails. No horizon line,
 *    glow or light sweep: they belong to the still.
 *  - "water": the moonlit still with its horizon, glow and light sweep, and over it a WebGL water shader drawn from
 *    the still itself (tide-fx.ts) with a 17 KB water mask. About 4 KB of script, loaded after idle.
 *  - "still": the moonlit still with its horizon, glow and light sweep, and no motion.
 *
 * The slot (HeroMotion.tsx) keeps the same rules for both motion layers:
 *  - it starts only after the page has loaded and the browser is idle, so it never competes with the poster or still
 *    (the largest paint); the video asks for no bytes before that (preload="none");
 *  - it pauses when the hero is off screen and when the tab is hidden;
 *  - it never starts under prefers-reduced-motion or Save-Data, and stops if reduced motion is switched on;
 *  - it fades in only once a frame is on screen, and any failure (no WebGL, a shader or mask error, a lost context,
 *    a video that cannot load or decode, blocked autoplay) leaves the poster or still in place.
 */

export type HeroMotionKind = "video" | "water" | "still";

// This file holds only the switch, file names and types: the route head reads it for the preload, so it ships with
// every page. The layers' code (video-layer.ts, tide-fx.ts) loads with the landing only.

export const HERO_MOTION: HeroMotionKind = "video";

/** Where there is water in the hero still (white = water), 960 px wide, for the shader. */
export const WATER_MASK = "/landing/hero-water-mask-960.jpg";

/**
 * The shore loop's file names without extension: `.webm` (AV1) and `.mp4` (H.264) must both exist. Desk: 1920x1080
 * (both codecs). Phone: a portrait crop around the moon glint, 608x1080 (AV1) and 540x960 (H.264).
 */
export const HERO_VIDEO = {
  wide: "/landing/shore-desk",
  phone: "/landing/shore-phone",
};

/** The loop's first frame, without extension: `.avif`, `.webp` and `.jpg`. Desk 1920x1080, phone 608x1080. */
export const HERO_POSTER = {
  wide: { base: "/landing/shore-desk-poster", width: 1920, height: 1080 },
  phone: { base: "/landing/shore-phone-poster", width: 608, height: 1080 },
};

export type MotionLayer = {
  /** Resolves when the first frame is on screen; rejects if the layer cannot run. */
  ready: Promise<void>;
  play(): void;
  pause(): void;
  destroy(): void;
};
