import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CARD_SIZE, ShareCardArt, shareCardText, type CardShape } from "./ShareCardArt";
import type { ShareFacts } from "@/contracts/client";
import { SiteCard, SquareSiteCard } from "@/routes/api/og/-render/cards";

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const TED = { symbol: "TED", gapSharePct: 90, status: "dead" as const, tokenPctReal: 0, sig: "3f9a1c07e2b4d685" };
const draw = (shape: CardShape, pct = 76, example = false, about = false, leak: ShareFacts["leak"] = null) =>
  renderToStaticMarkup(createElement(ShareCardArt, { facts: { pct, example, about, leak }, shape }));

describe("the one share card", () => {
  it("is drawn at the posted sizes: wide 1200 x 630, square 1080 x 1080", () => {
    expect(CARD_SIZE).toEqual({ wide: { width: 1200, height: 630 }, square: { width: 1080, height: 1080 } });
    expect(draw("wide")).toMatch(/<div data-testid="share-card"[^>]*style="width:1200px;height:630px/);
    expect(draw("square")).toMatch(/<div data-testid="share-card"[^>]*style="width:1080px;height:1080px/);
  });

  it("is flat dark: no glows behind it, and the water in the one accent is its only colour", () => {
    for (const shape of ["wide", "square"] as const) {
      const html = draw(shape, 72, true, false, TED);
      expect(html).not.toMatch(/radialGradient|linearGradient|filter/);
      expect(html).toMatch(/background:#0C0D10/);
      // The Vessel's line and its 12% body, both in the app's dark accent.
      expect(html.match(/#62E0FF/g)).toHaveLength(2);
      expect(html).not.toMatch(/#5FD3BD/i);
    }
  });

  it("carries the CoinGecko credit and the Jupiter line on both shapes", () => {
    for (const shape of ["wide", "square"] as const)
      expect(text(draw(shape))).toContain("Powered by CoinGecko API · Sell quotes: Jupiter");
  });

  it("says the headline in two lines and the question; the Vessel carries no number", () => {
    expect(text(draw("wide", 72))).toBe(
      "My wallet is 72% real. What’s your wallet really worth? Powered by CoinGecko API · Sell quotes: Jupiter",
    );
    expect(draw("wide", 72)).toMatch(/<span>My wallet is<\/span><span>72% real\.<\/span>/);
    expect(draw("square", 33, true)).toMatch(/<span>This example basket<\/span><span>is 33% real\.<\/span>/);
    expect(text(draw("wide", 100, false, true))).toContain("My wallet is ≈100% real.");
  });

  it("names the biggest leak with its pill when the facts carry one, and nothing of it otherwise", () => {
    for (const shape of ["wide", "square"] as const) {
      expect(text(draw(shape, 75, true, false, TED))).toBe(
        "This example basket is 75% real. TED is 90% of the missing 25%. 0% · Dead What’s your wallet really worth? Powered by CoinGecko API · Sell quotes: Jupiter",
      );
      expect(text(draw(shape, 26, false, false, { ...TED, symbol: null, status: "price_slips" }))).toContain(
        "One token is 90% of the missing 74%. 0% · Price slips",
      );
      expect(draw(shape, 75)).not.toContain("share-card-leak");
      // "≈100" never carries one.
      expect(text(draw(shape, 100, false, true, TED))).not.toContain("TED");
    }
  });

  it("its full text, for the preview's name, reads the card in order", () => {
    expect(shareCardText({ pct: 75, example: true, about: false, leak: TED })).toBe(
      "This example basket is 75% real. TED is 90% of the missing 25%. 0% · Dead. What’s your wallet really worth? Powered by CoinGecko API · Sell quotes: Jupiter",
    );
  });

  it("shows percentages and nothing else: no amounts, no button", () => {
    for (const shape of ["wide", "square"] as const) {
      expect(text(draw(shape, 75, true, false, TED))).not.toMatch(/\$|Check yours|What’s yours/);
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

  it("set the sub's lead in the primary colour at 600, as the hero does", () => {
    const html = renderToStaticMarkup(createElement(SiteCard));
    expect(html).toMatch(/<span style="color:#F3F4F1;font-weight:600[^"]*">A price isn’t a payout\. <\/span>/);
  });

  it("are flat like the landing: the page colour and no glows, in weights 400 and 600 only", () => {
    for (const card of [SiteCard, SquareSiteCard]) {
      const html = renderToStaticMarkup(createElement(card));
      expect(html).toMatch(/^<div style="width:\d+px;height:\d+px;display:flex;position:relative;background:#0C0D10/);
      expect(html).not.toMatch(/radialGradient|<svg/);
      expect([...html.matchAll(/font-weight:(\d+)/g)].map((m) => m[1]).every((w) => w === "400" || w === "600")).toBe(
        true,
      );
    }
  });
});

describe("the share card's pill", () => {
  it("is set at 600, like the share page's pill under the same sentence", () => {
    for (const shape of ["wide", "square"] as const)
      expect(draw(shape, 75, true, false, TED)).toMatch(/data-testid="share-card-pill"[^>]*font-weight:600/);
  });
});
