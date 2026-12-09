import { describe, expect, it } from "vitest";
import { cleanSaleWords } from "./clean-sale";

const at = "2026-12-02T18:12:00.000Z";

describe("the clean sale in one set of words (Holdings, the token panel and the token page)", () => {
  it("a dollar amount when part of the bag sells, Whole bag when all of it does, Not available when unknown", () => {
    const part = { kind: "part_of_bag", source: "jupiter", at, measured: { amountRaw: "1", usd: 760.4, pctOfBag: 50 } };
    expect(cleanSaleWords(part as never)).toBe("Up to $760");
    expect(cleanSaleWords({ kind: "whole_bag", source: "jupiter", at })).toBe("Whole bag");
    expect(cleanSaleWords({ kind: "unknown", reason: "not_quoted" } as never)).toBe("Not available");
    expect(cleanSaleWords({ kind: "none", source: "jupiter", at })).toBe("None");
    expect(cleanSaleWords({ ...part, measured: null } as never)).toBe("Part of bag");
  });
});
