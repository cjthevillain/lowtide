import { describe, expect, it } from "vitest";
import type { CleanupAccount } from "@/contracts/client";
import { rentRange, solTwoFigures } from "./CleanupSheet";

/** TEST DATA: empty accounts with only the rent that matters here. */
const accounts = (...lamports: string[]) =>
  lamports.map(
    (l, i) =>
      ({
        account: `a${i}`,
        mint: `m${i}`,
        symbol: null,
        tokenProgram: "spl_token",
        lamports: l,
        hasWithheldFees: false,
      }) as CleanupAccount,
  );

describe("the empty accounts' rent line", () => {
  it("is one line however many accounts: the smallest and largest rent, to two significant figures", () => {
    const many = accounts(...Array.from({ length: 134 }, (_, i) => String(1_461_600 + i * 5_000)));
    expect(rentRange(many)).toBe("Each holds 0.0015 to 0.0021 SOL.");
    expect(rentRange(accounts("2039280", "1461600", "2157600"))).toBe("Each holds 0.0015 to 0.0022 SOL.");
  });

  it("says one amount when every account holds the same", () => {
    expect(rentRange(accounts("2039280", "2039280"))).toBe("Each holds 0.0020 SOL.");
    expect(rentRange(accounts("2039280"))).toBe("Each holds 0.0020 SOL.");
  });

  it("writes two significant figures without an exponent", () => {
    expect(["2039280", "1461600", "890880", "999000", "1500000000", "0"].map(solTwoFigures)).toEqual([
      "0.0020",
      "0.0015",
      "0.00089",
      "0.0010",
      "1.5",
      "0",
    ]);
  });
});
