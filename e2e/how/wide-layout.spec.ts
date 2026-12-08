/**
 * How we calculate on wide screens, 1024 to 1440 px: the number table stays inside its card with room for the
 * meanings, the source chip on each term's line; the contents column beside the sections from 1280 and a row of chips
 * above them below; the status words side by side. The page has no live data.
 */
import { expect, resizeTo, sideways, test } from "../fixtures";

test.describe("How we calculate from 1024 to 1440", () => {
  test.skip(({ isMobile }) => isMobile, "one desktop window, resized");

  test("the number table stays inside its card and readable", async ({ page }) => {
    await page.goto("/how");
    const card = page.locator("#numbers");
    for (const width of [1024, 1180, 1279, 1280, 1440]) {
      await resizeTo(page, width, 900);
      const m = await card.evaluate((c) => {
        const box = c.getBoundingClientRect();
        const cells = [...c.querySelectorAll("dt, dd")].map((el) => el.getBoundingClientRect());
        const means = [...c.querySelectorAll("dd:first-of-type")].map((el) => el.getBoundingClientRect().width);
        return {
          right: box.right,
          cells: cells.length,
          over: cells.filter((r) => r.right > box.right + 0.5).length,
          narrowest: Math.min(...means),
        };
      });
      expect(m.cells).toBe(15);
      expect(m.over, `${width}: nothing runs past the card`).toBe(0);
      expect(m.narrowest, `${width}: the meanings have room`).toBeGreaterThanOrEqual(160);
      // Each source shows as a chip on its row from 1024 (placed by the test below).
      await expect(card.locator(".hw-src-chip")).toHaveCount(5);
      for (const chip of await card.locator(".hw-src-chip").all()) await expect(chip).toBeVisible();
    }
  });

  test("the contents column beside the sections from 1280 and a row of chips above them below, the table in three columns, the status words side by side", async ({
    page,
  }) => {
    const card = (id: string) => page.locator(`#${id}`);
    for (const width of [1024, 1180, 1279, 1280, 1440]) {
      const at = `${width}`;
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/how");
      await expect(card("numbers"), at).toBeVisible();
      expect(await sideways(page), at).toBe(0);
      // The table: three columns, the source chip on the term's line, at the right.
      const row = card("numbers").locator("dl > div").nth(1);
      expect(await row.evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(" ").length), at).toBe(3);
      const [term, source] = [
        (await row.locator("dt").boundingBox())!,
        (await row.locator("dd").nth(1).boundingBox())!,
      ];
      expect(Math.abs(term.y - source.y), `${at}: source on the term's line`).toBeLessThanOrEqual(4);
      const dl = (await card("numbers").locator("dl").boundingBox())!;
      expect(Math.round(dl.x + dl.width - (source.x + source.width)), `${at}: the chip at the right`).toBe(32);
      // Status words in two columns.
      expect(
        await card("status-words")
          .locator("ul")
          .evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(" ").length),
        at,
      ).toBe(2);
      // The contents: a 200 column at the left of the sections from 1280, a full-width row above them below.
      const [toc, numbers] = [
        (await page.getByTestId("how-contents").boundingBox())!,
        (await card("numbers").boundingBox())!,
      ];
      if (width >= 1280) {
        expect(toc.x + toc.width, at).toBeLessThan(numbers.x);
        expect(Math.round(toc.width), at).toBe(200);
      } else {
        expect(toc.y + toc.height, at).toBeLessThan(numbers.y);
        expect(Math.round(toc.width), at).toBe(width);
      }
    }
  });
});
