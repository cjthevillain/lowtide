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

  it("sets the sub at 36/50 in the secondary colour, 760 wide at most, 44 under, with the lead at 500", () => {
    expect(html).toMatch(/max-width:760px;margin-top:44px;font-size:36px;line-height:50px;color:#C9CDD4/);
    expect(html).toMatch(/<span style="color:#F3F4F1;font-weight:500">A price isn’t a payout\.<\/span> See what each/);
  });

  it("lights it with the three glows on the B1 falloff", () => {
    expect(html.match(/<radialGradient /g)).toHaveLength(3);
    expect(html).toMatch(/cx="290" cy="760" r="620"/);
    expect(html).toMatch(/cx="830" cy="560" r="700"/);
    expect(html).toMatch(/cx="560" cy="1060" r="560"/);
    expect(html).toMatch(/stop-color="rgb\(30, 107, 95\)" stop-opacity="0.78"/);
    expect(html).toMatch(/stop-color="rgb\(122, 78, 42\)" stop-opacity="0.039"/);
  });
});
