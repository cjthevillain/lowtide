/**
 * The example basket's label: "Real tokens, live quotes, example amounts.", the Example pill on one line at 320 px,
 * and the sidebar chip "Example amounts" on desktop. Every /api answer is a route mock with TEST DATA from
 * app-data.ts.
 */
import { expect, sideways, test } from "../fixtures";
import { exampleReport } from "../support/app-data";
import { mockWallet } from "../support/app-mock";
import { EXAMPLE_LABEL } from "../../src/engine/example-basket";

test.describe("example label", () => {
  test("“Real tokens, live quotes, example amounts.”, the pill on one line, the sidebar chip “Example amounts”", async ({
    page,
  }, info) => {
    const r = exampleReport();
    r.example = { label: EXAMPLE_LABEL, recordedAt: null };
    await mockWallet(page, "example-basket", r);
    await page.goto("/w/example-basket");
    const label = page.getByTestId("example-label");
    await expect(label).toHaveText(`Example${EXAMPLE_LABEL}`);
    expect(EXAMPLE_LABEL).toBe("Real tokens, live quotes, example amounts.");
    const pill = label.locator("span").first();
    await expect(pill).toHaveText("Example");
    await expect(pill).toHaveCSS("white-space", "nowrap");
    await expect(pill).toHaveCSS("flex-shrink", "0");
    if (info.project.name.startsWith("mobile")) {
      await page.setViewportSize({ width: 320, height: 700 });
      expect((await pill.boundingBox())!.height).toBeLessThanOrEqual(26);
      expect(await sideways(page)).toBe(0);
    } else {
      await expect(page.getByTestId("sidebar-wallet")).toContainText("Example basket");
      await expect(page.getByTestId("sidebar-wallet")).toContainText("Example amounts");
      await expect(page.getByTestId("sidebar-wallet")).not.toContainText("Labelled example");
    }
  });
});
