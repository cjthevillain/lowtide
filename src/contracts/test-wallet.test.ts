import bs58 from "bs58";
import { describe, expect, it } from "vitest";
import publicAddresses from "../../scripts/ci/public-addresses.json" with { type: "json" };
import { TEST_WALLET } from "./test-factory";

describe("the test wallet", () => {
  it("is the generated key of 32 bytes of 7, listed as a public test key", () => {
    expect(TEST_WALLET).toBe(bs58.encode(new Uint8Array(32).fill(7)));
    expect((publicAddresses as Record<string, string>)[TEST_WALLET]).toMatch(/^generated test key/);
  });
});
