/**
 * Builds the PNG and ICO icons from the Vessel SVGs in public/brand (run once after the artwork changes, then commit):
 *   node scripts/brand/build-icons.mjs
 *
 *  - maskable-192.png, maskable-512.png: the full-bleed app icon. The vessel sits inside the central safe circle, so
 *    Android can crop it to any shape.
 *  - icon-192.png, icon-512.png: the same icon with rounded corners, for desktop installs and the iOS install hint.
 *  - apple-touch-icon.png (180): full bleed; iOS rounds it.
 *  - public/favicon.ico (32): for browsers that ask for /favicon.ico; the page itself links favicon.svg.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const brand = join(root, "public", "brand");
// The artwork's film grain (a 5% noise layer) is invisible at icon sizes and makes the PNGs six times larger: leave it out.
const appIcon = readFileSync(join(brand, "app-icon.svg"), "utf8").replace(
  /<rect[^>]*filter="url\(#ign\)"[^>]*\/>/g,
  "",
);
const favicon = readFileSync(join(brand, "favicon.svg"), "utf8");

/** The app icon inside a rounded square (radius 22.5%, close to the platform icon shapes). */
function rounded(svg) {
  const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><defs><clipPath id="lt-round"><rect width="1024" height="1024" rx="230"/></clipPath></defs><g clip-path="url(#lt-round)">${inner}</g></svg>`;
}

function png(svg, size) {
  return new Resvg(svg, { fitTo: { mode: "width", value: size }, background: "rgba(0,0,0,0)" }).render().asPng();
}

/** A one-image ICO that wraps a PNG (supported by every current browser). */
function ico(pngBuf, size) {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(0, 0); // reserved
  head.writeUInt16LE(1, 2); // type: icon
  head.writeUInt16LE(1, 4); // one image
  head.writeUInt8(size >= 256 ? 0 : size, 6);
  head.writeUInt8(size >= 256 ? 0 : size, 7);
  head.writeUInt8(0, 8); // no palette
  head.writeUInt8(0, 9);
  head.writeUInt16LE(1, 10); // colour planes
  head.writeUInt16LE(32, 12); // bits per pixel
  head.writeUInt32LE(pngBuf.length, 14);
  head.writeUInt32LE(22, 18); // image data offset
  return Buffer.concat([head, pngBuf]);
}

const out = {
  "maskable-192.png": png(appIcon, 192),
  "maskable-512.png": png(appIcon, 512),
  "icon-192.png": png(rounded(appIcon), 192),
  "icon-512.png": png(rounded(appIcon), 512),
  "apple-touch-icon.png": png(appIcon, 180),
};
for (const [name, buf] of Object.entries(out)) {
  writeFileSync(join(brand, name), buf);
  console.log(`public/brand/${name}  ${buf.length} bytes`);
}
const fav = ico(png(favicon, 32), 32);
writeFileSync(join(root, "public", "favicon.ico"), fav);
console.log(`public/favicon.ico  ${fav.length} bytes`);
