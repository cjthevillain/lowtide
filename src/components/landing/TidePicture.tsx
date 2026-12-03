import { PHONE_MEDIA, WIDE_SIZES, tideSources, type TideName } from "./tide-images";

/** The tide photo as a responsive <picture>, lazy unless `priority`. */
export function TidePicture({ priority = false }: { name: TideName; priority?: boolean }) {
  const s = tideSources();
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

