/**
 * The Vessel's water: a flat body at 12% of the line's colour under the surface line, inside the ring's clip, on every
 * copy (the app gauge, the 16 px Vessel, the landing's card and the share card), with no gradient, blur or shadow.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MiniVessel, Vessel, WATER_OPACITY, surfacePaths } from "./Vessel";
import { CardVessel } from "@/components/share/CardParts";
import { ShareCard } from "@/components/landing/ShareCard";
import { colors, contrast, lightColors, solid } from "@/design/tokens";

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);
/** The paths inside the clip group, in drawing order. */
const clipped = (markup: string) => {
  const g = markup.match(/<g clip-path="url\(#[^"]+\)">([\s\S]*?)<\/g>/)?.[1] ?? "";
  return [...g.matchAll(/<path ([^>]*?)\/?>/g)].map((m) => m[1]!);
};
const d = (attrs: string) => attrs.match(/ ?d="([^"]+)"/)![1]!;

describe("the Vessel's water body", () => {
  it("is the surface line closed down to the clip's bottom, at 12%, under the line", () => {
    expect(WATER_OPACITY).toBe(0.12);
    const { line, body } = surfacePaths(72, 0.6, 0, 24);
    expect(body.startsWith(line)).toBe(true);
    expect(body).toMatch(/L\d+ 64L\d+ 64Z$/);
    const [water, surface] = clipped(html(createElement(Vessel, { size: 64, level: 72, text: "72" })));
    expect(water).toMatch(/fill="var\(--color-accent\)" fill-opacity="0.12"/);
    expect(d(water!).startsWith(d(surface!))).toBe(true);
    expect(surface).toMatch(/fill="none" stroke="var\(--color-accent\)"/);
  });

  it("is on every copy: the 16 px Vessel, the landing's card and the share card", () => {
    const mini = html(createElement(MiniVessel));
    expect(mini).toMatch(
      /<g class="lt-mini-wave"><path d="[^"]+L13 16L-7 16Z" fill="var\(--color-accent\)" fill-opacity="0.12"/,
    );
    const landing = clipped(html(createElement(ShareCard, { pct: { pct: 72, about: false }, variant: "wide" })));
    expect(landing[0]).toMatch(/fill="var\(--water\)" fill-opacity="0.12"/);
    const [water, surface] = clipped(html(createElement(CardVessel, { id: "t", size: 176, pct: 72, line: 2.5 })));
    expect(water).toMatch(/fill="#62E0FF" fill-opacity="0.12"/);
    expect(d(water!).startsWith(d(surface!))).toBe(true);
    expect(d(water!)).toMatch(/ 64L[\d.]+ 64Z$/);
  });

  it("an empty Vessel (not available) draws no water", () => {
    expect(clipped(html(createElement(Vessel, { size: 64, level: null, text: "–" })))).toEqual([]);
  });

  it("keeps the number on it legible: 13.9:1 in dark and 14.1:1 in light on the card", () => {
    const water = (accent: string, card: string) =>
      solid(`color-mix(in srgb, ${accent} ${WATER_OPACITY * 100}%, transparent)`, card);
    const dark = contrast(colors["fg-1"], water(colors.accent, colors["surface-1"]));
    const light = contrast(lightColors["fg-1"], water(lightColors.accent, lightColors["surface-1"]));
    expect(dark).toBeGreaterThanOrEqual(13.9);
    expect(light).toBeGreaterThanOrEqual(14.1);
  });
});
