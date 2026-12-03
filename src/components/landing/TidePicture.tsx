import { HERO_POSTER } from "./hero-motion";
import { PHONE_MEDIA, WIDE_SIZES, tideSources, type TideName } from "./tide-images";

/** One tide photo as a responsive <picture>. The hero copy is eager and high priority; the closing one is lazy. */
export function TidePicture({ name, priority = false }: { name: TideName; priority?: boolean }) {
  const s = tideSources(name);
  return (
    <picture>
      <source media={PHONE_MEDIA} type="image/avif" srcSet={s.phoneAvif} sizes={s.phoneSizes} />
      <source media={PHONE_MEDIA} type="image/webp" srcSet={s.phoneWebp} sizes={s.phoneSizes} />
      <source media={PHONE_MEDIA} srcSet={s.phoneJpeg} sizes={s.phoneSizes} />
      <source type="image/avif" srcSet={s.wideAvif} sizes={WIDE_SIZES} />
      <source type="image/webp" srcSet={s.wideWebp} sizes={WIDE_SIZES} />
      <img
        src={s.fallback}
        alt=""
        width={3840}
        height={2172}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        draggable={false}
      />
    </picture>
  );
}

/**
 * The shore loop's first frame (desk 16:9, phone portrait), eager and high priority: the hero's largest paint, and
 * what stays on screen under reduced motion, Save-Data, before the video's first frame and if the video fails.
 */
export function HeroPoster() {
  const { wide, phone } = HERO_POSTER;
  return (
    <picture>
      <source media={PHONE_MEDIA} type="image/avif" srcSet={`${phone.base}.avif`} width={phone.width} height={phone.height} />
      <source media={PHONE_MEDIA} type="image/webp" srcSet={`${phone.base}.webp`} width={phone.width} height={phone.height} />
      <source media={PHONE_MEDIA} srcSet={`${phone.base}.jpg`} width={phone.width} height={phone.height} />
      <source type="image/avif" srcSet={`${wide.base}.avif`} />
      <source type="image/webp" srcSet={`${wide.base}.webp`} />
      <img src={`${wide.base}.jpg`} alt="" width={wide.width} height={wide.height} loading="eager" fetchPriority="high" decoding="async" draggable={false} />
    </picture>
  );
}
