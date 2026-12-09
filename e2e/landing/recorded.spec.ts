/**
 * The landing when the live example cannot come: busy (429), a source down, or a local run without a key. It shows
 * the example's recorded quotes through the same UI, labelled as recorded with their own day and time, keeps them for
 * the visit, and never asks the API again. The recorded copy is the fixture the build ships for this (live.tsx).
 */
import fs from "node:fs";
import path from "node:path";
import type { WalletReport } from "../../src/contracts";
import { expect, test } from "../fixtures";
import { shownTotals } from "../support/app-data";
import { LOCAL_TIME, fixture, mockLanding, unexpected, type SnapshotMode } from "../support/landing-mock";

const messyFixture = JSON.parse(
  fs.readFileSync(path.join(process.cwd(), "fixtures/example-messy.json"), "utf8"),
) as WalletReport;
const usd = (v: number) => "$" + v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const IF_SOLD = usd(shownTotals(fixture).ifSoldNow);
const MESSY_IF_SOLD = usd(shownTotals(messyFixture).ifSoldNow);

for (const mode of ["busy", "down", "no-key", "bad-key"] as const satisfies readonly SnapshotMode[]) {
  test(`${mode}: the recorded example, labelled as recorded, with no Not available and no Try again`, async ({
    page,
    errors,
  }) => {
    const { asked, set } = await mockLanding(page, mode);
    await page.goto("/");
    const peek = page.getByTestId("peek");
    await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
    const meta = peek.locator(".sg-sum-meta");
    await expect(meta).toHaveAttribute("data-state", "recorded");
    await expect(meta.locator(".sg-meta-long")).toHaveText(new RegExp(`^Example · recorded ${LOCAL_TIME}$`));
    await expect(meta.locator(".sg-meta-short")).toHaveText(/^Example · recorded \d{1,2} [A-Z][a-z]{2} \(/);
    // The dot is grey: not live green, not error red.
    const dot = await meta.locator("i").evaluate((el) => getComputedStyle(el).backgroundColor);
    const t3 = await page.evaluate(() => {
      const probe = document.createElement("i");
      probe.style.background = "var(--t3)";
      document.querySelector(".sg")!.append(probe);
      const c = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return c;
    });
    expect(dot).toBe(t3);
    await expect(page.getByTestId("s3").locator(".sg-src")).toHaveText(
      new RegExp(`^Example basket, recorded ${LOCAL_TIME}`),
    );
    await expect(page.getByTestId("s4").locator(".sg-src")).toContainText(
      new RegExp(String.raw`·\srecorded ${LOCAL_TIME}`),
    );
    await expect(page.getByTestId("app-value")).toHaveText(IF_SOLD);
    await expect(peek).toHaveAttribute("aria-label", "Example basket, recorded");
    // The recording did not read the network fee: S4's fee line says so in the recording's words.
    await expect(page.getByTestId("s4-fee")).toHaveText("Network fee on top: not in this recording.");
    // The footer's line comes from the recording too, in the past tense with its day, and a grey dot.
    const tide = page.getByTestId("tide-now");
    await tide.scrollIntoViewIfNeeded();
    await expect(tide).toHaveAttribute("data-state", "recorded");
    await expect(tide).toHaveText(
      new RegExp(
        `^Recorded \\d{1,2} [A-Z][a-z]{2} \\(.+ UTC\\): the example basket was ${Math.floor(fixture.totals.pctReal.value!)}% real$`,
      ),
    );
    expect(await tide.locator(".sg-wl-dot").evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(t3);
    // Nowhere on the landing, in its text, hidden words or labels.
    const said = await page.evaluate(() =>
      [
        document.body.textContent,
        ...[...document.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label")),
      ].join(" "),
    );
    expect(said).not.toContain("Not available");
    await expect(peek.getByRole("button", { name: "Try again" })).toHaveCount(0);
    await expect(page.locator(".sg [aria-busy]")).toHaveCount(0);
    // It stays for the visit: the live example comes back, the page does not ask again and the numbers stay.
    const before = asked.length;
    set("ready");
    await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
    await expect(meta).toHaveAttribute("data-state", "recorded");
    expect(asked.length).toBe(before);
    expect(unexpected(errors)).toEqual([]);
  });
}

test("Messy when busy: its own recorded example, labelled as recorded", async ({ page, errors }) => {
  await mockLanding(page, "busy");
  await page.route(
    (u) => u.pathname === "/api/wallet/example-messy",
    (r) =>
      r.fulfill({
        status: 429,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "rate_limited", message: "Too many requests.", retryAfterSec: 8 } }),
      }),
  );
  await page.goto("/");
  const peek = page.getByTestId("peek");
  await expect(page.getByTestId("peek-value")).toHaveText(IF_SOLD);
  await page.getByTestId("peek-switch").getByRole("radio", { name: "Messy" }).click();
  await expect(peek).toHaveAttribute("data-example", "example-messy");
  await expect(page.getByTestId("peek-value")).toHaveText(MESSY_IF_SOLD);
  await expect(peek.locator(".sg-sum-meta")).toHaveAttribute("data-state", "recorded");
  await expect(peek).not.toContainText("Not available");
  await expect(peek).toHaveAttribute("aria-label", "Example basket, recorded");
  expect(unexpected(errors)).toEqual([]);
});

test("the live example keeps its own words: quoted, in the visitor's clock with UTC in the title", async ({ page }) => {
  await mockLanding(page);
  await page.goto("/");
  const meta = page.getByTestId("peek").locator(".sg-sum-meta");
  await expect(meta).toHaveAttribute("data-state", "live");
  await expect(meta).toHaveText(new RegExp(`^Example · quoted ${LOCAL_TIME}$`));
  await expect(meta.locator("time")).toHaveAttribute("title", /^\d{1,2} [A-Z][a-z]{2} \d{4}, \d\d:\d\d UTC$/);
});
