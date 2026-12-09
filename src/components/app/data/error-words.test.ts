/**
 * A 404 reads by where the address came from: Check's token field says it is not a token address and where to find
 * one (once, without repeating the title); a token page keeps the server's own words.
 */
import { describe, expect, it } from "vitest";
import type { LoadError } from "./api";
import { errorWords } from "./error-words";

const notFound = (message: string): LoadError => ({
  kind: "api",
  status: 404,
  error: { code: "not_found", message } as never,
});

describe("not found", () => {
  it("on Check: not a token address, where to copy one, and the title said once", () => {
    const w = errorWords(notFound("That address is not a token."), "this token", true);
    expect(w.title).toBe("That’s not a token address");
    expect(w.body).toBe("Copy the token’s address from its CoinGecko page, or from its page in your wallet app.");
  });
  it("on a token page: the server's own words", () => {
    const said = "This wallet does not hold this token right now, or it has no price.";
    const w = errorWords(notFound(said), "this token");
    expect(w.title).toBe("Nothing found");
    expect(w.body).toBe(said);
  });
});
