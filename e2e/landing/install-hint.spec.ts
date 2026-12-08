/**
 * The iPhone Home Screen hint on the landing: at most 420 wide and centred; on a phone held sideways it shows only
 * while the footer is in view, so it never covers the hero; a dismiss is kept. The landing's numbers are TEST DATA
 * (landing-mock.ts: the recorded example basket).
 */
import { expect, nextFrames, test } from "../fixtures";
import { mockLanding } from "../support/landing-mock";

test.describe("the Home Screen hint", () => {
  test.skip(({ isMobile }) => !isMobile, "an iPhone agent, touch");

  test("at most 420 wide and centred; held sideways it shows only while the footer is in view; dismiss is kept", async ({
    page,
  }) => {
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const hint = page.getByTestId("install-hint");
    const toEnd = () => page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const pastHero = () => page.evaluate(() => window.scrollTo(0, Math.round(window.innerHeight * 1.5)));
    // The hint's code is running once the theme button has its pressed state.
    const ready = () =>
      expect(page.getByRole("button", { name: "Dark mode" }).first()).toHaveAttribute("aria-pressed", /^(true|false)$/);

    // iPad upright: past the hero, as today, now 420 wide and centred.
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/");
    await ready();
    await pastHero();
    await expect(hint).toBeVisible();
    let b = (await hint.boundingBox())!;
    expect(Math.round(b.width)).toBe(420);
    expect(Math.round(b.x)).toBe(174);

    // A phone upright looks as it did: 12 from each side.
    await page.setViewportSize({ width: 390, height: 844 });
    b = (await hint.boundingBox())!;
    expect([Math.round(b.x), Math.round(b.width)]).toEqual([12, 366]);

    // A phone held sideways: nothing past the hero, the hint with the footer, gone again above it.
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto("/");
    await ready();
    await pastHero();
    // Held sideways the hint is on the page from the start, hidden until the footer shows. The scroll and the footer's
    // observer report with the next frames; after them it is still hidden.
    await expect(hint).toBeAttached();
    await nextFrames(page);
    await expect(hint).toBeHidden();
    await toEnd();
    await expect(hint).toBeVisible();
    b = (await hint.boundingBox())!;
    expect([Math.round(b.x), Math.round(b.width)]).toEqual([212, 420]);
    // A jump straight to the end: the footer's last line is already clear of it (its room was there before it showed).
    const last = page.getByTestId("s11").getByText("Estimates only. Not advice.");
    const lb = (await last.boundingBox())!;
    expect(lb.y + lb.height).toBeLessThanOrEqual(b.y);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(hint).toBeHidden();

    // Dismiss is kept: not again at the end, nor after a reload.
    await toEnd();
    await hint.getByRole("button", { name: "Dismiss" }).click();
    await expect(hint).toBeHidden();
    await page.evaluate(() => window.scrollTo(0, 0));
    await toEnd();
    // The footer's observer answers the scroll with the next frames: the hint stays away.
    await nextFrames(page);
    await expect(hint).toBeHidden();
    await page.reload();
    await ready();
    await toEnd();
    await nextFrames(page);
    await expect(hint).toBeHidden();
  });
});
