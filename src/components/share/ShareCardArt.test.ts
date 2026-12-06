import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CARD_SIZE, ShareCardArt, type CardShape } from "./ShareCardArt";
import { SiteCard, SquareSiteCard } from "@/routes/api/og/-render/cards";

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const draw = (shape: CardShape, pct = 76, example = false, about = false) =>
  renderToStaticMarkup(createElement(ShareCardArt, { facts: { pct, example, about }, shape }));

describe("the one share card", () => {
  it("is drawn at the posted sizes: wide 1200 x 630, square 1080 x 1080", () => {
    expect(CARD_SIZE).toEqual({ wide: { width: 1200, height: 630 }, square: { width: 1080, height: 1080 } });
    expect(draw("wide")).toMatch(/^<div[^>]*style="width:1200px;height:630px/);
    expect(draw("square")).toMatch(/^<div[^>]*style="width:1080px;height:1080px/);
  });

  it("carries the CoinGecko credit on both shapes, and the Jupiter line on the wide one", () => {
    expect(text(draw("wide"))).toContain("Powered by CoinGecko API · Sell quotes: Jupiter");
    expect(text(draw("square"))).toContain("Powered by CoinGecko API");
  });

  it("shows the landing card's words: the brand, the number, the sentence and, wide, the question", () => {
    expect(text(draw("wide", 72))).toBe(
      "lowtide 72 % real My wallet is 72% real. What’s your wallet really worth? Powered by CoinGecko API · Sell quotes: Jupiter",
    );
    expect(text(draw("square", 33, true))).toBe("lowtide 33 This example basket is 33% real. Powered by CoinGecko API");
    expect(text(draw("wide", 100, false, true))).toContain("≈100");
  });

  it("shows one percentage and nothing else: no amounts, no button", () => {
    for (const shape of ["wide", "square"] as const) {
      expect(text(draw(shape))).not.toMatch(/\$|Check yours|What’s yours/);
    }
  });
});

describe("the site cards", () => {
  it("are the landing's hero: the question and the sub, with no numbers and so no credit", () => {
    for (const card of [SiteCard, SquareSiteCard]) {
      const t = text(renderToStaticMarkup(createElement(card)));
      expect(t).toBe(
        "What’s your wallet really worth? A price isn’t a payout. See what each token would really sell for.",
      );
    }
  });

  it("set the sub's lead in the primary colour at 500, as the hero does", () => {
    const html = renderToStaticMarkup(createElement(SiteCard));
    expect(html).toMatch(/<span style="color:#F3F4F1;font-weight:500[^"]*">A price isn’t a payout\. <\/span>/);
  });
});
