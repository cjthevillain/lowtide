import { describe, expect, it } from "vitest";
import { faviconSvg, faviconWater } from "./favicon";
import { tokenBaseTitle, walletBaseTitle } from "./tab";
import { EXAMPLE_ADDRESS } from "@/contracts/client";
import { TEST_WALLET } from "@/contracts/test-factory";
import { shortAddress } from "@/lib/format";

describe("the favicon's water", () => {
  it("draws the chord the plain favicon has at its own level (y = 20)", () => {
    expect(faviconWater((25.1 - 20) / 18.2)).toBe("M24.17 20H7.83A9.1 9.1 0 0 0 24.17 20Z");
  });
  it("takes the large arc once the water is over the middle", () => {
    expect(faviconWater(0.75)).toMatch(/^M[\d.]+ [\d.]+H[\d.]+A9\.1 9\.1 0 1 0 /);
    expect(faviconWater(0.25)).toMatch(/A9\.1 9\.1 0 0 0 /);
  });
  it("is a full circle from 99.5% and nothing to 0.5%", () => {
    expect(faviconWater(1)).toBe("M6.9 16a9.1 9.1 0 1 0 18.2 0a9.1 9.1 0 1 0 -18.2 0Z");
    expect(faviconWater(0.995)).toBe(faviconWater(1));
    expect(faviconWater(0.005)).toBeNull();
    expect(faviconSvg(0)).not.toContain("#62E0FF");
  });
});

describe("the route titles", () => {
  it("as the route heads write them", () => {
    expect(walletBaseTitle(EXAMPLE_ADDRESS)).toBe("Example basket · Lowtide");
    expect(walletBaseTitle(TEST_WALLET)).toBe(`Wallet ${shortAddress(TEST_WALLET)} · Lowtide`);
    expect(tokenBaseTitle("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN")).toBe("Token JUPy…DvCN · Lowtide");
  });
});
