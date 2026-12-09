import type { Page } from "@playwright/test";
import { TEST_WALLET, expect, test } from "../fixtures";

/**
 * The Content-Security-Policy allows inline scripts only by a per-response nonce, never by 'unsafe-inline'. On every
 * kind of page: no CSP violation at all (no securitypolicyviolation event, no CSP message in the console), the page
 * hydrates (a control that needs the app's code works), and the header's script-src carries this response's nonce.
 */
type Violation = { directive: string; blocked: string; sample: string };

/** Record CSP violations from the very start of the document (init scripts run before the page's own). */
async function watchCsp(page: Page) {
  const console: string[] = [];
  page.on("console", (m) => {
    if (/content.security.policy/i.test(m.text())) console.push(`${m.type()}: ${m.text()}`);
  });
  await page.addInitScript(() => {
    const list: Violation[] = [];
    (window as unknown as { __csp: Violation[] }).__csp = list;
    document.addEventListener("securitypolicyviolation", (e) =>
      list.push({ directive: e.violatedDirective, blocked: e.blockedURI, sample: e.sample }),
    );
  });
  return {
    console,
    violations: () => page.evaluate(() => (window as unknown as { __csp: Violation[] }).__csp),
  };
}

/** Mark this document; a client-side navigation keeps the mark, a full page load loses it. */
const mark = (page: Page) => page.evaluate(() => ((window as unknown as { __kept: boolean }).__kept = true));
const kept = (page: Page) => page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept === true);
const visibleLink = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true }).locator("visible=true").first();

/** A control on each page that works only once the app has hydrated. */
const INTERACT = {
  // The address form checks the address in the browser (without the app it would submit the form as a page load).
  landing: async (page) => {
    await page
      .getByPlaceholder(/Paste (any|a) Solana address/)
      .first()
      .fill("not-a-wallet");
    await page.getByRole("button", { name: "See my real value" }).first().click();
    await expect(page.getByRole("alert").filter({ hasText: "That isn’t a Solana address." }).first()).toBeVisible();
  },
  // Offline, the report's sources are down: Try again asks the API again from the browser.
  retry: async (page) => {
    const again = page.waitForRequest((r) => r.url().includes("/api/wallet/"));
    await page.getByRole("button", { name: "Try again" }).first().click();
    await again;
  },
  // Check's ask card checks the address in the browser.
  picker: async (page) => {
    const ask = page.getByTestId("ask-card");
    await ask.getByRole("textbox", { name: "Token address" }).fill("this is not a token address at all");
    await ask.getByRole("button", { name: "Check", exact: true }).click();
    await expect(ask.getByTestId("mint-help")).toContainText("isn’t a Solana address");
  },
  // A link the router follows without a page load.
  nav: async (page) => {
    await mark(page);
    await visibleLink(page, "Check").click();
    await expect(page).toHaveURL(/\/check$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Check before you buy");
    expect(await kept(page)).toBe(true);
  },
  // How we calculate: a footer link the router follows into the app without a page load.
  how: async (page) => {
    await mark(page);
    await visibleLink(page, "Check before you buy").click();
    await expect(page).toHaveURL(/\/check$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Check before you buy");
    expect(await kept(page)).toBe(true);
  },
} satisfies Record<string, (page: Page) => Promise<void>>;

const PAGES: [string, string, keyof typeof INTERACT][] = [
  ["landing", "/", "landing"],
  ["wallet", `/w/${TEST_WALLET}`, "retry"],
  ["holdings", `/w/${TEST_WALLET}/holdings`, "nav"],
  ["check", "/check", "picker"],
  ["watch", "/watch", "nav"],
  ["how", "/how", "how"],
  ["share", "/s/72", "landing"],
];

test.describe("Content-Security-Policy with a per-response nonce", () => {
  for (const [name, path, interact] of PAGES) {
    test(`${name} (${path}): no CSP violation, hydrates, and script-src has its nonce and no 'unsafe-inline'`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      const csp = await watchCsp(page);
      const res = await page.goto(path);
      expect(res?.status()).toBe(200);
      const header = (await res!.allHeaders())["content-security-policy"]!;
      const scriptSrc = header.split("; ").find((d) => d.startsWith("script-src "))!;
      expect(scriptSrc).not.toContain("'unsafe-inline'");
      // As before: nothing open to every origin, and the one wildcard is Mobile Wallet Adapter's local socket.
      expect(header.split(/[ ;]+/)).not.toContain("*");
      expect(
        header
          .split("; ")
          .find((d) => d.startsWith("connect-src "))!
          .split(" "),
      ).toContain("ws://localhost:*");
      const nonce = /'nonce-([A-Za-z0-9+/=]+)'/.exec(scriptSrc)?.[1];
      expect(nonce, "script-src has a nonce").toBeTruthy();
      expect(Buffer.from(nonce!, "base64").length).toBeGreaterThanOrEqual(16);
      expect((await res!.allHeaders())["cache-control"]).toBe("private, no-cache");
      // The same nonce reaches the browser's router (it reads it from the page).
      await expect(page.locator('meta[property="csp-nonce"]')).toHaveAttribute("content", nonce!);
      await INTERACT[interact](page);
      await page.waitForLoadState("load");
      expect(await csp.violations()).toEqual([]);
      expect(csp.console).toEqual([]);
    });
  }

  test("every response gets a fresh nonce", async ({ request }) => {
    const nonces = new Set<string>();
    for (const path of ["/", "/", `/w/${TEST_WALLET}`, `/w/${TEST_WALLET}`]) {
      const csp = (await request.get(path)).headers()["content-security-policy"]!;
      nonces.add(/'nonce-([^']+)'/.exec(csp)![1]!);
    }
    expect(nonces.size).toBe(4);
  });

  test("the inline scripts of the wallet pages all carry the nonce of their response", async ({ request }) => {
    for (const path of [`/w/${TEST_WALLET}`, `/w/${TEST_WALLET}/holdings`]) {
      const r = await request.get(path);
      const nonce = /'nonce-([^']+)'/.exec(r.headers()["content-security-policy"]!)![1]!;
      const html = await r.text();
      const inline = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)].filter((m) => !/\ssrc=/.test(m[1]!));
      // The early report request (earlyWalletScript) is one of them.
      expect(inline.some((m) => m[2]!.includes(`/api/wallet/${TEST_WALLET}`))).toBe(true);
      for (const m of inline) expect(m[1], path).toContain(`nonce="${nonce}"`);
    }
  });
});
