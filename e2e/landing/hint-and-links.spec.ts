/**
 * The landing's way-finding: the hint under the hero ask box (an error takes its place), the quieter outline Connect
 * wallet, one link per feature chapter into the app, the S3 step 1 picture as a bare field, and the S8 "We do" line.
 */
import { EXAMPLE_ADDRESS } from "../../src/contracts/constants";
import { FEATURE_SNAPSHOT } from "../../src/contracts/feature-facts";
import type { Locator, Page } from "@playwright/test";
import { expect, startWithPick, test } from "../fixtures";
import { mockLanding } from "../support/landing-mock";

const HINT = "Your address is under Receive in your wallet app.";

test("the hero hint: under the ask box, described by it, and an error takes its place", async ({ page }) => {
  await mockLanding(page);
  await page.goto("/");
  const hero = page.getByTestId("s1");
  const input = hero.getByRole("textbox", { name: "Solana address" });
  const hint = hero.locator(".sg-ask-hint");
  await expect(hint).toHaveText(HINT);
  await expect(input).toHaveAttribute("aria-describedby", (await hint.getAttribute("id"))!);
  const [form, line] = [await hero.locator(".sg-ask").boundingBox(), await hint.boundingBox()];
  expect(line!.y).toBeGreaterThanOrEqual(form!.y + form!.height);
  // 14/20 at 1024 and up, 13/19 below, centred, in the secondary text colour, 4.5:1 or better on the page.
  const css = await hint.evaluate((el) => {
    const s = getComputedStyle(el);
    return { size: s.fontSize, lh: s.lineHeight, align: s.textAlign };
  });
  const wide = page.viewportSize()!.width >= 1024;
  expect(css).toEqual({ size: wide ? "14px" : "13px", lh: wide ? "20px" : "19px", align: "center" });
  // An error takes the slot: the hint goes, and the field is described by the error.
  await input.fill("not an address");
  await input.press("Enter");
  await expect(hero.locator(".sg-ask-err")).not.toBeEmpty();
  await expect(hint).toHaveCount(0);
  await expect(input).toHaveAttribute("aria-describedby", (await hero.locator(".sg-ask-err").getAttribute("id"))!);
});

test("Connect wallet is the outline button in the nav, the same size as before", async ({ page }) => {
  await mockLanding(page);
  await page.goto("/");
  const connect = page.getByTestId("nav-connect");
  if (!(await connect.isVisible())) test.skip(true, "the nav's Connect wallet shows at 1024 and up");
  await expect(connect).toHaveClass(/\bsg-btn-line\b/);
  await expect(connect).not.toHaveClass(/\bsg-btn-ink\b/);
  const fill = await connect.evaluate((el) => getComputedStyle(el).backgroundColor);
  const card = await page.evaluate(() => {
    const probe = document.createElement("i");
    probe.style.background = "var(--card)";
    document.querySelector(".sg")!.append(probe);
    const c = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return c;
  });
  expect(fill).toBe(card);
  expect((await connect.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  // The notch's Connect wallet, once the page scrolls past the hero, is the same outline button.
  await page.mouse.wheel(0, 1600);
  await expect(page.getByTestId("notch-connect")).toHaveClass(/\bsg-btn-line\b/);
});

/** A landing colour token as the browser resolves it, for comparing with a computed style. */
function tokenColour(page: Page, token: string) {
  return page.evaluate((token) => {
    const probe = document.createElement("i");
    probe.style.color = `var(${token})`;
    document.querySelector(".sg")!.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, token);
}

/** The outline button: the card's fill, a 1 px line in the strong colour (a border or drawn inside), no ink fill. */
async function expectOutline(page: Page, button: Locator) {
  await expect(button).toHaveClass(/\bsg-btn-line\b/);
  await expect(button).not.toHaveClass(/\bsg-btn-ink\b/);
  const [card, strong] = [await tokenColour(page, "--card"), await tokenColour(page, "--strong")];
  const s = await button.evaluate((el) => {
    const c = getComputedStyle(el);
    return { fill: c.backgroundColor, border: c.borderTopWidth + " " + c.borderTopColor, shadow: c.boxShadow };
  });
  expect(s.fill).toBe(card);
  expect(s.border === `1px ${strong}` || s.shadow.includes(strong), `a 1 px ${strong} line: ${JSON.stringify(s)}`).toBe(
    true,
  );
}

for (const theme of ["dark", "light"] as const) {
  test(`${theme}: every Connect wallet on the landing is the outline button, in the nav, the notch and its menu`, async ({
    page,
    isMobile,
  }) => {
    await startWithPick(page, theme);
    await mockLanding(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    if (isMobile) {
      // Phones: the island's menu holds Connect wallet.
      await page.evaluate(() => window.scrollTo(0, 1600));
      const island = page.locator(".nt-isl");
      await expect(island).toBeVisible();
      await island.click();
      const menu = page.getByRole("dialog", { name: "On this page" });
      await expect(menu).toBeVisible();
      await expectOutline(page, menu.getByTestId("notch-menu-connect"));
    } else {
      await expectOutline(page, page.getByTestId("nav-connect"));
      await page.evaluate(() => window.scrollTo(0, 1600));
      await expect(page.getByTestId("notch-connect")).toBeVisible();
      await expectOutline(page, page.getByTestId("notch-connect"));
    }
  });
}

test("each feature chapter ends in one quiet link into the app", async ({ page }) => {
  await mockLanding(page);
  await page.goto("/");
  const links = page.getByTestId("s5").getByTestId("chapter-link");
  await expect(links).toHaveText(["See a token explained", "Check a token", "Watch a wallet"]);
  const mint = FEATURE_SNAPSHOT.token.mint;
  await expect(links.nth(0)).toHaveAttribute("href", `/w/${EXAMPLE_ADDRESS}/t/${mint}`);
  await expect(links.nth(1)).toHaveAttribute("href", `/check?mint=${mint}`);
  await expect(links.nth(2)).toHaveAttribute("href", "/watch");
  for (const l of await links.all()) {
    // In the chapter's own words column, last, as wide as its words (not the column), and 44 px to tap.
    const box = (await l.boundingBox())!;
    const col = (await l.locator("xpath=..").boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeLessThan(col.width);
    expect(await l.evaluate((el) => el === el.parentElement!.lastElementChild)).toBe(true);
    await expect(l.locator("svg")).toHaveCount(1);
  }
  await links.nth(2).click();
  await expect(page).toHaveURL(/\/watch$/);
});

test("S3 step 1's picture is the field only, with a still caret", async ({ page }) => {
  await mockLanding(page);
  await page.goto("/");
  const mini = page.getByTestId("s3").locator(".sg-mini-ask");
  await expect(mini).toHaveAttribute("aria-hidden", "true");
  await expect(mini).toHaveText("Paste a Solana address…");
  await expect(mini.locator(".sg-mini-caret")).toHaveCount(1);
  await expect(mini.locator(".sg-mini-row, .sg-mini-chip, .sg-mini-go, a, button")).toHaveCount(0);
  const caret = await mini.locator(".sg-mini-caret").evaluate((el) => {
    const s = getComputedStyle(el);
    return { w: s.width, anim: s.animationName };
  });
  expect(caret).toEqual({ w: "2px", anim: "none" });
});

test('S8 "We do" says where a sale happens', async ({ page }) => {
  await mockLanding(page);
  await page.goto("/");
  await expect(page.locator(".sg-do li")).toHaveText([
    "Read your public balances",
    "Show sell quotes; any sale happens on Jupiter",
  ]);
});
