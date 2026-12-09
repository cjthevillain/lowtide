/**
 * From 640 px to 1023 px the phone layout keeps a 600 px column, centred: the page's content and the tab bar. Below
 * 640 px it is as wide as the window, less 16 px each side. TEST DATA (mocked API answers).
 */
import { TEST_WALLET, expect, test } from "../fixtures";
import { walletReport } from "../support/app-data";
import { mockWallet } from "../support/app-mock";

test.skip(({ isMobile }) => isMobile, "one window, resized");

test("the wallet at 768 and 1000 px sits in a centred 600 px column, tab bar included; at 390 it is full width", async ({
  page,
}) => {
  await mockWallet(page, TEST_WALLET, walletReport());
  for (const [width, column] of [
    [768, 600],
    [1000, 600],
    [390, 358],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/w/${TEST_WALLET}`);
    await expect(page.getByTestId("summary").locator("visible=true").first()).toBeVisible();
    const out = await page.evaluate(() => {
      const main = document.getElementById("main")!;
      const cs = getComputedStyle(main);
      const m = main.getBoundingClientRect();
      const tabs = document.querySelector('nav[aria-label="Tabs"]')!.getBoundingClientRect();
      return {
        content: Math.round(m.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)),
        mainLeft: Math.round(m.left + parseFloat(cs.paddingLeft)),
        tabs: Math.round(tabs.width),
        tabsLeft: Math.round(tabs.left),
      };
    });
    expect(out.content, `${width} px: the content column`).toBe(column);
    expect(out.tabs, `${width} px: the tab bar`).toBe(column);
    expect(out.tabsLeft, `${width} px: the tab bar on the content's lane`).toBe(out.mainLeft);
    expect(out.mainLeft, `${width} px: centred`).toBe(Math.round((width - column) / 2));
  }
});
