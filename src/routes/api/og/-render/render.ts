/**
 * React element -> SVG (satori) -> PNG (resvg). Satori turns text into outlines, so resvg needs no fonts. The fonts
 * are the vendored Geist files (SIL OFL 1.1, src/assets/fonts/OFL.txt), inlined into the server bundle.
 * Cards depend only on their URL, so each one is drawn once per server process and then served from memory.
 */
import "@tanstack/react-start/server-only";
import type { ReactElement } from "react";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import geistRegular from "@/assets/fonts/Geist-Regular.ttf?inline";
import geistMedium from "@/assets/fonts/Geist-Medium.ttf?inline";
import geistSemiBold from "@/assets/fonts/Geist-SemiBold.ttf?inline";
import { CARD, type CardSize } from "./cards";

type Font = { name: string; data: ArrayBuffer; weight: 400 | 500 | 600; style: "normal" };
let fonts: Font[] | null = null;

function decode(uri: string): ArrayBuffer {
  const buf = Buffer.from(uri.slice(uri.indexOf(",") + 1), "base64");
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

function loadFonts(): Font[] {
  fonts ??= [
    { name: "Geist", data: decode(geistRegular), weight: 400, style: "normal" },
    { name: "Geist", data: decode(geistMedium), weight: 500, style: "normal" },
    { name: "Geist", data: decode(geistSemiBold), weight: 600, style: "normal" },
  ];
  return fonts;
}

const drawn = new Map<string, Promise<Uint8Array>>();

async function draw(element: ReactElement, size: CardSize): Promise<Uint8Array> {
  const svg = await satori(element, { width: size.width, height: size.height, fonts: loadFonts() });
  return new Resvg(svg, { fitTo: { mode: "width", value: size.width } }).render().asPng();
}

/** Same URL, same picture: a year in caches, and drawn at most once per process. */
const IMMUTABLE = "public, max-age=86400, s-maxage=31536000, immutable";

/** `key` names the picture (the cache key): it must change with anything the picture shows, size included. */
export async function pngResponse(key: string, make: () => ReactElement, size: CardSize = CARD): Promise<Response> {
  let png = drawn.get(key);
  if (!png) {
    png = draw(make(), size);
    drawn.set(key, png);
    png.catch(() => drawn.delete(key));
  }
  return new Response((await png) as BodyInit, {
    headers: { "content-type": "image/png", "cache-control": IMMUTABLE },
  });
}
