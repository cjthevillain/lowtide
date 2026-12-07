import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SquareSiteCard } from "./cards";

describe("the square site card", () => {
  const html = renderToStaticMarkup(createElement(SquareSiteCard));

  it("puts the lockup at 168 x 48, 80 in from the top left", () => {
    expect(html).toMatch(
      /<div style="position:absolute;left:80px;top:80px;display:flex"><img [^>]*width="168" height="48"/,
    );
  });

  it("breaks the question on three lines at 112/112, weight 600, -0.035em, centred in the card", () => {
    expect(html).toMatch(
      /left:80px;top:0;width:920px;height:1080px;display:flex;flex-direction:column;justify-content:center/,
    );
    expect(html).toMatch(/font-size:112px;line-height:112px;letter-spacing:-3.92px;font-weight:600/);
    const lines = [...html.matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]);
    expect(lines).toEqual(["What’s your", "wallet really", "worth?"]);
  });

  it("sets the sub at 36/50 in the secondary colour, 760 wide at most, 44 under, with the lead at 600", () => {
    expect(html).toMatch(/max-width:760px;margin-top:44px;font-size:36px;line-height:50px;color:#C9CDD4/);
    expect(html).toMatch(/<span style="color:#F3F4F1;font-weight:600">A price isn’t a payout\.<\/span> See what each/);
  });

  it("sits on the flat page colour, with no glows, like the landing", () => {
    expect(html).toMatch(/^<div style="width:1080px;height:1080px;display:flex;position:relative;background:#0C0D10/);
    expect(html).not.toMatch(/radialGradient/);
  });
});
