/**
 * The animated hero: a layer over the still photo, inside the same media box, so it lines up pixel for pixel.
 *
 * HERO_MOTION picks the layer:
 *  - "water" (default): a WebGL water shader drawn from the still itself (tide-fx.ts) with a 17 KB water mask.
 *    Quiet ripples, moon glints, a slow ebb sheen and mist on the horizon. About 4 KB of script, loaded after idle.
 *  - "video": a muted 11.6 s loop (AV1 WebM, H.264 MP4) with a phone cut. The loop files are not in the repo yet
 *    (about 10 MB for both sizes and both codecs): copy them into public/landing before switching, or it falls back
 *    to the still.
 *  - "still": no motion, the photo only.
 *
 * The slot (HeroMotion.tsx) keeps the same rules for both layers:
 *  - it starts only after the page has loaded and the browser is idle, so it never competes with the still (LCP);
 *  - it pauses when the hero is off screen and when the tab is hidden;
 *  - it never starts under prefers-reduced-motion or Save-Data, and stops if reduced motion is switched on;
 *  - it fades in only once a frame is on screen, and any failure (no WebGL, a shader or mask error, a lost context,
 *    blocked autoplay) leaves the still in place.
 */

export type HeroMotionKind = "water" | "video" | "still";

export const HERO_MOTION: HeroMotionKind = "water";

/** Where there is water in the hero still (white = water), 960 px wide, for the shader. */
export const WATER_MASK = "/landing/hero-water-mask-960.jpg";

/** The loop's file names without extension: `.webm` (AV1) and `.mp4` (H.264) must both exist. */
export const HERO_VIDEO = {
  wide: "/landing/hero-tide-loop-1920x1080",
  phone: "/landing/hero-tide-loop-mobile-720x1080",
};

export type MotionLayer = {
  /** Resolves when the first frame is on screen; rejects if the layer cannot run. */
  ready: Promise<void>;
  play(): void;
  pause(): void;
  destroy(): void;
};

/** The video loop as a motion layer, on the slot's own <video> element. */
export function videoLayer(v: HTMLVideoElement, base: string): MotionLayer {
  const source = (src: string, type: string) => {
    const el = document.createElement("source");
    el.src = src;
    el.type = type;
    return el;
  };
  v.muted = true;
  v.defaultMuted = true;
  v.loop = true;
  v.playsInline = true;
  const mp4 = source(`${base}.mp4`, 'video/mp4; codecs="avc1.640028"');
  v.replaceChildren(source(`${base}.webm`, 'video/webm; codecs="av01.0.08M.10"'), mp4);
  const ready = new Promise<void>((resolve, reject) => {
    v.addEventListener("playing", () => resolve(), { once: true });
    mp4.addEventListener("error", () => reject(new Error("hero video failed")), { once: true });
  });
  v.preload = "auto";
  v.load();
  return {
    ready,
    play: () => void v.play().catch(() => undefined),
    pause: () => v.pause(),
    destroy: () => {
      v.pause();
      v.replaceChildren();
      v.removeAttribute("src");
      v.load();
    },
  };
}
