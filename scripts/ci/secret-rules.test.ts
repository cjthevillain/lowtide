import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs helper without types
import { secretRulesBroken } from "./secret-rules.mjs";

const broken = (line: string) => secretRulesBroken(line) as string[];
// A made-up Demo-shaped key (CG- and 24 letters and digits), built here so this file holds no key-shaped text.
const KEY = ["CG", "Dk3yJq5Zc8Uw2Ep6Ma9Xf3Gt"].join("-");
const BARE = KEY.slice(3);

describe("secret scan: CoinGecko Demo keys", () => {
  it.each([
    ["the bare key", `const k = "${KEY}";`],
    ["the Demo header, as code", `headers: { 'x-cg-demo-api-key': '${KEY}' }`],
    ["the Demo header, as curl", `curl -H "x-cg-demo-api-key: ${BARE}" https://api.coingecko.com/api/v3/ping`],
    ["the query-string form", `https://api.coingecko.com/api/v3/ping?x_cg_demo_api_key=${BARE}`],
    ["the env name with a value", `COINGECKO_DEMO_API_KEY=${KEY}`],
    ["the env name with a value that has no CG- prefix", `COINGECKO_DEMO_API_KEY="${BARE}"`],
    ["a Pro key the same way", `COINGECKO_PRO_API_KEY=${BARE}`],
  ])("catches %s", (_, line) => {
    expect(broken(line).length).toBeGreaterThan(0);
  });

  it.each([
    ["the empty name in .env.example", "COINGECKO_DEMO_API_KEY="],
    ["the README’s placeholder", "export COINGECKO_DEMO_API_KEY=...       # or the Pro key"],
    ["reading the name in code", "const demo = trimmed(env.COINGECKO_DEMO_API_KEY);"],
    ["the header name in code", "header: 'x-cg-demo-api-key',"],
    [
      "the key passed from a file for one command",
      `COINGECKO_PRO_API_KEY="$(tr -d '\\n\\r ' < /path/to/key)" npm start`,
    ],
  ])("leaves %s alone", (_, line) => {
    expect(broken(line)).toEqual([]);
  });

  it("every tracked file passes (the scan itself, as CI runs it)", () => {
    const out = execFileSync(process.execPath, ["scripts/ci/secret-scan.mjs"], {
      encoding: "utf8",
      env: { ...process.env, GITLEAKS_BIN: "/nonexistent" },
    });
    expect(out).toMatch(/Secret scan passed/);
    expect(fs.readFileSync(".env.example", "utf8")).toMatch(/^COINGECKO_DEMO_API_KEY=$/m);
  });
});
