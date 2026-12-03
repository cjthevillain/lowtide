/**
 * The slot for the animated hero, inside the still's media box (see hero-motion.ts for the layers and the rules it
 * keeps). Renders a hidden <canvas> (water) or <video> (loop) that fades in once a frame is on screen.
 */
import { useEffect, useRef } from "react";
import { HERO_MOTION, HERO_VIDEO, WATER_MASK, videoLayer, type MotionLayer } from "./hero-motion";
import { PHONE_MEDIA } from "./tide-images";

type Conn = { saveData?: boolean };
type IdleWindow = Window & {
  requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
  cancelIdleCallback?: (id: number) => void;
};

export function HeroMotion() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const video = videoRef.current;
    const el = canvas ?? video;
    if (!el) return;
    if ((navigator as Navigator & { connection?: Conn }).connection?.saveData) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const phone = matchMedia(PHONE_MEDIA);

    let layer: MotionLayer | null = null;
    let shown = false;
    let onScreen = true;
    let stopped = false;

    const sync = () => {
      if (layer) {
        if (!reduce.matches && onScreen && document.visibilityState === "visible") layer.play();
        else layer.pause();
      }
      el.classList.toggle("is-on", shown && !reduce.matches);
    };
    const drop = () => {
      layer?.destroy();
      layer = null;
      shown = false;
      sync();
    };

    const start = async () => {
      if (stopped || layer || reduce.matches) return;
      try {
        if (canvas) {
          const img = canvas.parentElement?.querySelector("img");
          if (!img) return;
          const { mountTideFx } = await import("./tide-fx");
          if (stopped || layer) return;
          layer = mountTideFx(canvas, img, WATER_MASK, drop);
        } else if (video) {
          layer = videoLayer(video, phone.matches ? HERO_VIDEO.phone : HERO_VIDEO.wide);
        }
        if (!layer) return;
        const current = layer;
        sync();
        await current.ready;
        if (stopped || layer !== current) return;
        shown = true;
        sync();
      } catch {
        drop();
      }
    };

    // Start after load, when the browser is idle: the still has painted by then.
    const w = window as IdleWindow;
    let idle = 0;
    const kick = () => {
      idle = w.requestIdleCallback ? w.requestIdleCallback(() => void start(), { timeout: 2500 }) : window.setTimeout(() => void start(), 600);
    };
    if (document.readyState === "complete") kick();
    else window.addEventListener("load", kick, { once: true });

    const io = new IntersectionObserver(([e]) => {
      onScreen = !!e?.isIntersecting;
      sync();
    });
    io.observe(el);
    const onReduce = () => (reduce.matches || layer ? sync() : void start());
    // The video has a separate phone cut; the water re-reads the still by itself.
    const onPhone = () => {
      if (!video || !layer) return;
      drop();
      void start();
    };
    document.addEventListener("visibilitychange", sync);
    reduce.addEventListener("change", onReduce);
    phone.addEventListener("change", onPhone);

    return () => {
      stopped = true;
      window.removeEventListener("load", kick);
      if (w.cancelIdleCallback) w.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
      reduce.removeEventListener("change", onReduce);
      phone.removeEventListener("change", onPhone);
      layer?.destroy();
    };
  }, []);

  if (HERO_MOTION === "water") return <canvas ref={canvasRef} className="lt-fx" aria-hidden="true" />;
  if (HERO_MOTION === "video")
    return <video ref={videoRef} className="lt-fxv" muted playsInline loop preload="none" disablePictureInPicture tabIndex={-1} aria-hidden="true" />;
  return null;
}
