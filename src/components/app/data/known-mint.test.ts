import { describe, expect, it } from "vitest";
import { isMintAccount } from "./known-mint";

const SPL = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const T22 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const SYSTEM = "11111111111111111111111111111111";

/** The slice after a mint's 82 bytes, with the Token-2022 account type at byte 165 (1 = mint, 2 = token account). */
const slice = (type: number) => {
  const b = new Uint8Array(84);
  b[165 - 82] = type;
  return b;
};

describe("is a pasted address a token's mint", () => {
  it("a plain mint: the token program's, exactly 82 bytes (nothing after them)", () => {
    expect(isMintAccount(SPL, new Uint8Array(0))).toBe(true);
    expect(isMintAccount(T22, new Uint8Array(0))).toBe(true);
  });

  it("a Token-2022 mint with extensions says so at byte 165; a token account does not", () => {
    expect(isMintAccount(T22, slice(1))).toBe(true);
    expect(isMintAccount(T22, slice(2))).toBe(false);
  });

  it("a token account (165 bytes) or anything another program owns is not a mint", () => {
    expect(isMintAccount(SPL, new Uint8Array(83))).toBe(false);
    expect(isMintAccount(SYSTEM, new Uint8Array(0))).toBe(false);
    expect(isMintAccount(SYSTEM, slice(1))).toBe(false);
  });
});
