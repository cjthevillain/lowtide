/** The shore loop as a motion layer (see hero-motion.ts for the rules the slot keeps). */
import type { HeroVideoCut, MotionLayer } from "./hero-motion";

/** 8-bit AV1 Main profile (level 4.0 covers both cuts), then H.264 High for browsers without AV1. */
export const VIDEO_TYPES = {
  webm: 'video/webm; codecs="av01.0.08M.08"',
  mp4: 'video/mp4; codecs="avc1.640028"',
};

type FrameVideo = HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number };

/** The video loop as a motion layer, on the slot's own <video> element. */
export function videoLayer(v: HTMLVideoElement, cut: HeroVideoCut): MotionLayer {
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
  const mp4 = source(cut.mp4, VIDEO_TYPES.mp4);
  v.replaceChildren(source(cut.webm, VIDEO_TYPES.webm), mp4);
  // This layer's listeners go with it, so a later layer on the same element never settles this one.
  const off = new AbortController();
  const ready = new Promise<void>((resolve, reject) => {
    const fail = () => reject(new Error("hero video failed"));
    // The first frame is on screen once the browser presents it; 'playing' alone can come a frame early.
    const onPlaying = () => {
      const fv = v as FrameVideo;
      if (fv.requestVideoFrameCallback) fv.requestVideoFrameCallback(() => resolve());
      else resolve();
    };
    v.addEventListener("playing", onPlaying, { once: true, signal: off.signal });
    // The last source failing (no format this browser can play), or a file that fails to decode.
    mp4.addEventListener("error", fail, { once: true, signal: off.signal });
    v.addEventListener("error", fail, { once: true, signal: off.signal });
  });
  v.preload = "auto";
  v.load();
  return {
    ready,
    play: () => void v.play().catch(() => undefined),
    pause: () => v.pause(),
    destroy: () => {
      off.abort();
      v.pause();
      v.replaceChildren();
      v.removeAttribute("src");
      v.load();
    },
  };
}
