/**
 * The Vessel's water: a flat body of the line's colour under the surface line, inside the ring's clip, on every copy,
 * with no gradient, blur or shadow: 12% on the app gauge and the 16 px Vessel, 45% on the share card, and the theme's
 * value on the landing's example cards (45% dark, 30% light).
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MiniVessel, Vessel, WATER_OPACITY, surfacePaths } from "./Vessel";
import { CARD_WATER_OPACITY, CardVessel, SEA_DARK } from "@/components/share/CardParts";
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
    // The landing's example cards: the theme's body (sea.css --sg-water-body: 45% dark as the share card, 30% light).
    const landing = clipped(html(createElement(ShareCard, { pct: { pct: 72, about: false }, variant: "wide" })));
    expect(landing[0]).toMatch(/fill="var\(--water\)" style="fill-opacity:var\(--sg-water-body\)"/);
    expect(landing[0]).not.toContain("fill-opacity=");
    const [water, surface] = clipped(html(createElement(CardVessel, { id: "t", size: 176, pct: 72, line: 2.5 })));
    expect(water).toMatch(/fill="#62E0FF" fill-opacity="0.45"/);
    expect(d(water!).startsWith(d(surface!))).toBe(true);
    expect(d(water!)).toMatch(/ 64L[\d.]+ 64Z$/);
  });

  it("an empty Vessel (not available) draws no water", () => {
    expect(clipped(html(createElement(Vessel, { size: 64, level: null, text: "–" })))).toEqual([]);
  });

  it("at a shown 0% (under 1%) every copy is the ring alone, no line and no body; at 1% the water is back", () => {
    const water = (markup: string) => [...markup.matchAll(/<path [^>]*\/?>/g)].length;
    const renderers = {
      app: (pct: number) => html(createElement(Vessel, { size: 64, level: pct, text: String(pct) })),
      // Only the card's Vessel: the rest of the card has its own paths (the mark, the arrow).
      landing: (pct: number) =>
        html(createElement(ShareCard, { pct: { pct, about: false }, variant: "wide" })).match(
          /<span class="sg-vessel"[\s\S]*?<\/svg>/,
        )![0],
      card: (pct: number) => html(createElement(CardVessel, { id: "t", size: 176, pct, line: 2.5 })),
    };
    for (const [name, draw] of Object.entries(renderers)) {
      // Under 1% the label reads 0 (it rounds down), so the Vessel is the ring alone too.
      for (const low of [0, 0.4, 0.99]) {
        expect(water(draw(low)), `${name} at ${low}%`).toBe(0);
        expect(clipped(draw(low)), `${name} at ${low}%`).toEqual([]);
      }
      // The ring is still drawn.
      expect(draw(0), `${name} ring`).toMatch(/<circle cx="32" cy="32" r="[\d.]+" fill="none"/);
      const [body, line] = clipped(draw(1));
      expect(body, `${name} body at 1%`).toMatch(
        { app: /fill-opacity="0.12"/, landing: /fill-opacity:var\(--sg-water-body\)/, card: /fill-opacity="0.45"/ }[
          name
        ]!,
      );
      expect(line, `${name} line at 1%`).toMatch(/fill="none" stroke="/);
    }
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

describe("the surface line and the number", () => {
  it("breaks around the number's glyphs: the number, drawn once, stroked in a mask on the line only", () => {
    const markup = html(createElement(Vessel, { size: 96, level: 50, text: "59", numberClass: "text-title" }));
    const mask = markup.match(/<mask id="([^"]+)"[^>]*>([\s\S]*?)<\/mask>/);
    expect(mask).not.toBeNull();
    const num = markup.match(/<text id="([^"]+)"[^>]*class="tnum text-title"[^>]*>59<\/text>/);
    expect(num).not.toBeNull();
    // White everywhere, black where the number is, grown by CLEAR_PX on each side plus half the line; the copy is
    // scaled from px into the viewBox.
    expect(mask![2]).toMatch(/<rect width="64" height="64" fill="white"><\/rect>/);
    expect(mask![2]).toContain(
      `<use href="#${num![1]}" transform="scale(0.67)" fill="black" stroke="black" stroke-width="8" stroke-linejoin="round">`,
    );
    const [body, line] = clipped(markup);
    expect(line).toContain(`mask="url(#${mask![1]})"`);
    expect(body).not.toContain("mask=");
  });

  it("holds the number's text once (the mask uses a copy), so the Vessel reads as its number", () => {
    const markup = html(createElement(Vessel, { size: 64, level: 59, text: "59" }));
    expect(markup.replace(/<[^>]+>/g, "")).toBe("59");
  });
});

describe("the share card's water", () => {
  it("is the accent at 45% on the card, 3:1 or better against it", () => {
    expect(CARD_WATER_OPACITY).toBe(0.45);
    const water = solid(`color-mix(in srgb, ${SEA_DARK.water} 45%, transparent)`, "#0B0D0F");
    expect(contrast(water, "#0B0D0F")).toBeGreaterThanOrEqual(3);
  });
});
